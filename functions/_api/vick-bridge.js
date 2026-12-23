// KorweBot — ponte Víck Voz PC <-> Modo Tecnologia do Davi.
// O app separado de voz manda comandos de ação para cá; a aba do
// site dele (só conta verificada do dono, Modo Tecnologia aberto)
// busca por polling, executa pelo mesmo caminho dos comandos de
// voz do Modo e devolve o resultado real. Nada aqui libera por
// e-mail digitado: parear exige token da nuvem verificado da conta
// do dono OU marca de dono do aparelho (código de dono já resgatado
// naquele navegador, ligada ao e-mail — mesmo critério do
// tech-trial). Segredos ficam só em hash no Redis; o código de
// pareamento é curto, de uso único e expira em 10 minutos; a fila
// de comandos expira em 2 minutos e o resultado em 5.
import { storeConfigured, redis as redisReal, originAllowed, tokensMatch } from "../_lib.js";

let redisImpl = redisReal;
export function __setRedisForTest(fn) { redisImpl = fn || redisReal; }
const redis = (cmd) => redisImpl(cmd);

const OWNER_EMAIL = "davibueno5236@gmail.com";
const OWNER_KEY = "korwe:vickbridge:owner";
const PAIR_TTL = 600;
const QUEUE_TTL = 120;
const RESULT_TTL = 300;
const SITE_ONLINE_MS = 15000;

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
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Código curto para ele digitar uma vez no app: sem 0/O/1/I/L.
function pairCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const raw = crypto.getRandomValues(new Uint8Array(8));
  const chars = [...raw].map((b) => alphabet[b % alphabet.length]).join("");
  return chars.slice(0, 4) + "-" + chars.slice(4);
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
// E-mail digitado sozinho nunca basta.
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

async function readOwner() {
  try {
    const raw = await redis(["GET", OWNER_KEY]);
    const obj = raw ? JSON.parse(String(raw)) : null;
    return obj && obj.bridgeId ? obj : null;
  } catch { return null; }
}

async function saveOwner(owner) {
  await redis(["SET", OWNER_KEY, JSON.stringify(owner), "EX", String(180 * 24 * 3600)]);
}

async function authBridge(body, role) {
  const owner = await readOwner();
  if (!owner) return null;
  const token = String(body?.token || "");
  if (!token) return null;
  const hash = await sha256(token);
  const expected = role === "site" ? owner.siteHash : owner.appHash;
  if (!expected || !tokensMatch(hash, expected)) return null;
  return owner;
}

async function claimAttemptsBlocked(req) {
  try {
    const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
    const key = `korwe:vickbridge:claim-attempts:${await sha256(ip)}`;
    const n = Number(await redis(["INCR", key])) || 0;
    if (n === 1) await redis(["EXPIRE", key, "3600"]);
    return n > 20;
  } catch { return false; }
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
        "Access-Control-Allow-Headers": "Content-Type",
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
    return json(503, { success: false, error: "Ponte ainda não ativada no servidor.", code: "bridge_not_configured" }, origin);
  }

  const action = String(body?.action || "");
  try {
    // Site (conta do dono verificada): gera código de uso único e
    // um token próprio da aba. Parear de novo troca os tokens: o
    // pareamento antigo para de valer na hora.
    if (action === "pair-create") {
      if (!(await isOwnerRequest(body))) {
        return json(403, { success: false, error: "Só a conta verificada do dono pode parear a Víck Voz PC.", code: "owner_required" }, origin);
      }
      const bridgeId = randomHex(12);
      const siteToken = randomHex(32);
      const code = pairCode();
      await saveOwner({
        bridgeId,
        siteHash: await sha256(siteToken),
        appHash: "",
        createdAt: Date.now(),
        siteSeenAt: Date.now(),
      });
      await redis(["SET", `korwe:vickbridge:pair:${await sha256(normalizeCode(code))}`,
        JSON.stringify({ bridgeId }), "EX", String(PAIR_TTL)]);
      await redis(["DEL", `korwe:vickbridge:queue:${bridgeId}`]).catch(() => {});
      return json(200, { success: true, code, siteToken, expiresInSec: PAIR_TTL }, origin);
    }

    // App: troca o código de uso único pelo token dele (guardado
    // só na config local do programa, nunca no chat).
    if (action === "pair-claim") {
      if (await claimAttemptsBlocked(req)) {
        return json(429, { success: false, error: "Muitas tentativas. Gere um código novo no site e tente de novo daqui a pouco.", code: "too_many_attempts" }, origin);
      }
      const code = normalizeCode(body?.code);
      if (code.length < 6) {
        return json(400, { success: false, error: "Código de pareamento inválido.", code: "bad_code" }, origin);
      }
      const pairKey = `korwe:vickbridge:pair:${await sha256(code)}`;
      const raw = await redis(["GET", pairKey]);
      if (!raw) {
        return json(404, { success: false, error: "Código não encontrado ou vencido. Gere um novo no site.", code: "code_expired" }, origin);
      }
      await redis(["DEL", pairKey]); // uso único
      const pair = JSON.parse(String(raw));
      const owner = await readOwner();
      if (!owner || owner.bridgeId !== pair.bridgeId) {
        return json(409, { success: false, error: "Esse código foi substituído por um pareamento novo. Gere outro no site.", code: "pair_replaced" }, origin);
      }
      const appToken = randomHex(32);
      owner.appHash = await sha256(appToken);
      owner.appSeenAt = Date.now();
      await saveOwner(owner);
      return json(200, { success: true, token: appToken }, origin);
    }

    // App: estado do pareamento e se a aba do site está viva.
    if (action === "status") {
      const owner = await authBridge(body, "app");
      if (!owner) return json(401, { success: false, error: "App não pareado com o site.", code: "not_paired" }, origin);
      return json(200, { success: true, paired: true,
        siteHidden: owner.siteHidden === true,
        siteOnline: Date.now() - Number(owner.siteSeenAt || 0) < SITE_ONLINE_MS }, origin);
    }

    // App: enfileira comando de ação. Site fechado não enfileira
    // para depois: responde na hora, para ela falar a verdade.
    if (action === "enqueue") {
      const owner = await authBridge(body, "app");
      if (!owner) return json(401, { success: false, error: "App não pareado com o site.", code: "not_paired" }, origin);
      const text = String(body?.text || "").trim().slice(0, 2000);
      if (!text) return json(400, { success: false, error: "Comando vazio.", code: "empty_command" }, origin);
      if (Date.now() - Number(owner.siteSeenAt || 0) >= SITE_ONLINE_MS) {
        return json(200, { success: false, code: "site_offline",
          error: "O site não está aberto no seu Modo Tecnologia agora." }, origin);
      }
      // Anti-duplicação: o app pode repetir o envio se a rede
      // falhar, com o mesmo clientId; aqui vira o mesmo comando,
      // nunca duas mensagens.
      const clientId = String(body?.clientId || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64);
      if (clientId) {
        const seenKey = `korwe:vickbridge:seen:${owner.bridgeId}:${await sha256(clientId)}`;
        const seen = await redis(["GET", seenKey]).catch(() => null);
        if (seen) return json(200, { success: true, id: String(seen),
          siteOnline: true, siteHidden: owner.siteHidden === true, dedup: true }, origin);
      }
      const id = randomHex(10);
      const command = {
        id, text,
        kind: String(body?.kind || "acao").slice(0, 40),
        dest: String(body?.dest || "").slice(0, 120),
        message: String(body?.message || "").slice(0, 1000),
        confirmed: body?.confirmed === true,
        priority: body?.priority === true,
        at: Date.now(),
      };
      const queueKey = `korwe:vickbridge:queue:${owner.bridgeId}`;
      // Prioridade (parar/pausar música) entra na frente da fila:
      // não fica presa atrás de comando lento.
      await redis([command.priority ? "LPUSH" : "RPUSH", queueKey, JSON.stringify(command)]);
      await redis(["EXPIRE", queueKey, String(QUEUE_TTL)]);
      if (clientId) {
        const seenKey = `korwe:vickbridge:seen:${owner.bridgeId}:${await sha256(clientId)}`;
        await redis(["SET", seenKey, id, "EX", String(QUEUE_TTL)]).catch(() => {});
      }
      owner.appSeenAt = Date.now();
      await saveOwner(owner).catch(() => {});
      return json(200, { success: true, id, siteOnline: true,
        siteHidden: owner.siteHidden === true }, origin);
    }

    // App: busca o resultado real que o site devolveu.
    if (action === "result-get") {
      const owner = await authBridge(body, "app");
      if (!owner) return json(401, { success: false, error: "App não pareado com o site.", code: "not_paired" }, origin);
      const id = String(body?.id || "").replace(/[^a-f0-9]/gi, "").slice(0, 40);
      const raw = id ? await redis(["GET", `korwe:vickbridge:result:${id}`]) : null;
      if (!raw) return json(200, { success: true, pending: true }, origin);
      const result = JSON.parse(String(raw));
      return json(200, { success: true, pending: false, result }, origin);
    }

    // Site: heartbeat + próximos comandos da fila (até 5 de uma
    // vez; o site executa os rápidos na hora e os lentos em fila
    // própria, sem travar a busca dos próximos).
    if (action === "poll") {
      const owner = await authBridge(body, "site");
      if (!owner) return json(401, { success: false, error: "Aba não pareada.", code: "not_paired" }, origin);
      owner.siteSeenAt = Date.now();
      owner.siteHidden = body?.hidden === true;
      await saveOwner(owner).catch(() => {});
      const commands = [];
      for (let i = 0; i < 5; i++) {
        const raw = await redis(["LPOP", `korwe:vickbridge:queue:${owner.bridgeId}`]);
        if (!raw) break;
        try {
          const command = JSON.parse(String(raw));
          if (command && Date.now() - Number(command.at || 0) <= QUEUE_TTL * 1000)
            commands.push(command);
        } catch { /* comando ilegível: descarta e segue */ }
      }
      return json(200, { success: true, commands,
        command: commands[0] || null }, origin);
    }

    // Site: devolve o resultado real da execução.
    if (action === "result-post") {
      const owner = await authBridge(body, "site");
      if (!owner) return json(401, { success: false, error: "Aba não pareada.", code: "not_paired" }, origin);
      const id = String(body?.id || "").replace(/[^a-f0-9]/gi, "").slice(0, 40);
      if (!id) return json(400, { success: false, error: "Resultado sem comando.", code: "bad_result" }, origin);
      const result = {
        id,
        status: ["done", "error", "needs-confirm"].includes(body?.status) ? body.status : "done",
        text: String(body?.text || "").trim().slice(0, 1500),
        at: Date.now(),
      };
      await redis(["SET", `korwe:vickbridge:result:${id}`,
        JSON.stringify(result), "EX", String(RESULT_TTL)]);
      owner.siteSeenAt = Date.now();
      owner.siteHidden = body?.hidden === true;
      await saveOwner(owner).catch(() => {});
      return json(200, { success: true }, origin);
    }

    // Site: desfaz o pareamento (tokens param de valer).
    if (action === "revoke") {
      const owner = await authBridge(body, "site");
      if (!owner) return json(401, { success: false, error: "Aba não pareada.", code: "not_paired" }, origin);
      await redis(["DEL", OWNER_KEY]);
      await redis(["DEL", `korwe:vickbridge:queue:${owner.bridgeId}`]).catch(() => {});
      return json(200, { success: true }, origin);
    }

    return json(400, { success: false, error: "Ação desconhecida.", code: "bad_action" }, origin);
  } catch (err) {
    return json(502, { success: false, error: "A ponte falhou no servidor agora. Tente de novo.", code: "bridge_error" }, origin);
  }
}
