// KorweBot 1.0.175 — ferramentas exclusivas da conta verificada da
// Juliana (pedido do Davi 2026-12-15): atendente da loja, catálogo,
// lembrete de clientes. Acesso SÓ com token Firebase
// verificado cujo e-mail é o dela — e-mail digitado nunca libera.
// A pergunta pública da loja (widget no site dela) usa um código
// público da loja e responde SÓ com os dados cadastrados; o que não
// está cadastrado, negociação e pedido escalam para o WhatsApp dela.
import { storeConfigured, redis, originAllowed } from "../_lib.js";

const JULIANA_EMAIL = "julianaesquitini@gmail.com";
const DATA_KEY = "korwe:juliana:data";
const hits = new Map();
function rateLimited(req, max) {
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((x) => now - x < 60000);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr);
  if (hits.size > 5000) hits.clear();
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
async function verifiedIdentity(idToken) {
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
    return { uid: String(user.localId), email: String(user.email || "").trim().toLowerCase() };
  } catch { return null; }
}
function emptyData() {
  return { store: { name: "", whatsapp: "", payment: "", delivery: "", hours: "", pieces: [] },
    clients: [],
    shopTokenHash: "", shopToken: "" };
}
async function loadData() {
  const raw = await redis(["GET", DATA_KEY]);
  if (!raw) return emptyData();
  try { const d = JSON.parse(String(raw)); return { ...emptyData(), ...d,
    store: { ...emptyData().store, ...(d.store || {}) } }; }
  catch { return emptyData(); }
}
const s = (v, n) => String(v || "").trim().slice(0, n);
function sanitize(input, prev) {
  const d = emptyData();
  const st = input?.store || {};
  d.store = { name: s(st.name, 80), whatsapp: s(st.whatsapp, 30).replace(/[^\d+]/g, ""),
    payment: s(st.payment, 300), delivery: s(st.delivery, 300), hours: s(st.hours, 200),
    pieces: (Array.isArray(st.pieces) ? st.pieces : []).slice(0, 100).map((p) => ({
      name: s(p?.name, 80), price: s(p?.price, 40), material: s(p?.material, 120),
      size: s(p?.size, 80), desc: s(p?.desc, 400) })).filter((p) => p.name) };
  d.clients = (Array.isArray(input?.clients) ? input.clients : []).slice(0, 300).map((c) => ({
    id: s(c?.id, 40) || Math.random().toString(36).slice(2), name: s(c?.name, 80),
    phone: s(c?.phone, 30).replace(/[^\d+]/g, ""), piece: s(c?.piece, 120),
    date: s(c?.date, 10), remindAt: s(c?.remindAt, 10),
    status: ["aguardando", "respondeu", "fechou", "desistiu"].includes(c?.status) ? c.status : "aguardando",
    note: s(c?.note, 300) })).filter((c) => c.name);
  d.shopTokenHash = prev.shopTokenHash || ""; d.shopToken = prev.shopToken || "";
  return d;
}
function publicData(d) {
  return { store: d.store, clients: d.clients, shopToken: d.shopToken || "" };
}
function norm(t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
// Atendente da loja: determinístico, só dados cadastrados.
export function answerShop(store, question) {
  const q = norm(question);
  const wa = String(store.whatsapp || "").replace(/\D/g, "");
  const escalate = (why) => ({ answer: why + (wa
      ? " Toque no botão para falar com a loja no WhatsApp, que ela confirma para você."
      : " Fale com a loja para confirmar."),
    escalate: true, whatsapp: wa ? `https://wa.me/${wa}?text=${encodeURIComponent("Olá! Vim pelo site e tenho uma pergunta: " + s(question, 200))}` : "" });
  if (!q.trim()) return escalate("Não entendi a pergunta.");
  if (/(desconto|negoci|parcela.*sem juros|quero comprar|fazer pedido|encomendar|reserva|pix.*agora|fecha|promocao)/.test(q))
    return escalate("Isso quem confirma é a própria loja, para não te passar informação errada.");
  const pieces = Array.isArray(store.pieces) ? store.pieces : [];
  const found = pieces.find((p) => {
    const name = norm(p.name);
    return name && (q.includes(name) || name.split(/\s+/).filter((w) => w.length > 3).some((w) => q.includes(w)));
  });
  if (/(pagamento|pagar|pix|cartao|parcela)/.test(q))
    return store.payment ? { answer: "Pagamento: " + store.payment, escalate: false }
      : escalate("A forma de pagamento ainda não está cadastrada aqui.");
  if (/(entrega|envio|frete|prazo|correio|retirar)/.test(q))
    return store.delivery ? { answer: "Entrega: " + store.delivery, escalate: false }
      : escalate("A entrega ainda não está cadastrada aqui.");
  if (/(horario|abre|fecha|funciona)/.test(q))
    return store.hours ? { answer: "Horário: " + store.hours, escalate: false }
      : escalate("O horário ainda não está cadastrado aqui.");
  if (found) {
    const parts = [found.name + "."];
    if (/(preco|valor|custa|quanto)/.test(q) || !/(material|tamanho|medida)/.test(q))
      parts.push(found.price ? "Preço: " + found.price + "." : "O preço desta peça quem confirma é a loja.");
    if (found.material) parts.push("Material: " + found.material + ".");
    if (found.size) parts.push("Tamanho: " + found.size + ".");
    if (found.desc) parts.push(found.desc);
    if (!found.price && /(preco|valor|custa|quanto)/.test(q))
      return escalate(parts.join(" "));
    return { answer: parts.join(" "), escalate: false };
  }
  if (/(catalogo|pecas|quais joias|o que voces tem|o que tem na loja)/.test(q)) {
    if (pieces.length)
      return { answer: "Peças cadastradas: " + pieces.map((p) => p.name + (p.price ? " (" + p.price + ")" : "")).join("; ") +
        ". Pergunte pelo nome da peça que eu detalho.", escalate: false };
    return escalate("O catálogo ainda não foi cadastrado aqui.");
  }
  return escalate("Não tenho essa informação cadastrada, e não vou inventar.");
}
async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin || "*", Vary: "Origin",
      "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (req.method !== "POST") return json(405, { success: false, error: "Método não permitido." }, origin);
  let body = {};
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 256 * 1024)
      return json(413, { success: false, error: "Pedido grande demais." }, origin);
    body = JSON.parse(raw || "{}");
  } catch { body = {}; }
  const action = s(body?.action, 40);
  if (!storeConfigured())
    return json(503, { success: false, error: "Servidor ainda não configurado." }, origin);
  try {
    // Pergunta pública do widget da loja (outro site): só responde
    // com dados cadastrados, com limite de pedidos.
    if (action === "shop-ask") {
      if (rateLimited(req, 30))
        return json(429, { success: false, error: "Muitas perguntas seguidas. Aguarde um minuto." }, origin || "*");
      const d = await loadData();
      const token = s(body?.shopToken, 80);
      if (!d.shopTokenHash || !token || (await sha256(token)) !== d.shopTokenHash)
        return json(403, { success: false, error: "Atendente da loja não ativado." }, origin || "*");
      return json(200, { success: true, ...answerShop(d.store, s(body?.question, 500)) }, origin || "*");
    }
    if (!originAllowed(req, origin))
      return json(403, { success: false, error: "Origem não permitida." }, "");
    if (rateLimited(req, 60))
      return json(429, { success: false, error: "Muitos pedidos seguidos. Aguarde um minuto." }, origin);
    const identity = await verifiedIdentity(body?.idToken);
    const isJuliana = Boolean(identity && identity.email === JULIANA_EMAIL);
    if (action === "access")
      return json(200, { success: true, julianaTools: isJuliana }, origin);
    if (!isJuliana)
      return json(403, { success: false, julianaTools: false,
        error: "Esta área é só da conta verificada da Juliana. Entre com a conta dela para usar." }, origin);
    const prev = await loadData();
    if (action === "get")
      return json(200, { success: true, julianaTools: true, data: publicData(prev) }, origin);
    if (action === "save") {
      const d = sanitize(body?.data, prev);
      if (!d.shopToken) {
        d.shopToken = [...crypto.getRandomValues(new Uint8Array(18))]
          .map((b) => b.toString(16).padStart(2, "0")).join("");
        d.shopTokenHash = await sha256(d.shopToken);
      }
      await redis(["SET", DATA_KEY, JSON.stringify(d)]);
      return json(200, { success: true, data: publicData(d) }, origin);
    }
    return json(400, { success: false, error: "Ação não reconhecida." }, origin);
  } catch {
    return json(502, { success: false, error: "Não consegui falar com o servidor agora. Tente de novo." }, origin);
  }
}
export { handler };
