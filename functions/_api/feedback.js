// KorweBot — feedback (Vercel Function, rota /api/feedback)
// POST grava ajuda/bug/feedback/denúncia/avaliação no Upstash Redis
// (UPSTASH_REDIS_REST_URL/TOKEN). GET lista os mais recentes somente
// com ?token=<FEEDBACK_TOKEN>. Sem o Redis configurado, responde 503
// honesto e o cliente guarda na fila local — nunca fingimos envio.
// Nunca coloque token/chave neste arquivo.

import { storeConfigured, storeRecord, listRecords, originAllowed, tokensMatch, adminAttemptBlocked, redis, redisPipeline } from "../_lib.js";

const FEEDBACK_TYPES = new Set(["dificuldade", "bug", "feedback", "denuncia", "avaliacao"]);
const MAX_BODY_BYTES = 32 * 1024;

function corsHeaders(req, origin) {
  const h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (origin && originAllowed(req, origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "GET, POST, PUT, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Vary"] = "Origin";
  }
  return h;
}
function json(req, status, body, origin) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(req, origin) });
}
function cleanString(value, maxLength) {
  return String(value ?? "").trim().slice(0, maxLength);
}
// 1.0.121 (auditoria): se a pessoa colar uma chave de API no
// feedback sem perceber, ela é apagada ANTES de gravar — o texto
// guardado nunca contém chave conhecida. (O código da pessoa do
// comprovante Plus continua, porque é ele que liga a ativação.)
function redactSecrets(value) {
  return String(value ?? "")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[chave removida]")
    .replace(/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, "[chave removida]")
    .replace(/\bgsk_[A-Za-z0-9]{16,}/g, "[chave removida]")
    .replace(/\bxai-[A-Za-z0-9_-]{16,}/g, "[chave removida]")
    .replace(/\b(?:ghp|github_pat)_[A-Za-z0-9_]{16,}/g, "[chave removida]")
    .replace(/\bsk_car_[A-Za-z0-9_-]{16,}/g, "[chave removida]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[token removido]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]{16,}/gi, "Bearer [removido]")
    .replace(/\b(?:api[_-]?key|chave de api|senha|password|token)\s*[:=]\s*\S{8,}/gi, "[segredo removido]");
}
const feedbackRateHits = new Map();
function feedbackRateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const hits = (feedbackRateHits.get(key) || []).filter((t) => now - t < 60000);
  if (hits.length >= 10) { feedbackRateHits.set(key, hits); return true; }
  hits.push(now); feedbackRateHits.set(key, hits);
  if (feedbackRateHits.size > 5000) feedbackRateHits.clear();
  return false;
}
function validIsoDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

// Prova social honesta (1.0.124): elogio só pode ir para a página
// inicial com autorização explícita da pessoa E aprovação do Davi.
// Sem autorização, nada é publicado. O registro público aprovado é
// uma cópia mínima (texto, nome de exibição, estrelas) — nunca
// contato, e-mail ou user-agent.
function cleanDisplayName(value) {
  let name = redactSecrets(cleanString(value, 60))
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>"'`]/g, "")
    .replace(/\S+@\S+/g, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\d[\d\s().-]{7,}\d/g, "")
    .replace(/\s+/g, " ").trim();
  return name.slice(0, 40);
}
function publicTestimonial(record) {
  return {
    id: record.id,
    text: String(record.text || "").slice(0, 600),
    displayName: cleanDisplayName(record.displayName) || "",
    rating: Number.isInteger(record.rating) && record.rating >= 1 && record.rating <= 5
      ? record.rating : null,
    approvedAt: record.approvedAt || record.receivedAt || null,
  };
}
async function readFeedbackRecord(id) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(String(id || ""))) return null;
  const raw = await redis(["GET", `korwe:feedback:${id}`]);
  if (!raw) return null;
  try { return JSON.parse(String(raw)); } catch { return null; }
}

async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (!originAllowed(req, origin)) {
    return json(req, 403, { success: false, error: "Origem não permitida.", code: "forbidden_origin" }, origin);
  }
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req, origin) });
  if (req.method !== "GET" && req.method !== "POST" && req.method !== "PUT") {
    return json(req, 405, { success: false, error: "Método não permitido.", code: "method_not_allowed" }, origin);
  }
  if (!storeConfigured()) {
    return json(req, 503, {
      success: false,
      error: "O recebimento de feedback ainda não foi ativado.",
      code: "feedback_not_configured",
    }, origin);
  }

  if (req.method === "GET") {
    const url = new URL(req.url);
    if (url.searchParams.get("public") === "testimonials") {
      try {
        const approved = await listRecords(["testimonial"], 24);
        const items = approved.map(publicTestimonial).filter((x) => x.text);
        const rated = items.filter((x) => x.rating);
        const average = rated.length
          ? Math.round((rated.reduce((s, x) => s + x.rating, 0) / rated.length) * 10) / 10
          : null;
        return json(req, 200, {
          success: true, testimonials: items,
          ratingAverage: average, ratingCount: rated.length,
        }, origin);
      } catch {
        return json(req, 502, { success: false, error: "Não foi possível carregar os elogios agora.", code: "testimonials_failed" }, origin);
      }
    }
    const provided = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "")
      || url.searchParams.get("token");
    if (!tokensMatch(provided, process.env.FEEDBACK_TOKEN)) {
      if (await adminAttemptBlocked(req))
        return json(req, 429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
      return json(req, 401, { success: false, error: "Token inválido.", code: "unauthorized" }, origin);
    }
    const requestedLimit = Number(url.searchParams.get("limit"));
    const limit = Number.isFinite(requestedLimit) && url.searchParams.get("limit") !== null
      ? Math.min(100, Math.max(1, Math.floor(requestedLimit))) : 50;
    try {
      const feedback = await listRecords(["feedback"], limit);
      return json(req, 200, { success: true, count: feedback.length, feedback }, origin);
    } catch {
      return json(req, 502, { success: false, error: "Não foi possível listar os feedbacks agora.", code: "feedback_list_failed" }, origin);
    }
  }

  // Moderação da prova social (só administração, token no cabeçalho):
  // PUT {action:"approve-publish"|"reject-publish"|"unpublish", id}
  if (req.method === "PUT") {
    const provided = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!tokensMatch(provided, process.env.FEEDBACK_TOKEN)) {
      if (await adminAttemptBlocked(req))
        return json(req, 429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
      return json(req, 401, { success: false, error: "Token inválido.", code: "unauthorized" }, origin);
    }
    let body;
    try {
      const raw = await req.text();
      if (new TextEncoder().encode(raw).byteLength > 4096) throw new Error("big");
      body = JSON.parse(raw);
    } catch {
      return json(req, 400, { success: false, error: "Pedido inválido.", code: "bad_request" }, origin);
    }
    const action = cleanString(body?.action, 32);
    const id = cleanString(body?.id, 64);
    if (!["approve-publish", "reject-publish", "unpublish"].includes(action) || !id)
      return json(req, 400, { success: false, error: "Ação ou id inválido.", code: "bad_request" }, origin);
    try {
      const record = await readFeedbackRecord(id);
      if (!record)
        return json(req, 404, { success: false, error: "Feedback não encontrado.", code: "not_found" }, origin);
      if (action === "approve-publish") {
        if (record.publishConsent !== true)
          return json(req, 403, { success: false, error: "Este elogio não tem autorização de publicação da pessoa.", code: "no_consent" }, origin);
        const testimonial = {
          id: record.id,
          text: String(record.text || "").slice(0, 600),
          displayName: cleanDisplayName(record.displayName),
          rating: Number.isInteger(record.rating) ? record.rating : null,
          approvedAt: new Date().toISOString(),
          receivedAt: record.receivedAt || new Date().toISOString(),
        };
        await storeRecord("testimonial", testimonial, 2 * 365 * 24 * 60 * 60);
        record.publishStatus = "approved";
      } else {
        await redisPipeline([
          ["DEL", `korwe:testimonial:${id}`],
          ["ZREM", "korwe:index:testimonial", `korwe:testimonial:${id}`],
        ]);
        record.publishStatus = action === "unpublish" ? "unpublished" : "rejected";
      }
      await redis(["SET", `korwe:feedback:${id}`, JSON.stringify(record), "KEEPTTL"]);
      return json(req, 200, { success: true, id, publishStatus: record.publishStatus }, origin);
    } catch {
      return json(req, 502, { success: false, error: "Não foi possível moderar agora.", code: "moderation_failed" }, origin);
    }
  }

  if (feedbackRateLimited(req)) {
    return json(req, 429, { success: false, error: "Muitos envios seguidos. Aguarde um minuto.", code: "rate_limited" }, origin);
  }
  const contentLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json(req, 413, { success: false, error: "Feedback muito grande.", code: "payload_too_large" }, origin);
  }
  let body;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return json(req, 413, { success: false, error: "Feedback muito grande.", code: "payload_too_large" }, origin);
    }
    body = JSON.parse(raw);
  } catch {
    return json(req, 400, { success: false, error: "Pedido inválido.", code: "bad_request" }, origin);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(req, 400, { success: false, error: "Pedido inválido.", code: "bad_request" }, origin);
  }
  const type = cleanString(body.type, 32).toLowerCase();
  const text = cleanString(body.text, 8000);
  if (!FEEDBACK_TYPES.has(type) || !text) {
    return json(req, 400, { success: false, error: "Informe um tipo válido e o texto do feedback.", code: "invalid_feedback" }, origin);
  }
  const receivedAt = new Date().toISOString();
  const record = {
    id: crypto.randomUUID(),
    subject: redactSecrets(cleanString(body.subject, 160)),
    type,
    category: cleanString(body.category, 80),
    rating: Number.isInteger(body.rating) && body.rating >= 1 && body.rating <= 5 ? body.rating : null,
    text: redactSecrets(text),
    contact: redactSecrets(cleanString(body.contact, 320)),
    source: cleanString(body.source, 40) || "site",
    createdAt: validIsoDate(cleanString(body.createdAt, 64)) || receivedAt,
    receivedAt,
    app: cleanString(body.app, 40) || "KorweBot",
    appVersion: cleanString(body.appVersion, 40),
    platform: cleanString(body.platform, 40),
    userAgent: cleanString(body.userAgent, 256),
  };
  // Autorização de publicação: só feedback ou avaliação boa (4-5),
  // desmarcada por padrão no cliente; aqui qualquer outro caso vira
  // false. Fica "pending" até o Davi aprovar (moderação).
  const ratingValue = record.rating;
  record.publishConsent = body.publishConsent === true &&
    (type === "feedback" || (type === "avaliacao" && ratingValue >= 4));
  record.displayName = record.publishConsent ? cleanDisplayName(body.displayName) : "";
  record.publishStatus = record.publishConsent ? "pending" : "none";
  try {
    await storeRecord("feedback", record, 365 * 24 * 60 * 60); // 1.0.121: expira em 1 ano, não fica para sempre
  } catch {
    return json(req, 502, { success: false, error: "Não foi possível registrar o feedback agora.", code: "feedback_store_failed" }, origin);
  }
  return json(req, 201, { success: true, id: record.id, receivedAt, publishStatus: record.publishStatus }, origin);
}

export { handler };
