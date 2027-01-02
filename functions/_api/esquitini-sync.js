// Esquitini Studio — sincronização automática de configurações
// PC <-> celular (rota /api/esquitini-sync).
//
// O servidor guarda SOMENTE um pacote criptografado (AES-GCM) cuja
// chave é derivada do código de pareamento no aparelho de quem usa.
// Aqui chegam só: "sala" (hash derivado do código, não o código),
// versão, horário e o pacote cifrado em base64. O servidor NÃO lê a
// chave de API nem nenhuma configuração, não loga o pacote e não
// mistura com nenhum outro dado do KorweBot (chave própria no Redis,
// com expiração de 180 dias renovada a cada uso).
//
// POST {acao:"baixar", sala}
//   -> {ok:true, encontrado:false}
//   -> {ok:true, encontrado:true, versao, atualizadoEm, pacote}
// POST {acao:"enviar", sala, versao, atualizadoEm, pacote}
//   -> {ok:true, versao, atualizadoEm}            (gravou)
//   -> 409 {ok:false, conflito:true, versao, atualizadoEm, pacote}
//        quando já existe versão mais nova (quem chamou aplica ela)
import { redis, storeConfigured, originAllowed } from "../_lib.js";

const TTL_SEGUNDOS = 180 * 24 * 60 * 60; // 180 dias sem uso expira
const MAX_PACOTE_B64 = 65536; // ~48 KB de configurações, folga grande
const MAX_CORPO = 96 * 1024;

const rateHits = new Map();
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
function rateLimited(req) {
  const key = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const now = Date.now();
  const hits = (rateHits.get(key) || []).filter((t) => now - t < 60000);
  if (hits.length >= 120) { rateHits.set(key, hits); return true; }
  hits.push(now); rateHits.set(key, hits);
  if (rateHits.size > 5000) rateHits.clear();
  return false;
}

// Loja padrão: Redis já existente. O parâmetro existe para o teste
// local conferir a lógica de versão/conflito sem rede nem Redis.
const lojaRedis = {
  configurada: () => storeConfigured(),
  async ler(chave) { return redis(["GET", chave]); },
  async gravar(chave, valor) { await redis(["SET", chave, valor, "EX", String(TTL_SEGUNDOS)]); },
  async renovar(chave) { await redis(["EXPIRE", chave, String(TTL_SEGUNDOS)]); },
};

function maisNova(aVersao, aEm, bVersao, bEm) {
  // true se (a) é estritamente mais nova que (b): versão decide,
  // horário desempata. Igual não sobrescreve.
  if (aVersao !== bVersao) return aVersao > bVersao;
  return aEm > bEm;
}

export async function handler(req, loja = lojaRedis) {
  const origin = req.headers.get("origin") || "";
  if (origin && !originAllowed(req, origin))
    return json(req, 403, { ok: false, error: "Origem não permitida." }, origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req, origin) });
  if (req.method !== "POST")
    return json(req, 405, { ok: false, error: "Método não permitido." }, origin);
  if (!loja.configurada())
    return json(req, 503, { ok: false, error: "Sincronização ainda não ativada no servidor." }, origin);
  if (rateLimited(req))
    return json(req, 429, { ok: false, error: "Muitos pedidos seguidos. Aguarde um minuto." }, origin);
  let body;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_CORPO)
      return json(req, 413, { ok: false, error: "Pacote grande demais." }, origin);
    body = JSON.parse(raw || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("bad");
  } catch { return json(req, 400, { ok: false, error: "Pedido inválido." }, origin); }

  const sala = String(body.sala || "");
  if (!/^[a-f0-9]{64}$/.test(sala))
    return json(req, 400, { ok: false, error: "Código de pareamento inválido." }, origin);
  const chave = "esquitini:sync:" + sala;

  try {
    if (body.acao === "baixar") {
      const raw = await loja.ler(chave);
      if (!raw) return json(req, 200, { ok: true, encontrado: false }, origin);
      const rec = JSON.parse(raw);
      await loja.renovar(chave).catch(() => {});
      return json(req, 200, {
        ok: true, encontrado: true,
        versao: rec.versao, atualizadoEm: rec.atualizadoEm, pacote: rec.pacote,
      }, origin);
    }
    if (body.acao === "enviar") {
      const versao = Number(body.versao);
      const atualizadoEm = Number(body.atualizadoEm);
      const pacote = String(body.pacote || "");
      if (!Number.isSafeInteger(versao) || versao < 1 || versao > 1e12)
        return json(req, 400, { ok: false, error: "Versão inválida." }, origin);
      if (!Number.isSafeInteger(atualizadoEm) || atualizadoEm < 1 || atualizadoEm > Date.now() + 7 * 86400000)
        return json(req, 400, { ok: false, error: "Horário inválido." }, origin);
      if (pacote.length < 24 || pacote.length > MAX_PACOTE_B64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(pacote))
        return json(req, 400, { ok: false, error: "Pacote inválido." }, origin);
      const rawAtual = await loja.ler(chave);
      if (rawAtual) {
        const atual = JSON.parse(rawAtual);
        if (!maisNova(versao, atualizadoEm, Number(atual.versao) || 0, Number(atual.atualizadoEm) || 0)) {
          return json(req, 409, {
            ok: false, conflito: true,
            error: "Já existe uma versão mais nova das configurações.",
            versao: atual.versao, atualizadoEm: atual.atualizadoEm, pacote: atual.pacote,
          }, origin);
        }
      }
      await loja.gravar(chave, JSON.stringify({ versao, atualizadoEm, pacote }));
      return json(req, 200, { ok: true, versao, atualizadoEm }, origin);
    }
    return json(req, 400, { ok: false, error: "Ação desconhecida." }, origin);
  } catch {
    return json(req, 502, { ok: false, error: "Não foi possível sincronizar agora." }, origin);
  }
}
