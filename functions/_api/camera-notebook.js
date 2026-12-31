// KorweBot — câmera do notebook no site do PC (1.0.292;
// 1.0.295 imagem fluida: vídeo direto notebook->PC quando a rede
// permite, quadros rápidos de reserva; 1.0.306 conexão
// automática: pareou uma vez com o código, o notebook guarda um
// token de aparelho e, com o programa aberto nele, o site do PC
// conecta sozinho ao entrar, sem código manual toda vez).
// Ordem do dono: programa só no notebook, nada para instalar no
// PC. O site é HTTPS e o navegador bloqueia imagem HTTP da rede
// local, então o notebook manda quadros JPEG espaçados para esta
// ponte e o painel Câmera (só conta verificada do dono) busca o
// quadro mais novo. Pareamento por código de 6 dígitos de uso
// único (10 min); depois o notebook usa um token de sessão.
// Só o quadro mais novo fica guardado, por 20 segundos — nada é
// gravado nem vira histórico.
import { storeConfigured, redis as redisReal, originAllowed, tokensMatch } from "../_lib.js";

let redisImpl = redisReal;
export function __setRedisForTest(fn) { redisImpl = fn || redisReal; }
const redis = (cmd) => redisImpl(cmd);

const OWNER_EMAIL = "davibueno5236@gmail.com";
const PAIR_TTL = 600;
const TOKEN_TTL = 4 * 60 * 60;
const AUTO_TTL = 180 * 24 * 60 * 60; // pareamento lembrado: 180 dias, renovado no uso
const PRESENCE_TTL = 45;
const FRAME_TTL = 20;
const MAX_FRAME_CHARS = 240000;
const MAX_SDP_CHARS = 30000;
const SIGNAL_TTL = 180;
// Caches curtos em memória do isolate: sem eles, cada busca de
// quadro pagava uma consulta ao Firebase + Redis e a imagem no
// PC ficava travada (relato do dono 27/12). 60-90s só.
const memCache = new Map();
function cacheGet(key) {
  const hit = memCache.get(key);
  if (!hit) return null;
  if (hit.exp < Date.now()) { memCache.delete(key); return null; }
  return hit.value;
}
function cacheSet(key, value, ttlMs) {
  if (memCache.size > 200) memCache.clear();
  memCache.set(key, { value, exp: Date.now() + ttlMs });
}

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
function cleanString(value, maxLength) {
  return String(value ?? "").trim().slice(0, maxLength);
}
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
  const cacheKey = "id:" + (await sha256(token));
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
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
    const identity = { uid, email: String(user?.email || "").trim().toLowerCase() };
    cacheSet(cacheKey, identity, 90000);
    return identity;
  } catch {
    return null;
  }
}
// Mesmo critério do pedido de atualização: dono de verdade, nunca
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
async function sessionForToken(token, prefix) {
  const clean = cleanString(token, 128);
  if (!/^[a-f0-9]{32,128}$/.test(clean)) return null;
  const cacheKey = "tok:" + prefix + (await sha256(clean));
  const cached = cacheGet(cacheKey);
  if (cached) return cached;
  const session = await redis(["GET", `${prefix}tok:${await sha256(clean)}`]);
  if (!session) return null;
  cacheSet(cacheKey, String(session), 60000);
  return String(session);
}

export async function handler(req) {
  const origin = req.headers.get("origin") || "";
  // O programa do notebook abre como arquivo/localhost: origem
  // "null" ou localhost, autenticado por código/token. As ações
  // do dono continuam só de origem permitida + conta verificada.
  const notebookOrigin = !origin || origin === "null" || originAllowed(req, origin);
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
    if (new TextEncoder().encode(raw).byteLength > 320 * 1024) {
      return json(413, { success: false, error: "Quadro grande demais.", code: "body_too_large" }, true);
    }
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  } catch { body = {}; }

  if (!storeConfigured() && redisImpl === redisReal) {
    return json(503, { success: false, error: "Ponte da câmera ainda não ativada no servidor.", code: "camera_bridge_not_configured" }, true);
  }
  const action = cleanString(body.action, 32);
  // 1.0.381: canal celular separado do notebook (camera do
  // celular do dono atras dos paineis + gestos). Mesmo fluxo
  // seguro: codigo de uso unico gerado so pela conta verificada
  // do dono, depois pareamento lembrado; chaves separadas para
  // nao misturar com a camera do notebook.
  const P = body.channel === "celular" ? "korwe:camcel:" : "korwe:camnb:";
  try {
    // Notebook: parear com o código mostrado no site do PC.
    if (action === "pair-join") {
      if (!notebookOrigin) return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, true);
      const code = cleanString(body.code, 16).replace(/\D/g, "");
      if (!/^\d{6}$/.test(code)) {
        return json(400, { success: false, error: "Digite o código de 6 números mostrado no site do PC.", code: "bad_code" }, true);
      }
      const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for") || "sem-ip";
      const attemptsKey = `${P}tentativas:${await sha256(ip)}`;
      const attempts = Number(await redis(["INCR", attemptsKey])) || 0;
      if (attempts === 1) await redis(["EXPIRE", attemptsKey, "600"]);
      if (attempts > 20) {
        return json(429, { success: false, error: "Muitas tentativas de código. Espere 10 minutos e gere um código novo no site.", code: "too_many_attempts" }, true);
      }
      const pairKey = `${P}pair:${await sha256(code)}`;
      const session = await redis(["GET", pairKey]);
      if (!session) {
        return json(404, { success: false, error: "Código não encontrado ou vencido. Gere um código novo no painel Câmera do site e tente de novo.", code: "pair_not_found" }, true);
      }
      await redis(["DEL", pairKey]); // uso único
      const token = randomHex(32);
      // 1.0.306: programa novo pede remember — o token vira o
      // pareamento lembrado deste notebook (180 dias, renovado a
      // cada presença) e o site do dono acha a sessão sozinho
      // (auto-get), sem código manual toda vez.
      const remember = body.remember === true;
      const ttl = remember ? AUTO_TTL : TOKEN_TTL;
      await redis(["SET", `${P}tok:${await sha256(token)}`, String(session), "EX", String(ttl)]);
      if (remember) {
        await redis(["SET", `${P}auto:session`, String(session), "EX", String(AUTO_TTL)]);
        await redis(["SET", `${P}auto:tokhash`, await sha256(token), "EX", String(AUTO_TTL)]);
        await redis(["SET", `${P}presence:${session}`, String(Date.now()), "EX", String(PRESENCE_TTL)]);
      }
      return json(200, { success: true, token, session: String(session), remembered: remember }, true);
    }
    // Notebook (1.0.306): presença do programa aberto. Renova o
    // pareamento lembrado e diz se o site do PC está querendo a
    // imagem agora (want), para o notebook reoferecer o vídeo
    // direto quando o dono entra no site depois dele.
    if (action === "presence") {
      if (!notebookOrigin) return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, true);
      const session = await sessionForToken(body.token, P);
      if (!session) {
        return json(401, { success: false, error: "Pareamento vencido. Gere um código novo no site e pareie de novo uma vez.", code: "session_expired" }, true);
      }
      await redis(["SET", `${P}presence:${session}`, String(Date.now()), "EX", String(PRESENCE_TTL)]);
      const tokHash = await sha256(cleanString(body.token, 128));
      const autoHash = await redis(["GET", `${P}auto:tokhash`]);
      if (autoHash && tokensMatch(String(autoHash), tokHash)) {
        await redis(["EXPIRE", `${P}tok:${tokHash}`, String(AUTO_TTL)]);
        await redis(["EXPIRE", `${P}auto:session`, String(AUTO_TTL)]);
        await redis(["EXPIRE", `${P}auto:tokhash`, String(AUTO_TTL)]);
      }
      const want = await redis(["GET", `${P}want:${session}`]);
      return json(200, { success: true, wanted: !!want, session: String(session) }, true);
    }
    // Notebook: sinalização do vídeo direto (WebRTC). O notebook
    // manda a oferta; o PC responde; a imagem vai direto de um
    // navegador ao outro, sem passar quadro a quadro pela ponte.
    if (action === "signal-offer" || action === "signal-answer-get") {
      if (!notebookOrigin) return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, true);
      const session = await sessionForToken(body.token, P);
      if (!session) {
        return json(401, { success: false, error: "Sessão da câmera vencida. Gere um código novo no site e pareie de novo.", code: "session_expired" }, true);
      }
      if (action === "signal-offer") {
        const sdp = String(body.sdp || "");
        if (!sdp.startsWith("v=0") || sdp.length > MAX_SDP_CHARS) {
          return json(400, { success: false, error: "Oferta de vídeo inválida.", code: "bad_sdp" }, true);
        }
        await redis(["SET", `${P}offer:${session}`, sdp, "EX", String(SIGNAL_TTL)]);
        return json(200, { success: true }, true);
      }
      const answer = await redis(["GET", `${P}answer:${session}`]);
      if (answer) await redis(["DEL", `${P}answer:${session}`]); // resposta consumida
      return json(200, { success: true, answer: answer ? String(answer) : null }, true);
    }
    // Notebook: mandar o quadro mais novo (só ele fica guardado).
    if (action === "frame-push") {
      if (!notebookOrigin) return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, true);
      const session = await sessionForToken(body.token, P);
      if (!session) {
        return json(401, { success: false, error: "Sessão da câmera vencida. Gere um código novo no site e pareie de novo.", code: "session_expired" }, true);
      }
      const frame = String(body.frame || "");
      if (!frame.startsWith("data:image/jpeg;base64,") || frame.length > MAX_FRAME_CHARS) {
        return json(400, { success: false, error: "Quadro inválido ou grande demais.", code: "bad_frame" }, true);
      }
      await redis(["SET", `${P}frame:${session}`,
        JSON.stringify({ frame, at: Date.now() }), "EX", String(FRAME_TTL)]);
      return json(200, { success: true }, true);
    }
    // Notebook ou dono: desligar apaga quadro e sessão.
    if (action === "stop") {
      const session = await sessionForToken(body.token, P);
      if (session) {
        await redis(["DEL", `${P}frame:${session}`]);
        await redis(["DEL", `${P}offer:${session}`]);
        await redis(["DEL", `${P}answer:${session}`]);
        await redis(["DEL", `${P}presence:${session}`]);
        // 1.0.306: keep=true (programa novo fechando/desligando)
        // para a imagem mas mantém o pareamento lembrado, para
        // conectar sozinho na próxima vez que ele abrir.
        if (body.keep !== true) {
          const tokHash = await sha256(cleanString(body.token, 128));
          memCache.delete("tok:" + P + tokHash);
          await redis(["DEL", `${P}tok:${tokHash}`]);
          const autoHash = await redis(["GET", `${P}auto:tokhash`]);
          if (autoHash && tokensMatch(String(autoHash), tokHash)) {
            await redis(["DEL", `${P}auto:session`]);
            await redis(["DEL", `${P}auto:tokhash`]);
          }
        }
        return json(200, { success: true, kept: body.keep === true }, true);
      }
      // cai para a checagem do dono abaixo
    }

    // Dono: gerar código, buscar quadro, desligar.
    if (origin && origin !== "null" && !originAllowed(req, origin)) {
      return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, false);
    }
    if (action !== "pair-create" && action !== "frame-get" && action !== "stop" && action !== "signal-offer-get" && action !== "signal-answer" && action !== "auto-get" && action !== "auto-forget") {
      return json(400, { success: false, error: "Ação inválida.", code: "bad_request" }, true);
    }
    if (!(await isOwnerRequest(body))) {
      return json(403, {
        success: false,
        error: "Só a conta verificada do dono pode usar a câmera do notebook.",
        code: "owner_required",
      }, false);
    }
    // Dono (1.0.306): achar o notebook já pareado para conectar
    // sozinho ao entrar no site, sem código. Marca want para o
    // programa do notebook saber que o PC quer a imagem agora.
    if (action === "auto-get") {
      const autoSession = await redis(["GET", `${P}auto:session`]);
      if (!autoSession) return json(200, { success: true, paired: false, online: false }, false);
      const session = String(autoSession);
      await redis(["EXPIRE", `${P}auto:session`, String(AUTO_TTL)]);
      await redis(["SET", `${P}want:${session}`, String(Date.now()), "EX", String(PRESENCE_TTL)]);
      const presence = await redis(["GET", `${P}presence:${session}`]);
      const frame = presence ? null : await redis(["GET", `${P}frame:${session}`]);
      return json(200, { success: true, paired: true, online: !!(presence || frame), session }, false);
    }
    // Dono (1.0.306): esquecer o pareamento lembrado por completo.
    if (action === "auto-forget") {
      const autoSession = await redis(["GET", `${P}auto:session`]);
      const autoHash = await redis(["GET", `${P}auto:tokhash`]);
      if (autoHash) {
        memCache.delete("tok:" + P + String(autoHash));
        await redis(["DEL", `${P}tok:${autoHash}`]);
      }
      if (autoSession) {
        await redis(["DEL", `${P}frame:${autoSession}`]);
        await redis(["DEL", `${P}offer:${autoSession}`]);
        await redis(["DEL", `${P}answer:${autoSession}`]);
        await redis(["DEL", `${P}presence:${autoSession}`]);
        await redis(["DEL", `${P}want:${autoSession}`]);
      }
      await redis(["DEL", `${P}auto:session`]);
      await redis(["DEL", `${P}auto:tokhash`]);
      return json(200, { success: true, forgotten: true }, false);
    }
    if (action === "pair-create") {
      const session = randomHex(16);
      let code = "";
      for (let i = 0; i < 5; i++) {
        code = String(Math.floor(100000 + Math.random() * 900000));
        const taken = await redis(["GET", `${P}pair:${await sha256(code)}`]);
        if (!taken) break;
        code = "";
      }
      if (!code) return json(502, { success: false, error: "Não consegui gerar o código agora. Tente de novo.", code: "pair_failed" }, false);
      await redis(["SET", `${P}pair:${await sha256(code)}`, session, "EX", String(PAIR_TTL)]);
      return json(200, { success: true, code, session, expiresInSec: PAIR_TTL }, false);
    }
    const session = cleanString(body.session, 64);
    if (!/^[a-f0-9]{16,64}$/.test(session)) {
      return json(400, { success: false, error: "Sessão inválida.", code: "bad_session" }, false);
    }
    if (action === "stop") {
      await redis(["DEL", `${P}frame:${session}`]);
      await redis(["DEL", `${P}offer:${session}`]);
      await redis(["DEL", `${P}answer:${session}`]);
      return json(200, { success: true }, false);
    }
    if (action === "signal-offer-get") {
      const offer = await redis(["GET", `${P}offer:${session}`]);
      // Oferta consumida: o notebook reoferece pela presença
      // quando o PC volta a querer, sem reusar oferta velha.
      if (offer) await redis(["DEL", `${P}offer:${session}`]);
      return json(200, { success: true, offer: offer ? String(offer) : null }, false);
    }
    if (action === "signal-answer") {
      const sdp = String(body.sdp || "");
      if (!sdp.startsWith("v=0") || sdp.length > MAX_SDP_CHARS) {
        return json(400, { success: false, error: "Resposta de vídeo inválida.", code: "bad_sdp" }, false);
      }
      await redis(["SET", `${P}answer:${session}`, sdp, "EX", String(SIGNAL_TTL)]);
      return json(200, { success: true }, false);
    }
    const raw = await redis(["GET", `${P}frame:${session}`]);
    if (!raw) return json(200, { success: true, waiting: true, frame: null }, false);
    let record = null;
    try { record = JSON.parse(String(raw)); } catch {}
    if (!record || !record.frame) return json(200, { success: true, waiting: true, frame: null }, false);
    const at = Number(record.at || 0);
    // Quadro igual ao que o PC já mostra não viaja de novo.
    if (at && Number(body.since || 0) >= at) {
      return json(200, { success: true, waiting: false, unchanged: true, frame: null, at }, false);
    }
    return json(200, {
      success: true, waiting: false, frame: record.frame, at,
      ageMs: Math.max(0, Date.now() - (at || Date.now())),
    }, false);
  } catch {
    return json(502, { success: false, error: "Não foi possível falar com a ponte da câmera agora.", code: "camera_bridge_failed" }, true);
  }
}
