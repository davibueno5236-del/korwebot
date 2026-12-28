// KorweBot — voz da Quinta-Feira gerada no servidor (1.0.332).
// Ordem do Davi (2026-12-28): a voz dela com toque de eco de
// sala do Homem de Ferro e efeito de estar dentro de uma lata
// de Coca. A voz do navegador (speechSynthesis) não entrega o
// áudio para a página processar, então o servidor gera o áudio
// da mesma voz (Thalita, timbre substituto AvaMultilingual —
// a Microsoft retirou a Thalita do serviço) e o navegador
// aplica o efeito (eco de sala + lata) ao tocar. Se a geração
// falhar, o cliente avisa na tela e fala com a voz do
// navegador, sem fingir o efeito.

import { originAllowed } from "../_lib.js";

const EDGE_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const hits = new Map();
function rateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "")
    .split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const list = (hits.get(key) || []).filter((x) => now - x < 60000);
  if (list.length >= 90) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return false;
}
function escXml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
async function edgeTts(text, ratePct) {
  const id = crypto.randomUUID().replace(/-/g, "");
  // Assinatura que o serviço passou a exigir (Sec-MS-GEC):
  // hash do relógio arredondado a 5 minutos + token.
  let ticks = (BigInt(Math.floor(Date.now() / 1000)) + 11644473600n) *
    10000000n;
  ticks -= ticks % 3000000000n;
  const gecBuf = await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(String(ticks) + EDGE_TOKEN));
  const gec = [...new Uint8Array(gecBuf)]
    .map((x) => x.toString(16).padStart(2, "0")).join("").toUpperCase();
  const url = "https://speech.platform.bing.com/consumer/speech/" +
    "synthesize/readaloud/edge/v1?TrustedClientToken=" + EDGE_TOKEN +
    "&Sec-MS-GEC=" + gec + "&Sec-MS-GEC-Version=1-131.0.2903.112" +
    "&ConnectionId=" + id;
  const resp = await fetch(url, {
    headers: {
      Upgrade: "websocket",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) " +
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 " +
        "Safari/537.36 Edg/131.0.0.0",
      Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
      Cookie: "muid=" + crypto.randomUUID().replace(/-/g, "").toUpperCase() + ";",
    },
  });
  const ws = resp.webSocket;
  if (!ws) throw new Error("sem websocket (" + resp.status + ")");
  ws.accept();
  const ts = new Date().toISOString();
  const chunks = [];
  let total = 0;
  const done = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("tempo esgotado")), 25000);
    ws.addEventListener("message", (ev) => {
      if (typeof ev.data === "string") {
        if (ev.data.includes("turn.end")) {
          clearTimeout(timer); resolve();
        }
        return;
      }
      const buf = new Uint8Array(ev.data);
      if (buf.length < 2) return;
      const hl = (buf[0] << 8) | buf[1];
      const head = new TextDecoder().decode(buf.subarray(2, 2 + hl));
      if (head.includes("Path:audio")) {
        const part = buf.subarray(2 + hl);
        chunks.push(part); total += part.length;
      }
    });
    ws.addEventListener("error", () => {
      clearTimeout(timer); reject(new Error("erro na conexão de voz"));
    });
    ws.addEventListener("close", () => {
      clearTimeout(timer);
      if (total > 0) resolve();
      else reject(new Error("conexão de voz fechou sem áudio"));
    });
  });
  ws.send("X-Timestamp:" + ts + "\r\nContent-Type:application/json; " +
    "charset=utf-8\r\nPath:speech.config\r\n\r\n" +
    JSON.stringify({ context: { synthesis: { audio: {
      metadataoptions: { sentenceBoundaryEnabled: "false",
        wordBoundaryEnabled: "false" },
      outputFormat: "audio-24khz-48kbitrate-mono-mp3" } } } }));
  const rate = (ratePct >= 0 ? "+" : "") + Math.round(ratePct) + "%";
  const ssml = "<speak version='1.0' " +
    "xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='pt-BR'>" +
    "<voice name='en-US-AvaMultilingualNeural'>" +
    "<prosody pitch='+0Hz' rate='" + rate + "' volume='+0%'>" +
    escXml(text) + "</prosody></voice></speak>";
  ws.send("X-RequestId:" + id + "\r\nContent-Type:application/ssml+xml\r\n" +
    "X-Timestamp:" + ts + "Z\r\nPath:ssml\r\n\r\n" + ssml);
  try { await done; } finally { try { ws.close(); } catch (e) {} }
  if (!total) throw new Error("áudio vazio");
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return out;
}
export async function handler(req) {
  const origin = req.headers.get("Origin") || "";
  if (req.method !== "POST")
    return new Response(JSON.stringify({ success: false,
      error: "método não aceito" }),
      { status: 405, headers: { "Content-Type": "application/json" } });
  if (!originAllowed(req, origin))
    return new Response(JSON.stringify({ success: false,
      error: "origem não aceita" }),
      { status: 403, headers: { "Content-Type": "application/json" } });
  if (rateLimited(req))
    return new Response(JSON.stringify({ success: false,
      error: "muitas frases seguidas, espera um pouco" }),
      { status: 429, headers: { "Content-Type": "application/json" } });
  let body = {};
  try { body = await req.json(); } catch (e) {}
  const text = String(body.text || "").replace(/\s+/g, " ").trim()
    .slice(0, 900);
  if (!text)
    return new Response(JSON.stringify({ success: false,
      error: "texto vazio" }),
      { status: 400, headers: { "Content-Type": "application/json" } });
  const rate = Math.max(0.5, Math.min(3, Number(body.rate) || 1.3));
  try {
    const audio = await edgeTts(text, (rate - 1) * 100);
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
        ...(origin ? { "Access-Control-Allow-Origin": origin,
          Vary: "Origin" } : {}),
      },
    });
  } catch (err) {
    return new Response(JSON.stringify({ success: false,
      error: "geração de voz falhou: " +
        String((err && err.message) || err) }),
      { status: 502, headers: { "Content-Type": "application/json" } });
  }
}
