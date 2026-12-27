// KorweBot 1.0.277 — pitch de verdade na Conselheira (só dono).
// Causa do bug da 1.0.276: as vozes neurais online do Edge
// (Thalita/timbre substituto Ava) IGNORAM o
// SpeechSynthesisUtterance.pitch do navegador — a barra mudava
// o valor, mas a voz saía sempre no mesmo tom. Correção: o
// servidor gera o áudio da mesma voz (AvaMultilingual) no
// serviço de leitura do Edge já com o pitch no SSML
// (<prosody pitch="-50%..+50%">, medido: -50% ≈ metade do tom,
// +50% ≈ 1,5x) e o navegador toca o MP3 gerado. Pitch 1,00
// continua no caminho nativo instantâneo do cliente; este
// endpoint só entra quando a barra sai do meio. Só a conta
// verificada do dono gera (mesmo critério do update-request):
// e-mail digitado nunca basta.
import { redis as redisReal, originAllowed, tokensMatch } from "../_lib.js";

let redisImpl = redisReal;
export function __setRedisForTest(fn) { redisImpl = fn || redisReal; }
const redis = (cmd) => redisImpl(cmd);

const OWNER_EMAIL = "davibueno5236@gmail.com";
const EDGE_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const EDGE_VERSION = "2-143.0.3650.75";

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
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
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
      { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token }),
        signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    const uid = String(user?.localId || "");
    if (!uid) return null;
    return { uid, email: String(user?.email || "").trim().toLowerCase() };
  } catch { return null; }
}
// Cache curto da verificação (isolate pode ser reaproveitado):
// falar várias frases seguidas não repete a consulta toda vez.
const ownerCache = new Map();
async function isOwnerRequest(body) {
  const cacheKey = await sha256Hex(
    String(body?.idToken || "") + "|" + normalizeCode(body?.deviceId) +
    "|" + String(body?.email || "").trim().toLowerCase());
  const hit = ownerCache.get(cacheKey);
  if (hit && hit.until > Date.now()) return hit.ok;
  let ok = false;
  const cloud = await verifiedCloudIdentity(body?.idToken);
  if (cloud && cloud.email === OWNER_EMAIL) ok = true;
  const email = String(body?.email || "").trim().toLowerCase();
  const device = normalizeCode(body?.deviceId);
  if (!ok && cloud && cloud.uid) {
    const mark = await redis(["GET", `korwe:owner:uid:${await sha256Hex(cloud.uid)}`]);
    if (mark) ok = true;
  }
  if (!ok && email === OWNER_EMAIL && device.length >= 8 && device.length <= 128) {
    const mark = await redis(["GET", `korwe:owner:dev:${await sha256Hex(device)}`]);
    if (mark && tokensMatch(String(mark), await sha256Hex(email))) ok = true;
  }
  if (ownerCache.size > 64) ownerCache.clear();
  ownerCache.set(cacheKey, { ok, until: Date.now() + (ok ? 10 * 60 * 1000 : 30 * 1000) });
  return ok;
}

// ---- Token Sec-MS-GEC (v2) do serviço de leitura do Edge ----
// O serviço recusa (403) o token antigo; o v2 combina um resumo
// CS64 com um SHA-256 de prefixo fixo. Implementação própria a
// partir do algoritmo público do protocolo; conferida contra o
// valor esperado para um instante fixo no teste 1.0.277.
const SHA_K = [0x428A2F98,0x71374491,0xB5C0FBCF,0xE9B5DBA5,0x3956C25B,0x59F111F1,0x923F82A4,0xAB1C5ED5,0xD807AA98,0x12835B01,0x243185BE,0x550C7DC3,0x72BE5D74,0x80DEB1FE,0x9BDC06A7,0xC19BF174,0xE49B69C1,0xEFBE4786,0x0FC19DC6,0x240CA1CC,0x2DE92C6F,0x4A7484AA,0x5CB0A9DC,0x76F988DA,0x983E5152,0xA831C66D,0xB00327C8,0xBF597FC7,0xC6E00BF3,0xD5A79147,0x06CA6351,0x14292967,0x27B70A85,0x2E1B2138,0x4D2C6DFC,0x53380D13,0x650A7354,0x766A0ABB,0x81C2C92E,0x92722C85,0xA2BFE8A1,0xA81A664B,0xC24B8B70,0xC76C51A3,0xD192E819,0xD6990624,0xF40E3585,0x106AA070,0x19A4C116,0x1E376C08,0x2748774C,0x34B0BCB5,0x391C0CB3,0x4ED8AA4A,0x5B9CCA4F,0x682E6FF3,0x748F82EE,0x78A5636F,0x84C87814,0x8CC70208,0x90BEFFFA,0xA4506CEB,0xBEF9A3F7,0xC67178F2];
const SHA_INIT = [0x6A09E667,0xBB67AE85,0x3C6EF372,0xA54FF53A,0x510E527F,0x9B05688C,0x1F83D9AB,0x5BE0CD19];
const SHA_STATE = [0xFD9FBEA2,0x91243CE7,0xBE499094,0xCD2E1E0A,0x6C006F49,0x04BD35AB,0xFEB0A7E4,0x03EFFBD2];
const SHA_SCHED = [0xEB24BF9E,0x1558691F,0xA0C09EE2,0x0CFA32BA,0xA622EE8C,0xD1DD9491,0xC0DD25A0,0xF9E70AB6,0xF0C31573,0x7058CE4E,0x7188E606,0x00E5AB33,0xD258B060,0x72766564];
const CS64_COEF = [[0xE82E91B1,0xB32700D0],[0x44DE24C6,0x88DFF51D],[0x3BEB65BC,0x29514038],[0xC89C5933,0xB328CBDF],[0x8D1EC211,0xD405B4D5],[0x314EF5D5,0x26E55F3C],[0xE92491B1,0x607801C6],[0xF0A5B9D5,0x82B2C1FB],[0x06064CF3,0xFA51A3DA],[0xDA79FA60,0x207CC464],[0xBED20560,0x3C3C74F3],[0x89F9C9F8,0xD2D14B61],[0x35FA38C6,0xBB04A2C1],[0xCB49E3C6,0xC5626167]];
const rol16 = (v) => (((v << 16) | (v >>> 16)) >>> 0);
const sigma0 = (v) => (((v >>> 7) ^ (v << 25) ^ (v >>> 18) ^ (v << 14) ^ (v >>> 3)) >>> 0);
const sigma1 = (v) => (((v >>> 17) ^ (v << 15) ^ (v >>> 19) ^ (v << 13) ^ (v >>> 10)) >>> 0);
const rotr = (v, n) => (((v >>> n) | (v << (32 - n))) >>> 0);
function shaRounds(state, words, first, constants) {
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = first; i < 64; i++) {
    const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) +
      ((e & f) ^ (~e & g)) + constants[i] + words[i]) >>> 0;
    const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) +
      ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0;
    d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}
function shaExpand(words, first = 16) {
  for (let i = first; i < 64; i++) {
    words[i] = (sigma1(words[i - 2]) + words[i - 7] +
      sigma0(words[i - 15]) + words[i - 16]) >>> 0;
  }
}
function shaInitState(data) {
  const words = new Array(14).fill(0);
  words.push(((data[0] << 16) | (data[1] << 8) | data[2]) >>> 0);
  words.push(((data[3] << 24) | (data[4] << 16) | (data[5] << 8) | data[6]) >>> 0);
  for (let i = 16; i < 30; i++) {
    let value = SHA_SCHED[i - 16];
    if (i - 2 >= 14)
      value += i === 16 ? ((sigma1(words[i - 2]) ^ 0x000B92C0) >>> 0) : sigma1(words[i - 2]);
    if (i - 7 >= 14) value += words[i - 7];
    if (i - 15 >= 14)
      value += i === 29 ? ((sigma0(words[i - 15]) ^ 0x059C0B80) >>> 0) : sigma0(words[i - 15]);
    words.push(value >>> 0);
  }
  words.push((sigma1(words[28]) + words[23] + sigma0(words[15]) +
    words[14] + 0xC9DC06A7 - SHA_K[14]) >>> 0);
  shaExpand(words, 31);
  const blockK = SHA_K.slice(); blockK[14] = 0xC9DC06A7;
  const working = shaRounds(SHA_STATE, words, 14, blockK);
  return SHA_INIT.map((x, i) => (x + working[i]) >>> 0);
}
function shaDigestPrefixed(data) {
  const length = 57 + data.length;
  const rest = [...data.slice(7), 0x80];
  while (((rest.length + 8) % 64) !== 0) rest.push(0);
  const bitLen = length * 8;
  for (let i = 7; i >= 0; i--)
    rest.push(Math.floor(bitLen / Math.pow(2, i * 8)) % 256);
  let state = shaInitState(data.slice(0, 7));
  for (let off = 0; off < rest.length; off += 64) {
    const words = [];
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      words.push(((rest[j] << 24) | (rest[j + 1] << 16) |
        (rest[j + 2] << 8) | rest[j + 3]) >>> 0);
    }
    shaExpand(words);
    const working = shaRounds(state, words, 0, SHA_K);
    state = state.map((x, i) => (x + working[i]) >>> 0);
  }
  const out = new Uint8Array(32);
  state.forEach((w, i) => {
    out[i * 4] = w >>> 24; out[i * 4 + 1] = w >>> 16;
    out[i * 4 + 2] = w >>> 8; out[i * 4 + 3] = w;
  });
  return out;
}
function cs64Digest(data, digest) {
  const dv = new DataView(digest.buffer, digest.byteOffset, 32);
  const keyA = (dv.getUint32(0, true) | 1) >>> 0;
  const keyB = (dv.getUint32(4, true) | 1) >>> 0;
  const mul = (a, b) => Math.imul(a, b) >>> 0;
  const factors = [mul(keyA, 0x82893933), mul(keyB, 0x82893933)];
  const terms = CS64_COEF.map((c, i) => mul(c[0], factors[i % 2]));
  const offsets = CS64_COEF.map((c) => c[1]);
  const src = [0, ...data];
  while (src.length % 4) src.push(0);
  const words = [];
  for (let i = 0; i < src.length; i += 4)
    words.push((src[i] | (src[i + 1] << 8) | (src[i + 2] << 16) |
      (src[i + 3] << 24)) >>> 0);
  if (words.length % 2) words.push(0);
  words.forEach((word, index) => {
    let term = mul(word, index % 2 === 0 ? keyA : keyB);
    let offset = mul(rol16(word), index % 2 === 0 ? 0xEF0569FB : 0xC31713DB);
    if (index === 0) {
      term = (term + mul(0xF2F90B1A, factors[0])) >>> 0;
      offset = (offset + 0x0B1A0000) >>> 0;
    }
    terms.push(term); offsets.push(offset);
  });
  let swapAcc = 0, swapLast = 0, state = 0, acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i], y = terms[i + 1];
    let t = rol16((offsets[i] + x) >>> 0);
    let q = mul(t, 0x76F50F34);
    swapAcc = (swapAcc + ((mul(rol16(q), 0xC3EFEA97) + q) >>> 0)) >>> 0;
    t = rol16((offsets[i + 1] + y) >>> 0);
    q = mul(t, 0x1881CE3C);
    swapLast = (mul(rol16(q), 0x35BD1EC9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;
    state = (mul(state, keyA) + x) >>> 0;
    state = mul(rol16(state), 0xCF98B111);
    state = mul(rol16(state), 0x87085B9F);
    state = mul(rol16(state), 0x12CEB96D);
    state = mul(rol16(state), 0x257E1D83);
    acc = (acc + state) >>> 0;
    t = (mul(state, keyB) + y) >>> 0;
    t = mul(rol16(t), 0xA27416F5);
    t = mul(rol16(t), 0xD38396FF);
    state = mul(rol16(mul(rol16(t), 0x7C932B89)), 0xBFA49F69);
    acc = (acc + state) >>> 0;
  }
  return [(swapLast ^ state) >>> 0, (swapAcc ^ acc) >>> 0];
}
export function secMsGec(unixSeconds) {
  let ticks = unixSeconds + 11644473600;
  ticks -= ticks % 300;
  ticks *= 1e7;
  const data = new TextEncoder().encode(`${ticks.toFixed(0)}${EDGE_TOKEN}`);
  const digest = shaDigestPrefixed(data);
  const [c1, c2] = cs64Digest(data, digest);
  const le = (w) => [w & 255, (w >>> 8) & 255, (w >>> 16) & 255, (w >>> 24) & 255]
    .map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const hex = [...digest].map((b) => b.toString(16).padStart(2, "0"))
    .join("").toUpperCase();
  return `${le(c1)}${le(c2)}-${hex}`;
}

function escapeSsml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
export function pitchPercent(pitch) {
  const p = Math.max(0.5, Math.min(1.5, Number(pitch) || 1));
  return Math.round((p - 1) * 100);
}

// Gera o MP3 da Thalita (timbre substituto Ava) já com o pitch
// da barra aplicado no serviço. fetchImpl injetável p/ teste.
export async function edgeSynthesize(text, pitch, fetchImpl = fetch) {
  const conn = crypto.randomUUID().replaceAll("-", "");
  const url = "https://speech.platform.bing.com/consumer/speech/" +
    "synthesize/readaloud/edge/v1?TrustedClientToken=" + EDGE_TOKEN +
    "&Sec-MS-GEC=" + secMsGec(Date.now() / 1000) +
    "&Sec-MS-GEC-Version=" + EDGE_VERSION + "&ConnectionId=" + conn;
  const muid = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const resp = await fetchImpl(url, {
    headers: {
      "Upgrade": "websocket",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 " +
        "Safari/537.36 Edg/143.0.0.0",
      "Origin": "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
      "Pragma": "no-cache",
      "Cache-Control": "no-cache",
      "Accept-Encoding": "gzip, deflate, br, zstd",
      "Accept-Language": "en-US,en;q=0.9",
      "Cookie": `muid=${muid};`,
    },
  });
  const ws = resp && resp.webSocket;
  if (!ws) {
    const status = resp ? resp.status : 0;
    throw new Error("serviço de voz do Edge recusou a conexão" +
      (status ? " (HTTP " + status + ")" : ""));
  }
  ws.accept();
  const pct = pitchPercent(pitch);
  const sign = pct >= 0 ? "+" : "";
  const ssml = "<speak version='1.0' " +
    "xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='pt-BR'>" +
    "<voice name='en-US-AvaMultilingualNeural'>" +
    `<prosody pitch='${sign}${pct}%' rate='+0%' volume='+0%'>` +
    escapeSsml(text) + "</prosody></voice></speak>";
  return await new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => finish(new Error(
      "serviço de voz do Edge demorou demais")), 25000);
    function finish(err, buf) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      if (err) reject(err); else resolve(buf);
    }
    ws.addEventListener("message", (ev) => {
      if (typeof ev.data === "string") {
        if (ev.data.includes("Path:turn.end")) {
          const total = chunks.reduce((n, c) => n + c.byteLength, 0);
          if (!total) {
            finish(new Error("serviço de voz do Edge não devolveu áudio"));
            return;
          }
          const out = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) { out.set(new Uint8Array(c), off); off += c.byteLength; }
          finish(null, out);
        }
        return;
      }
      const buf = new Uint8Array(ev.data);
      if (buf.byteLength < 2) return;
      const headerLen = (buf[0] << 8) | buf[1];
      const header = new TextDecoder().decode(buf.subarray(2, 2 + headerLen));
      if (header.includes("Path:audio"))
        chunks.push(buf.slice(2 + headerLen).buffer);
    });
    ws.addEventListener("error", () =>
      finish(new Error("falha na conexão com o serviço de voz do Edge")));
    ws.addEventListener("close", () => {
      if (!settled)
        finish(new Error("serviço de voz do Edge fechou sem entregar o áudio"));
    });
    const ts = new Date().toISOString().replace(/\.\d+Z$/, "");
    ws.send(`X-Timestamp:${ts}\r\n` +
      "Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n" +
      '{"context":{"synthesis":{"audio":{"metadataoptions":' +
      '{"sentenceBoundaryEnabled":false,"wordBoundaryEnabled":false},' +
      '"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}');
    ws.send(`X-RequestId:${conn}\r\nContent-Type:application/ssml+xml\r\n` +
      `X-Timestamp:${ts}Z\r\nPath:ssml\r\n\r\n${ssml}`);
  });
}

export async function handler(req) {
  const origin = req.headers.get("origin") || "";
  if (origin && !originAllowed(req, origin))
    return json(403, { success: false, error: "Origem não permitida.",
      code: "origin_not_allowed" }, "");
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    } });
  }
  if (req.method !== "POST")
    return json(405, { success: false, error: "Método não permitido.",
      code: "method_not_allowed" }, origin);
  let body = {};
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 32 * 1024)
      return json(413, { success: false, error: "Pedido grande demais.",
        code: "body_too_large" }, origin);
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  } catch { body = {}; }
  const text = String(body.text || "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!text)
    return json(400, { success: false, error: "Texto vazio.",
      code: "text_required" }, origin);
  if (!(await isOwnerRequest(body)))
    return json(403, { success: false,
      error: "Só a conta verificada do dono pode gerar a voz com pitch.",
      code: "owner_required" }, origin);
  try {
    const audio = await edgeSynthesize(text, body.pitch);
    return new Response(audio, { status: 200, headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
      ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
    } });
  } catch (e) {
    return json(502, { success: false,
      error: String((e && e.message) || "falha ao gerar a voz"),
      code: "tts_failed" }, origin);
  }
}
