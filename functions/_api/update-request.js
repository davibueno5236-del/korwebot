// KorweBot — pedido de atualização do site feito pelo dono (1.0.235).
// O Davi pede por voz/texto no próprio site ("atualiza meu site: ...")
// ou pelo botão "Pedir atualização"; o pedido entra nesta fila no
// Redis e a Muse (vigia de 60s/15min) lê, atualiza, publica e marca
// concluído. Só a conta verificada do dono cria/lê os próprios
// pedidos — e-mail digitado nunca basta (mesmo critério da ponte
// Víck). A Muse lê/conclui com o FEEDBACK_TOKEN (cabeçalho ou corpo,
// nunca na URL). Segredos colados por engano são apagados antes de
// gravar, igual ao feedback.
import { storeConfigured, redis as redisReal, originAllowed, tokensMatch, adminAttemptBlocked } from "../_lib.js";

let redisImpl = redisReal;
export function __setRedisForTest(fn) { redisImpl = fn || redisReal; }
const redis = (cmd) => redisImpl(cmd);

const OWNER_EMAIL = "davibueno5236@gmail.com";
const INDEX_KEY = "korwe:index:updatereq";
const TTL = 90 * 24 * 60 * 60;
const MAX_PENDING = 5;

function json(status, body, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    },
  });
}
function cleanString(value, maxLength) {
  return String(value ?? "").trim().slice(0, maxLength);
}
function redactSecrets(value) {
  return String(value ?? "")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[chave removida]")
    .replace(/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, "[chave removida]")
    .replace(/\bgsk_[A-Za-z0-9]{16,}/g, "[chave removida]")
    .replace(/\bxai-[A-Za-z0-9_-]{16,}/g, "[chave removida]")
    .replace(/\b(?:ghp|github_pat)_[A-Za-z0-9_]{16,}/g, "[chave removida]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[token removido]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]{16,}/gi, "Bearer [removido]")
    .replace(/\b(?:api[_-]?key|chave de api|senha|password|token)\s*[:=]\s*\S{8,}/gi, "[segredo removido]");
}
async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function normalizeCode(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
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
// Dono de verdade: conta da nuvem verificada do Davi, marca de dono
// do uid verificado, ou marca do aparelho ligada ao e-mail dele.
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
async function listRequests(limit) {
  const rows = await redis(["ZRANGE", INDEX_KEY, "0", String(limit - 1), "REV"]);
  const keys = Array.isArray(rows) ? rows.filter(Boolean) : [];
  if (!keys.length) return [];
  const values = await redis(["MGET", ...keys]);
  const out = [];
  (Array.isArray(values) ? values : []).forEach((v) => {
    if (!v) return;
    try {
      const obj = JSON.parse(String(v));
      if (obj && typeof obj === "object") out.push(obj);
    } catch {}
  });
  out.sort((a, b) => String(b.receivedAt || "").localeCompare(String(a.receivedAt || "")));
  return out;
}
function publicRequest(r) {
  return {
    id: r.id, text: r.text, status: r.status, source: r.source || "site",
    appVersion: r.appVersion || "", receivedAt: r.receivedAt,
    completedAt: r.completedAt || null, version: r.version || null,
    note: r.note || "",
  };
}

export async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (origin && !originAllowed(req, origin)) {
    return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, "");
  }
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    });
  }
  if (req.method !== "POST") {
    return json(405, { success: false, error: "Método não permitido.", code: "method_not_allowed" }, origin);
  }
  let body = {};
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 16 * 1024) {
      return json(413, { success: false, error: "Pedido grande demais.", code: "body_too_large" }, origin);
    }
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  } catch { body = {}; }

  if (!storeConfigured() && redisImpl === redisReal) {
    return json(503, { success: false, error: "Fila de atualização ainda não ativada no servidor.", code: "update_queue_not_configured" }, origin);
  }
  const action = cleanString(body.action, 32);
  try {
    // Muse (administração): lista e conclui com o FEEDBACK_TOKEN.
    if (action.startsWith("admin-")) {
      const provided = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "")
        || cleanString(body.token, 512);
      if (!tokensMatch(provided, process.env.FEEDBACK_TOKEN)) {
        if (redisImpl === redisReal && await adminAttemptBlocked(req))
          return json(429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
        return json(401, { success: false, error: "Token inválido.", code: "unauthorized" }, origin);
      }
      if (action === "admin-list") {
        const requests = (await listRequests(20)).map(publicRequest);
        return json(200, {
          success: true, requests,
          pending: requests.filter((r) => r.status === "pending"),
        }, origin);
      }
      if (action === "admin-complete" || action === "admin-fail") {
        const id = cleanString(body.id, 64);
        if (!/^[A-Za-z0-9-]{8,64}$/.test(id))
          return json(400, { success: false, error: "Id inválido.", code: "bad_request" }, origin);
        const raw = await redis(["GET", `korwe:updatereq:${id}`]);
        if (!raw) return json(404, { success: false, error: "Pedido não encontrado.", code: "not_found" }, origin);
        let record;
        try { record = JSON.parse(String(raw)); } catch {
          return json(502, { success: false, error: "Pedido ilegível no servidor.", code: "record_broken" }, origin);
        }
        record.status = action === "admin-complete" ? "done" : "failed";
        record.completedAt = new Date().toISOString();
        record.version = cleanString(body.version, 40) || record.version || null;
        record.note = redactSecrets(cleanString(body.note, 1000));
        await redis(["SET", `korwe:updatereq:${id}`, JSON.stringify(record), "KEEPTTL"]);
        return json(200, { success: true, request: publicRequest(record) }, origin);
      }
      return json(400, { success: false, error: "Ação inválida.", code: "bad_request" }, origin);
    }

    // Dono: criar e ver o estado dos próprios pedidos.
    if (action !== "create" && action !== "status") {
      return json(400, { success: false, error: "Ação inválida.", code: "bad_request" }, origin);
    }
    if (!(await isOwnerRequest(body))) {
      return json(403, {
        success: false,
        error: "Só a conta verificada do dono pode pedir atualização do site.",
        code: "owner_required",
      }, origin);
    }
    if (action === "status") {
      const requests = (await listRequests(5)).map(publicRequest);
      return json(200, { success: true, requests }, origin);
    }
    const text = redactSecrets(cleanString(body.text, 4000));
    if (text.length < 3) {
      return json(400, { success: false, error: "Diga o que quer atualizar no site.", code: "text_required" }, origin);
    }
    const recent = await listRequests(20);
    const pending = recent.filter((r) => r.status === "pending");
    const dup = pending.find((r) => String(r.text || "").toLowerCase() === text.toLowerCase());
    if (dup) return json(200, { success: true, duplicate: true, request: publicRequest(dup) }, origin);
    if (pending.length >= MAX_PENDING) {
      return json(429, {
        success: false,
        error: "Já há " + MAX_PENDING + " pedidos aguardando. Espere a Muse concluir um deles.",
        code: "too_many_pending",
      }, origin);
    }
    const receivedAt = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      type: "updatereq",
      text,
      status: "pending",
      source: ["voz", "texto", "botao", "ativar-muse"].includes(cleanString(body.source, 16))
        ? cleanString(body.source, 16) : "site",
      appVersion: cleanString(body.appVersion, 40),
      createdAt: receivedAt,
      receivedAt,
    };
    const key = `korwe:updatereq:${record.id}`;
    await redis(["SET", key, JSON.stringify(record), "EX", String(TTL)]);
    await redis(["ZADD", INDEX_KEY, String(Date.parse(receivedAt)), key]);
    await redis(["ZREMRANGEBYSCORE", INDEX_KEY, "-inf", String(Date.now() - TTL * 1000)]);
    return json(201, { success: true, request: publicRequest(record) }, origin);
  } catch {
    return json(502, { success: false, error: "Não foi possível falar com a fila de atualização agora.", code: "update_queue_failed" }, origin);
  }
}
