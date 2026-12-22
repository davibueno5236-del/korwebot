// KorweBot 1.0.175 — ferramentas exclusivas da conta verificada da
// Juliana (pedido do Davi 2026-12-15): atendente da loja, catálogo,
// lembrete de clientes e lâmpadas. Acesso SÓ com token Firebase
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
    clients: [], lamps: { region: "us", clientId: "", secretEnc: "", salaId: "", cozinhaId: "" },
    shopTokenHash: "", shopToken: "" };
}
async function loadData() {
  const raw = await redis(["GET", DATA_KEY]);
  if (!raw) return emptyData();
  try { const d = JSON.parse(String(raw)); return { ...emptyData(), ...d,
    store: { ...emptyData().store, ...(d.store || {}) },
    lamps: { ...emptyData().lamps, ...(d.lamps || {}) } }; }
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
  const lm = input?.lamps || {};
  d.lamps = { region: ["us", "eu", "cn", "in"].includes(lm.region) ? lm.region : "us",
    clientId: s(lm.clientId, 80), secretEnc: prev.lamps.secretEnc || "",
    salaId: s(lm.salaId, 80), cozinhaId: s(lm.cozinhaId, 80) };
  d.shopTokenHash = prev.shopTokenHash || ""; d.shopToken = prev.shopToken || "";
  return d;
}
function publicData(d) {
  const { secretEnc, shopTokenHash, ...lamps } = d.lamps;
  return { store: d.store, clients: d.clients,
    lamps: { ...lamps, secretSaved: Boolean(secretEnc) }, shopToken: d.shopToken || "" };
}
// Segredo Tuya cifrado com chave derivada do token de administração
// do servidor (nunca volta para o navegador depois de salvo).
async function encKey() {
  const base = String(process.env.FEEDBACK_TOKEN || "");
  if (!base) return null;
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("juliana-lamps:" + base));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function encryptSecret(text) {
  const key = await encKey(); if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  return b64(iv) + "." + b64(ct);
}
async function decryptSecret(enc) {
  const key = await encKey(); if (!key || !enc) return "";
  try {
    const [ivB, ctB] = String(enc).split(".");
    const un = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(ivB) }, key, un(ctB));
    return new TextDecoder().decode(pt);
  } catch { return ""; }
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
// Tuya OpenAPI (Smart Life): assinatura HMAC-SHA256 oficial.
const TUYA_HOSTS = { us: "https://openapi.tuyaus.com", eu: "https://openapi.tuyaeu.com",
  cn: "https://openapi.tuyacn.com", in: "https://openapi.tuyain.com" };
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
async function tuyaCall(lamps, secret, method, path, body, accessToken) {
  const host = TUYA_HOSTS[lamps.region] || TUYA_HOSTS.us;
  const t = String(Date.now());
  const bodyStr = body ? JSON.stringify(body) : "";
  const contentHash = await sha256(bodyStr);
  const stringToSign = [method, contentHash, "", path].join("\n");
  const signStr = lamps.clientId + (accessToken || "") + t + stringToSign;
  const sign = await hmacHex(secret, signStr);
  const res = await fetch(host + path, { method,
    headers: { client_id: lamps.clientId, sign, t, sign_method: "HMAC-SHA256",
      ...(accessToken ? { access_token: accessToken } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? bodyStr : undefined, signal: AbortSignal.timeout(10000) });
  return res.json().catch(() => null);
}
async function lampCommand(d, cmd) {
  const lamps = d.lamps;
  const deviceId = cmd.room === "cozinha" ? lamps.cozinhaId : lamps.salaId;
  if (!lamps.clientId || !lamps.secretEnc || !deviceId)
    return { configured: false, error: "Lâmpadas ainda não configuradas: falta cadastrar a conta Tuya/Smart Life e o aparelho da " +
      (cmd.room === "cozinha" ? "cozinha" : "sala") + " nesta página. Nenhum comando foi enviado." };
  const secret = await decryptSecret(lamps.secretEnc);
  if (!secret) return { configured: true, error: "Não consegui ler o segredo salvo. Cadastre de novo nesta página." };
  const tok = await tuyaCall(lamps, secret, "GET", "/v1.0/token?grant_type=1", null, "");
  const accessToken = tok?.result?.access_token;
  if (!tok?.success || !accessToken)
    return { configured: true, error: "A Tuya recusou a entrada: " + s(tok?.msg || "sem resposta", 160) + ". Confira Client ID, segredo e região." };
  const commands = [];
  if (cmd.action === "on" || cmd.action === "off")
    commands.push({ code: "switch_led", value: cmd.action === "on" });
  if (cmd.action === "brightness")
    commands.push({ code: "switch_led", value: true },
      { code: "bright_value_v2", value: Math.round(Math.min(100, Math.max(1, cmd.value || 50)) * 10) });
  if (cmd.action === "color") {
    const colors = { vermelho: 0, verde: 120, azul: 240, amarelo: 60, rosa: 330, roxo: 270, laranja: 30, branco: null };
    const h = colors[cmd.color];
    commands.push({ code: "switch_led", value: true });
    if (h === null || h === undefined) commands.push({ code: "work_mode", value: "white" });
    else commands.push({ code: "work_mode", value: "colour" },
      { code: "colour_data_v2", value: { h, s: 1000, v: 1000 } });
  }
  if (!commands.length) return { configured: true, error: "Comando não reconhecido. Diga acender, apagar, uma cor ou o brilho." };
  const res = await tuyaCall(lamps, secret, "POST", `/v1.0/devices/${encodeURIComponent(deviceId)}/commands`,
    { commands }, accessToken);
  if (!res?.success)
    return { configured: true, error: "A lâmpada não confirmou: " + s(res?.msg || "sem resposta da Tuya", 160) +
      ". Confira se ela está ligada no interruptor e no Wi-Fi 2.4 GHz." };
  return { configured: true, ok: true };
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
      const secret = s(body?.data?.lamps?.secret, 120);
      if (secret) {
        const enc = await encryptSecret(secret);
        if (!enc) return json(503, { success: false, error: "Servidor sem chave para guardar o segredo com segurança." }, origin);
        d.lamps.secretEnc = enc;
      }
      if (!d.shopToken) {
        d.shopToken = [...crypto.getRandomValues(new Uint8Array(18))]
          .map((b) => b.toString(16).padStart(2, "0")).join("");
        d.shopTokenHash = await sha256(d.shopToken);
      }
      await redis(["SET", DATA_KEY, JSON.stringify(d)]);
      return json(200, { success: true, data: publicData(d) }, origin);
    }
    if (action === "lamp") {
      const cmd = { room: body?.room === "cozinha" ? "cozinha" : "sala",
        action: s(body?.command, 20), color: norm(body?.color), value: Number(body?.value) };
      const r = await lampCommand(prev, cmd);
      return json(200, { success: Boolean(r.ok), ...r }, origin);
    }
    return json(400, { success: false, error: "Ação não reconhecida." }, origin);
  } catch {
    return json(502, { success: false, error: "Não consegui falar com o servidor agora. Tente de novo." }, origin);
  }
}
export { handler };
