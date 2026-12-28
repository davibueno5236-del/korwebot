// KorweBot — transcrição de áudio curto no servidor (1.0.172)
// O reconhecimento de voz do navegador (Edge/Chrome) falha com
// erro "network" mesmo com internet normal, e a conversa por voz
// morria sem ouvir nada. Este endpoint transcreve o áudio que o
// site já captou: primeiro Fish Audio Transcribe 2 Pro gratuito no
// OpenRouter (1.0.312; Groq deu 401 e Gemini 429 para o Davi),
// depois Whisper na Groq e Gemini ouvindo o áudio. Chaves só nas
// variáveis de ambiente da Vercel, nunca neste arquivo.

const AUDIO_MIMES = ["audio/webm", "audio/ogg", "audio/mpeg", "audio/mp3",
  "audio/wav", "audio/x-wav", "audio/mp4", "audio/m4a", "audio/aac", "audio/flac"];
const EXT = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3",
  "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav",
  "audio/mp4": "mp4", "audio/m4a": "m4a", "audio/aac": "aac", "audio/flac": "flac" };

function originAllowed(req, origin) {
  if (!origin) return true;
  try {
    const o = new URL(origin);
    const self = new URL(req.url);
    return o.host === self.host || (o.hostname === "korwebot.pages.dev" || o.hostname === "korwebot.vercel.app") ||
      o.hostname === "localhost" || o.hostname === "127.0.0.1";
  } catch { return false; }
}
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

const hits = new Map();
function rateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (list.length >= 120) { hits.set(key, list); return true; }
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return false;
}




async function tryCloudflareWhisper(env, bytes, dataB64, language, diag) {
  const ai = env && env.AI;
  if (!ai || typeof ai.run !== "function") { diag.push("cloudflare:sem-binding"); return null; }
  const lang = String(language || "pt-BR").slice(0, 2).toLowerCase();
  try {
    const out = await ai.run("@cf/openai/whisper-large-v3-turbo", {
      audio: dataB64, task: "transcribe",
      language: /^[a-z]{2}$/.test(lang) ? lang : "pt", vad_filter: true,
    });
    const text = String(out?.text || out?.transcription || "").trim();
    if (text) return { text, via: "cloudflare-whisper-large-v3-turbo" };
    diag.push("cloudflare:vazio");
  } catch (e) { diag.push("cloudflare:" + String(e?.message || e?.name || "erro").slice(0, 40)); }
  try {
    const out = await ai.run("@cf/openai/whisper", { audio: [...bytes] });
    const text = String(out?.text || "").trim();
    if (text) return { text, via: "cloudflare-whisper" };
    diag.push("cloudflare-whisper:vazio");
  } catch (e) { diag.push("cloudflare-whisper:" + String(e?.message || e?.name || "erro").slice(0, 40)); }
  return null;
}

async function tryOpenRouterAudioChat(env, dataB64, mime, language, hint, diag) {
  const key = String(env.OPENROUTER_API_KEY || "").trim();
  if (!key) { diag.push("openrouter-audio:sem-chave"); return null; }
  const format = EXT[mime] || "webm";
  for (const model of ["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free", "openrouter/free"]) {
    let up;
    try {
      up = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model, temperature: 0, max_tokens: 512,
          messages: [{ role: "user", content: [
            { type: "text", text: "Transcreva exatamente o que foi falado neste áudio, em " + (language || "pt-BR") + ". Responda somente com a transcrição, sem comentários. Se não houver fala clara, responda apenas: [silêncio]" + (hint ? " Se ouvir o nome " + hint + ", escreva " + hint + "." : "") },
            { type: "input_audio", input_audio: { data: dataB64, format } },
          ] }],
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch (e) { diag.push("openrouter-audio:" + (e && e.name ? e.name : "rede")); continue; }
    if (!up.ok) { diag.push("openrouter-audio:http-" + up.status); try { await up.text(); } catch {} continue; }
    const data = await up.json().catch(() => null);
    const text = String(data?.choices?.[0]?.message?.content || "").trim();
    if (!text) { diag.push("openrouter-audio:vazio"); continue; }
    return { text, via: "openrouter-audio:" + model };
  }
  return null;
}

async function tryOpenRouterTranscribe(env, dataB64, mime, language, hint, diag) {
  const key = String(env.OPENROUTER_API_KEY || "").trim();
  if (!key) { diag.push("openrouter:sem-chave"); return null; }
  const format = EXT[mime] || "webm";
  const lang = String(language || "pt-BR").slice(0, 2).toLowerCase();
  let up;
  try {
    up = await fetch("https://openrouter.ai/api/v1/audio/transcriptions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "fish-audio/transcribe-2-pro:free",
        input_audio: { data: dataB64, format },
        language: /^[a-z]{2}$/.test(lang) ? lang : "pt",
        temperature: 0,
        ...(hint ? { prompt: hint } : {}),
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) { diag.push("openrouter:" + (e && e.name ? e.name : "rede")); return null; }
  if (!up.ok) { diag.push("openrouter:http-" + up.status); try { await up.text(); } catch {} return null; }
  const data = await up.json().catch(() => null);
  const text = String(data?.text || data?.transcript || "").trim();
  if (!text) { diag.push("openrouter:vazio"); return null; }
  return { text, via: "openrouter-fish-transcribe-2-pro-free" };
}

async function tryGroqWhisper(env, bytes, mime, language, hint, diag) {
  const key = String(env.GROQ_API_KEY || "").trim();
  if (!key) { diag.push("groq:sem-chave"); return null; }
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), "audio." + (EXT[mime] || "webm"));
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "json");
  form.append("temperature", "0");
  const lang = String(language || "pt-BR").slice(0, 2).toLowerCase();
  if (/^[a-z]{2}$/.test(lang)) form.append("language", lang);
  // 1.0.207: prompt era a frase "O nome de chamada pode soar como
  // X." e o Whisper, em silêncio/ruído, devolvia o próprio prompt
  // como se fosse fala da pessoa (acordava a IA do nada). Agora o
  // prompt é só o nome, sem frase de sistema para vazar.
  if (hint) form.append("prompt", hint);
  let up;
  try {
    up = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${key}` },
      body: form,
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) { diag.push("groq:" + (e && e.name ? e.name : "rede")); return null; }
  if (!up.ok) { diag.push("groq:http-" + up.status); try { await up.text(); } catch {} return null; }
  const data = await up.json().catch(() => null);
  const text = String(data?.text || "").trim();
  if (!text) { diag.push("groq:vazio"); return null; }
  return { text, via: "groq-whisper" };
}

async function tryGeminiAudio(env, dataB64, mime, language, hint, diag) {
  const key = String(env.GEMINI_API_KEY || "").trim();
  if (!key) { diag.push("gemini:sem-chave"); return null; }
  const payload = {
    systemInstruction: { parts: [{ text: "Você transcreve áudio. Responda SOMENTE com a transcrição exata do que foi falado, sem comentários. Se não houver fala clara, responda apenas: [silêncio]" }] },
    contents: [{ role: "user", parts: [
      { text: "Transcreva exatamente o que foi falado neste áudio, em " + (language || "pt-BR") + "." +
        (hint ? " Se ouvir o nome " + hint + ", escreva " + hint + "." : "") },
      { inlineData: { mimeType: mime, data: dataB64 } },
    ] }],
    generationConfig: { maxOutputTokens: 512, temperature: 0 },
  };
  for (const model of ["gemini-3.5-flash", "gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.6-flash", "gemini-2.5-flash-lite"]) {
    let up;
    try {
      up = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) { diag.push(model + ":" + (e && e.name ? e.name : "rede")); continue; }
    if (!up.ok) { diag.push(model + ":http-" + up.status); try { await up.text(); } catch {} continue; }
    const data = await up.json().catch(() => null);
    const text = (data?.candidates?.[0]?.content?.parts || []).map((x) => x?.text || "").join("").trim();
    if (!text) { diag.push(model + ":vazio"); continue; }
    return { text, via: model };
  }
  return null;
}

export async function handler(req) {
  const env = process.env;
  const origin = req.headers.get("origin") || "";
  if (!originAllowed(req, origin))
    return json(req, 403, { error: "Origem não permitida.", code: "forbidden_origin" }, origin);
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: corsHeaders(req, origin) });
  if (req.method !== "POST")
    return json(req, 405, { error: "Método não permitido.", code: "method_not_allowed" }, origin);
  if (rateLimited(req))
    return json(req, 429, { error: "Muitas transcrições seguidas. Aguarde um minuto.", code: "rate_limited" }, origin);

  let body;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > 4 * 1024 * 1024)
      return json(req, 413, { error: "Áudio grande demais.", code: "body_too_large" }, origin);
    body = JSON.parse(raw || "{}");
  } catch { return json(req, 400, { error: "Pedido inválido.", code: "bad_request" }, origin); }

  const deviceId = String(body?.deviceId || "").slice(0, 128);
  if (!/^[A-Za-z0-9._-]{8,128}$/.test(deviceId))
    return json(req, 400, { error: "Pedido inválido.", code: "bad_request" }, origin);
  const mime = String(body?.mime || "").split(";")[0].trim().toLowerCase();
  const data = String(body?.data || "").replace(/\s/g, "");
  if (!AUDIO_MIMES.includes(mime) || !data || data.length > 3600000 ||
      !/^[A-Za-z0-9+/=]+$/.test(data))
    return json(req, 400, { error: "Áudio inválido.", code: "bad_audio" }, origin);
  const language = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(String(body?.language || ""))
    ? String(body.language) : "pt-BR";
  const hint = String(body?.hint || "").replace(/[^\p{L}\p{N} ]/gu, "").trim().slice(0, 40);

  let bytes;
  try { bytes = Buffer.from(data, "base64"); }
  catch { return json(req, 400, { error: "Áudio inválido.", code: "bad_audio" }, origin); }
  if (!bytes.length)
    return json(req, 400, { error: "Áudio vazio.", code: "bad_audio" }, origin);

  const started = Date.now();
  const diag = [];
  const result = (await tryCloudflareWhisper(env, bytes, data, language, diag)) ||
    (await tryOpenRouterAudioChat(env, data, mime, language, hint, diag)) ||
    (await tryOpenRouterTranscribe(env, data, mime, language, hint, diag)) ||
    (await tryGroqWhisper(env, bytes, mime, language, hint, diag)) ||
    (await tryGeminiAudio(env, data, mime, language, hint, diag));
  if (!result) {
    console.warn("korwebot transcribe: todos falharam", diag.join(","));
    return json(req, 502, {
      error: "O servidor de transcrição não respondeu agora.",
      code: "transcribe_failed", diag: diag.slice(0, 6),
    }, origin);
  }
  // Frase de sistema/prompt nunca é fala da pessoa (1.0.207):
  // se o modelo devolver o prompt ou variante, é silêncio.
  const normOut = result.text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const systemPhrase = /nome de chamada pode soar como/.test(normOut) ||
    /^\s*(transcreva|o nome de chamada)\b/.test(normOut);
  const silence = /^\[sil/i.test(result.text) || systemPhrase;
  return json(req, 200, {
    text: silence ? "" : result.text, silence,
    via: result.via, ms: Date.now() - started, diag: diag.slice(0, 6),
  }, origin);
}

