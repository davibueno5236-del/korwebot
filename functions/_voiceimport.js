// KorweBot 1.0.201 — voz importada/clonada (só dono verificado).
// A amostra fica no Redis do servidor e vai como referência
// (input_references) ao Fish Audio gratuito via OpenRouter a
// cada fala: clonagem por referência, sem treino permanente
// nem promessa de perfeição. Sem voz fixa: se o provedor
// recusar/limitar, o cliente cai para William dizendo o motivo.
// Nenhuma chave neste arquivo — só variáveis de ambiente.

export function importedStyledText(text) {
  return String(text || "").replace(/\s+/g, " ").trim()
    .replace(/([.!?…])\s+(?=[A-ZÀ-ÖØ-Þ"“])/g, "$1 ");
}

export function validateMp3Base64(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  if (!clean || clean.length > 2_900_000) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(clean)) return null;
  let buf;
  try { buf = Buffer.from(clean, "base64"); } catch { return null; }
  if (buf.length < 3000 || buf.length > 2 * 1024 * 1024) return null;
  const id3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const frame = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  if (!id3 && !frame) return null;
  return { base64: clean, bytes: buf.length };
}

export function validateAudioBase64(b64, format) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  if (!clean || clean.length > 2_900_000) return null;
  if (!/^[A-Za-z0-9+/=]+$/.test(clean)) return null;
  let buf;
  try { buf = Buffer.from(clean, "base64"); } catch { return null; }
  if (buf.length < 3000 || buf.length > 2 * 1024 * 1024) return null;
  const id3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const frame = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  const riff = buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WAVE";
  const detected = (id3 || frame) ? "mp3" : riff ? "wav" : null;
  if (!detected || (format && detected !== format)) return null;
  return { base64: clean, bytes: buf.length, format: detected };
}

export const VOICE_LIMIT_COOLDOWN_SEC = 600;

// 429/402 na conta gratuita: tentar outro modelo da MESMA
// conta só queima outra tentativa falha (a cota é compartilhada
// entre os modelos free e tentativa falha conta). Nunca repetir.
export function isQuotaStatus(status) {
  return status === 429 || status === 402;
}

export async function importedVoice(text, sample, opts = {}) {
  const diag = [];
  // Chave própria do dono (transitória, nunca guardada/logada
  // aqui) usa a cota separada da conta dele; sem ela, a do
  // servidor como antes.
  const ownKey = String(opts.apiKey || "").trim();
  const key = ownKey || String(process.env.OPENROUTER_API_KEY || "").trim();
  if (!key) { diag.push("openrouter:sem-chave"); return { result: null, diag, requests: 0 }; }
  if (!sample?.audioBase64) { diag.push("sem-amostra"); return { result: null, diag, requests: 0 }; }
  const references = [
    { type: "input_audio",
      input_audio: { data: sample.audioBase64, format: sample.format === "wav" ? "wav" : "mp3" } },
  ];
  if (sample.transcript)
    references.push({ type: "text", text: String(sample.transcript).slice(0, 1000) });
  const started = Date.now();
  const doFetch = opts.fetchImpl || fetch;
  const timeoutMs = Number(opts.timeoutMs) || 25000;
  let requests = 0;
  // 1.0.201: UM pedido por frase no caminho normal. Sem corrida
  // paralela de modelos (antes o segundo disparava após 3,5 s
  // mesmo com o primeiro pendente e podia gastar 2 pedidos
  // gratuitos por frase). O segundo modelo só entra se o
  // primeiro falhar por indisponível/timeout/5xx/404 — nunca
  // após 429/402, que é limite da conta inteira.
  const attempt = async (model) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    requests++;
    try {
      const res = await doFetch("https://openrouter.ai/api/v1/audio/speech", {
        method: "POST",
        headers: { "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://korwebot.pages.dev", "X-Title": "KorweBot" },
        body: JSON.stringify({ model, input: text, response_format: "mp3",
          input_references: references,
          instructions: "Fale em português brasileiro com a mesma voz " +
            "da referência, dicção profissional de filme, ritmo " +
            "natural sem arrastar, pausas curtas entre as frases." }),
        signal: ctrl.signal });
      if (!res.ok) {
        diag.push(model + ":http-" + res.status);
        try { await res.text(); } catch {}
        return { ok: false, status: res.status };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000) { diag.push(model + ":vazio"); return { ok: false, status: 502 }; }
      diag.push(model + ":referencia-mp3-importada:" + (Date.now()-started) + "ms");
      return { ok: true, result: { buf, mime: "audio/mpeg",
        via: "openrouter-" + model + "-voz-importada" } };
    } catch (e) {
      const timedOut = e?.name === "AbortError";
      diag.push(model + ":" + (timedOut ? "timeout" : (e?.name || "rede")));
      return { ok: false, status: timedOut ? 504 : 502 };
    } finally { clearTimeout(timer); }
  };
  const attemptFishNative = async (fishKey) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    requests++;
    try {
      const res = await doFetch("https://api.fish.audio/v1/tts", {
        method: "POST",
        headers: { "Authorization": `Bearer ${fishKey}`,
          "Content-Type": "application/json", "model": "s3-pro-free" },
        body: JSON.stringify({ text, format: "mp3",
          references: [{ audio: sample.audioBase64,
            text: String(sample.transcript || "").slice(0, 1000) }] }),
        signal: ctrl.signal });
      if (!res.ok) {
        diag.push("fish-direto:http-" + res.status);
        try { await res.text(); } catch {}
        return { ok: false, status: res.status };
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000) { diag.push("fish-direto:vazio"); return { ok: false, status: 502 }; }
      diag.push("fish-direto:s3-pro-free:referencia-mp3-importada:" + (Date.now()-started) + "ms");
      return { ok: true, result: { buf, mime: "audio/mpeg",
        via: "fish-direto-s3-pro-free-voz-importada" } };
    } catch (e) {
      const timedOut = e?.name === "AbortError";
      diag.push("fish-direto:" + (timedOut ? "timeout" : (e?.name || "rede")));
      return { ok: false, status: timedOut ? 504 : 502 };
    } finally { clearTimeout(timer); }
  };
  // 1.0.323 (ordem do Davi): melhor servidor gratuito com menos
  // limite também no timbre. Com FISH_API_KEY no servidor, a rota
  // direta do Fish (modelo s3-pro-free, uso justo, sem o teto de
  // 50 pedidos/dia do OpenRouter gratuito) entra PRIMEIRO; sem a
  // chave, segue o OpenRouter gratuito como antes. A chave é só
  // variável de ambiente, nunca neste arquivo.
  const fishKey = String(process.env.FISH_API_KEY || "").trim();
  if (fishKey && !ownKey) {
    const r = await attemptFishNative(fishKey);
    if (r.ok)
      return { result: r.result, diag: diag.slice(0, 6),
        ms: Date.now() - started, requests, ownKey: false };
    if (isQuotaStatus(r.status))
      return { result: null, diag: diag.slice(0, 6),
        ms: Date.now() - started, requests, limited: true,
        status: r.status, ownKey: false };
    // indisponível/timeout: cai pro OpenRouter gratuito abaixo.
  }
  const models = ["fish-audio/s3-pro:free", "fish-audio/s2.1-pro-free:free"];
  for (const model of models) {
    const r = await attempt(model);
    if (r.ok)
      return { result: r.result, diag: diag.slice(0, 6),
        ms: Date.now() - started, requests, ownKey: !!ownKey };
    if (isQuotaStatus(r.status))
      return { result: null, diag: diag.slice(0, 6),
        ms: Date.now() - started, requests, limited: true,
        status: r.status, ownKey: !!ownKey };
    // 404/5xx/timeout/rede: modelo indisponível, aí sim o outro.
  }
  return { result: null, diag: diag.slice(0, 6),
    ms: Date.now() - started, requests, ownKey: !!ownKey };
}

// Geração com cooldown após limite: durante a janela, nenhum
// pedido novo ao provedor (tentativa falha também conta na
// cota). Frase já no banco nem chega aqui — cache vem antes.
export async function generateWithCooldown({ text, sample, ownKey,
  cooldownKey, kv, fetchImpl, now = () => Date.now() }) {
  let until = 0;
  try { until = Number(await kv.get(cooldownKey)) || 0; } catch {}
  if (until > now()) {
    const err = new Error("voice_limited");
    err.code = "voice_limited";
    err.diag = ["cooldown-ativo"];
    err.cooldownUntil = until;
    err.retryAfterSec = Math.max(1, Math.ceil((until - now()) / 1000));
    err.requests = 0;
    throw err;
  }
  const r = await importedVoice(text, sample,
    { apiKey: ownKey, fetchImpl });
  if (!r.result && r.limited) {
    const cooldownUntil = now() + VOICE_LIMIT_COOLDOWN_SEC * 1000;
    try {
      await kv.set(cooldownKey, String(cooldownUntil),
        VOICE_LIMIT_COOLDOWN_SEC);
    } catch {}
    const err = new Error("voice_limited");
    err.code = "voice_limited";
    err.diag = r.diag;
    err.cooldownUntil = cooldownUntil;
    err.retryAfterSec = VOICE_LIMIT_COOLDOWN_SEC;
    err.requests = r.requests;
    throw err;
  }
  if (!r.result) {
    const err = new Error("voice_failed");
    err.diag = r.diag;
    err.requests = r.requests;
    throw err;
  }
  return r.result.buf;
}
