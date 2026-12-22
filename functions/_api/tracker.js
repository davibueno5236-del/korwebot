// KorweBot — rastreador do meu celular (rota /api/tracker)
// Guarda SOMENTE a última localização (lat/lon/precisão/horário),
// associada ao HASH SHA-256 do código de pareamento, com expiração
// de 24h sem atualização. O código nunca é guardado nem logado;
// sem o código ninguém lê a localização. Ações via POST {action,code}:
// update (celular), get (PC/web), delete (apagar do servidor).
import { redis, storeConfigured, originAllowed } from "../_lib.js";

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
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const hits = (rateHits.get(key) || []).filter((t) => now - t < 60000);
  if (hits.length >= 60) { rateHits.set(key, hits); return true; }
  hits.push(now); rateHits.set(key, hits);
  if (rateHits.size > 5000) rateHits.clear();
  return false;
}
async function codeKey(code) {
  const norm = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (norm.length < 8 || norm.length > 32) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("korwe-tracker:" + norm));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return "korwe:tracker:" + hex;
}

export async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (origin && !originAllowed(req, origin))
    return json(req, 403, { ok: false, error: "Origem não permitida." }, origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req, origin) });
  if (req.method !== "POST")
    return json(req, 405, { ok: false, error: "Método não permitido." }, origin);
  if (!storeConfigured())
    return json(req, 503, { ok: false, error: "Rastreador ainda não ativado no servidor." }, origin);
  if (rateLimited(req))
    return json(req, 429, { ok: false, error: "Muitos pedidos seguidos. Aguarde um minuto." }, origin);
  let body;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 4096)
      return json(req, 413, { ok: false, error: "Pedido grande demais." }, origin);
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("bad");
  } catch { return json(req, 400, { ok: false, error: "Pedido inválido." }, origin); }
  const key = await codeKey(body?.code);
  if (!key) return json(req, 400, { ok: false, error: "Código de pareamento inválido." }, origin);
  try {
    if (body.action === "update") {
      const lat = Number(body.lat), lon = Number(body.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
        return json(req, 400, { ok: false, error: "Localização inválida." }, origin);
      const record = {
        lat, lon,
        accuracy: Number.isFinite(Number(body.accuracy)) && Number(body.accuracy) >= 0 && Number(body.accuracy) <= 100000 ? Math.round(Number(body.accuracy)) : null,
        at: new Date().toISOString(),
      };
      await redis(["SET", key, JSON.stringify(record), "EX", "86400"]);
      return json(req, 200, { ok: true, at: record.at }, origin);
    }
    if (body.action === "get") {
      const raw = await redis(["GET", key]);
      if (!raw) return json(req, 200, { ok: true, found: false }, origin);
      const record = JSON.parse(raw);
      return json(req, 200, { ok: true, found: true, location: record }, origin);
    }
    if (body.action === "delete") {
      await redis(["DEL", key]);
      return json(req, 200, { ok: true, deleted: true }, origin);
    }
    return json(req, 400, { ok: false, error: "Ação desconhecida." }, origin);
  } catch {
    return json(req, 502, { ok: false, error: "Não foi possível acessar o rastreador agora." }, origin);
  }
}
