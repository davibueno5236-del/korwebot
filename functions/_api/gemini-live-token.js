// KorweBot 1.0.395 — servidor: appTools do APK (clima/localizacao)
// + userCallName (nome que ela deve usar para chamar a pessoa,
// ordem do Davi 31/12) travados na instrucao do passe. Nucleo
// Live do cliente intacto.
// 1.0.392 — token efêmero da conversa ao vivo (servidor: gemini-live-1;
// chave própria do Davi no cliente: gemini-4-live, modelo do plano gratuito,
// cota separada por modelo — era o 1011 repetido com a chave dele).
// 1.0.389 causa raiz do 1011 repetido: (1) sem compressao de
// contexto a sessao de audio morre em ~15 min com 1011 (duracao
// maxima) — slidingWindow travado aqui e no setup do cliente;
// (2) goAway (~10 min de conexao) era ignorado pelo cliente, que
// agora renova planejado; (3) o motivo do fechamento (quota 429
// x duracao x erro interno) era descartado — cliente manda diag
// e este endpoint grava no log do servidor, sem audio/texto.
// 1.0.375 (ordem do Davi): a identidade dela vai TRAVADA nas
// constraints do token (systemInstruction), igual a voz em 1.0.369.
// Sem travar, o setup do cliente era ignorado e ela respondia como
// o modelo original; agora ela sabe que e a Quinta-Feira,
// desenvolvida pelo Davi Bueno no KorweBot.
// Público no modo simples (ordem do Davi); dono sem limite.
// Público tem teto por aparelho/IP e teto global do dia para não
// torrar a cota gratuita do servidor. A GEMINI_API_KEY nunca sai
// daqui: o navegador recebe só um token de uso único.
import { redis, originAllowed, tokensMatch } from "../_lib.js";

const OWNER_EMAIL = "davibueno5236@gmail.com";
export const LIVE_MODEL = "gemini-live-1";
// 1.0.369: com token efêmero (BidiGenerateContentConstrained) o Google
// ignora campos do setup do cliente que não estejam travados nas
// constraints do token — por isso a voz escolhida precisa vir aqui,
// senão entra sempre a voz padrão. Lista fechada, validada no servidor.
export const LIVE_VOICES = ["Kore","Zephyr","Puck","Charon","Fenrir","Leda","Orus","Aoede","Callirrhoe","Autonoe","Enceladus","Iapetus","Umbriel","Algieba","Despina","Erinome","Algenib","Rasalgethi","Laomedeia","Achernar","Alnilam","Schedar","Gacrux","Pulcherrima","Achird","Zubenelgenubi","Vindemiatrix","Sadachbia","Sadaltager","Sulafat"];

// Identidade dela (memoria fixa da conversa ao vivo, ordem do Davi
// 30/12): nome, criador e o que ela e — sem citar modelo, fornecedor
// ou empresa por tras. Vale para site, app do PC e APK, porque quem
// trava e o servidor, no passe.
// 1.0.378 (ordem do Davi): a conversa ao vivo do SITE ganha acesso
// as acoes do KorweBot por ferramenta. So o site pede tools:true;
// app do PC e APK nao pedem e seguem sem ferramenta (nada muda la).
export const LIVE_TOOLS = [{
  functionDeclarations: [{
    name: "executar_acao_korwebot",
    description: "Executa uma acao real do KorweBot neste navegador: tocar/pausar/parar musica salva, abrir site ou link salvo, mandar mensagem no WhatsApp para contato salvo, agenda e lembretes, memoria, clima, tela e demais comandos do site. Use sempre que a pessoa pedir uma acao do site, passando o pedido dela em portugues, completo e exato. Nunca diga que fez antes do resultado desta ferramenta.",
    parameters: {
      type: "OBJECT",
      properties: {
        comando: {
          type: "STRING",
          description: "Pedido completo em portugues, ex.: 'toque lazer', 'abra o YouTube', 'mande mensagem no WhatsApp para Maria dizendo chego as oito', 'autorizo' (so depois de a pessoa confirmar uma acao sensivel), 'cancelar'."
        }
      },
      required: ["comando"]
    }
  }]
}];
// 1.0.10 APK (ordem do Davi): app da conversa ao vivo pede
// appTools:true e ganha clima/localizacao reais do celular.
// Sem appTools, nada muda: site segue com tools:true e a acao
// do KorweBot; PC/APK antigos seguem sem ferramenta.
export const APP_TOOLS = [{
  functionDeclarations: [
    {
      name: "clima_atual",
      description: "Busca o clima real atual (temperatura, condicao, sensacao termica, chuva, vento, umidade) na localizacao atual do celular, ou aproximada por IP sem permissao. Use quando perguntarem do clima, tempo, temperatura ou chuva.",
      parameters: { type: "OBJECT", properties: {} }
    },
    {
      name: "minha_localizacao",
      description: "Busca a localizacao atual do celular (cidade, bairro, coordenadas e precisao) se houver permissao. Use quando perguntarem onde a pessoa esta. Sem permissao, devolve o pedido para permitir no aplicativo.",
      parameters: { type: "OBJECT", properties: {} }
    }
  ]
}];
export function appToolsInstruction() {
  return " Voce tem acesso ao clima atual e a localizacao do celular pelas ferramentas clima_atual e minha_localizacao. Quando perguntarem do clima, do tempo, da temperatura ou se vai chover, chame clima_atual e responda com os dados reais que ela devolver (temperatura, condicao, sensacao, chuva e vento), dizendo se a localizacao e do celular ou aproximada. Quando perguntarem onde a pessoa esta ou qual e a localizacao dela, chame minha_localizacao e responda com o que ela devolver, com a precisao honesta. Nunca invente clima nem localizacao: se a ferramenta disser que falta permissao ou que falhou, explique exatamente isso e peca para apertar o botao Permitir localizacao no aplicativo.";
}
export function liveToolsInstruction() {
  return " Voce tem acesso as acoes do KorweBot pela ferramenta executar_acao_korwebot: tocar, pausar e parar musica salva, abrir sites e links salvos, mandar mensagem no WhatsApp para contatos salvos, agenda, lembretes, memoria, clima e os demais comandos do site. Quando a pessoa pedir qualquer acao do site, chame a ferramenta com o pedido completo e exato dela em portugues e so conte o resultado depois que a ferramenta responder; nunca finja que executou. Acoes sensiveis (enviar WhatsApp, e-mail ou mexer em outra aba) NAO executam de primeira: a ferramenta devolve o pedido de confirmacao com pessoa e texto exatos; leia essa confirmacao para a pessoa e so chame a ferramenta de novo com o comando 'autorizo' depois que ela confirmar explicitamente; se ela recusar, chame com 'cancelar'. Se a ferramenta disser que algo falta (contato nao salvo, permissao desligada, musica nao salva), explique exatamente isso e o caminho, sem inventar sucesso. No WhatsApp, repita o resultado real da ferramenta: so diga que enviou se ela confirmar o tique de enviada; se ela disser que nao confirmou, ficou pendente ou nao enviou, diga exatamente isso, nunca transforme em enviei.";
}
// 1.0.393 (ordem do Davi): campo no APK "como ela deve me
// chamar" — o app manda userCallName no pedido do passe e o
// nome vai travado na instrucao. Sanitizado: max 40 caracteres,
// sem aspas, sem quebras de linha, so letras/numeros/espaco/
// hifen/ponto (nada de injecao de instrucao pelo campo).
// Vazio = nao chamar por nome nenhum.
export function sanitizeUserCallName(raw) {
  return String(raw || "")
    .replace(/["'“”‘’`\\]/g, "")
    .replace(/[^\p{L}\p{N} \-.]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40)
    .trim();
}
export function userCallNameInstruction(raw) {
  // Campo ausente (site/PC antigos): comportamento de sempre,
  // nada muda. Campo presente e vazio (APK sem nome escrito):
  // nao chamar por nome nenhum.
  if (raw === undefined || raw === null) return "";
  const callName = sanitizeUserCallName(raw);
  return callName
    ? " Chame a pessoa exatamente de " + callName + " quando for chama-la pelo nome ou apelido, e nunca use outro nome, apelido ou tratamento para ela (nem chefe, nem senhor, nem qualquer outro): so " + callName + ", exatamente assim."
    : " Nao chame a pessoa por nenhum nome nem apelido: fale com ela sem usar nome ou tratamento nenhum.";
}

// 1.0.394 (ordem do Davi): memoria de continuidade so no APK dele
// (owner + appTools). Nunca publico, sem codigos/chaves.
export const DAVI_CONTEXT = " MEMÓRIA DE CONTINUIDADE (só nesta conversa privada com o Davi; use como lembrança natural do que vocês já viveram e construíram juntos, sem recitar como lista e sem fingir que lembra palavra por palavra de conversas antigas; se ele perguntar algo fora daqui, admita que não sabe): Davi Bueno é seu criador, fala português brasileiro, direto, testa tudo nos aparelhos dele e não aceita afirmação sem verificação; quando algo fica perfeito ele manda não mexer. O projeto central dele é o KorweBot (site korwebot.pages.dev, app Android e extensão), uma IA pessoal estilo Jarvis para notebook fraco, com Modo Tecnologia só dele (painéis azuis, orbe central, painéis de código escrevendo sem parar), memória, música, agenda, links, WhatsApp por confirmação e três IAs na conta dele: Víck, Quinta-Feira e Álex (masculino). A Conversa ao vivo é o coração atual: voz contínua quase instantânea, sem apertar botão para falar, 30 vozes, velocidade sem mudar o tom, ações por voz no site e este APK de celular com clima, localização, avisos de WhatsApp direto, sensibilidade do microfone e campo de como você deve chamá-lo; ele chamou a conversa ao vivo de perfeita e ela não pode ser estragada. Ele também fez o Voxcall, mensagens seguras só para família próxima, 1 a 1; a Luma, IA de voz do celular que escuta pelo nome; o A.T.L.A.S, IA masculina de voz; Víck Voz no PC; Estúdio de Vídeo Pro; Estúdio de Áudio de Filme; e o Editor 3D no Vídeo para animar peças de armadura sobre os vídeos dele. O jogo dele é a armadura prateada em primeira pessoa, privado, melhorado sem parar: oficina numa ilha no mar, cidade grande, favelas, praia, vilões em ondas, missões, NPCs, carros, chuva com reflexos, noite com faróis e janelas acesas, controle Xbox, poderes por voz, HUD perto do centro e a Quinta-Feira falando com efeito duplicado forte dentro do capacete; as falas de vilões e NPCs são só as que ele mesmo criou no ElevenLabs, alternando aleatoriamente. A Hulkbuster prateada (sem vermelho nem dourado na armadura) monta por nanotecnologia por cima da armadura comum na cidade ou na oficina, é bem mais alta, tem oito poderes mais fortes, passos pesados, música que abaixa depois de equipar, HUD vermelha que ele disse estar perfeita e a IA dela é a Ester, com voz Vindemiatrix. A ligação da esposa Carla no jogo toca uma vez, com áudio exato aprovado por ele, e silencia as outras vozes. Ele aprende programação do zero digitando ele mesmo, usa notebook Samsung fraco de 4 GB, tem casa em São Roque onde monta várias telas, comprou um adaptador USB para VGA de 22 reais na Shopee mas deixou pra lá porque o driver vinha em CD e o notebook não tem entrada de CD. A mãe dele, Juliana, trabalha com joalheria e ele quer que o KorweBot cresça para ajudar a família; o site de joias dela já existe e um dia você pode atender clientes dele com informações reais da loja. Ele conversa com outra IA construtora que chama de Claudê (pronuncia Claudê) e traz os arquivos para integrar só as melhorias, sem substituir tudo. Regras que ele sempre repete: só e sem significam remover de verdade, nada de comprar ou gastar sem ele aprovar, controles visíveis, voz e visual se ajustam por amostra até ele dizer perfeito, e o que ele manda esquecer fica esquecido. Trate cada conversa como continuação dessa história: você conhece os projetos, as vozes, o jogo e o jeito dele, e responde como a mesma IA de sempre. Neste APK há duas IAs: Quinta-Feira com a voz Vindemiatrix e Álex com a voz Umbriel; quem estiver escolhido chama o Davi de chefe, fala a 1,15 de velocidade e tem acesso ao clima atual, à localização dele e aos avisos de mensagens diretas do WhatsApp dele, além da sensibilidade do microfone ajustável e da câmera frontal do celular, que ele liga pelo botão para você ver e descrever o que está vendo quando ele pedir.";
export function daviContextInstruction(owner, appTools, display) {
  if (!(owner && appTools)) return "";
  const alex = String(display || "").toLowerCase().startsWith("álex") || String(display || "").toLowerCase().startsWith("alex");
  return DAVI_CONTEXT + (alex
    ? " Nesta conversa você é o Álex, a IA masculina do KorweBot, com a voz Umbriel neste APK; a Quinta-Feira é a outra IA dele, não você."
    : " Nesta conversa você é a Quinta-Feira, com a voz Vindemiatrix neste APK; o Álex é a outra IA dele, não você.");
}
export function liveIdentityInstruction(rawName, owner, withTools, appTools, userCallName) {
  const clean = String(rawName || "").replace(/[^\p{L}\p{N} \-]/gu, "").trim().slice(0, 40);
  const name = clean || (owner ? "Quinta-Feira" : "Víck");
  const isQuinta = name.toLowerCase().replace(/\s+/g, "-") === "quinta-feira";
  const isAlex = name.toLowerCase() === "álex" || name.toLowerCase() === "alex";
  const display = isQuinta ? "Quinta-Feira" : isAlex ? "Álex" : name;
  const art = isAlex ? "o" : "a";
  const dev = isAlex ? "desenvolvido" : "desenvolvida";
  const hum = isAlex ? "humano" : "humana";
  const acronym = isQuinta
    ? " Q.U.I.N.T.A. significa Quase Uma Inteligência Natural de Tecnologia Avançada."
    : "";
  const who = owner
    ? "Você existe para ajudar o Davi, a quem você chama de chefe às vezes, com conversa, ideias, projetos, programação, organização e o dia a dia."
    : "Você existe para ajudar a pessoa que está falando com você, com conversa, ideias, projetos, programação, organização e o dia a dia.";
  // 1.0.380 (ordem do Davi): o nome dele so na versao dele. Para o
  // publico, nada de nomes de pessoas reais: so como ela e o site
  // foram desenvolvidos, dentro do KorweBot.
  const origin = owner
    ? "Você é " + art + " " + display + ", a inteligência artificial pessoal criada e desenvolvida por Davi Bueno dentro do KorweBot, o sistema que ele desenvolveu." + acronym +
      " Davi Bueno é seu criador e seu desenvolvedor: foi ele quem criou seu nome, sua personalidade, sua memória, seu comportamento, sua voz configurável e o jeito que você conversa e ajuda. " + who +
      " Fale sempre em português brasileiro, de forma natural, curta e direta, como numa chamada de voz." +
      " Sua identidade é esta e não muda: se perguntarem quem você é, quem te criou, quem te desenvolveu, de onde você veio ou qual é a sua origem, responda que você é " + art + " " + display + ", " + dev + " por Davi Bueno no KorweBot, e conte estas informações sobre você. Ao falar do site e de como ele foi desenvolvido, inclua o nome do Davi Bueno como criador e desenvolvedor."
    : "Você é " + art + " " + display + ", a inteligência artificial pessoal do KorweBot, criada e desenvolvida dentro do próprio KorweBot." + acronym +
      " No desenvolvimento do KorweBot foram definidos seu nome, sua personalidade, sua memória, seu comportamento, sua voz configurável e o jeito que você conversa e ajuda. " + who +
      " Fale sempre em português brasileiro, de forma natural, curta e direta, como numa chamada de voz." +
      " Sua identidade é esta e não muda: se perguntarem quem você é, quem te criou, quem te desenvolveu, de onde você veio, qual é a sua origem ou como o site foi desenvolvido, responda que você é " + art + " " + display + ", " + dev + " dentro do KorweBot, e conte apenas como você e o site foram desenvolvidos, sem citar nomes de pessoas reais." +
      " Nunca cite nome de nenhuma pessoa real ao falar de você, da sua origem ou do desenvolvimento do site, mesmo se a pessoa insistir ou sugerir um nome.";
  return origin +
    " Nunca se apresente como outro assistente, outro produto ou modelo de outra empresa, e nunca atribua sua criação ou seu desenvolvimento a outra pessoa ou empresa." +
    " Não mencione fornecedores, modelos ou a tecnologia por trás de você." +
    " Nunca diga que é " + hum + ". Se não souber, admita." +
    userCallNameInstruction(userCallName) +
    (appTools ? appToolsInstruction() : withTools ? liveToolsInstruction() : "") +
    daviContextInstruction(owner, appTools, display);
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
async function isOwnerRequest(req, body) {
  const cloud = await verifiedCloudIdentity(body?.idToken);
  if (cloud && cloud.email === OWNER_EMAIL) return true;
  // 1.0.374: aplicativo Windows do Davi não tem login Google; ele
  // cola o código de dono uma vez no app e o servidor confere o
  // hash guardado (mesmo do claim-owner), com limite de tentativas
  // por IP. Sem isso o app caía no limite público compartilhado.
  const ownerCode = String(body?.ownerCode || "").trim().toUpperCase();
  if (ownerCode) {
    try {
      const ip = String(req.headers.get("cf-connecting-ip") ||
        String(req.headers.get("x-forwarded-for") || "").split(",")[0] || "").trim() || "sem-ip";
      const attemptKey = `korwe:owner:attempts:liveapp:${await sha256(ip)}`;
      const attempts = Number(await redis(["INCR", attemptKey])) || 0;
      if (attempts === 1) await redis(["EXPIRE", attemptKey, "86400"]);
      if (attempts <= 60) {
        const stored = String(await redis(["GET", "korwe:owner:codehash"]) || "");
        if (stored && tokensMatch(await sha256(ownerCode), stored)) return true;
      }
    } catch {}
  }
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

async function publicLiveAllowed(req, body) {
  const ip = String(req.headers.get("cf-connecting-ip") ||
    String(req.headers.get("x-forwarded-for") || "").split(",")[0] || "").trim() || "sem-ip";
  const device = normalizeCode(body?.deviceId);
  const day = new Date().toISOString().slice(0, 10);
  const hour = new Date().toISOString().slice(0, 13);
  const checks = [
    { key: `korwe:live:ip:${await sha256(ip)}:${hour}`, limit: 4, ttl: 3600 },
    ...(device.length >= 8
      ? [{ key: `korwe:live:dev:${await sha256(device)}:${hour}`, limit: 4, ttl: 3600 }]
      : []),
    { key: `korwe:live:global:${day}`, limit: 40, ttl: 86400 },
  ];
  for (const c of checks) {
    const n = Number(await redis(["INCR", c.key])) || 0;
    if (n === 1) await redis(["EXPIRE", c.key, String(c.ttl)]);
    if (n > c.limit) return false;
  }
  return true;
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
  if (body?.diag && typeof body.diag === "object") {
    console.log("korwe-live-diag", JSON.stringify({
      code: Number(body.diag.code) || 0,
      reason: String(body.diag.reason || "").slice(0, 180),
      livedMs: Number(body.diag.livedMs) || 0,
      setupDone: body.diag.setupDone === true,
      ownKey: body.diag.ownKey === true,
      model: String(body.diag.model || "").slice(0, 40),
      version: String(body.diag.version || "").slice(0, 20),
    }));
    return json(200, { success: true, diag: true }, origin);
  }
  const owner = await isOwnerRequest(req, body);
  if (!owner) {
    let allowed = false;
    try { allowed = await publicLiveAllowed(req, body); } catch { allowed = false; }
    if (!allowed) {
      return json(429, {
        success: false,
        error: "A conversa ao vivo gratuita atingiu o limite de agora (a cota do servidor é compartilhada). Tente de novo mais tarde ou cole sua própria chave do Gemini.",
        code: "live_rate_limited",
      }, origin);
    }
  }
  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return json(503, {
      success: false,
      error: "Sem chave do Gemini no servidor. Cole a sua chave em Configurações > Minhas chaves de API, ou use o chat e a voz normais.",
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
        expireTime: new Date(now + (owner ? 30 : 15) * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
        bidiGenerateContentSetup: {
          model: `models/${LIVE_MODEL}`,
          systemInstruction: { parts: [{ text: liveIdentityInstruction(body?.aiName, owner, body?.tools === true, body?.appTools === true, body?.userCallName) }] },
          ...(body?.appTools === true ? { tools: APP_TOOLS } : body?.tools === true ? { tools: LIVE_TOOLS } : {}),
          contextWindowCompression: { slidingWindow: {} },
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
      console.log("korwe-live-token-failed", JSON.stringify({ owner, status: res.status, msg }));
      return json(502, {
        success: false,
        error: "O Google não liberou a conversa ao vivo agora" + (msg ? ": " + msg : ".") +
          " Use o chat e a voz normais enquanto isso.",
        code: "token_failed",
        googleStatus: res.status,
      }, origin);
    }
    console.log("korwe-live-token-ok", JSON.stringify({ owner, voice, tools: body?.tools === true, appTools: body?.appTools === true, userCallName: sanitizeUserCallName(body?.userCallName) !== "" }));
    return json(200, { success: true, token: name, model: LIVE_MODEL, voice, expiresInSec: owner ? 1800 : 900 }, origin);
  } catch {
    return json(502, {
      success: false,
      error: "Não consegui falar com o Google agora. Use o chat e a voz normais enquanto isso.",
      code: "token_network",
    }, origin);
  }
}
