// Conversa em Família — transporte (app separado, sem marca KorweBot).
// Conversas INDIVIDUAIS: cada par de pessoas tem um canal próprio e as
// mensagens/sinais são cifrados de ponta a ponta com chave só do par
// (ECDH das chaves individuais). Outro membro da família, mesmo com o
// código da família, só vê texto cifrado que não consegue abrir.
// Servidor guarda: presença cifrada (nome+chave pública), mensagens
// cifradas por canal, sinais cifrados na caixa do destinatário e avisos
// (só horário/remetente) para notificação. Código da família nunca é
// gravado, só o hash. Mensagens expiram em 90 dias, últimas 300 por canal.
import { storeConfigured, redis as redisAntigo, voxcallConfigured, redisVoxcall } from "../_lib.js";

// Banco próprio do Voxcall (2026-12-20): com VOXCALL_DATABASE_URL
// configurada, grava no banco novo e lê juntando novo + antigo
// (migração sem perder contatos/conversas/histórico). Sem ela,
// continua no Redis compartilhado, como estava.
const redis = (cmd) => (voxcallConfigured() ? redisVoxcall(cmd) : redisAntigo(cmd));
async function lerAmbos(cmd) {
  if (!voxcallConfigured()) return [await redisAntigo(cmd), null];
  const [novo, antigo] = await Promise.allSettled([redisVoxcall(cmd), redisAntigo(cmd)]);
  // Falha dos DOIS bancos nunca vira "vazio": propaga e quem chamou
  // responde 503 retryable (o cliente repete sozinho). Um banco só
  // respondendo serve a leitura parcial dele (migração: o antigo no
  // limite não pode derrubar o novo, nem o contrário).
  if (novo.status === "rejected" && antigo.status === "rejected") throw novo.reason;
  return [
    novo.status === "fulfilled" ? novo.value : null,
    antigo.status === "fulfilled" ? antigo.value : null,
  ];
}

// CORS aberto é obrigatório: o app Android roda de arquivo local
// (origem "null") e sem estes cabeçalhos o navegador do app bloqueia
// TODA chamada — a presença do celular nunca chegava ao servidor e
// ninguém achava o número de ninguém. Não há cookie/sessão aqui: o
// acesso é o código da família + conteúdo cifrado de ponta a ponta.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...CORS },
  });
}
async function hash(txt) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const codigoValido = (c) => typeof c === "string" && /^[A-Za-z0-9-]{8,24}$/.test(c.trim());
const idValido = (i) => typeof i === "string" && /^[a-f0-9]{16}$/.test(i);
const canalValido = (c) => typeof c === "string" && /^[a-f0-9]{32}$/.test(c);
const pacoteValido = (p, max) => p && typeof p.ct === "string" && p.ct.length > 0 && p.ct.length <= max && typeof p.iv === "string" && p.iv.length <= 40;
const parse = (r) => { try { return JSON.parse(r); } catch { return null; } };
// === ADMIN-INICIO ===
// Só o Davi pode excluir pessoa do grupo, e só logado com a conta
// Google dele. Guardamos só o hash do e-mail dele; a permissão é
// conferida aqui no servidor a partir do token de identidade que o
// Google confirmou (e-mail verificado), nunca por nome/e-mail
// digitado, código da família ou botão escondido na tela.
const ADMIN_EMAIL_HASH = "71bd69cc72832fe1df73768882852daa604fb3c99850cf81b466aa94aaf1c7d3";
async function ehContaDoDavi(info) {
  if (!info || !info.email) return false;
  const verificado = info.email_verified === true || info.email_verified === "true";
  if (!verificado) return false;
  return (await hash("familia-admin-email:" + String(info.email).trim().toLowerCase())) === ADMIN_EMAIL_HASH;
}
// === ADMIN-FIM ===
// Cache curto na memória da função (2026-12-20): o banco gratuito
// bateu o limite de 500 mil comandos com as consultas automáticas
// de poucos em poucos segundos em vários aparelhos, e o login
// Google caiu em "Erro no servidor de mensagens". Guardar a última
// resposta por 1-8s corta a maior parte dos comandos repetidos sem
// atrasar ligação/mensagem de forma perceptível.
const cacheLeitura = new Map();
// Cache na memória da função do login Google, SÓ depois de gravar
// no banco: sessão/código de troca que só existem na memória de um
// servidor somem ou não são achados por outra instância, e segredo
// novo não gravado criaria conta duplicada no próximo login. Falhou
// gravar = 503 retryable e a pessoa tenta de novo, sem receber
// segredo/sessão/troca que o servidor não guardou de verdade.
const trocaMemoria = new Map();
const sessaoMemoria = new Map();
function guardarMemoria(mapa, chave, valor, ttlMs) {
  mapa.set(chave, { valor, ate: Date.now() + ttlMs });
  if (mapa.size > 1000) mapa.clear();
}
function lerMemoria(mapa, chave) {
  const reg = mapa.get(chave);
  if (!reg) return null;
  if (Date.now() > reg.ate) { mapa.delete(chave); return null; }
  return reg.valor;
}
// Espelho em memória de presença/mensagem/sinal/aviso JÁ gravados
// no banco, para a leitura juntar sem esperar o cache vencer. Nada
// entra aqui antes da gravação confirmada: item só na memória era
// servido na leitura mesmo com 503 para quem mandou e depois sumia
// da tela dos dois quando o servidor dormia/trocava de instância.
const presencaMemoria = new Map();
const listaMemoria = new Map();
function guardarListaMemoria(chave, item, maximo) {
  const lista = listaMemoria.get(chave) || [];
  if (!lista.some((x) => x.id === item.id)) lista.push(item);
  listaMemoria.set(chave, lista.slice(-maximo));
  if (listaMemoria.size > 2000) listaMemoria.clear();
}
function juntarListas(doBanco, daMemoria) {
  // Último vence: lerColecao entrega [...antigo, ...novo], então a
  // cópia do banco novo sobrescreve a do antigo no mesmo id (antes
  // o primeiro vencia e a cópia velha escondia a nova). A memória,
  // que só guarda item já confirmado no banco, vem por último.
  const porId = new Map();
  for (const x of [...doBanco, ...daMemoria]) if (x && x.id) porId.set(x.id, x);
  return [...porId.values()].sort((a, b) => (a.ts || 0) - (b.ts || 0));
}
// Leitura juntando lista antiga + hash novo (idempotente por id).
// Gravar em hash com o id que o aparelho gerou faz a repetição do
// envio (quando o banco recusa) cair no mesmo registro, sem duplicar
// e sem sumir: sucesso só é respondido depois da gravação confirmada.
function hashParaLista(raw) {
  const out = [];
  if (Array.isArray(raw)) for (let i = 0; i + 1 < raw.length; i += 2) {
    const v = parse(raw[i + 1]); if (v) out.push(v);
  }
  return out;
}
async function lerColecao(chaveCache, ttl, chaveLista, chaveHash, limite, incluirAntigas) {
  // Um comando só por leitura (o hash novo). A lista antiga só entra
  // na primeira carga do histórico, para não dobrar o gasto do
  // banco gratuito a cada consulta automática.
  let doBanco = [];
  try {
    const [rawNovo, rawAntigo] = await comCache(chaveCache, ttl, () => lerAmbos(["HGETALL", chaveHash]));
    doBanco = [...hashParaLista(rawAntigo), ...hashParaLista(rawNovo)];
  } catch (e) {
    // Leitura principal falhou nos dois bancos: 503 retryable para
    // quem chamou repetir, nunca sucesso vazio (parecia "sem
    // mensagem/ligação" e a pessoa desistia achando que sumiu).
    cacheLeitura.delete(chaveCache);
    throw e;
  }
  if (incluirAntigas) {
    // Lista antiga é só histórico da primeira carga: se ela falhar,
    // serve o que o hash principal deu (parcial honesto).
    const rawLista = await redisAntigo(["LRANGE", chaveLista, "-" + limite, "-1"]).catch(() => []);
    doBanco = [...(Array.isArray(rawLista) ? rawLista : []).map(parse).filter(Boolean), ...doBanco];
  }
  return doBanco;
}
async function comCache(chave, ttlMs, buscar) {
  const agora = Date.now();
  const reg = cacheLeitura.get(chave);
  if (reg && agora - reg.at < ttlMs) return reg.valor;
  const valor = await buscar(); // erro propaga e nada fica guardado
  // "Não achei" ([null, null] dos dois bancos) não entra no cache:
  // guardar o vazio escondia por segundos um registro recém-gravado
  // em outra instância (sessão nova, pessoa excluída).
  const vazio = valor == null || (Array.isArray(valor) && valor.every((v) => v == null));
  if (!vazio) {
    cacheLeitura.set(chave, { at: Date.now(), valor });
    if (cacheLeitura.size > 2000) cacheLeitura.clear();
  }
  return valor;
}
async function sessaoGoogle(fam, token) {
  if (!/^[a-f0-9]{64}$/.test(String(token || ""))) return null;
  const chave = "familia:google-sessao:" + fam + ":" + (await hash("sessao:" + token));
  const naMemoria = lerMemoria(sessaoMemoria, chave);
  if (naMemoria) return naMemoria;
  const [sessaoNova, sessaoAntiga] = await comCache("sessao:" + chave, 30000, () => lerAmbos(["GET", chave]));
  const dados = parse(sessaoNova) || parse(sessaoAntiga);
  return dados && dados.contaHash ? dados : null;
}
async function estaExcluido(fam, id) {
  if (!idValido(String(id || ""))) return false;
  const chave = "excluido:" + fam + ":" + id;
  const reg = cacheLeitura.get(chave);
  // Positivo vale 60s; negativo só 5s: cachear "não excluído" por
  // 60s deixava a pessoa recém-excluída continuar mandando/ligando
  // nesta instância. Falha dos dois bancos propaga (503), nunca
  // vira "não excluído".
  if (reg && Date.now() - reg.at < (reg.valor ? 60000 : 5000)) return reg.valor;
  const [exNovo, exAntigo] = await lerAmbos(["HEXISTS", "familia:excluidos:" + fam, id]);
  const excluido = !!(exNovo || exAntigo);
  cacheLeitura.set(chave, { at: Date.now(), valor: excluido });
  if (cacheLeitura.size > 2000) cacheLeitura.clear();
  return excluido;
}
// Limite de tentativas POR TIPO de ação, nunca um balde único: o uso
// normal (site + celular + celular da mãe no mesmo Wi-Fi/IP) consulta
// sinais/mensagens/contatos a cada poucos segundos e estourava o
// limite antigo de 600/min somando tudo, travando até o dono ao
// excluir uma pessoa. Consultas automáticas e ações normais têm
// limite alto; chutar código/login e tentar excluir sem permissão
// continuam com limite baixo, em baldes separados.
function respostaLimite(espera) {
  return json(429, {
    success: false, retryAfter: espera, retryable: true,
    error: "Muitas tentativas seguidas. Espere " + espera + (espera === 1 ? " segundo" : " segundos") + " e tente de novo, uma vez só.",
  });
}
async function limiteTentativas(ipHash, balde, maximo) {
  try {
    const chave = "familia:rl2:" + balde + ":" + ipHash;
    const hits = await redis(["INCR", chave]);
    if (hits === 1) await redis(["EXPIRE", chave, "60"]);
    if (hits > maximo) {
      let espera = Number(await redis(["TTL", chave]));
      if (!Number.isFinite(espera) || espera < 1) espera = 60;
      return respostaLimite(espera);
    }
  } catch {}
  return null;
}
// Limite na memória da função para as consultas automáticas de poucos
// em poucos segundos (sinais/mensagens/presença): contar cada uma no
// Redis dobrava os comandos no banco compartilhado, que passou a
// recusar rajadas e derrubou até o login Google (2026-12-20). Ações
// sensíveis e raras (login Google, registro, excluir, listar
// membros) continuam contadas no Redis, em baldes próprios.
const limiteMemoria = new Map();
function limiteTentativasMemoria(ipHash, balde, maximo) {
  const agora = Date.now();
  const chave = balde + ":" + ipHash;
  let reg = limiteMemoria.get(chave);
  if (!reg || agora - reg.inicio >= 60000) { reg = { inicio: agora, hits: 0 }; limiteMemoria.set(chave, reg); }
  reg.hits++;
  if (limiteMemoria.size > 5000) limiteMemoria.clear();
  if (reg.hits > maximo) return respostaLimite(Math.max(1, Math.ceil((reg.inicio + 60000 - agora) / 1000)));
  return null;
}

async function handler(req) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "GET" && req.method !== "POST") return json(405, { success: false, error: "Método não permitido." });
  if (!storeConfigured()) return json(503, { success: false, error: "Servidor de mensagens não configurado." });
  const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
  const ipHash = (await hash("ip:" + ip)).slice(0, 16);
  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      const codigo = String(url.searchParams.get("codigo") || "").trim();
      if (!codigoValido(codigo)) return json(400, { success: false, error: "Código inválido." });
      const fam = (await hash("familia:" + codigo.toUpperCase())).slice(0, 32);
      // Sinais/avisos/mensagens/registro são consulta automática de
      // poucos em poucos segundos em cada aparelho: limite alto na
      // memória, sem gastar comando do Redis. Listar membros, onde
      // se chutaria o código da família, conta no Redis junto da
      // própria consulta, numa pipeline só.
      if (url.searchParams.get("membros") !== "1") {
        const bloqueado = limiteTentativasMemoria(ipHash, "leitura", 6000);
        if (bloqueado) return bloqueado;
      }
      if (url.searchParams.get("registro")) {
        // Identidade cifrada com o código secreto: servidor não lê.
        // Código trocado devolve trocado:true e o antigo não entra mais.
        const lookup = String(url.searchParams.get("registro") || "");
        if (!/^[a-f0-9]{64}$/.test(lookup)) return json(400, { success: false, error: "Registro inválido." });
        const [regNovo, regAntigo] = await lerAmbos(["GET", "familia:registro:" + fam + ":" + lookup]);
        const raw = regNovo || regAntigo;
        const reg = parse(raw);
        if (!reg) return json(200, { success: true, pacote: null });
        if (reg.trocado) return json(200, { success: true, trocado: true });
        return json(200, { success: true, pacote: reg.pacote });
      }
      if (url.searchParams.get("membros") === "1") {
        const bloqueadoMembros = limiteTentativasMemoria(ipHash, "membros", 600);
        if (bloqueadoMembros) return bloqueadoMembros;
        // Comandos únicos, não pipeline: com o banco no limite, a
        // pipeline é recusada inteira e o comando único passa aos
        // poucos (conferido ao vivo em 2026-12-20).
        let raw = [], rawExcluidos = [];
        try {
          const [[mNovo, mAntigo], [eNovo, eAntigo]] = await comCache("membros:" + fam, 20000, async () => [
            await lerAmbos(["HGETALL", "familia:membros:" + fam]),
            await lerAmbos(["HKEYS", "familia:excluidos:" + fam]),
          ]);
          raw = [...(Array.isArray(mAntigo) ? mAntigo : []), ...(Array.isArray(mNovo) ? mNovo : [])];
          rawExcluidos = [...(Array.isArray(eAntigo) ? eAntigo : []), ...(Array.isArray(eNovo) ? eNovo : [])];
        } catch (e) {
          // Banco fora do ar não é "família vazia": 503 retryable.
          cacheLeitura.delete("membros:" + fam);
          throw e;
        }
        const excluidos = (Array.isArray(rawExcluidos) ? rawExcluidos : []).filter(idValido);
        const membros = [];
        const porId = new Map();
        if (Array.isArray(raw)) for (let i = 0; i + 1 < raw.length; i += 2) {
          const m = parse(raw[i + 1]);
          if (m && idValido(raw[i]) && !excluidos.includes(raw[i])) porId.set(raw[i], { id: raw[i], pacote: m.pacote, ts: m.ts });
        }
        for (const [chave, reg] of presencaMemoria) {
          if (!chave.startsWith(fam + ":") || Date.now() > reg.ate) continue;
          const id = chave.slice(fam.length + 1);
          if (excluidos.includes(id)) continue;
          // Ts mais novo vence: presença recém-confirmada na memória
          // não pode ser escondida pela cópia velha do banco.
          const atual = porId.get(id);
          if (!atual || (reg.ts || 0) > (atual.ts || 0))
            porId.set(id, { id, pacote: reg.pacote, ts: reg.ts });
        }
        membros.push(...porId.values());
        return json(200, { success: true, membros, excluidos });
      }
      if (url.searchParams.get("sinais") === "1") {
        const para = String(url.searchParams.get("para") || "");
        if (!idValido(para)) return json(400, { success: false, error: "Destinatário inválido." });
        const desde = Number(url.searchParams.get("desde") || 0);
        const doBanco = await lerColecao("sinais:" + fam + ":" + para, 500,
          "familia:sinais2:" + fam + ":" + para, "familia:sinais3:" + fam + ":" + para, 200);
        const sinais = juntarListas(doBanco, listaMemoria.get("sinais:" + fam + ":" + para) || [])
          .filter((x) => x.ts >= desde);
        return json(200, { success: true, sinais });
      }
      if (url.searchParams.get("avisos") === "1") {
        const para = String(url.searchParams.get("para") || "");
        if (!idValido(para)) return json(400, { success: false, error: "Destinatário inválido." });
        const desde = Number(url.searchParams.get("desde") || 0);
        const doBanco = await lerColecao("avisos:" + fam + ":" + para, 800,
          "familia:avisos:" + fam + ":" + para, "familia:avisos3:" + fam + ":" + para, 100);
        const avisos = juntarListas(doBanco, listaMemoria.get("avisos:" + fam + ":" + para) || [])
          .filter((x) => x.ts >= desde);
        return json(200, { success: true, avisos });
      }
      if (url.searchParams.get("resumo") === "1") {
        // Uma consulta só para o serviço em segundo plano do Android:
        // avisos de mensagem + sinais de ligação juntos.
        const para = String(url.searchParams.get("para") || "");
        if (!idValido(para)) return json(400, { success: false, error: "Destinatário inválido." });
        const desde = Number(url.searchParams.get("desde") || 0);
        const [bAvisos, bSinais] = await Promise.all([
          lerColecao("avisos:" + fam + ":" + para, 800,
            "familia:avisos:" + fam + ":" + para, "familia:avisos3:" + fam + ":" + para, 100),
          lerColecao("sinais:" + fam + ":" + para, 500,
            "familia:sinais2:" + fam + ":" + para, "familia:sinais3:" + fam + ":" + para, 200),
        ]);
        return json(200, { success: true,
          avisos: juntarListas(bAvisos, listaMemoria.get("avisos:" + fam + ":" + para) || []).filter((x) => x.ts >= desde),
          sinais: juntarListas(bSinais, listaMemoria.get("sinais:" + fam + ":" + para) || []).filter((x) => x.ts >= desde) });
      }
      const canal = String(url.searchParams.get("canal") || "");
      if (!canalValido(canal)) return json(400, { success: false, error: "Conversa inválida." });
      const doBanco = await lerColecao("msgs:" + fam + ":" + canal, 800,
        "familia:msgs2:" + fam + ":" + canal, "familia:msgs3:" + fam + ":" + canal, 300,
        url.searchParams.get("antigas") === "1");
      // Leitura incremental: cliente que já tem o histórico pede só
      // ts >= desde (marcador de apagar tem ts novo e entra junto).
      const desdeMsgs = Number(url.searchParams.get("desde") || 0);
      const mensagens = juntarListas(doBanco, listaMemoria.get("msgs:" + fam + ":" + canal) || [])
        .filter((x) => !desdeMsgs || x.ts >= desdeMsgs).slice(-300);
      return json(200, { success: true, mensagens });
    }
    const body = await req.json().catch(() => null);
    if (!body || !codigoValido(String(body.codigo || ""))) return json(400, { success: false, error: "Código inválido." });
    const fam = (await hash("familia:" + String(body.codigo).trim().toUpperCase())).slice(0, 32);
    // Limite por tipo de ação (ver limiteTentativas): excluir com a
    // sessão verificada do dono nunca compete com o uso normal nem
    // com tentativas sem permissão; login/registro têm limite baixo
    // contra chute; presença/sinal/mensagem são uso normal.
    {
      let bloqueado = null;
      if (body.acao === "excluir-pessoa") {
        const sessao = await sessaoGoogle(fam, body.sessao);
        bloqueado = sessao && sessao.admin
          ? limiteTentativasMemoria(ipHash, "excluir-dono", 120)
          : limiteTentativasMemoria(ipHash, "excluir-negado", 20);
      } else if (body.acao === "google-login" || body.acao === "google-trocar") {
        bloqueado = limiteTentativasMemoria(ipHash, "google-login", 60);
      } else if (["registro", "atualizar-registro", "trocar-registro", "vincular-google"].includes(body.acao)) {
        bloqueado = limiteTentativasMemoria(ipHash, "registro", 300);
      } else {
        bloqueado = limiteTentativasMemoria(ipHash, "uso-normal", 6000);
      }
      if (bloqueado) return bloqueado;
    }
    // Login com Google (opcional): o painel oficial do Google entrega um
    // token de identidade; o servidor confere esse token direto com o
    // Google (nunca recebemos a senha). Cada conta Google, dentro de um
    // código da família, ganha um segredo próprio guardado no servidor e
    // entregue só para quem provou ser aquela conta: mesma conta no PC e
    // no celular = mesmo segredo = mesmo contato e mesmas conversas;
    // conta diferente no mesmo código = segredo diferente = contato novo,
    // separado. O código da família continua sendo a porta do grupo.
    if (body.acao === "google-login" || body.acao === "google-trocar") {
      const aleatorio = (n) => [...crypto.getRandomValues(new Uint8Array(n))]
        .map((b) => b.toString(16).padStart(2, "0")).join("");
      if (body.acao === "google-trocar") {
        // Retorno do navegador para o app: código de troca de uso único,
        // válido por 5 minutos, trocado pelo segredo da conta.
        const troca = String(body.troca || "");
        if (!/^[a-f0-9]{32}$/.test(troca)) return json(400, { success: false, error: "Retorno do Google inválido. Toque em Entrar com Google e tente de novo." });
        const chaveTroca = "familia:google-troca:" + fam + ":" + (await hash("troca:" + troca));
        let dados = lerMemoria(trocaMemoria, chaveTroca);
        if (dados) {
          trocaMemoria.delete(chaveTroca);
          // Apaga TAMBÉM a cópia do banco: antes ela ficava lá e o
          // código de uso único podia ser trocado de novo em outra
          // instância. Se o DEL falhar, 503 retryable e a repetição
          // acha o código no banco e tenta apagar de novo — nunca
          // entregar o segredo deixando cópia reusável para trás.
          await redis(["DEL", chaveTroca]);
        } else {
          dados = parse(await redis(["GET", chaveTroca]));
          if (dados) await redis(["DEL", chaveTroca]);
        }
        if (!dados || !dados.segredo) return json(400, { success: false, error: "O retorno do Google venceu ou já foi usado. Toque em Entrar com Google e tente de novo." });
        return json(200, { success: true, segredo: dados.segredo, nome: dados.nome || "", email: dados.email || "", sessao: dados.sessao || "", admin: !!dados.admin });
      }
      const credencial = String(body.credencial || "");
      if (!credencial || credencial.length > 4000) return json(400, { success: false, error: "Login do Google não chegou. Tente de novo." });
      let info = null;
      for (let tentativa = 0; tentativa < 3 && !info; tentativa++) {
        try {
          const r = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(credencial),
            { signal: AbortSignal.timeout(10000) });
          if (r.ok) info = await r.json().catch(() => null);
          else if (r.status < 500) break; // Google recusou: repetir não muda
        } catch {}
        if (!info && tentativa < 2) await new Promise((r) => setTimeout(r, 600 * (tentativa + 1)));
      }
      const CLIENT_ID = "123225884903-5qmglkf7sus5akjsnh6ei70qpt35d692.apps.googleusercontent.com";
      if (!info || info.aud !== CLIENT_ID || !info.sub ||
          !["accounts.google.com", "https://accounts.google.com"].includes(info.iss) ||
          !(Number(info.exp) * 1000 > Date.now()))
        return json(401, { success: false, error: "O Google não confirmou esse login. Tente de novo pelo botão Entrar com Google." });
      const contaHash = (await hash("google-conta:" + info.sub)).slice(0, 32);
      const chaveConta = "familia:google:" + fam + ":" + contaHash;
      // Comandos únicos: com o banco no limite a pipeline é
      // recusada inteira e o comando único passa aos poucos.
      const [exclNova, exclAntiga] = await lerAmbos(["HEXISTS", "familia:google-excluidos:" + fam, contaHash]);
      const excluida = exclNova || exclAntiga;
      const [segNovo, segAntigo] = await lerAmbos(["GET", chaveConta]);
      const segredoGuardado = segNovo || segAntigo;
      // Migração: segredo que só existia no banco antigo é copiado
      // para o novo, mesma conta continua o mesmo contato.
      if (voxcallConfigured() && !segNovo && segAntigo)
        await redisVoxcall(["SET", chaveConta, segAntigo, "EX", String(730 * 24 * 3600)]).catch(() => {});
      // Conta Google excluída do grupo pelo Davi não entra de novo
      // neste código da família, nem com a mesma conta.
      if (excluida)
        return json(403, { success: false, excluido: true, error: "Você foi retirada deste grupo. Não dá para entrar de novo com esta conta neste código da família." });
      let segredo = segredoGuardado;
      const contaNova = !segredo || !/^[a-f0-9]{64}$/.test(String(segredo));
      if (contaNova) {
        const novo = aleatorio(32);
        // Segredo novo só é entregue depois de gravado: entregar um
        // segredo só da memória criava conta duplicada (outro
        // contato) no próximo login, quando a memória já tinha
        // sumido. Falhou gravar/confirmar = 503 retryable, sem
        // segredo na resposta; a repetição acha o mesmo segredo.
        const gravou = await redis(["SET", chaveConta, novo, "NX", "EX", String(730 * 24 * 3600)]);
        segredo = gravou ? novo : await redis(["GET", chaveConta]);
        if (!segredo || !/^[a-f0-9]{64}$/.test(String(segredo)))
          return json(503, { success: false, retryable: true, error: "Servidor ocupado. Toque em Entrar com Google de novo em alguns segundos." });
      }
      const nomeGoogle = String(info.name || "").slice(0, 40);
      const emailGoogle = String(info.email || "").slice(0, 120);
      // Sessão da conta Google verificada neste grupo (7 dias). É ela
      // que prova, no servidor, quem está pedindo excluir alguém:
      // admin só é verdadeiro para a conta Google do Davi.
      const admin = await ehContaDoDavi(info);
      const sessao = aleatorio(32);
      const troca = body.via === "app" ? aleatorio(16) : "";
      const dadosSessao = { contaHash, admin, emailHash: await hash("familia-admin-email:" + emailGoogle.trim().toLowerCase()) };
      const chaveSessao = "familia:google-sessao:" + fam + ":" + (await hash("sessao:" + sessao));
      // Banco primeiro, memória como cache depois: sessão/troca só
      // na memória falhavam em outra instância (excluir/vincular
      // negados, retorno do Google "vencido"). Falhou gravar = 503
      // retryable sem entregar sessão nem código de troca.
      await redis(["SET", chaveSessao, JSON.stringify(dadosSessao), "EX", String(7 * 24 * 3600)]);
      guardarMemoria(sessaoMemoria, chaveSessao, dadosSessao, 7 * 24 * 3600 * 1000);
      if (troca) {
        const dadosTroca = { segredo, nome: nomeGoogle, email: emailGoogle, sessao, admin };
        const chaveTroca = "familia:google-troca:" + fam + ":" + (await hash("troca:" + troca));
        await redis(["SET", chaveTroca, JSON.stringify(dadosTroca), "EX", "300"]);
        guardarMemoria(trocaMemoria, chaveTroca, dadosTroca, 300000);
      }
      if (troca) return json(200, { success: true, troca, nome: nomeGoogle });
      return json(200, { success: true, segredo, nome: nomeGoogle, email: emailGoogle, sessao, admin });
    }
    if (body.acao === "vincular-google") {
      // Liga a conta Google verificada à identidade dela no grupo,
      // para a exclusão valer também para a conta, não só para o id.
      const sessao = await sessaoGoogle(fam, body.sessao);
      if (!sessao) return json(403, { success: false, error: "Sessão do Google vencida. Entre com o Google de novo." });
      if (!idValido(String(body.id || ""))) return json(400, { success: false, error: "Identidade inválida." });
      const sessaoVinculada = { ...sessao, id: body.id };
      const chaveSessaoV = "familia:google-sessao:" + fam + ":" + (await hash("sessao:" + body.sessao));
      // Sucesso só se gravou no banco (memória é cache depois):
      // vínculo só na memória fazia a exclusão não barrar a conta
      // Google quando caía em outra instância. Repetir é seguro.
      await redis(["SET", "familia:google-id:" + fam + ":" + body.id, sessao.contaHash, "EX", String(730 * 24 * 3600)]);
      await redis(["SET", chaveSessaoV, JSON.stringify(sessaoVinculada), "EX", String(7 * 24 * 3600)]);
      guardarMemoria(sessaoMemoria, chaveSessaoV, sessaoVinculada, 7 * 24 * 3600 * 1000);
      return json(200, { success: true, admin: !!sessao.admin });
    }
    if (body.acao === "excluir-pessoa") {
      // Só a conta Google do Davi exclui, conferido aqui no servidor
      // pela sessão que nasceu do token que o Google confirmou.
      const sessao = await sessaoGoogle(fam, body.sessao);
      if (!sessao || !sessao.admin)
        return json(403, { success: false, error: "Só o Davi, logado com a conta Google dele, pode excluir uma pessoa do grupo." });
      const alvo = String(body.alvo || "");
      if (!idValido(alvo)) return json(400, { success: false, error: "Pessoa inválida." });
      if (sessao.id && alvo === sessao.id && body.confirmarEuMesmo !== true)
        return json(400, { success: false, error: "Esse é você mesmo. Confirme de novo se quer mesmo se excluir do grupo." });
      await redis(["HSET", "familia:excluidos:" + fam, alvo, String(Date.now())]);
      await redis(["HDEL", "familia:membros:" + fam, alvo]).catch(() => {});
      presencaMemoria.delete(fam + ":" + alvo);
      cacheLeitura.delete("membros:" + fam);
      cacheLeitura.delete("excluido:" + fam + ":" + alvo);
      // Se a pessoa entrou com Google, a conta dela também fica
      // barrada neste grupo: não entra de novo com a mesma conta.
      const [contaNovaAlvo, contaAntigaAlvo] = await lerAmbos(["GET", "familia:google-id:" + fam + ":" + alvo]);
      const contaAlvo = contaNovaAlvo || contaAntigaAlvo;
      // Sem engolir erro: se barrar a conta Google falhar, responde
      // 503 retryable e o Davi repete a exclusão (idempotente) em
      // vez de achar que barrou e a pessoa voltar com a mesma conta.
      if (contaAlvo)
        await redis(["HSET", "familia:google-excluidos:" + fam, String(contaAlvo), String(Date.now())]);
      // Conversas antigas NÃO são apagadas: ficam cifradas no canal
      // do par, como estavam, para ele continuar vendo na tela dele.
      return json(200, { success: true });
    }
    if (["registro", "atualizar-registro", "trocar-registro"].includes(body.acao)) {
      const lookupOk = (x) => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
      const chaveReg = (lookup) => "familia:registro:" + fam + ":" + lookup;
      const validade = String(730 * 24 * 3600);
      if (body.acao === "trocar-registro") {
        if (!lookupOk(body.lookupAntigo) || !lookupOk(body.lookupNovo) || body.lookupAntigo === body.lookupNovo || !pacoteValido(body.pacote, 4000))
          return json(400, { success: false, error: "Troca de código inválida." });
        const [antNovo, antAntigo] = await lerAmbos(["GET", chaveReg(body.lookupAntigo)]);
        const antigo = parse(antNovo) || parse(antAntigo);
        if (!antigo || antigo.trocado) return json(400, { success: false, error: "Código secreto atual não encontrado. Nada foi mudado." });
        const [nvNovo, nvAntigo] = await lerAmbos(["GET", chaveReg(body.lookupNovo)]);
        const novo = parse(nvNovo) || parse(nvAntigo);
        if (novo && !novo.trocado) return json(400, { success: false, error: "Esse código secreto novo já está em uso. Escolha outro." });
        await redis(["SET", chaveReg(body.lookupNovo), JSON.stringify({ pacote: { iv: body.pacote.iv, ct: body.pacote.ct } }), "EX", validade]);
        await redis(["SET", chaveReg(body.lookupAntigo), JSON.stringify({ trocado: true }), "EX", validade]);
        return json(200, { success: true });
      }
      if (!lookupOk(body.lookup) || !pacoteValido(body.pacote, 4000))
        return json(400, { success: false, error: "Registro inválido." });
      const [atNovo, atAntigo] = await lerAmbos(["GET", chaveReg(body.lookup)]);
      const atual = parse(atNovo) || parse(atAntigo);
      if (atual && atual.trocado) return json(409, { success: false, trocado: true, error: "Código secreto trocado." });
      if (body.acao === "registro" && atual) return json(200, { success: true, jaExistia: true });
      if (body.acao === "atualizar-registro" && !atual) return json(400, { success: false, error: "Registro não encontrado." });
      await redis(["SET", chaveReg(body.lookup), JSON.stringify({ pacote: { iv: body.pacote.iv, ct: body.pacote.ct } }), "EX", validade]);
      return json(200, { success: true });
    }
    if (body.acao === "presenca") {
      if (!idValido(String(body.id || "")) || !pacoteValido(body.pacote, 4000)) return json(400, { success: false, error: "Presença inválida." });
      if (await estaExcluido(fam, body.id))
        return json(403, { success: false, excluido: true, error: "Você foi retirada deste grupo. Não dá para entrar de novo com esta identidade neste código da família." });
      // Presença igual repetida em menos de 45s não regrava: corta
      // comando do banco sem sumir da lista de ninguém.
      const marcaPresenca = "presenca:" + fam + ":" + body.id;
      const anterior = cacheLeitura.get(marcaPresenca);
      if (anterior && Date.now() - anterior.at < 45000 && anterior.valor === body.pacote.ct)
        return json(200, { success: true });
      const key = "familia:membros:" + fam;
      const tsPresenca = Date.now();
      // Grava primeiro: antes o erro era engolido, a marca de 45s
      // impedia regravar e a presença sumia para todo mundo com
      // sucesso falso para quem mandou. Falhou = 503 retryable,
      // sem marca e sem espelho na memória, a repetição regrava.
      await redis(["HSET", key, body.id, JSON.stringify({ pacote: { iv: body.pacote.iv, ct: body.pacote.ct }, ts: tsPresenca })]);
      presencaMemoria.set(fam + ":" + body.id,
        { pacote: { iv: body.pacote.iv, ct: body.pacote.ct }, ts: tsPresenca, ate: Date.now() + 180 * 24 * 3600 * 1000 });
      cacheLeitura.set(marcaPresenca, { at: Date.now(), valor: body.pacote.ct });
      cacheLeitura.delete("membros:" + fam);
      return json(200, { success: true });
    }
    if (body.acao === "sinal") {
      const tipo = String(body.tipo || "");
      // vivo = sinal de vida na ligação (fechar app/aba encerra dos dois
      // lados); renegociar/camera = ligar a câmera no meio da ligação;
      // atendida/encerrar/recusar para si mesmo = outro aparelho da
      // mesma pessoa, para desligar para todo mundo.
      if (!["oferta", "resposta", "ice", "encerrar", "recusar", "vivo", "renegociar", "renegociar-resposta", "camera", "atendida"].includes(tipo)) return json(400, { success: false, error: "Sinal inválido." });
      if (!idValido(String(body.de || "")) || !idValido(String(body.para || ""))) return json(400, { success: false, error: "Ligação precisa de uma pessoa certa." });
      if (body.de === body.para && !["encerrar", "recusar", "atendida"].includes(tipo)) return json(400, { success: false, error: "Ligação precisa de uma pessoa certa." });
      if (!pacoteValido(body.pacote, 20000)) return json(400, { success: false, error: "Pacote inválido." });
      // Pessoa excluída não liga nem recebe ligação (só encerrar/
      // recusar passa, para fechar uma ligação que já estava aberta).
      if (!["encerrar", "recusar", "vivo", "ice"].includes(tipo) &&
          ((await estaExcluido(fam, body.de)) || (await estaExcluido(fam, body.para))))
        return json(403, { success: false, excluido: true, error: "Pessoa retirada do grupo: ligação não permitida." });
      const sinal = {
        id: /^[a-z0-9-]{8,40}$/.test(String(body.sinalId || "")) ? body.sinalId
          : Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        tipo, de: body.de, para: body.para,
        callId: String(body.callId || "").slice(0, 60),
        midia: body.midia === "video" ? "video" : "voz",
        pacote: { iv: body.pacote.iv, ct: body.pacote.ct }, ts: Date.now(),
      };
      const key = "familia:sinais3:" + fam + ":" + body.para;
      // Sinal só confirma (e só entra no espelho de memória) depois
      // de gravado de verdade. Antes ele entrava na memória antes
      // do banco: era servido na leitura mesmo com 503 para quem
      // ligou e depois sumia quando o servidor dormia.
      try {
        await redis(["HSET", key, sinal.id, JSON.stringify(sinal)]);
      } catch {
        if (["vivo", "ice"].includes(tipo)) return json(200, { success: true, sinal, pendente: true });
        return json(503, { success: false, retryable: true, error: "Servidor ocupado. Tentando de novo..." });
      }
      guardarListaMemoria("sinais:" + fam + ":" + body.para, sinal, 200);
      cacheLeitura.delete("sinais:" + fam + ":" + body.para);
      // EXPIRE com probabilidade 0.2 (não sempre): renova o prazo
      // sem dobrar comandos no Redis antigo, que está no limite.
      if (Math.random() < 0.2) await redis(["EXPIRE", key, "900"]).catch(() => {});
      return json(200, { success: true, sinal });
    }
    // Mensagem individual cifrada de ponta a ponta (texto ou áudio de até
    // 45s, pacote maior); servidor não lê o conteúdo.
    if (!canalValido(String(body.canal || "")) || !idValido(String(body.para || "")) || !idValido(String(body.de || "")) || body.de === body.para) {
      return json(400, { success: false, error: "Conversa individual inválida." });
    }
    if (!pacoteValido(body.pacote, 400000)) return json(400, { success: false, error: "Pacote inválido." });
    if ((await estaExcluido(fam, body.de)) || (await estaExcluido(fam, body.para)))
      return json(403, { success: false, excluido: true, error: "Pessoa retirada do grupo: mensagem não enviada." });
    // Id gerado no aparelho: repetir o envio cai no mesmo registro
    // do hash, sem duplicar. Sucesso só depois de gravar de verdade
    // mensagem E aviso; antes o erro do banco era engolido, a
    // mensagem ficava só na memória de um servidor e sumia segundos
    // depois na tela dos dois (defeito relatado em 2026-12-20).
    const msgId = /^[a-z0-9-]{8,40}$/.test(String(body.msgId || "")) ? body.msgId
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const tsCliente = Number(body.ts) || 0;
    const msg = { id: msgId, de: body.de, pacote: { iv: body.pacote.iv, ct: body.pacote.ct },
      ts: tsCliente > 0 && Math.abs(tsCliente - Date.now()) < 7 * 24 * 3600 * 1000 ? tsCliente : Date.now() };
    const key = "familia:msgs3:" + fam + ":" + body.canal;
    const avisoKey = "familia:avisos3:" + fam + ":" + body.para;
    try {
      // Memória só depois de cada HSET confirmado: antes a
      // mensagem era servida na leitura mesmo com 503 para quem
      // mandou e depois sumia da tela dos dois.
      await redis(["HSET", key, msg.id, JSON.stringify(msg)]);
      guardarListaMemoria("msgs:" + fam + ":" + body.canal, msg, 300);
      cacheLeitura.delete("msgs:" + fam + ":" + body.canal);
      if (!body.semAviso) {
        // Ts do aviso é o relógio do SERVIDOR, não o de quem mandou
        // (aceito com até ±7 dias na mensagem): aviso com ts velho
        // caía fora do filtro "desde" e a notificação nunca chegava.
        const aviso = { id: msg.id, de: body.de, ts: Date.now(), tipo: body.tipoAviso === "audio" ? "audio" : "texto" };
        await redis(["HSET", avisoKey, aviso.id, JSON.stringify(aviso)]);
        guardarListaMemoria("avisos:" + fam + ":" + body.para, aviso, 100);
        cacheLeitura.delete("avisos:" + fam + ":" + body.para);
        // Avisos também expiram (30 dias), probabilidade 0.2 por
        // escrita: sem EXPIRE a caixa crescia para sempre.
        if (Math.random() < 0.2) await redis(["EXPIRE", avisoKey, String(30 * 24 * 3600)]).catch(() => {});
      }
    } catch {
      return json(503, { success: false, retryable: true, error: "Servidor ocupado. Sua mensagem fica guardada no aparelho e o envio continua tentando sozinho." });
    }
    if (Math.random() < 0.2) await redis(["EXPIRE", key, String(90 * 24 * 3600)]).catch(() => {});
    return json(200, { success: true, mensagem: msg });
  } catch (e) {
    // Falha passageira (banco recusando rajada): quem chamou repete
    // sozinho com espera em vez de mostrar erro para a pessoa.
    const detail = String(e?.message || e || "").replace(/https?:\/\/\S+/g, "").slice(0, 120);
    return json(503, { success: false, retryable: true, detail, error: "O servidor está ocupado agora. Tentando de novo..." });
  }
}
export { handler };
