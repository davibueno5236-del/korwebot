// KorweBot — ponte WhatsApp Web (Chrome) -> site (Edge), 1.0.308.
// Ordem do dono: WhatsApp Web aberto no Chrome e site aberto no
// Edge; a IA avisa mensagem nova de QUALQUER contato, inclusive
// da Muse. A extensão no Chrome lê SOMENTE a lista de conversas
// (nome + prévia + não lidas), nunca abre conversa, nunca clica e
// nunca marca como lida. Pareamento por código de 6 números
// gerado no site do dono; a extensão guarda um token de aparelho.
// Eventos ficam no servidor por no máximo 10 minutos (fila curta),
// só para o site do dono anunciar; nada vira histórico.
import { storeConfigured, redis as redisReal, originAllowed, tokensMatch } from "../_lib.js";

let redisImpl = redisReal;
export function __setRedisForTest(fn) { redisImpl = fn || redisReal; }
const redis = (cmd) => redisImpl(cmd);

const OWNER_EMAIL = "davibueno5236@gmail.com";
const PAIR_TTL = 600;
const TOKEN_TTL = 180 * 24 * 60 * 60;
const PRESENCE_TTL = 90;
const QUEUE_TTL = 600;
const QUEUE_MAX = 30;

function json(status, body, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(cors ? { "Access-Control-Allow-Origin": "*", Vary: "Origin" } : {}),
    },
  });
}
function clean(value, max) { return String(value ?? "").trim().slice(0, max); }
async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function normalizeCode(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function verifiedCloudIdentity(idToken) {
  const apiKey = process.env.FIREBASE_API_KEY;
  const token = String(idToken || "").trim();
  if (!apiKey || !token || token.length > 8192) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    const uid = String(user?.localId || "");
    if (!uid) return null;
    return { uid, email: String(user?.email || "").trim().toLowerCase() };
  } catch {
    return null;
  }
}
// Mesmo critério da câmera do notebook: dono de verdade, nunca
// e-mail digitado sozinho.
async function isOwnerRequest(body) {
  const cloud = await verifiedCloudIdentity(body?.idToken);
  if (cloud && cloud.email === OWNER_EMAIL) return true;
  const email = String(body?.email || "").trim().toLowerCase();
  const device = normalizeCode(body?.deviceId);
  if (cloud && cloud.uid) {
    const mark = await redis(["GET", `korwe:owner:uid:${await sha256(cloud.uid)}`]);
    if (mark) return true;
  }
  if (email === OWNER_EMAIL && device.length >= 8 && device.length <= 128) {
    const mark = await redis(["GET", `korwe:owner:dev:${await sha256(device)}`]);
    if (mark && tokensMatch(String(mark), await sha256(email))) return true;
  }
  return false;
}
async function sessionForToken(token) {
  const cleanToken = clean(token, 128);
  if (!/^[a-f0-9]{32,128}$/.test(cleanToken)) return null;
  const session = await redis(["GET", `korwe:wabridge:tok:${await sha256(cleanToken)}`]);
  return session ? String(session) : null;
}
function cleanEvent(raw) {
  const name = clean(raw?.contactName, 120);
  if (!name) return null;
  const at = Number(raw?.at) || Date.now();
  return {
    id: clean(raw?.id, 80) || `wa-${Date.now()}-${randomHex(4)}`,
    kind: "message",
    contactName: name,
    phone: clean(raw?.phone, 20).replace(/[^\d+]/g, ""),
    // Só a prévia que já aparece na lista de conversas.
    text: clean(raw?.text, 500),
    source: "chrome-whatsapp-list",
    at: Math.min(Math.max(at, Date.now() - QUEUE_TTL * 1000), Date.now() + 60000),
    detectedAt: Date.now(),
  };
}

export async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  if (req.method !== "POST") {
    return json(405, { success: false, error: "Método não permitido.", code: "method_not_allowed" }, true);
  }
  let body = {};
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 32 * 1024) {
      return json(413, { success: false, error: "Pedido grande demais.", code: "body_too_large" }, true);
    }
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  } catch { body = {}; }

  if (!storeConfigured() && redisImpl === redisReal) {
    return json(503, { success: false, error: "Ponte do WhatsApp ainda não ativada no servidor.", code: "whatsapp_bridge_not_configured" }, true);
  }
  const action = clean(body.action, 32);
  try {
    // Extensão no Chrome: parear com o código mostrado no site.
    if (action === "pair-join") {
      const code = clean(body.code, 16).replace(/\D/g, "");
      if (!/^\d{6}$/.test(code)) {
        return json(400, { success: false, error: "Digite o código de 6 números mostrado no site do Edge.", code: "bad_code" }, true);
      }
      const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "sem-ip";
      const attemptsKey = `korwe:wabridge:tentativas:${await sha256(ip)}`;
      const attempts = Number(await redis(["INCR", attemptsKey])) || 0;
      if (attempts === 1) await redis(["EXPIRE", attemptsKey, "600"]);
      if (attempts > 20) {
        return json(429, { success: false, error: "Muitas tentativas de código. Espere 10 minutos e gere um código novo no site.", code: "too_many_attempts" }, true);
      }
      const pairKey = `korwe:wabridge:pair:${await sha256(code)}`;
      const session = await redis(["GET", pairKey]);
      if (!session) {
        return json(404, { success: false, error: "Código não encontrado ou vencido. Gere um código novo no site e tente de novo.", code: "pair_not_found" }, true);
      }
      await redis(["DEL", pairKey]); // uso único
      const token = randomHex(32);
      await redis(["SET", `korwe:wabridge:tok:${await sha256(token)}`, String(session), "EX", String(TOKEN_TTL)]);
      await redis(["SET", "korwe:wabridge:auto:session", String(session), "EX", String(TOKEN_TTL)]);
      await redis(["SET", "korwe:wabridge:auto:tokhash", await sha256(token), "EX", String(TOKEN_TTL)]);
      await redis(["SET", `korwe:wabridge:presence:${session}`,
        JSON.stringify({ at: Date.now(), logged: null, rows: 0 }), "EX", String(PRESENCE_TTL)]);
      return json(200, { success: true, token, session: String(session) }, true);
    }
    // Extensão no Chrome: presença + evento novo da lista.
    if (action === "presence" || action === "event-push" || action === "forget") {
      const session = await sessionForToken(body.token);
      if (!session) {
        return json(401, { success: false, error: "Pareamento vencido. Gere um código novo no site e pareie de novo uma vez.", code: "session_expired" }, true);
      }
      if (action === "forget") {
        const tokHash = await sha256(clean(body.token, 128));
        await redis(["DEL", `korwe:wabridge:tok:${tokHash}`]);
        const autoHash = await redis(["GET", "korwe:wabridge:auto:tokhash"]);
        if (autoHash && tokensMatch(String(autoHash), tokHash)) {
          await redis(["DEL", "korwe:wabridge:auto:session"]);
          await redis(["DEL", "korwe:wabridge:auto:tokhash"]);
          await redis(["DEL", `korwe:wabridge:presence:${session}`]);
          await redis(["DEL", `korwe:wabridge:queue:${session}`]);
        }
        return json(200, { success: true, forgotten: true }, true);
      }
      let prevPresence = null;
      try {
        const rawPrev = await redis(["GET", `korwe:wabridge:presence:${session}`]);
        prevPresence = rawPrev ? JSON.parse(String(rawPrev)) : null;
      } catch { prevPresence = null; }
      await redis(["SET", `korwe:wabridge:presence:${session}`, JSON.stringify({
        at: Date.now(),
        logged: body.logged === true ? true : body.logged === false ? false
          : (prevPresence ? prevPresence.logged : null),
        rows: body.rows == null && prevPresence
          ? Number(prevPresence.rows) || 0
          : Math.max(0, Math.min(500, Number(body.rows) || 0)),
      }), "EX", String(PRESENCE_TTL)]);
      // Renova o pareamento lembrado a cada uso.
      const tokHash = await sha256(clean(body.token, 128));
      const autoHash = await redis(["GET", "korwe:wabridge:auto:tokhash"]);
      if (autoHash && tokensMatch(String(autoHash), tokHash)) {
        await redis(["EXPIRE", `korwe:wabridge:tok:${tokHash}`, String(TOKEN_TTL)]);
        await redis(["EXPIRE", "korwe:wabridge:auto:session", String(TOKEN_TTL)]);
        await redis(["EXPIRE", "korwe:wabridge:auto:tokhash", String(TOKEN_TTL)]);
      }
      if (action === "presence") return json(200, { success: true }, true);
      const ev = cleanEvent(body.event);
      if (!ev) return json(400, { success: false, error: "Evento sem contato.", code: "bad_event" }, true);
      await redis(["LPUSH", `korwe:wabridge:queue:${session}`, JSON.stringify(ev)]);
      await redis(["LTRIM", `korwe:wabridge:queue:${session}`, "0", String(QUEUE_MAX - 1)]);
      await redis(["EXPIRE", `korwe:wabridge:queue:${session}`, String(QUEUE_TTL)]);
      return json(200, { success: true, id: ev.id }, true);
    }

    // Dono no Edge: gerar código, buscar eventos, esquecer.
    if (origin && origin !== "null" && !originAllowed(req, origin)) {
      return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, false);
    }
    if (action !== "pair-create" && action !== "events-get" && action !== "status" && action !== "auto-forget") {
      return json(400, { success: false, error: "Ação inválida.", code: "bad_request" }, true);
    }
    if (!(await isOwnerRequest(body))) {
      return json(403, {
        success: false,
        error: "Só a conta verificada do dono pode usar a ponte do WhatsApp.",
        code: "owner_required",
      }, false);
    }
    if (action === "pair-create") {
      const session = randomHex(16);
      let code = "";
      for (let i = 0; i < 5; i++) {
        code = String(Math.floor(100000 + Math.random() * 900000));
        const taken = await redis(["GET", `korwe:wabridge:pair:${await sha256(code)}`]);
        if (!taken) break;
        code = "";
      }
      if (!code) return json(502, { success: false, error: "Não consegui gerar o código agora. Tente de novo.", code: "pair_failed" }, false);
      await redis(["SET", `korwe:wabridge:pair:${await sha256(code)}`, session, "EX", String(PAIR_TTL)]);
      return json(200, { success: true, code, session, expiresInSec: PAIR_TTL }, false);
    }
    const session = await redis(["GET", "korwe:wabridge:auto:session"]);
    if (action === "auto-forget") {
      const autoHash = await redis(["GET", "korwe:wabridge:auto:tokhash"]);
      if (autoHash) await redis(["DEL", `korwe:wabridge:tok:${autoHash}`]);
      if (session) {
        await redis(["DEL", `korwe:wabridge:presence:${session}`]);
        await redis(["DEL", `korwe:wabridge:queue:${session}`]);
      }
      await redis(["DEL", "korwe:wabridge:auto:session"]);
      await redis(["DEL", "korwe:wabridge:auto:tokhash"]);
      return json(200, { success: true, forgotten: true }, false);
    }
    if (!session) {
      return json(200, { success: true, paired: false, online: false, logged: null, events: [], serverNow: Date.now() }, false);
    }
    let presence = null;
    try {
      const rawPresence = await redis(["GET", `korwe:wabridge:presence:${session}`]);
      presence = rawPresence ? JSON.parse(String(rawPresence)) : null;
    } catch { presence = null; }
    const since = Number(body.since) || 0;
    let events = [];
    if (action === "events-get") {
      const rows = await redis(["LRANGE", `korwe:wabridge:queue:${session}`, "0", String(QUEUE_MAX - 1)]);
      events = (Array.isArray(rows) ? rows : []).map((row) => {
        try { return JSON.parse(String(row)); } catch { return null; }
      }).filter((ev) => ev && Number(ev.detectedAt || ev.at || 0) > since)
        .sort((a, b) => Number(a.detectedAt || a.at) - Number(b.detectedAt || b.at));
    }
    return json(200, {
      success: true,
      paired: true,
      online: !!presence,
      logged: presence ? presence.logged : null,
      rows: presence ? Number(presence.rows) || 0 : 0,
      presenceAt: presence ? Number(presence.at) || 0 : 0,
      events,
      serverNow: Date.now(),
    }, false);
  } catch {
    return json(502, { success: false, error: "Não foi possível falar com a ponte do WhatsApp agora.", code: "whatsapp_bridge_failed" }, true);
  }
}
