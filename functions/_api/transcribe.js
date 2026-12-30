// KorweBot — transcrição de áudio curto no servidor (1.0.172;
// 1.0.315: bugs de transcrição corrigidos — silêncio/ruído não
// vira fala inventada, reservas com prazo total curto e o nome
// de chamada vai como dica para o Whisper da Cloudflare).
// O reconhecimento de voz do navegador (Edge/Chrome) falha com
// erro "network" mesmo com internet normal, e a conversa por voz
// morria sem ouvir nada. Este endpoint transcreve o áudio que o
// site já captou: primeiro o Whisper do Workers AI (Cloudflare),
// depois modelos gratuitos de áudio do OpenRouter e, só como
// reserva, Groq (401) e Gemini (429). Chaves só nas variáveis de
// ambiente, nunca neste arquivo.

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




// 1.0.315: o Whisper, em silêncio/ruído, inventa frases prontas
// ("Thank you for watching!", "Obrigado por assistir!", a mesma
// frase repetida em loop) e isso era aceito como fala da pessoa:
// ela respondia ao nada e a frase errada entrava na conversa.
// Aqui essas saídas viram silêncio de verdade, e recusa/comentário
// de modelo de chat ("não consigo transcrever...") não é fala.
function normTranscript(text) {
  return String(text || "").toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
}
function cleanTranscript(raw) {
  let text = String(raw || "").trim()
    .replace(/^transcri[cç][aã]o\s*:\s*/i, "")
    .replace(/^["“]|["”]$/g, "").trim();
  if (!text) return { kind: "silence" };
  const n = normTranscript(text);
  if (/^\[sil/i.test(text) || /^(silencio|sem fala( clara)?|nenhuma fala|nao ha fala( clara)?|audio sem fala)$/.test(n))
    return { kind: "silence" };
  const hallucination =
    /^(thank you( very much| so much)?|thanks( for watching)?|thank you for watching|please subscribe|you)$/.test(n) ||
    /^(obrigad[oa] por assistir|obrigad[oa]( a todos)? por assistir|legendas pela comunidade.*|.*amara org.*|inscreva se no canal)$/.test(n);
  if (hallucination) return { kind: "silence" };
  // Loop de repetição: a mesma frase de 2+ palavras repetida 3+
  // vezes seguidas é invenção do modelo, não fala da pessoa.
  const sentences = text.split(/[.!?…]+/).map(normTranscript).filter(Boolean);
  if (sentences.length >= 3 && sentences.every((s) => s === sentences[0]) &&
      sentences[0].split(" ").length >= 2)
    return { kind: "silence" };
  const words = n.split(" ").filter(Boolean);
  for (let period = 2; period <= 6 && words.length >= period * 4; period++) {
    const unit = words.slice(0, period).join(" ");
    let repeats = 0;
    while (words.slice(repeats * period, repeats * period + period).join(" ") === unit)
      repeats++;
    if (repeats >= 4 && repeats * period >= words.length * 0.8)
      return { kind: "silence" };
  }
  if (/^(desculpe|perdao|sorry|nao consigo|nao posso|i can t|i cannot|como (um )?modelo|o audio (contem|parece|esta|nao)|neste audio|aqui esta)/.test(n))
    return { kind: "bad" };
  return { kind: "text", text };
}
function withTimeout(promise, ms) {
  return Promise.race([promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("tempo-esgotado")), ms))]);
}

async function tryCloudflareWhisper(env, dataB64, language, hint, diag, partial) {
  const ai = env && env.AI;
  if (!ai || typeof ai.run !== "function") { diag.push("cloudflare:sem-binding"); return null; }
  const lang = String(language || "pt-BR").slice(0, 2).toLowerCase();
  // Com VAD primeiro (corta silêncio); se voltar vazio, tenta sem
  // VAD, porque ele também corta voz baixa/longe. Vazio nas duas
  // é silêncio de verdade: NÃO cai no Whisper antigo sem idioma,
  // que inventava "Thank you for watching!" em ruído (1.0.315).
  let sawError = false;
  // 1.0.319: parcial em tempo real faz UMA passagem só (com
  // filtro de silêncio) — a segunda passagem sem filtro dobrava
  // a espera de cada palavra na tela dele.
  for (const vad of (partial ? [true] : [true, false])) {
    try {
      const input = {
        audio: dataB64, task: "transcribe",
        language: /^[a-z]{2}$/.test(lang) ? lang : "pt", vad_filter: vad,
      };
      if (hint) input.initial_prompt = hint;
      const out = await withTimeout(
        ai.run("@cf/openai/whisper-large-v3-turbo", input), 15000);
      const cleaned = cleanTranscript(out?.text || out?.transcription || "");
      if (cleaned.kind === "text")
        return { text: cleaned.text, via: "cloudflare-whisper-large-v3-turbo" };
      if (cleaned.kind === "silence" && String(out?.text || "").trim())
        return { silence: true, via: "cloudflare-whisper-large-v3-turbo" };
      diag.push(vad ? "cloudflare:vazio" : "cloudflare-sem-vad:vazio");
    } catch (e) {
      sawError = true;
      diag.push("cloudflare:" + String(e?.message || e?.name || "erro").slice(0, 40));
    }
  }
  return sawError ? null : { silence: true, via: "cloudflare-whisper-large-v3-turbo" };
}

async function tryOpenRouterAudioChat(env, dataB64, mime, language, hint, diag) {
  const key = String(env.OPENROUTER_API_KEY || "").trim();
  if (!key) { diag.push("openrouter-audio:sem-chave"); return null; }
  const format = EXT[mime] || "webm";
  // 1.0.315: sem "openrouter/free" aqui — o roteador pode cair
  // num modelo só de texto, que ignora o áudio e inventa resposta.
  for (const model of ["nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"]) {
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
        signal: AbortSignal.timeout(12000),
      });
    } catch (e) { diag.push("openrouter-audio:" + (e && e.name ? e.name : "rede")); continue; }
    if (!up.ok) { diag.push("openrouter-audio:http-" + up.status); try { await up.text(); } catch {} continue; }
    const data = await up.json().catch(() => null);
    const cleaned = cleanTranscript(data?.choices?.[0]?.message?.content || "");
    if (cleaned.kind === "silence") return { silence: true, via: "openrouter-audio:" + model };
    if (cleaned.kind !== "text") { diag.push("openrouter-audio:recusa"); continue; }
    return { text: cleaned.text, via: "openrouter-audio:" + model };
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
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) { diag.push("openrouter:" + (e && e.name ? e.name : "rede")); return null; }
  if (!up.ok) { diag.push("openrouter:http-" + up.status); try { await up.text(); } catch {} return null; }
  const data = await up.json().catch(() => null);
  const cleaned = cleanTranscript(data?.text || data?.transcript || "");
  if (cleaned.kind === "silence") return { silence: true, via: "openrouter-fish-transcribe-2-pro-free" };
  if (cleaned.kind !== "text") { diag.push("openrouter:recusa"); return null; }
  return { text: cleaned.text, via: "openrouter-fish-transcribe-2-pro-free" };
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
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) { diag.push("groq:" + (e && e.name ? e.name : "rede")); return null; }
  if (!up.ok) { diag.push("groq:http-" + up.status); try { await up.text(); } catch {} return null; }
  const data = await up.json().catch(() => null);
  const cleaned = cleanTranscript(data?.text || "");
  if (cleaned.kind === "silence") return { silence: true, via: "groq-whisper" };
  if (cleaned.kind !== "text") { diag.push("groq:recusa"); return null; }
  return { text: cleaned.text, via: "groq-whisper" };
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
  for (const model of ["gemini-3.5-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"]) {
    let up;
    try {
      up = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });
    } catch (e) { diag.push(model + ":" + (e && e.name ? e.name : "rede")); continue; }
    if (!up.ok) { diag.push(model + ":http-" + up.status); try { await up.text(); } catch {} continue; }
    const data = await up.json().catch(() => null);
    const cleaned = cleanTranscript(
      (data?.candidates?.[0]?.content?.parts || []).map((x) => x?.text || "").join(""));
    if (cleaned.kind === "silence") return { silence: true, via: model };
    if (cleaned.kind !== "text") { diag.push(model + ":recusa"); continue; }
    return { text: cleaned.text, via: model };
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
  // 1.0.315: prazo total de ~18s. Antes as reservas em fila
  // somavam minutos (20-30s cada), o navegador desistia aos 30s
  // e tentava tudo de novo — a transcrição "falhava" mesmo com
  // um caminho bom esperando na fila.
  const withinBudget = () => Date.now() - started < 18000;
  // 1.0.319: parcial em tempo real só usa o Whisper rápido; se
  // ele não responder, devolve silêncio e a próxima volta (250ms)
  // tenta de novo — reserva lenta aqui atrasaria cada palavra.
  const partial = body?.partial === true;
  // 1.0.361: conversa contínua (fast) — medido ao vivo, o
  // Whisper da Cloudflare levou 5,4s quente e 18,8s frio num
  // áudio de 15s; era o maior gargalo. Na conversa, Groq e
  // Cloudflare transcrevem EM PARALELO e o primeiro texto
  // vence; silêncio de um não mata o outro. Fora da conversa,
  // ordem de antes intacta.
  const fast = body?.fast === true;
  let result = null;
  if (fast) {
    const racers = [
      tryGroqWhisper(env, bytes, mime, language, hint, diag),
      tryCloudflareWhisper(env, data, language, hint, diag, true),
      // 1.0.363: Gemini entra na corrida — fala curta ainda
      // levava 2,3-4,5s só no Whisper medido ao vivo.
      tryGeminiAudio(env, data, mime, language, hint, diag),
    ].map((pr) => pr.catch(() => null));
    result = await new Promise((resolve) => {
      let settled = 0, silenceResult = null;
      for (const pr of racers) pr.then((r) => {
        settled++;
        if (r && r.text) { resolve(r); return; }
        if (r && r.silence && !silenceResult) silenceResult = r;
        if (settled >= racers.length) resolve(silenceResult);
      });
    });
  }
  if (!result && !fast)
    result = await tryCloudflareWhisper(env, data, language, hint, diag, partial);
  if (partial && !result)
    result = { silence: true, via: "cloudflare-whisper-large-v3-turbo" };
  if (!result && withinBudget())
    result = await tryOpenRouterAudioChat(env, data, mime, language, hint, diag);
  if (!result && withinBudget())
    result = await tryOpenRouterTranscribe(env, data, mime, language, hint, diag);
  if (!result && withinBudget())
    result = await tryGroqWhisper(env, bytes, mime, language, hint, diag);
  if (!result && withinBudget())
    result = await tryGeminiAudio(env, data, mime, language, hint, diag);
  if (!result) {
    console.warn("korwebot transcribe: todos falharam", diag.join(","));
    return json(req, 502, {
      error: "O servidor de transcrição não respondeu agora.",
      code: "transcribe_failed", diag: diag.slice(0, 8),
    }, origin);
  }
  if (result.silence) {
    return json(req, 200, {
      text: "", silence: true, via: result.via,
      ms: Date.now() - started, diag: diag.slice(0, 8),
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
    via: result.via, ms: Date.now() - started, diag: diag.slice(0, 8),
  }, origin);
}

