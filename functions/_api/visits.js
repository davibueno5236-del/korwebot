// KorweBot — avisos de visitas/downloads (Vercel Function, /api/visits)
// Visitas à página inicial, downloads do APK e da extensão para PC
// (tipo "extension-download", caminho /downloads/KorweBotExtensao.zip)
// são registrados pelo
// middleware.js no Upstash Redis (prefixos visit/download, horário,
// país e origem — só o domínio de onde veio ou "direto", sem IP nem
// URL completa, somem após 90 dias). GET lista os mais recentes,
// protegido pelo mesmo FEEDBACK_TOKEN do feedback.

import { storeConfigured, storeRecord, listRecords, countRecords, tokensMatch, adminAttemptBlocked } from "../_lib.js";

// 1.0.235: "updatereq" entra só para o sinal público acordar a
// vigia da Muse quando o dono pede atualização pelo site (total e
// horário, sem texto nem dado pessoal no sinal).
const TYPES = ["visit", "download", "extension-download", "historia-visit", "updatereq"];
const visitsCache = new Map();
const HISTORIA_ORIGIN = "https://korwebot-historia.vercel.app";
const historiaRateHits = new Map();
function historiaRateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const hits = (historiaRateHits.get(key) || []).filter((t) => now - t < 60000);
  if (hits.length >= 30) { historiaRateHits.set(key, hits); return true; }
  hits.push(now); historiaRateHits.set(key, hits);
  if (historiaRateHits.size > 5000) historiaRateHits.clear();
  return false;
}
function cleanSource(value) {
  const host = String(value || "").trim().toLowerCase().replace(/^www\./, "").slice(0, 80);
  return host === "direto" || /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ? host : "direto";
}
function cleanCampaign(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40);
}

function json(status, body, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
      ...(origin === HISTORIA_ORIGIN ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}) },
  });
}

async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (origin !== HISTORIA_ORIGIN) return json(403, { success: false, error: "Origem não permitida.", code: "forbidden_origin" });
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin, Vary: "Origin",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (!storeConfigured()) {
    return json(503, { success: false, error: "Registro de visitas ainda não ativado.", code: "visits_not_configured" }, origin);
  }
  // Visita ao site da história: beacon do próprio site, só origem
  // (domínio) e campanha; país vem do cabeçalho da Vercel. Sem IP,
  // sem URL completa, sem dado pessoal. test:true valida sem gravar.
  if (req.method === "POST") {
    if (origin !== HISTORIA_ORIGIN)
      return json(403, { success: false, error: "Origem não permitida.", code: "forbidden_origin" });
    if (historiaRateLimited(req))
      return json(429, { success: false, error: "Muitas visitas seguidas.", code: "rate_limited" }, origin);
    let body;
    try {
      const raw = await req.text();
      if (new TextEncoder().encode(raw).byteLength > 2048) throw new Error("big");
      body = JSON.parse(raw || "{}");
    } catch {
      return json(400, { success: false, error: "Pedido inválido.", code: "bad_request" }, origin);
    }
    if (body?.site !== "historia")
      return json(400, { success: false, error: "Site inválido.", code: "bad_request" }, origin);
    const record = { id: crypto.randomUUID(), type: "historia-visit", site: "historia",
      path: "/", country: String(req.geo?.country || req.headers.get("x-vercel-ip-country") || "").slice(0, 8),
      source: cleanSource(body.source), campaign: cleanCampaign(body.campaign),
      at: new Date().toISOString() };
    if (body.test === true) return json(200, { success: true, test: true, wouldRecord: record }, origin);
    try {
      await storeRecord("historia-visit", record, 90 * 24 * 60 * 60);
      return json(200, { success: true, id: record.id, at: record.at }, origin);
    } catch {
      return json(502, { success: false, error: "Não foi possível registrar a visita agora.", code: "visit_record_failed" }, origin);
    }
  }
  if (req.method !== "GET") {
    return json(405, { success: false, error: "Método não permitido.", code: "method_not_allowed" });
  }
  const url = new URL(req.url);
  // Sinal público mínimo para o aviso rápido: só totais e horário do
  // último evento por tipo, sem id, país, origem nem dado pessoal.
  if (url.searchParams.get("public") === "signal") {
    try {
      const [totals, latest] = await Promise.all([
        countRecords(TYPES),
        Promise.all(TYPES.map((t) => listRecords([t], 1).catch(() => []))),
      ]);
      const signal = {};
      TYPES.forEach((t, i) => {
        signal[t] = { total: totals?.[t] || 0,
          latestAt: latest[i]?.[0]?.receivedAt || latest[i]?.[0]?.at || null };
      });
      return json(200, { success: true, signal, serverNow: Date.now() });
    } catch {
      return json(502, { success: false, error: "Sinal indisponível agora.", code: "signal_failed" });
    }
  }
  const provided = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "")
    || url.searchParams.get("token");
  if (!tokensMatch(provided, process.env.FEEDBACK_TOKEN)) {
    if (await adminAttemptBlocked(req))
      return json(429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" });
    return json(401, { success: false, error: "Token inválido.", code: "unauthorized" });
  }
  const limitParam = url.searchParams.get("limit");
  const requestedLimit = limitParam === null ? NaN : Number(limitParam);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(100, Math.max(1, Math.floor(requestedLimit))) : 50;
  // Cache curto na função: o monitoramento confere a cada 15s e o
  // Redis compartilhado com a família recusa rajadas (HTTP 400
  // intermitente em 2026-12-19). Resposta guardada por 20s e, se o
  // Redis falhar, a última boa é servida em vez de 502.
  const cacheKey = `limit:${limit}`;
  const cached = visitsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 20000)
    return json(200, cached.body);
  try {
    const types = TYPES;
    let visits, totals, lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        visits = await listRecords(types, limit);
        // 1.0.119: totais reais por tipo (ZCARD), além dos recentes.
        totals = await countRecords(types).catch(() => null);
        lastError = null;
        break;
      } catch (e) {
        lastError = e;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    if (lastError) throw lastError;
    // 1.0.125: nome amigável da origem ("vinda do GitHub/Reddit/
    // Google/direto") para o aviso ao Davi; registros antigos, sem
    // origem guardada, vêm com sourceLabel null.
    const LABELS = {
      "github.com": "GitHub", "reddit.com": "Reddit", "old.reddit.com": "Reddit",
      "google.com": "Google", "google.com.br": "Google", "bing.com": "Bing",
      "duckduckgo.com": "DuckDuckGo", "youtube.com": "YouTube", "youtu.be": "YouTube",
      "tiktok.com": "TikTok", "instagram.com": "Instagram", "facebook.com": "Facebook",
      "x.com": "X (Twitter)", "twitter.com": "X (Twitter)", "t.co": "X (Twitter)",
      "producthunt.com": "Product Hunt", "alternativeto.net": "AlternativeTo",
      "futuretools.io": "Futuretools", "saashub.com": "SaaSHub",
      "tinylaunch.com": "TinyLaunch", "fazier.com": "Fazier",
      "whatsapp.com": "WhatsApp", "web.whatsapp.com": "WhatsApp",
      "telegram.org": "Telegram", "t.me": "Telegram",
      "korwebot-historia.vercel.app": "site da história",
    };
    const enriched = visits.map((v) => ({
      ...v,
      sourceLabel: !v.source ? null
        : v.source === "direto" ? "direto"
        : LABELS[v.source] || v.source,
    }));
    const body = { success: true, count: enriched.length, visits: enriched, totals };
    if (enriched.length) visitsCache.set(cacheKey, { at: Date.now(), body });
    return json(200, body);
  } catch (e) {
    const stale = visitsCache.get(cacheKey);
    if (stale) return json(200, stale.body);
    // Diagnóstico sem segredo: só a classe do erro do Redis
    // (ex.: "redis 429"), nunca token, URL nem dado pessoal.
    const detail = String(e?.message || e || "").replace(/https?:\/\/\S+/g, "").slice(0, 120);
    return json(502, { success: false, error: "Não foi possível listar visitas/downloads agora.", code: "visits_list_failed", detail });
  }
}

export { handler };
