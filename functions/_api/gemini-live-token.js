// KorweBot 1.0.366 — token efêmero do Gemini Live (conversa ao vivo).
// Só a conta verificada do dono (mesmo critério de update-request):
// e-mail digitado nunca basta. A GEMINI_API_KEY do servidor nunca sai
// daqui: o navegador recebe só um token de uso único, válido por
// 30 minutos para a sessão já aberta e 2 minutos para começar.
import { redis, originAllowed, tokensMatch } from "../_lib.js";

const OWNER_EMAIL = "davibueno5236@gmail.com";
export const LIVE_MODEL = "gemini-live-1";
// 1.0.369: com token efêmero (BidiGenerateContentConstrained) o Google
// ignora campos do setup do cliente que não estejam travados nas
// constraints do token — por isso a voz escolhida precisa vir aqui,
// senão entra sempre a voz padrão. Lista fechada, validada no servidor.
export const LIVE_VOICES = ["Kore","Zephyr","Puck","Charon","Fenrir","Leda","Orus","Aoede","Callirrhoe","Autonoe","Enceladus","Iapetus","Umbriel","Algieba","Despina","Erinome","Algenib","Rasalgethi","Laomedeia","Achernar","Alnilam","Schedar","Gacrux","Pulcherrima","Achird","Zubenelgenubi","Vindemiatrix","Sadachbia","Sadaltager","Sulafat"];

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
async function isOwnerRequest(body) {
  const cloud = await verifiedCloudIdentity(body?.idToken);
  if (cloud && cloud.email === OWNER_EMAIL) return true;
  const email = String(body?.email || "").trim().toLowerCase();
  const device = normalizeCode(body?.deviceId);
  try {
    if (cloud && cloud.uid) {
      const mark = await redis(["GET", `korwe:owner:uid:${await sha256(cloud.uid)}`]);
      if (mark) return true;
    }
    if (email === OWNER_EMAIL && device.length >= 8 && device.length <= 128) {
      const mark = await redis(["GET", `korwe:owner:dev:${await sha256(device)}`]);
      if (mark && tokensMatch(String(mark), await sha256(email))) return true;
    }
  } catch {}
  return false;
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
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return json(400, { success: false, error: "Pedido inválido.", code: "bad_json" }, origin);
  }
  if (!(await isOwnerRequest(body))) {
    return json(403, {
      success: false,
      error: "A conversa ao vivo está liberada só na conta do dono por enquanto.",
      code: "owner_only",
    }, origin);
  }
  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return json(503, {
      success: false,
      error: "Sem chave do Gemini no servidor. Cole a sua chave em Configurações > Minhas chaves de API, ou use a conversa por voz atual.",
      code: "no_server_key",
    }, origin);
  }
  const voice = LIVE_VOICES.includes(String(body?.voice || "")) ? String(body.voice) : "Kore";
  const now = Date.now();
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
        bidiGenerateContentSetup: {
          model: `models/${LIVE_MODEL}`,
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              languageCode: "pt-BR",
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
            },
          },
        },
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => null);
    const name = String(data?.name || "");
    if (!res.ok || !name.startsWith("auth_tokens/")) {
      const msg = String(data?.error?.message || "").slice(0, 160);
      return json(502, {
        success: false,
        error: "O Google não liberou a conversa ao vivo agora" + (msg ? ": " + msg : ".") +
          " Use a conversa por voz atual enquanto isso.",
        code: "token_failed",
        googleStatus: res.status,
      }, origin);
    }
    return json(200, { success: true, token: name, model: LIVE_MODEL, voice, expiresInSec: 1800 }, origin);
  } catch {
    return json(502, {
      success: false,
      error: "Não consegui falar com o Google agora. Use a conversa por voz atual enquanto isso.",
      code: "token_network",
    }, origin);
  }
}
