// KorweBot — divulgação/indicação (1.0.162).
// Cada pessoa divulga com link próprio (?ref=<código da pessoa>).
// Cadastro novo verificado (token Firebase) pelo link = 1 ponto
// para quem divulgou; 5 pontos = 30 dias de Plus grátis, somando
// ao vencimento atual; mais 5 = outro mês. Anti-fraude no servidor:
// mesmo uid/e-mail/código não conta duas vezes, autoindicação não
// conta, dono e plano ilimitado não participam, limite por IP.
// Só hashes dos códigos são guardados; eventos guardam código
// mascarado para o aviso ao dono. Cliente nunca decide pontos/Plus.
import { storeConfigured, storeRecord, listRecords, originAllowed, tokensMatch, adminAttemptBlocked, redis, redisPipeline } from "../_lib.js";

const OWNER_EMAIL = "davibueno5236@gmail.com";
const GOAL = 5;
const PLUS_MS = 30 * 24 * 60 * 60 * 1000;
const rateHits = new Map();
function rateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const hits = (rateHits.get(key) || []).filter((t) => now - t < 60000);
  if (hits.length >= 30) { rateHits.set(key, hits); return true; }
  hits.push(now); rateHits.set(key, hits);
  if (rateHits.size > 5000) rateHits.clear();
  return false;
}
function json(status, body, origin) {
  return new Response(JSON.stringify(body), { status, headers: {
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
    ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}) } });
}
async function sha256(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function normalizeCode(v) { return String(v || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function maskCode(code) {
  const c = normalizeCode(code).toUpperCase();
  return c.length > 6 ? c.slice(0, 4) + "…" + c.slice(-2) : "…";
}
async function verifiedCloudIdentity(idToken) {
  const apiKey = process.env.FIREBASE_API_KEY;
  const token = String(idToken || "").trim();
  if (!apiKey || !token || token.length > 8192) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user?.localId) return null;
    return { uid: String(user.localId), email: String(user.email || "").trim().toLowerCase(),
      createdAt: Number(user.createdAt) || 0 };
  } catch { return null; }
}
async function pointsOf(hash) {
  const raw = await redis(["GET", `korwe:ref:points:${hash}`]);
  try { const o = JSON.parse(String(raw || "null")); if (o) return o; } catch {}
  return { points: 0, months: 0, masked: "" };
}
function statusPayload(o) {
  const points = Number(o.points) || 0, months = Number(o.months) || 0;
  return { points, months, goal: GOAL, cyclePoints: points % GOAL,
    missing: GOAL - (points % GOAL) };
}
async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (!originAllowed(req, origin)) return json(403, { success: false, error: "Origem não permitida." }, "");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization" } });
  if (req.method !== "POST") return json(405, { success: false, error: "Método não permitido." }, origin);
  if (rateLimited(req)) return json(429, { success: false, error: "Muitos pedidos seguidos. Aguarde um minuto." }, origin);
  if (!storeConfigured()) return json(503, { success: false, error: "Divulgação ainda não ativada." }, origin);
  let body = {};
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 16 * 1024)
      return json(413, { success: false, error: "Pedido grande demais." }, origin);
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  } catch { body = {}; }
  const action = String(body.action || "status");
  const now = Date.now();
  try {
    if (action === "status") {
      const code = normalizeCode(body.personCode);
      if (code.length < 8 || code.length > 128)
        return json(400, { success: false, error: "Código inválido." }, origin);
      const o = await pointsOf(await sha256(code));
      return json(200, { success: true, ...statusPayload(o) }, origin);
    }
    if (action === "admin-list" || action === "admin-revoke") {
      const cloud = await verifiedCloudIdentity(body.idToken);
      const byToken = tokensMatch(body.token, process.env.FEEDBACK_TOKEN);
      if (!byToken && cloud?.email !== OWNER_EMAIL) {
        if (await adminAttemptBlocked(req))
          return json(429, { success: false, error: "Muitas tentativas." }, origin);
        return json(403, { success: false, error: "Só o dono vê o controle de divulgação." }, origin);
      }
      if (action === "admin-list") {
        const events = await listRecords(["divulgacao"], 100);
        return json(200, { success: true, events: events.map((e) => ({
          id: e.id, at: e.receivedAt, divulgador: e.divulgadorMasked,
          novo: e.novoMasked, origem: e.origem, pontos: e.pontos,
          ganhouPlus: Boolean(e.ganhouPlus), revogado: Boolean(e.revogado) })) }, origin);
      }
      // Revogar: marca evento e retira 30 dias do plano do divulgador
      // (nunca abaixo de agora, nunca mexe em ilimitado).
      const eventId = String(body.eventId || "");
      if (!/^[A-Za-z0-9-]{8,64}$/.test(eventId))
        return json(400, { success: false, error: "Evento inválido." }, origin);
      const rawEv = await redis(["GET", `korwe:divulgacao:${eventId}`]);
      if (!rawEv) return json(404, { success: false, error: "Evento não encontrado." }, origin);
      const ev = JSON.parse(String(rawEv));
      if (ev.revogado) return json(200, { success: true, alreadyRevoked: true }, origin);
      ev.revogado = true;
      await redis(["SET", `korwe:divulgacao:${eventId}`, JSON.stringify(ev),
        "EX", String(365 * 24 * 60 * 60)]);
      if (ev.ganhouPlus && ev.divulgadorHash) {
        const planKey = `korwe:plan:${ev.divulgadorHash}`;
        try {
          const plan = JSON.parse(String(await redis(["GET", planKey]) || "null"));
          if (plan && plan.unlimited !== true && Number(plan.until) > now) {
            const until = Math.max(now, Number(plan.until) - PLUS_MS);
            await redis(["SET", planKey, JSON.stringify({ plan: plan.plan || "Plus", until })]);
          }
        } catch {}
        const o = await pointsOf(ev.divulgadorHash);
        o.months = Math.max(0, (Number(o.months) || 0) - 1);
        await redis(["SET", `korwe:ref:points:${ev.divulgadorHash}`, JSON.stringify(o)]);
      }
      return json(200, { success: true, revoked: true }, origin);
    }
    if (action !== "register")
      return json(400, { success: false, error: "Ação desconhecida." }, origin);
    // Registro de cadastro novo pelo link de divulgação.
    const refCode = normalizeCode(body.refCode);
    const newCode = normalizeCode(body.personCode);
    const origem = String(body.origem || "direto").replace(/[^\w .:/-]/g, "").slice(0, 60) || "direto";
    if (refCode.length < 8 || refCode.length > 128 || newCode.length < 8 || newCode.length > 128)
      return json(400, { success: false, error: "Código inválido." }, origin);
    if (refCode === newCode)
      return json(200, { success: true, counted: false, reason: "autoindicação não conta" }, origin);
    const cloud = await verifiedCloudIdentity(body.idToken);
    if (!cloud)
      return json(200, { success: true, counted: false, reason: "cadastro não verificado" }, origin);
    const emailLocal = cloud.email.split("@")[0];
    if (cloud.email === OWNER_EMAIL || ["daviesquitini", "julianaesquitini"].includes(emailLocal))
      return json(200, { success: true, counted: false, reason: "conta da casa não conta" }, origin);
    // Cadastro precisa ser novo (conta criada há no máximo 7 dias),
    // para login antigo com link não gerar ponto.
    if (cloud.createdAt && now - cloud.createdAt > 7 * 24 * 60 * 60 * 1000)
      return json(200, { success: true, counted: false, reason: "conta não é nova" }, origin);
    const refHash = await sha256(refCode);
    // Dono (marca no aparelho) e plano ilimitado não participam.
    const [ownerMark, refPlanRaw] = await redisPipeline([
      ["GET", `korwe:owner:dev:${refHash}`], ["GET", `korwe:plan:${refHash}`]]);
    let refPlan = null;
    try { refPlan = JSON.parse(String(refPlanRaw || "null")); } catch {}
    if (ownerMark || refPlan?.unlimited === true)
      return json(200, { success: true, counted: false, reason: "divulgador não participa" }, origin);
    const seenKeys = [
      `korwe:ref:seen:uid:${await sha256(cloud.uid)}`,
      `korwe:ref:seen:email:${await sha256(cloud.email)}`,
      `korwe:ref:seen:code:${await sha256(newCode)}`,
    ];
    const existing = await redisPipeline(seenKeys.map((k) => ["GET", k]));
    if (existing.some(Boolean))
      return json(200, { success: true, counted: false, reason: "já contado" }, origin);
    const claimed = await redisPipeline(seenKeys.map((k) => ["SET", k, refHash, "NX"]));
    if (!claimed.every(Boolean)) {
      await redisPipeline(seenKeys.filter((k, i) => claimed[i]).map((k) => ["DEL", k]));
      return json(200, { success: true, counted: false, reason: "já contado" }, origin);
    }
    const o = await pointsOf(refHash);
    o.points = (Number(o.points) || 0) + 1;
    o.masked = maskCode(refCode);
    const cycle = Math.floor(o.points / GOAL);
    const ganhouPlus = o.points % GOAL === 0;
    let planUntil = null;
    if (ganhouPlus) {
      const grantKey = `korwe:ref:grant:${refHash}:${cycle}`;
      const first = await redis(["SET", grantKey, String(now), "NX"]);
      if (first) {
        o.months = (Number(o.months) || 0) + 1;
        const base = refPlan && Number(refPlan.until) > now ? Number(refPlan.until) : now;
        planUntil = base + PLUS_MS;
        await redis(["SET", `korwe:plan:${refHash}`,
          JSON.stringify({ plan: refPlan?.plan || "Plus", until: planUntil })]);
      }
    }
    await redis(["SET", `korwe:ref:points:${refHash}`, JSON.stringify(o)]);
    const record = { id: crypto.randomUUID(), type: "divulgacao",
      divulgadorHash: refHash, divulgadorMasked: maskCode(refCode),
      novoMasked: maskCode(newCode), origem, pontos: o.points,
      ganhouPlus, planUntil, receivedAt: new Date(now).toISOString() };
    await storeRecord("divulgacao", record, 365 * 24 * 60 * 60);
    return json(200, { success: true, counted: true, ...statusPayload(o), ganhouPlus }, origin);
  } catch {
    return json(502, { success: false, error: "Não foi possível registrar a divulgação agora." }, origin);
  }
}
export { handler };
