// KorweBot — teste grátis de 48 horas do Modo Tecnologia (1.0.119).
// A contagem começa quando a pessoa confirma/ativa pela primeira vez
// (depois do aviso) e corre no relógio: sair do modo, fechar a aba
// ou desligar o aparelho não pausa nem reinicia. O início fica no
// Upstash Redis ligado à conta (e-mail com hash) E ao código do
// aparelho (com hash), para não reiniciar saindo da conta, criando
// convidado novo ou limpando o navegador no mesmo aparelho/conta.
// Web e Android da mesma conta compartilham o mesmo teste.
// Quem tem Plus/Mega Plus ativo (código do aparelho nas listas de
// ambiente, mesmo critério do /api/chat) entra sem teste/bloqueio.
// Conta na nuvem (Firebase): se vier idToken e FIREBASE_API_KEY
// estiver configurada, o servidor verifica o token no Identity
// Toolkit (accounts:lookup) e o uid verificado entra como
// identidade adicional — trial/plano/dono ligados também ao uid,
// além do e-mail (hash) e do código da pessoa. Sem env/token,
// comportamento idêntico ao de antes. Dono pelo uid só vale com
// token verificado daquela conta (nunca por e-mail digitado).
// Dono ilimitado (Davi): NÃO basta digitar o e-mail dele num cadastro
// local. Vale o código de dono único (guardado no servidor só como
// hash), digitado uma vez em Configurações > Modo tecnologia >
// Acesso do dono: marca conta+aparelho como dono no servidor.
// Chat normal continua grátis.

import { storeConfigured, redis, redisPipeline, originAllowed, tokensMatch, adminAttemptBlocked, listRecords } from "../_lib.js";
import { OWNER_MAP_DATA_URL } from "../_owner-map.js";
import { importedStyledText, importedVoice, validateMp3Base64, validateAudioBase64, generateWithCooldown } from "../_voiceimport.js";
import { PhraseBank, phraseBankList, normalizePhrase } from "../_phrasebank.js";

const TRIAL_MS = 48 * 60 * 60 * 1000;
const OWNER_VISUAL_EMAIL = "davibueno5236@gmail.com";
const JULIANA_EMAIL = "julianaesquitini@gmail.com";
function ownerVisualPart(authorized) {
  return authorized ? { evVisual: true, ownerMapDataUrl: OWNER_MAP_DATA_URL, ownerWakeName: "Jairon", ownerWakeNameVersion: 2, ownerMapRef: "Rua Antônio Meleiro, São Roque, SP" } : { evVisual: false };
}
const trialRateHits = new Map();
function trialRateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const hits = (trialRateHits.get(key) || []).filter((x) => now - x < 60000);
  if (hits.length >= 60) { trialRateHits.set(key, hits); return true; }
  hits.push(now); trialRateHits.set(key, hits);
  if (trialRateHits.size > 5000) trialRateHits.clear();
  return false;
}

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

async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function parseDevices(value) {
  return String(value || "").split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean);
}

// Código da pessoa = código do aparelho já usado nos planos,
// normalizado (sem hífens/espaços, minúsculas): o formato exibido
// (maiúsculas agrupadas) e o valor guardado são o mesmo código.
function normalizeCode(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Verifica o ID token do Firebase e devolve {uid, email} ou null.
// Token inválido/expirado/sem env = null (segue como antes, sem
// quebrar quem não tem nuvem).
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

function planActive(deviceId) {
  const code = normalizeCode(deviceId);
  if (!code) return false;
  return [process.env.PLUS_DEVICES, process.env.MEGA_PLUS_DEVICES,
    process.env.PLUS_VOICE_DEVICES, process.env.PLUS_MAIOR_VOICE_DEVICES]
    .some((v) => parseDevices(v).map(normalizeCode).includes(code));
}

// Plano ativo: com vencimento futuro OU ilimitado (flag, sem
// vencimento prático — ativação manual do Davi, sem contagem).
function planIsActive(plan, now) {
  return Boolean(plan && (plan.unlimited === true || Number(plan.until) > now));
}
function planPayload(plan) {
  return { planName: plan.plan || "Plus",
    planUntil: plan.unlimited === true ? null : Number(plan.until),
    ...(plan.unlimited === true ? { planUnlimited: true } : {}) };
}
// Notas de perfil vinculadas ao código da pessoa (hash) e, quando a
// conta da nuvem verificada aparece com o código, também ao uid:
// memória de trabalho preparada pela administração, entregue só a
// quem apresenta o código (ou a conta ligada a ele). Nunca pública.
async function readProfileNotes(validDevice, uidHash, acctHash) {
  try {
    let notes = null;
    if (validDevice) {
      const raw = await redis(["GET", `korwe:profilenotes:${await sha256(validDevice)}`]);
      if (raw) notes = JSON.parse(String(raw));
    }
    // 1.0.131: conta da nuvem verificada (e-mail confirmado pelo
    // token do Firebase, nunca e-mail digitado) também entrega as
    // notas vinculadas pela administração àquela conta — mesmo se
    // o código guardado no aparelho/nuvem tiver sido sobrescrito.
    if (!notes && acctHash) {
      const raw = await redis(["GET", `korwe:profilenotes:acct:${acctHash}`]);
      if (raw) notes = JSON.parse(String(raw));
    }
    if (!notes && uidHash) {
      const raw = await redis(["GET", `korwe:profilenotes:uid:${uidHash}`]);
      if (raw) notes = JSON.parse(String(raw));
    } else if (notes && uidHash) {
      try { await redis(["SET", `korwe:profilenotes:uid:${uidHash}`, JSON.stringify(notes)]); } catch {}
    }
    if (notes && acctHash) {
      try { await redis(["SET", `korwe:profilenotes:acct:${acctHash}`, JSON.stringify(notes)]); } catch {}
    }
    if (!notes || !Array.isArray(notes.memories)) return null;
    return notes;
  } catch { return null; }
}

function stateFrom(start, now) {
  if (!start) return { state: "not_started", trialStart: null, remainingMs: TRIAL_MS };
  const remainingMs = start + TRIAL_MS - now;
  return remainingMs > 0
    ? { state: "trial", trialStart: start, remainingMs }
    : { state: "expired", trialStart: start, remainingMs: 0 };
}

const lampStr = (v, n) => String(v || "").trim().slice(0, n);
// 1.0.205: lâmpadas da casa do Davi (sala/cozinha/quarto) dentro
// desta função — o plano Hobby limita 12 funções, sem função nova.
// Configuração separada da Juliana; segredo Tuya cifrado.
const OWNER_LAMPS_KEY = "korwe:owner:lamps";
const OWNER_LAMP_ROOMS = { sala: "salaId", cozinha: "cozinhaId", quarto: "quartoId" };
function ownerEmptyLamps() {
  return { region: "us", clientId: "", secretEnc: "",
    salaId: "", cozinhaId: "", quartoId: "" };
}
async function ownerLoadLamps() {
  const raw = await redis(["GET", OWNER_LAMPS_KEY]);
  if (!raw) return ownerEmptyLamps();
  try { return { ...ownerEmptyLamps(), ...JSON.parse(String(raw)) }; }
  catch { return ownerEmptyLamps(); }
}
async function ownerLampEncKey() {
  const base = String(process.env.FEEDBACK_TOKEN || "");
  if (!base) return null;
  const raw = await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode("davi-lamps:" + base));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function ownerLampEncrypt(text) {
  const key = await ownerLampEncKey(); if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key,
    new TextEncoder().encode(text));
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  return b64(iv) + "." + b64(ct);
}
async function ownerLampDecrypt(enc) {
  const key = await ownerLampEncKey(); if (!key || !enc) return "";
  try {
    const [ivB, ctB] = String(enc).split(".");
    const un = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: un(ivB) }, key, un(ctB));
    return new TextDecoder().decode(pt);
  } catch { return ""; }
}
// Tuya OpenAPI (Smart Life): assinatura HMAC-SHA256 oficial.
const OWNER_TUYA_HOSTS = { us: "https://openapi.tuyaus.com", eu: "https://openapi.tuyaeu.com",
  cn: "https://openapi.tuyacn.com", in: "https://openapi.tuyain.com" };
async function ownerLampHmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}
async function ownerLampTuyaCall(lamps, secret, method, path, body, accessToken) {
  const host = OWNER_TUYA_HOSTS[lamps.region] || OWNER_TUYA_HOSTS.us;
  const t = String(Date.now());
  const bodyStr = body ? JSON.stringify(body) : "";
  const contentHash = await sha256(bodyStr);
  const stringToSign = [method, contentHash, "", path].join("\n");
  const sign = await ownerLampHmac(secret, lamps.clientId + (accessToken || "") + t + stringToSign);
  const res = await fetch(host + path, { method,
    headers: { client_id: lamps.clientId, sign, t, sign_method: "HMAC-SHA256",
      ...(accessToken ? { access_token: accessToken } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? bodyStr : undefined, signal: AbortSignal.timeout(10000) });
  return res.json().catch(() => null);
}
async function ownerLampCommand(lamps, cmd) {
  const room = OWNER_LAMP_ROOMS[cmd.room] ? cmd.room : "sala";
  const deviceId = lamps[OWNER_LAMP_ROOMS[room]];
  if (!lamps.clientId || !lamps.secretEnc || !deviceId)
    return { configured: false, room,
      error: "Lâmpada da " + room + " ainda não configurada, nenhum comando foi enviado. " +
        "Pareie a lâmpada no Smart Life, cadastre o projeto Tuya e o código dela em Funções > Lâmpadas e palmas." };
  const secret = await ownerLampDecrypt(lamps.secretEnc);
  if (!secret) return { configured: true, room,
    error: "Não consegui ler o segredo salvo. Cadastre de novo em Funções > Lâmpadas e palmas." };
  const tok = await ownerLampTuyaCall(lamps, secret, "GET", "/v1.0/token?grant_type=1", null, "");
  const accessToken = tok?.result?.access_token;
  if (!tok?.success || !accessToken)
    return { configured: true, room,
      error: "A Tuya recusou a entrada: " + lampStr(tok?.msg || "sem resposta", 160) +
        ". Confira Client ID, segredo e região." };
  let action = cmd.action;
  if (action === "toggle") {
    const st = await ownerLampTuyaCall(lamps, secret, "GET",
      `/v1.0/devices/${encodeURIComponent(deviceId)}`, null, accessToken);
    const result = st?.result || {};
    if (st?.success && result.online === false)
      return { configured: true, room, online: false,
        error: "A lâmpada da " + room + " está offline: confira se o interruptor da parede " +
          "está ligado (desligado = sem energia, não consigo acender) e o Wi-Fi 2.4 GHz." };
    const status = Array.isArray(result.status) ? result.status : [];
    const sw = status.find((x) => x && x.code === "switch_led");
    action = sw && sw.value ? "off" : "on";
  }
  const commands = [];
  if (action === "on" || action === "off")
    commands.push({ code: "switch_led", value: action === "on" });
  if (action === "brightness")
    commands.push({ code: "switch_led", value: true },
      { code: "bright_value_v2", value: Math.round(Math.min(100, Math.max(1, cmd.value || 50)) * 10) });
  if (action === "color") {
    const colors = { vermelho: 0, verde: 120, azul: 240, amarelo: 60, rosa: 330, roxo: 270, laranja: 30, branco: null };
    const h = colors[cmd.color];
    commands.push({ code: "switch_led", value: true });
    if (h === null || h === undefined) commands.push({ code: "work_mode", value: "white" });
    else commands.push({ code: "work_mode", value: "colour" },
      { code: "colour_data_v2", value: { h, s: 1000, v: 1000 } });
  }
  if (!commands.length) return { configured: true, room,
    error: "Comando não reconhecido. Diga acender, apagar, uma cor ou o brilho." };
  const res = await ownerLampTuyaCall(lamps, secret, "POST",
    `/v1.0/devices/${encodeURIComponent(deviceId)}/commands`, { commands }, accessToken);
  if (!res?.success)
    return { configured: true, room,
      error: "A lâmpada da " + room + " não confirmou: " + lampStr(res?.msg || "sem resposta da Tuya", 160) +
        ". Confira se ela está ligada no interruptor da parede e no Wi-Fi 2.4 GHz." };
  return { configured: true, room, ok: true, action };
}

async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (!originAllowed(req, origin)) {
    return json(403, { success: false, error: "Origem não permitida.", code: "origin_not_allowed" }, "");
  }
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      },
    });
  }
  if (req.method !== "POST") {
    return json(405, { success: false, error: "Método não permitido.", code: "method_not_allowed" }, origin);
  }
  if (trialRateLimited(req)) {
    return json(429, { success: false, error: "Muitos pedidos seguidos. Aguarde um minuto.", code: "rate_limited" }, origin);
  }
  let body = {};
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > ((raw.includes('"voice-import"') || raw.includes('"cloned-file-import"')) ? 30_000_000 : 16 * 1024))
      return json(413, { success: false, error: "Pedido grande demais.", code: "body_too_large" }, origin);
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  } catch { body = {}; }
  const action = ["start", "claim-owner", "setup-owner", "set-plan", "set-profile-notes", "link-account", "downloads", "voice-import", "voice-import-status", "voice-import-delete", "voice-import-speak", "cloned-file-import", "cloned-file-list", "cloned-file-delete", "cloned-file-speak", "phrase-bank-status", "phrase-bank-prepare-one", "phrase-bank-get", "phrase-bank-clear", "lamps-get", "lamps-save", "lamps-lamp"].includes(body?.action)
    ? body.action : "status";
  const email = String(body?.email || "").trim().toLowerCase().slice(0, 254);
  const deviceId = String(body?.deviceId || "").slice(0, 160);
  const normalized = normalizeCode(deviceId);
  const validDevice = normalized.length >= 8 && normalized.length <= 128 ? normalized : "";
  const now = Date.now();

  if (!storeConfigured()) {
    return json(503, { success: false, error: "Registro do teste ainda não ativado.", code: "trial_not_configured" }, origin);
  }
  // Identidade da nuvem verificada (uid) — só com token válido.
  const cloud = ["setup-owner", "set-plan", "set-profile-notes", "link-account"].includes(action)
    ? null
    : await verifiedCloudIdentity(body?.idToken);
  const uidHash = cloud ? await sha256(cloud.uid) : "";
  const keys = [];
  if (email && email.includes("@")) keys.push(`korwe:techtrial:acct:${await sha256(email)}`);
  if (validDevice) keys.push(`korwe:techtrial:dev:${await sha256(validDevice)}`);
  if (uidHash) keys.push(`korwe:techtrial:uid:${uidHash}`);
  const ownerKeys = keys.map((k) => k.replace("korwe:techtrial:", "korwe:owner:"));
  try {
    // Configuração única do hash do código de dono, protegida pelo
    // mesmo token do feedback (só quem administra o site).
    if (action === "setup-owner") {
      if (!tokensMatch(body?.token, process.env.FEEDBACK_TOKEN)) {
        if (await adminAttemptBlocked(req))
          return json(429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
        return json(401, { success: false, error: "Token inválido.", code: "unauthorized" }, origin);
      }
      // 1.0.121: hash de dono já configurado NUNCA é trocado por
      // esta rota (o código do Davi continua valendo; nem com o
      // token de feedback dá para substituir o dono em silêncio).
      const existingHash = String(await redis(["GET", "korwe:owner:codehash"]) || "");
      if (existingHash) {
        return json(409, { success: false, error: "Código de dono já configurado.", code: "owner_already_configured" }, origin);
      }
      const codeHash = String(body?.codeHash || "").toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(codeHash)) {
        return json(400, { success: false, error: "Hash inválido.", code: "bad_hash" }, origin);
      }
      await redis(["SET", "korwe:owner:codehash", codeHash]);
      return json(200, { success: true, state: "owner_configured" }, origin);
    }
    // Ativação manual do plano ligada ao código da pessoa (Davi/Muse
    // conferem o Pix e ativam aqui, com o token de administração):
    // guarda plano + vencimento no servidor.
    if (action === "set-plan") {
      if (!tokensMatch(body?.token, process.env.FEEDBACK_TOKEN)) {
        if (await adminAttemptBlocked(req))
          return json(429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
        return json(401, { success: false, error: "Token inválido.", code: "unauthorized" }, origin);
      }
      const code = normalizeCode(body?.personCode || body?.deviceId);
      if (code.length < 8 || code.length > 128) {
        return json(400, { success: false, error: "Código da pessoa inválido.", code: "bad_person_code" }, origin);
      }
      const planKey = `korwe:plan:${await sha256(code)}`;
      const days = Number.isInteger(Number(body?.days)) ? Number(body.days) : 0;
      const planName0 = body?.plan === "mega" ? "Mega Plus" : "Plus";
      if (body?.unlimited === true) {
        await redis(["SET", planKey,
          JSON.stringify({ plan: planName0, until: null, unlimited: true })]);
        return json(200, { success: true, state: "plan", planName: planName0,
          planUntil: null, planUnlimited: true }, origin);
      }
      if (days <= 0) {
        await redis(["DEL", planKey]);
        return json(200, { success: true, state: "plan_removed" }, origin);
      }
      const planName = body?.plan === "mega" ? "Mega Plus" : "Plus";
      // 1.0.121: renovar antes de vencer SOMA ao vencimento atual,
      // nunca encurta o plano que a pessoa já pagou.
      let base = now;
      try {
        const cur = JSON.parse(String(await redis(["GET", planKey]) || "null"));
        if (cur && cur.unlimited === true) {
          return json(200, { success: true, state: "plan",
            planName: cur.plan || planName, planUntil: null,
            planUnlimited: true }, origin);
        }
        if (cur && Number(cur.until) > now) base = Number(cur.until);
      } catch {}
      const until = base + Math.min(days, 400) * 24 * 60 * 60 * 1000;
      await redis(["SET", planKey, JSON.stringify({ plan: planName, until })]);
      return json(200, { success: true, state: "plan", planName, planUntil: until }, origin);
    }
    // 1.0.131: vincula plano + notas do código também à conta da
    // nuvem da pessoa (hash do e-mail dela, token admin). Depois
    // disso, só estar logada na conta dela (token verificado com
    // esse e-mail) entrega plano e memória, mesmo com o código do
    // aparelho/nuvem sobrescrito. E-mail digitado sem token nunca
    // lê essas chaves.
    if (action === "link-account") {
      if (!tokensMatch(body?.token, process.env.FEEDBACK_TOKEN)) {
        if (await adminAttemptBlocked(req))
          return json(429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
        return json(401, { success: false, error: "Token inválido.", code: "unauthorized" }, origin);
      }
      const code = normalizeCode(body?.personCode || body?.deviceId);
      const acctEmail = String(body?.email || "").trim().toLowerCase();
      if (code.length < 8 || code.length > 128 || !acctEmail.includes("@")) {
        return json(400, { success: false, error: "Código ou conta inválidos.", code: "bad_link" }, origin);
      }
      const codeHash = await sha256(code);
      const acctHash = await sha256(acctEmail);
      const rawPlan = await redis(["GET", `korwe:plan:${codeHash}`]);
      const rawNotes = await redis(["GET", `korwe:profilenotes:${codeHash}`]);
      if (!rawPlan && !rawNotes) {
        return json(404, { success: false, error: "Nada vinculado a esse código.", code: "nothing_to_link" }, origin);
      }
      if (rawPlan) await redis(["SET", `korwe:plan:acct:${acctHash}`, String(rawPlan)]);
      if (rawNotes) await redis(["SET", `korwe:profilenotes:acct:${acctHash}`, String(rawNotes)]);
      let memories = 0;
      try { memories = JSON.parse(String(rawNotes || "null"))?.memories?.length || 0; } catch {}
      let plan = null;
      try { plan = JSON.parse(String(rawPlan || "null")); } catch {}
      return json(200, { success: true, state: "account_linked",
        planLinked: Boolean(rawPlan), notesLinked: Boolean(rawNotes),
        memories, ...(plan ? planPayload(plan) : {}) }, origin);
    }
    // Notas de perfil da pessoa (memória de trabalho preparada pela
    // administração, ligada ao hash do código dela; token admin).
    if (action === "set-profile-notes") {
      if (!tokensMatch(body?.token, process.env.FEEDBACK_TOKEN)) {
        if (await adminAttemptBlocked(req))
          return json(429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
        return json(401, { success: false, error: "Token inválido.", code: "unauthorized" }, origin);
      }
      const code = normalizeCode(body?.personCode || body?.deviceId);
      if (code.length < 8 || code.length > 128) {
        return json(400, { success: false, error: "Código da pessoa inválido.", code: "bad_person_code" }, origin);
      }
      const notesKey = `korwe:profilenotes:${await sha256(code)}`;
      const memories = (Array.isArray(body?.memories) ? body.memories : [])
        .map((m) => String(m || "").trim().slice(0, 500)).filter(Boolean).slice(0, 30);
      if (!memories.length) {
        await redis(["DEL", notesKey]);
        return json(200, { success: true, state: "profile_notes_removed" }, origin);
      }
      const contactName = String(body?.contact?.name || "").trim().slice(0, 80);
      const contactPhone = String(body?.contact?.phone || "").trim().slice(0, 30);
      const notes = {
        version: Number.isInteger(Number(body?.version)) ? Number(body.version) : 1,
        memories,
        ...(contactName && contactPhone
          ? { contact: { name: contactName, phone: contactPhone } } : {}),
      };
      await redis(["SET", notesKey, JSON.stringify(notes)]);
      return json(200, { success: true, state: "profile_notes_saved",
        memories: memories.length, hasContact: Boolean(notes.contact) }, origin);
    }
    // Ações de administração (acima) não precisam de conta/aparelho
    // da pessoa — set-plan usa só o código dela. O resto precisa.
    if (!keys.length) {
      return json(400, { success: false, error: "Conta ou aparelho não informado.", code: "identity_required" }, origin);
    }
    const verifiedAcctHash = cloud?.email ? await sha256(cloud.email) : "";
    const profileNotes = ["status", "start"].includes(action)
      ? await readProfileNotes(validDevice, uidHash, verifiedAcctHash) : null;
    const notesPart = profileNotes ? { profileNotes } : {};
    // 1.0.131: código + conta da nuvem verificada juntos ligam
    // plano E notas ao uid na hora, em qualquer caminho de
    // retorno. Depois disso, só o login dela (sem digitar o
    // código) já entrega plano ilimitado e memória em outro
    // aparelho. Sem código nem uid ligado, nada é entregue.
    if (validDevice && uidHash) {
      try {
        const rawPlan = await redis(["GET", `korwe:plan:${await sha256(validDevice)}`]);
        const codePlan = rawPlan ? JSON.parse(String(rawPlan)) : null;
        if (planIsActive(codePlan, now)) {
          await redis(["SET", `korwe:plan:uid:${uidHash}`,
            JSON.stringify({ plan: codePlan.plan || "Plus",
              until: codePlan.unlimited === true ? null : Number(codePlan.until),
              ...(codePlan.unlimited === true ? { unlimited: true } : {}) })]);
        }
      } catch {}
    }
    // Resgate do código de dono: marca conta+aparelho como dono.
    // Exige conta logada, para o código da pessoa (identificador,
    // não senha) nunca transferir o acesso de dono sozinho.
    if (action === "claim-owner") {
      if ((!email || !email.includes("@")) && !cloud) {
        return json(400, { success: false, error: "Entre na sua conta para ativar o acesso do dono.", code: "owner_login_required" }, origin);
      }
      // 1.0.121: limite por aparelho E por IP+e-mail — trocar o
      // código do aparelho a cada tentativa não zera mais o limite.
      const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
      const attemptKeys = [
        `korwe:owner:attempts:${ownerKeys[ownerKeys.length - 1]}`,
        `korwe:owner:attempts:ip:${await sha256(ip + "|" + (email || cloud?.email || ""))}`,
        ...(uidHash ? [`korwe:owner:attempts:uid:${uidHash}`] : []),
      ];
      let attempts = 0;
      for (const attemptKey of attemptKeys) {
        const n = Number(await redis(["INCR", attemptKey])) || 0;
        if (n === 1) await redis(["EXPIRE", attemptKey, "86400"]);
        attempts = Math.max(attempts, n);
      }
      if (attempts > 20) {
        return json(429, { success: false, error: "Muitas tentativas. Tente de novo amanhã.", code: "too_many_attempts" }, origin);
      }
      const stored = String(await redis(["GET", "korwe:owner:codehash"]) || "");
      const provided = await sha256(String(body?.code || "").trim().toUpperCase());
      if (!stored || !tokensMatch(provided, stored)) {
        return json(403, { success: false, error: "Código de dono não reconhecido.", code: "owner_code_invalid" }, origin);
      }
      const emailHash = await sha256(email || cloud?.email || "");
      // Marca conta+aparelho e, com token verificado, também o uid
      // (mesmo código de dono, sem trocar): nos próximos aparelhos
      // basta entrar na conta da nuvem do dono.
      await redisPipeline(ownerKeys.map((k) => ["SET", k,
        k.includes(":dev:") ? emailHash : "1"]));
      return json(200, { success: true, state: "unlimited", trialStart: null, remainingMs: null, ...notesPart, ...ownerVisualPart(true), ...(cloud ? { cloudLinked: true } : {}) }, origin);
    }
    // Dono já marcado neste conta/aparelho: ilimitado.
    const ownerMarks = await redisPipeline(ownerKeys.map((k) => ["GET", k]));
    const emailHash = email && email.includes("@") ? await sha256(email) : "";
    // 1.0.121 (auditoria): a marca da CONTA sozinha não libera
    // mais nada. A conta local não tem senha verificada no
    // servidor — qualquer pessoa poderia digitar o e-mail do dono
    // num cadastro local e herdar o ilimitado. Vale só o aparelho
    // onde o código de dono foi resgatado (marca do aparelho
    // ligada ao e-mail). Em aparelho/navegador novo, o dono digita
    // o código de novo uma vez, como já era a orientação.
    const isOwner = ownerKeys.some((k, i) => ownerMarks[i] && (
      (k.includes(":dev:") && ownerMarks[i] === emailHash) ||
      // Dono pelo uid: só entra aqui com token verificado desta
      // conta (uidHash só existe após accounts:lookup confirmar).
      (uidHash && k === `korwe:owner:uid:${uidHash}`)
    ));
    const evAuthorized = isOwner || cloud?.email === OWNER_VISUAL_EMAIL;
    // 1.0.175: Juliana verificada recebe a mesma base de painéis/
    // funções do dono, visual leve sem animações focado no trabalho
    // dela — sem mapa, rua de referência nem nome do Davi.
    const evPart = evAuthorized ? ownerVisualPart(true)
      : cloud?.email === JULIANA_EMAIL ? { evVisual: true, julianaVisual: true }
      : ownerVisualPart(false);
    const julianaPart = { julianaTools: cloud?.email === JULIANA_EMAIL };

    // 1.0.205: lâmpadas do Davi — só dono autorizado, config própria.
    if (action.startsWith("lamps-")) {
      if (!evAuthorized)
        return json(403, { success: false,
          error: "Lâmpadas e palmas são só da conta do dono verificada. Nenhum comando foi enviado." }, origin);
      const prevLamps = await ownerLoadLamps();
      if (action === "lamps-get") {
        const { secretEnc, ...pub } = prevLamps;
        return json(200, { success: true,
          lamps: { ...pub, secretSaved: Boolean(secretEnc) } }, origin);
      }
      if (action === "lamps-save") {
        const lm = body?.lamps || {};
        const d = { region: ["us", "eu", "cn", "in"].includes(lm.region) ? lm.region : "us",
          clientId: lampStr(lm.clientId, 80), secretEnc: prevLamps.secretEnc || "",
          salaId: lampStr(lm.salaId, 80), cozinhaId: lampStr(lm.cozinhaId, 80),
          quartoId: lampStr(lm.quartoId, 80) };
        const secret = lampStr(lm.secret, 120);
        if (secret) {
          const enc = await ownerLampEncrypt(secret);
          if (!enc) return json(503, { success: false,
            error: "Servidor sem chave para guardar o segredo com segurança." }, origin);
          d.secretEnc = enc;
        }
        await redis(["SET", OWNER_LAMPS_KEY, JSON.stringify(d)]);
        const { secretEnc, ...pub } = d;
        return json(200, { success: true,
          lamps: { ...pub, secretSaved: Boolean(secretEnc) } }, origin);
      }
      const r = await ownerLampCommand(prevLamps, {
        room: lampStr(body?.room, 20), action: lampStr(body?.command, 20),
        color: lampStr(body?.color, 20).toLowerCase(), value: Number(body?.value) });
      return json(200, { success: Boolean(r.ok), ...r }, origin);
    }

    // 1.0.200: banco de frases da voz clonada/importada.
    // Frase gerada fica guardada para sempre no Redis (teto com
    // limpeza da menos usada), resposta dividida em frases
    // reutiliza as guardadas sem pedido ao provedor e só gera
    // as novas. Preparo em lote é opcional, até 10 por clique,
    // um pedido por chamada daqui (cliente mostra progresso e
    // pode parar). Pré-aquecimento só lê o banco, nunca gera.
    const phraseKv = {
      get: (k) => redis(["GET", k]),
      set: (k, v) => redis(["SET", k, v]),
      del: (ks) => ks.length ? redisPipeline(ks.map((k) => ["DEL", k])) : null,
      hgetall: (k) => redis(["HGETALL", k]),
      hset: (k, f, v) => redis(["HSET", k, f, v]),
      hdel: (k, f) => redis(["HDEL", k, f]),
      incr: (k) => redis(["INCR", k]),
    };
    const voiceAudioResponse = (buf, via, cache, ms) => new Response(buf, {
      status: 200,
      headers: { "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        "X-Korwe-Voice-Via": String(via || "").slice(0, 120),
        "X-Korwe-Voice-Cache": cache,
        "X-Korwe-Voice-Ms": String(ms),
        ...(origin ? { "Access-Control-Allow-Origin": origin,
          "Access-Control-Expose-Headers":
            "X-Korwe-Voice-Via, X-Korwe-Voice-Cache, X-Korwe-Voice-Ms",
          Vary: "Origin" } : {}) } });
    // 1.0.201: chave própria do OpenRouter (só dono, campo em
    // Configurações > Voz > Vozes clonadas) usa a cota separada
    // da conta dele. Vem transitória no pedido, nunca é guardada
    // nem logada aqui; no cliente fica no envelope de segredos.
    const ownVoiceKey = String(body?.openRouterKey || "").replace(/\s+/g, "");
    const ownKeyValid = !ownVoiceKey ||
      /^sk-or-[A-Za-z0-9_-]{10,240}$/.test(ownVoiceKey);
    // Cooldown após 429: sem novo pedido ao provedor durante a
    // janela (tentativa falha também conta na cota). Chave do
    // servidor e chave própria têm cooldowns separados; a
    // própria é identificada só pelo hash, nunca pelo valor.
    const cooldownKey = "korwe:owner:voice-cooldown:" +
      (ownVoiceKey ? "own:" + (await sha256(ownVoiceKey)).slice(0, 24)
        : "server");
    const readCooldownUntil = async () => {
      try {
        const v = Number(await redis(["GET", cooldownKey])) || 0;
        return v > Date.now() ? v : 0;
      } catch { return 0; }
    };
    const makePhraseBank = async (scope, sample, legacyKeyFn) =>
      new PhraseBank({ kv: phraseKv, scope,
        // Versão = impressão da amostra: reimportar a MESMA
        // amostra mantém o banco; amostra diferente limpa.
        sampleVersion: (await sha256(String(sample?.audioBase64 || ""))).slice(0, 24),
        generate: async (phrase) => {
          if (!ownKeyValid) {
            const err = new Error("bad_own_key");
            err.code = "bad_own_key"; err.diag = ["chave-propria-formato"];
            throw err;
          }
          // Frase já no banco nem chega aqui (cache vem antes):
          // cooldown só bloqueia geração nova, sem gastar pedido.
          return generateWithCooldown({ text: phrase, sample,
            ownKey: ownVoiceKey, cooldownKey,
            kv: { get: (k) => redis(["GET", k]),
              set: (k, v, ex) => redis(["SET", k, v, "EX", String(ex)]) } });
        },
        legacyGet: legacyKeyFn ? async (phrase) => {
          try { return await redis(["GET", await legacyKeyFn(phrase)]); }
          catch { return null; }
        } : null });
    // Mensagem simples em português; diagnóstico técnico vai
    // secundário no campo diag, nunca como texto principal.
    const voiceFailPayload = (e) => {
      const diag = Array.isArray(e?.diag) ? e.diag : [];
      if (e?.code === "voice_limited") return {
        error: "O provedor gratuito da voz clonada atingiu o limite " +
          "agora. Estou falando com William como reserva; sua voz " +
          "clonada continua ativa e salva. Tente de novo em alguns " +
          "minutos — se for o limite do dia, ele renova às 21h " +
          "(horário de Brasília). Frases já guardadas no banco " +
          "continuam tocando normalmente.",
        code: "voice_limited", diag,
        cooldownUntil: e.cooldownUntil || null,
        retryAfterSec: e.retryAfterSec || null };
      if (e?.code === "bad_own_key") return {
        error: "A chave própria do OpenRouter não parece válida. " +
          "Confira a chave colada em Configurações > Voz > Vozes " +
          "clonadas, ou apague o campo para voltar a usar a cota " +
          "do servidor. Falando com William como reserva.",
        code: "bad_own_key", diag };
      return {
        error: "A voz clonada não respondeu agora. Estou falando " +
          "com William como reserva; sua voz clonada continua " +
          "ativa e salva. Tente de novo em alguns minutos.",
        code: "voice_failed", diag };
    };
    const bankSpeak = async (bank, text, label) => {
      const started = Date.now();
      try {
        const r = await bank.speak(text);
        return voiceAudioResponse(r.buf,
          r.cache === "hit" ? "banco-de-frases" : "banco-de-frases+" + r.generated + "-nova(s)",
          r.cache, Date.now() - started);
      } catch (e) {
        const payload = voiceFailPayload(e);
        console.warn("korwebot " + label + ": provedor falhou",
          payload.code, payload.diag.join(","));
        return json(502, { success: false, ...payload,
          ms: Date.now() - started }, origin);
      }
    };
    if (action.startsWith("phrase-bank-")) {
      if (!evAuthorized || cloud?.email === JULIANA_EMAIL)
        return json(403, { success: false, error: "Banco de frases da voz clonada é só da conta do dono.", code: "owner_only" }, origin);
      const source = body?.source === "imported" ? "imported" : "file";
      let sample = null, scope = "imported";
      if (source === "imported") {
        try { sample = JSON.parse(String(await redis(["GET", "korwe:owner:voice-sample"]) || "null")); }
        catch { sample = null; }
        if (!sample?.audioBase64)
          return json(409, { success: false, error: "Nenhuma amostra MP3 importada ainda. Importe em Configurações > Voz.", code: "no_sample" }, origin);
      } else {
        const id = String(body?.voice_id || "");
        if (!/^voz_[a-z0-9]{6,32}$/.test(id))
          return json(400, { success: false, error: "voice_id inválido.", code: "bad_voice_id" }, origin);
        scope = id;
        try { sample = JSON.parse(String(await redis(["GET", "korwe:owner:cloned-file-voice:" + id]) || "null")); }
        catch { sample = null; }
        if (!sample?.audioBase64)
          return json(404, { success: false, error: "Voz do arquivo não encontrada aqui. Importe o pacote em Configurações > Voz > Vozes clonadas.", code: "voice_not_found" }, origin);
      }
      const bank = await makePhraseBank(scope, sample, null);
      const nickname = String(body?.nickname || "").trim().slice(0, 40);
      if (action === "phrase-bank-status") {
        return json(200, { success: true, source, voice_id: scope,
          cooldownUntil: (await readCooldownUntil()) || null,
          ownKey: !!ownVoiceKey,
          bank: await bank.status(nickname) }, origin);
      }
      if (action === "phrase-bank-clear") {
        await bank.clear();
        return json(200, { success: true, source, voice_id: scope,
          bank: await bank.status(nickname) }, origin);
      }
      if (action === "phrase-bank-get") {
        // Só cache: nunca gera, nunca queima cota.
        const text = importedStyledText(String(body?.text || "").slice(0, 240));
        if (!text)
          return json(400, { success: false, error: "Texto vazio.", code: "empty_text" }, origin);
        const buf = await bank.getCached(text);
        if (!buf)
          return json(404, { success: false, error: "Frase ainda não está no banco.", code: "phrase_not_banked" }, origin);
        return voiceAudioResponse(buf, "banco-de-frases", "hit", 0);
      }
      // phrase-bank-prepare-one: uma frase curada por chamada.
      const phrase = importedStyledText(String(body?.phrase || "").slice(0, 240));
      const curated = new Set(phraseBankList(nickname).map(normalizePhrase));
      if (!phrase || !curated.has(normalizePhrase(phrase)))
        return json(400, { success: false, error: "Frase fora da lista do banco de frases.", code: "phrase_not_curated" }, origin);
      try {
        const r = await bank.speak(phrase);
        return json(200, { success: true, source, voice_id: scope,
          phrase, prepared: r.generated > 0, cache: r.cache,
          bank: await bank.status(nickname) }, origin);
      } catch (e) {
        // Para no primeiro erro/limite, sem tentar outro modelo
        // nem outra frase: insistir só queimaria a cota.
        return json(502, { success: false, ...voiceFailPayload(e),
          bank: await bank.status(nickname) }, origin);
      }
    }
    if (action.startsWith("voice-import")) {
      if (!evAuthorized || cloud?.email === JULIANA_EMAIL)
        return json(403, { success: false, error: "Importar voz MP3 é só da conta do dono.", code: "owner_only" }, origin);
      const sampleKey = "korwe:owner:voice-sample";
      const readSample = async () => {
        try { return JSON.parse(String(await redis(["GET", sampleKey]) || "null")); }
        catch { return null; }
      };
      const sampleInfo = (sample) => sample ? {
        name: sample.name, bytes: sample.bytes,
        transcript: sample.transcript || "", importedAt: sample.importedAt } : null;
      if (action === "voice-import-status") {
        return json(200, { success: true, sample: sampleInfo(await readSample()) }, origin);
      }
      if (action === "voice-import-delete") {
        try {
          const old = await readSample();
          if (old?.audioBase64) await (await makePhraseBank("imported", old, null)).clear();
        } catch {}
        await redis(["DEL", sampleKey]);
        return json(200, { success: true, sample: null }, origin);
      }
      if (action === "voice-import") {
        if (body?.consent !== true)
          return json(400, { success: false, error: "Confirme que a voz é sua, original ou autorizada.", code: "consent_required" }, origin);
        const valid = validateMp3Base64(body?.audioBase64);
        if (!valid)
          return json(400, { success: false, error: "Arquivo inválido: envie um MP3 curto, até 2 MB.", code: "bad_mp3" }, origin);
        const sample = {
          name: String(body?.fileName || "voz-importada.mp3").slice(0, 80),
          audioBase64: valid.base64, bytes: valid.bytes,
          transcript: String(body?.transcript || "").trim().slice(0, 1000),
          consentAt: now, importedAt: now };
        await redis(["SET", sampleKey, JSON.stringify(sample)]);
        return json(200, { success: true, sample: sampleInfo(sample) }, origin);
      }
      // voice-import-speak: banco de frases permanente por
      // frase (1.0.200); cache antigo de 7 dias é migrado.
      const mtext = importedStyledText(String(body?.text || "").slice(0, 900));
      if (!mtext)
        return json(400, { success: false, error: "Texto vazio.", code: "empty_text" }, origin);
      const sample = await readSample();
      if (!sample?.audioBase64)
        return json(409, { success: false, error: "Nenhuma amostra MP3 importada ainda. Importe em Configurações > Voz.", code: "no_sample" }, origin);
      const bank = await makePhraseBank("imported", sample,
        async (phrase) => "korwe:owner:voice-cache:" +
          await sha256(String(sample.importedAt || "") + "|" + phrase));
      return bankSpeak(bank, mtext, "voice-import-speak");
    }

    // 1.0.199: ponte do arquivo KorweVoz.html (sem domínio).
    // Davi cria vozes no arquivo no PC, exporta pacote JSON
    // versionado e importa aqui; vozes ficam no Redis do
    // KorweBot por voice_id e falam pelo motor do servidor.
    // Só dono verificado, igual à voz importada MP3. O caminho
    // da chave de API da conta do site separado não muda.
    if (action.startsWith("cloned-file-")) {
      if (!evAuthorized || cloud?.email === JULIANA_EMAIL)
        return json(403, { success: false, error: "Vozes clonadas do arquivo são só da conta do dono.", code: "owner_only" }, origin);
      const indexKey = "korwe:owner:cloned-file-index";
      const voiceKey = (id) => "korwe:owner:cloned-file-voice:" + id;
      const readIndex = async () => {
        try {
          const v = JSON.parse(String(await redis(["GET", indexKey]) || "[]"));
          return Array.isArray(v) ? v : [];
        } catch { return []; }
      };
      const publicVoice = (v) => ({ id: v.id, name: v.name, format: v.format,
        bytes: v.bytes, createdAt: v.createdAt, importedAt: v.importedAt,
        origin: "arquivo" });
      if (action === "cloned-file-list") {
        const index = await readIndex();
        return json(200, { success: true, voices: index.map(publicVoice) }, origin);
      }
      if (action === "cloned-file-delete") {
        const id = String(body?.voice_id || "");
        if (!/^voz_[a-z0-9]{6,32}$/.test(id))
          return json(400, { success: false, error: "voice_id inválido.", code: "bad_voice_id" }, origin);
        try {
          const oldVoice = JSON.parse(String(await redis(["GET", voiceKey(id)]) || "null"));
          if (oldVoice?.audioBase64)
            await (await makePhraseBank(id, oldVoice, null)).clear();
        } catch {}
        const index = (await readIndex()).filter((v) => v.id !== id);
        await redisPipeline([["DEL", voiceKey(id)],
          ["SET", indexKey, JSON.stringify(index)]]);
        return json(200, { success: true, voices: index.map(publicVoice) }, origin);
      }
      if (action === "cloned-file-import") {
        const pacote = body?.package;
        if (!pacote || !["korwe-voz-pacote", "korwe-voz-backup"].includes(pacote.kind) ||
            pacote.version !== 1 || !Array.isArray(pacote.voices) ||
            !pacote.voices.length || pacote.voices.length > 20)
          return json(400, { success: false, error: "Pacote inválido: exporte de novo pelo arquivo KorweVoz.html (pacote versão 1, até 20 vozes).", code: "bad_package" }, origin);
        const index = await readIndex();
        const byId = new Map(index.map((v) => [v.id, v]));
        const prepared = [];
        for (const item of pacote.voices) {
          const id = String(item?.voice_id || item?.id || "");
          if (!/^voz_[a-z0-9]{6,32}$/.test(id))
            return json(400, { success: false, error: "voice_id inválido no pacote.", code: "bad_voice_id" }, origin);
          if (item?.consent !== true && item?.consentimento !== true)
            return json(400, { success: false, error: "Pacote sem consentimento confirmado para a voz " + id + ".", code: "consent_required" }, origin);
          const valid = validateAudioBase64(item?.sampleBase64, item?.format || item?.formato);
          if (!valid)
            return json(400, { success: false, error: "Amostra inválida da voz " + id + ": MP3/WAV de verdade, até 2 MB, formato conferindo.", code: "bad_sample" }, origin);
          prepared.push({ id,
            name: String(item?.name || item?.nome || "Voz clonada").trim().slice(0, 60) || "Voz clonada",
            transcript: String(item?.transcript || item?.transcricao || "").trim().slice(0, 1000),
            format: valid.format, audioBase64: valid.base64, bytes: valid.bytes,
            consentAt: Number(item?.consentAt) || Date.parse(item?.criadoEm || "") || now,
            createdAt: Number(item?.createdAt) || Date.parse(item?.criadoEm || "") || now,
            importedAt: now });
        }
        const total = new Set([...byId.keys(), ...prepared.map((v) => v.id)]).size;
        if (total > 20)
          return json(400, { success: false, error: "Limite de 20 vozes importadas do arquivo. Exclua alguma antes.", code: "too_many_voices" }, origin);
        const commands = [];
        for (const v of prepared) {
          commands.push(["SET", voiceKey(v.id), JSON.stringify(v)]);
          byId.set(v.id, { id: v.id, name: v.name, format: v.format,
            bytes: v.bytes, createdAt: v.createdAt, importedAt: v.importedAt });
        }
        const nextIndex = [...byId.values()].sort((a, b) => a.createdAt - b.createdAt);
        commands.push(["SET", indexKey, JSON.stringify(nextIndex)]);
        await redisPipeline(commands);
        return json(200, { success: true, imported: prepared.length,
          voices: nextIndex.map(publicVoice) }, origin);
      }
      // cloned-file-speak: banco de frases permanente por
      // voz+frase (1.0.200); cache antigo de 7 dias é migrado.
      const id = String(body?.voice_id || "");
      if (!/^voz_[a-z0-9]{6,32}$/.test(id))
        return json(400, { success: false, error: "voice_id inválido.", code: "bad_voice_id" }, origin);
      const mtext = importedStyledText(String(body?.text || "").slice(0, 900));
      if (!mtext)
        return json(400, { success: false, error: "Texto vazio.", code: "empty_text" }, origin);
      let sample = null;
      try { sample = JSON.parse(String(await redis(["GET", voiceKey(id)]) || "null")); }
      catch { sample = null; }
      if (!sample?.audioBase64)
        return json(404, { success: false, error: "Voz do arquivo não encontrada aqui. Importe o pacote em Configurações > Voz > Vozes clonadas.", code: "voice_not_found" }, origin);
      const bank = await makePhraseBank(id, sample,
        async (phrase) => "korwe:owner:cloned-file-cache:" +
          await sha256(id + "|" + String(sample.importedAt || "") + "|" + phrase));
      return bankSpeak(bank, mtext, "cloned-file-speak");
    }
    if (action === "downloads" || action === "site-events") {
      if (!evAuthorized) return json(403, { success: false, error: "Só a conta autorizada recebe avisos de visitas e downloads.", code: "site_events_forbidden" }, origin);
      const since = Math.max(0, Number(body?.since) || 0);
      const records = await listRecords(
        ["visit", "historia-visit", "download", "extension-download"], 100);
      const events = records.filter((r) => {
        const at = Date.parse(r.receivedAt || r.at || "") || 0;
        return at > since;
      }).map((r) => ({ id: String(r.id || r.key || ""), type: r.type,
        site: r.type === "historia-visit" ? "historia" : "oficial",
        at: r.receivedAt || r.at || null, country: r.country || null,
        source: r.source || null, campaign: r.campaign || null,
        path: r.path || null }));
      return json(200, { success: true, events,
        downloads: events.filter((e) => e.type.includes("download")),
        serverNow: now }, origin);
    }
    if (isOwner) {
      // Liga o uid ao dono quando ele resgatou num aparelho e agora
      // entra com a conta da nuvem verificada (e vice-versa).
      if (uidHash && !ownerKeys.some((k, i) =>
          k === `korwe:owner:uid:${uidHash}` && ownerMarks[i])) {
        try { await redis(["SET", `korwe:owner:uid:${uidHash}`, "1"]); } catch {}
      }
      return json(200, { success: true, state: "unlimited", trialStart: null, remainingMs: null, ...notesPart, ...evPart, ...julianaPart, ...(cloud ? { cloudLinked: true } : {}) }, origin);
    }
    // Plano ativo pelo código da pessoa: registro no servidor com
    // vencimento (ativação manual após Pix) ou lista antiga de
    // ambiente. Vencido = volta a valer o teste/bloqueio.
    // Plano ligado ao uid verificado vale em qualquer aparelho da
    // mesma conta da nuvem, mesmo sem o código da pessoa.
    // Plano vinculado à conta verificada (1.0.131): vale só com
    // token do Firebase confirmando esse e-mail; liga também ao uid.
    if (verifiedAcctHash) {
      try {
        const raw = await redis(["GET", `korwe:plan:acct:${verifiedAcctHash}`]);
        const acctPlan = raw ? JSON.parse(String(raw)) : null;
        if (planIsActive(acctPlan, now)) {
          if (uidHash) {
            try { await redis(["SET", `korwe:plan:uid:${uidHash}`,
              JSON.stringify({ plan: acctPlan.plan || "Plus",
                until: acctPlan.unlimited === true ? null : Number(acctPlan.until),
                ...(acctPlan.unlimited === true ? { unlimited: true } : {}) })]); } catch {}
          }
          return json(200, { success: true, state: "plan", trialStart: null,
            remainingMs: null, ...planPayload(acctPlan), ...notesPart, ...evPart, ...julianaPart,
            cloudLinked: true }, origin);
        }
      } catch {}
    }
    if (uidHash) {
      try {
        const raw = await redis(["GET", `korwe:plan:uid:${uidHash}`]);
        const uidPlan = raw ? JSON.parse(String(raw)) : null;
        if (planIsActive(uidPlan, now)) {
          return json(200, { success: true, state: "plan", trialStart: null,
            remainingMs: null, ...planPayload(uidPlan), ...notesPart, ...evPart, ...julianaPart,
            cloudLinked: true }, origin);
        }
      } catch {}
    }
    if (validDevice) {
      let redisPlan = null;
      try {
        const raw = await redis(["GET", `korwe:plan:${await sha256(validDevice)}`]);
        if (raw) redisPlan = JSON.parse(String(raw));
      } catch { redisPlan = null; }
      if (planIsActive(redisPlan, now)) {
        // Liga o plano do código da pessoa também ao uid verificado.
        if (uidHash) {
          try {
            await redis(["SET", `korwe:plan:uid:${uidHash}`,
              JSON.stringify({ plan: redisPlan.plan || "Plus",
                until: redisPlan.unlimited === true ? null : Number(redisPlan.until),
                ...(redisPlan.unlimited === true ? { unlimited: true } : {}) })]);
          } catch {}
        }
        return json(200, { success: true, state: "plan", trialStart: null,
          remainingMs: null, ...planPayload(redisPlan), ...notesPart, ...evPart, ...julianaPart,
          ...(cloud ? { cloudLinked: true } : {}) }, origin);
      }
      if (planActive(validDevice)) {
        return json(200, { success: true, state: "plan", trialStart: null, remainingMs: null, ...notesPart, ...evPart, ...julianaPart, ...(cloud ? { cloudLinked: true } : {}) }, origin);
      }
    }
    const values = await redisPipeline(keys.map((k) => ["GET", k]));
    const starts = values.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
    let start = starts.length ? Math.min(...starts) : null;

    if (action === "start") {
      if (!start) {
        // Início local registrado offline (reserva): aceita se for
        // recente (nunca no futuro, nunca mais velho que o teste) —
        // isso só pode encurtar o próprio teste, nunca estender.
        const local = Number(body?.localStart);
        start = Number.isFinite(local) && local > now - TRIAL_MS && local <= now
          ? Math.floor(local) : now;
      }
      // Grava o início mais antigo nas duas chaves (conta+aparelho)
      // sem sobrescrever um início anterior já registrado.
      await redisPipeline(keys.map((k) => ["SET", k, String(start), "NX"]));
      const after = await redisPipeline(keys.map((k) => ["GET", k]));
      const all = after.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
      if (all.length) {
        start = Math.min(...all);
        // Liga conta e aparelho ao mesmo início (o mais antigo).
        await redisPipeline(keys.map((k) => ["SET", k, String(start)]));
      }
    } else if (start && keys.length > 1 && starts.length < keys.length) {
      // Status também liga conta/aparelho ao início já existente.
      await redisPipeline(keys.map((k) => ["SET", k, String(start), "NX"]));
    }
    return json(200, { success: true, ...stateFrom(start, now), ...notesPart, ...evPart, ...julianaPart,
      ...(cloud ? { cloudLinked: true } : {}) }, origin);
  } catch {
    return json(502, { success: false, error: "Não foi possível verificar o teste agora.", code: "trial_check_failed" }, origin);
  }
}

export { handler };
