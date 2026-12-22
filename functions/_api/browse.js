// KorweBot — agente de navegador (Vercel Function, rota /api/browse)
// POST { url } lê UMA página pública http/https e devolve título,
// descrição, texto extraído e links. Sem cookies, sem credenciais,
// sem login: conteúdo que exige conta não aparece aqui (a pessoa
// abre o site em nova aba e faz login ela mesma; a senha nunca passa
// pelo KorweBot). Proteções SSRF em _browse.js, compartilhadas com o
// acesso à internet do chat (/api/chat).

import { originAllowed } from "../_lib.js";
import { BrowseError, fetchPublicPage } from "../_browse.js";

const MAX_BODY_BYTES = 4096;
// Limite simples por IP (memória da instância; best-effort) para o
// endpoint não virar proxy aberto de leitura em massa.
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 1000;
const rateHits = new Map();

function corsHeaders(req, origin) {
  const h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (origin && originAllowed(req, origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Vary"] = "Origin";
  }
  return h;
}
function json(req, status, body, origin) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(req, origin) });
}

function rateLimited(req) {
  const forwarded = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const key = forwarded || "sem-ip";
  const now = Date.now();
  const hits = (rateHits.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_LIMIT) { rateHits.set(key, hits); return true; }
  hits.push(now);
  rateHits.set(key, hits);
  if (rateHits.size > 5000) rateHits.clear();
  return false;
}

export async function handler(req) {
  const origin = req.headers.get("origin") || "";
  // Diferente do /api/chat (app Android sem Origin), aqui a origem é
  // obrigatória: só o próprio site/app web pode pedir leitura.
  if (!origin || !originAllowed(req, origin))
    return json(req, 403, { error: "Origem não permitida.", code: "forbidden_origin" }, origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req, origin) });
  if (req.method !== "POST")
    return json(req, 405, { error: "Método não permitido.", code: "method_not_allowed" }, origin);
  if (rateLimited(req))
    return json(req, 429, { error: "Muitas leituras seguidas. Aguarde um minuto e tente de novo.", code: "rate_limited" }, origin);

  const rawBody = await req.text().catch(() => "");
  if (rawBody.length > MAX_BODY_BYTES)
    return json(req, 413, { error: "Pedido grande demais.", code: "body_too_large" }, origin);
  let body;
  try { body = JSON.parse(rawBody || "{}"); }
  catch { return json(req, 400, { error: "Pedido inválido.", code: "bad_request" }, origin); }
  const url = String(body?.url || "").trim();
  if (!url)
    return json(req, 400, { error: "Informe o endereço (URL) da página pública.", code: "bad_url" }, origin);

  try {
    const page = await fetchPublicPage(url, { timeoutMs: 9000, maxTextChars: 12000, maxLinks: 60 });
    return json(req, 200, { ok: true, ...page }, origin);
  } catch (e) {
    if (e instanceof BrowseError)
      return json(req, e.status, { error: e.message, code: e.code }, origin);
    return json(req, 502, { error: "Não foi possível ler essa página agora. Tente de novo em instantes.", code: "fetch_error" }, origin);
  }
}

