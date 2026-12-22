// Ajuda / feedback / denúncia / comprovante do KorweBot (site + web).
// O envio vai para /api/feedback no site oficial (config.js), que
// grava a mensagem no Cloudflare KV. Se o envio falhar, ele fica numa
// fila local do navegador e a pessoa pode copiar/compartilhar —
// nunca fingimos envio.
(function () {
  "use strict";
  var QUEUE_KEY = "korwebot_feedback_queue_v1";

  function endpoint() {
    return (window.KORWE_CONFIG && window.KORWE_CONFIG.feedbackEndpoint || "").trim();
  }
  function queue() {
    try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); }
    catch (e) { return []; }
  }
  function saveQueue(q) {
    try { localStorage.setItem(QUEUE_KEY, JSON.stringify(q)); } catch (e) {}
  }
  function formatMessage(p) {
    var labels = { dificuldade: "Dificuldade", bug: "Bug", feedback: "Feedback", denuncia: "Denúncia", avaliacao: "Avaliação" };
    var lines = [
      "KorweBot — " + (labels[p.type] || p.type),
      "Origem: " + (p.source || "site"),
      "Data: " + p.createdAt,
      p.contact ? "Contato para resposta: " + p.contact : "Contato: (não informado)",
      p.publishConsent ? "Autorização de publicação: SIM — autorizo mostrar meu elogio na página inicial" +
        (p.displayName ? " como “" + p.displayName + "”" : " sem nome") +
        " (aguardando aprovação do Davi)" : "Autorização de publicação: não",
      "",
      p.text
    ];
    return lines.join("\n");
  }

  // Respondedor local de ajuda (1.0.20): "Responder agora" SEMPRE
  // responde, mesmo sem nenhuma API preenchida e sem internet.
  // Regras/palavras-chave em pt-BR, passo a passo prático.
  function normText(s) {
    return String(s || "").toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }
  function localGuidance(rawText) {
    var t = normText(rawText);
    function has() {
      for (var i = 0; i < arguments.length; i++)
        if (t.indexOf(arguments[i]) >= 0) return true;
      return false;
    }
    if (has("503", "sobrecarreg", "overload", "servidor ocupado", "indisponivel"))
      return "Erro 503 = o servidor do provedor de IA está sobrecarregado, não é defeito do KorweBot nem da sua chave.\n" +
        "1) Aguarde alguns minutos e envie de novo.\n2) Se continuar, troque o provedor em Configurações > Raciocínio LLM (ex.: de Gemini para Groq) e salve.\n" +
        "3) Confira sua internet. Suas configurações não se perdem trocando de provedor.";
    if (has("429", "limite de uso", "quota", "cota", "rate limit", "muitas requisicoes", "too many"))
      return "Erro 429 = você bateu no limite de uso do provedor (cota do plano gratuito ou muitas mensagens seguidas).\n" +
        "1) Aguarde um pouco (minutos a algumas horas, conforme o provedor) e tente de novo.\n" +
        "2) Ou troque para outro provedor com chave preenchida em Configurações > Raciocínio LLM.\n" +
        "3) Nos sites dos provedores dá para ver seu uso/cota e, se quiser, assinar um plano maior.";
    if (has("401", "403", "chave invalida", "api key not valid", "unauthorized", "permissao negada", "sem permissao"))
      return "Erro 401/403 = a chave de API foi recusada (inválida, revogada ou sem permissão/créditos).\n" +
        "1) Abra Configurações > Raciocínio LLM e confira se a chave colada é do provedor selecionado, sem espaços no começo/fim.\n" +
        "2) Gere uma chave nova no site oficial do provedor (embaixo do campo da chave tem o passo a passo e o botão do site), cole e salve.\n" +
        "3) Em provedores pagos (Claude/OpenAI), confira se a conta tem créditos. Nunca compartilhe sua chave.";
    if (has("404", "modelo nao existe", "model not found", "aposentad", "descontinuad", "retired"))
      return "Erro 404 costuma ser nome de modelo que não existe mais (o provedor aposentou o modelo).\n" +
        "1) Abra Configurações > Raciocínio LLM.\n2) No campo Modelo, apague o nome antigo e deixe o padrão atual do provedor (ex.: Gemini gemini-3.8-flash; Groq openai/gpt-oss-120b; Claude claude-haiku-5-5; ChatGPT gpt-4o-mini; Muse muse-spark-1.3).\n" +
        "3) Toque em “Salvar motor de raciocínio” e tente de novo.";
    if (has("400", "bad request", "formato do modelo", "model name"))
      return "Erro 400 costuma ser formato/nome de modelo errado ou pedido recusado pelo provedor.\n" +
        "1) Em Configurações > Raciocínio LLM, confira o campo Modelo: só o nome do modelo, sem aspas, sem espaços e sem “models/” na frente.\n" +
        "2) Se não souber, volte ao modelo padrão do provedor e salve.\n3) Confira se a chave é do mesmo provedor selecionado e tente de novo.";
    if (has("gemini", "ai studio", "google ai"))
      return "Para preencher a API do Gemini (grátis com limites):\n" +
        "1) Entre em aistudio.google.com/apikey com sua conta Google.\n2) Toque em “Create API key” e copie a chave.\n" +
        "3) No KorweBot: Configurações > Raciocínio LLM > provedor Gemini > cole a chave no campo “Chave de API do Gemini”.\n" +
        "4) Toque em “Salvar motor de raciocínio”. Pronto — não compartilhe a chave com ninguém.";
    if (has("groq"))
      return "Para preencher a API da Groq (grátis com limites, respostas rápidas):\n" +
        "1) Entre em console.groq.com/keys e faça login/crie a conta.\n2) Toque em “Create API Key” e copie a chave.\n" +
        "3) No KorweBot: Configurações > Raciocínio LLM > provedor Groq > cole a chave.\n4) Toque em “Salvar motor de raciocínio”.";
    if (has("claude", "anthropic"))
      return "Para preencher a API do Claude (Anthropic; uso normalmente pago, com créditos):\n" +
        "1) Entre em console.anthropic.com e faça login/crie a conta.\n2) Abra API Keys > criar chave (Create Key) e copie.\n" +
        "3) No KorweBot: Configurações > Raciocínio LLM > provedor Claude > cole a chave.\n4) Toque em “Salvar motor de raciocínio”.";
    if (has("chatgpt", "openai", "gpt"))
      return "Para preencher a API do ChatGPT (OpenAI; uso normalmente pago, com créditos):\n" +
        "1) Entre em platform.openai.com/api-keys e faça login/crie a conta.\n2) Toque em “Create new secret key” e copie (só aparece uma vez).\n" +
        "3) No KorweBot: Configurações > Raciocínio LLM > provedor ChatGPT > cole a chave.\n4) Toque em “Salvar motor de raciocínio”.";
    if (has("muse", "meta ai", "dev.meta"))
      return "Para preencher a API do Muse (Meta):\n" +
        "1) Entre em dev.meta.ai e faça login.\n2) Abra API Keys, crie uma chave e copie.\n" +
        "3) No KorweBot: Configurações > Raciocínio LLM > provedor Muse > cole a chave (modelo padrão muse-spark-1.3).\n" +
        "4) Toque em “Salvar motor de raciocínio”. Confira no site da Meta se há uso gratuito ou cobrança.";
    if (has("elevenlabs"))
      return "Para preencher a chave de voz da ElevenLabs (grátis limitado, depois pago):\n" +
        "1) Entre em elevenlabs.io e faça login/crie a conta.\n2) Abra perfil/configurações > API Keys, crie/copie a chave.\n" +
        "3) No KorweBot: Configurações > Voz > ferramenta ElevenLabs > cole a chave e toque em “Salvar chave de voz”.\n" +
        "4) Para salvar uma voz, copie o Voice ID na biblioteca de vozes do site e cole em “ID da voz”. Sem chave, ele usa a voz do navegador/celular.";
    if (has("cartesia"))
      return "Para preencher a chave de voz da Cartesia (grátis limitado, depois pago):\n" +
        "1) Entre em play.cartesia.ai/keys e faça login/crie a conta.\n2) Crie uma API key e copie a chave inteira (começa com sk_car_), sem espaços.\n" +
        "3) No KorweBot: Configurações > Voz > ferramenta Cartesia > cole a chave e toque em “Salvar chave de voz”. Chave da ElevenLabs não funciona neste campo.\n" +
        "4) O ID de cada voz fica na biblioteca de vozes do site. Sem chave, ele usa a voz do navegador/celular.";
    if (has("links salvos", "link salvo", "salvar link", "instagram", "youtube", "meu canal"))
      return "Links salvos:\n" +
        "1) Abra Configurações > Links salvos.\n" +
        "2) Escreva um nome e o endereço do site e toque em “Salvar link” — quantos quiser.\n" +
        "3) Depois peça no chat ou por voz: “abra o link [nome]” — ele abre em uma nova aba.\n" +
        "Não há acesso conectado a contas de Instagram ou YouTube; abrir links desses sites continua possível.";
    if (has("gmail", "e-mail", "email", "caixa de entrada"))
      return "Para conectar o Gmail:\n" +
        "Na versão web, a conexão é por token de acesso OAuth do Google (escopo gmail.readonly ou gmail.modify), colado em Configurações > Gmail, Calendário, Horário e Clima. A senha de app/IMAP do Android não funciona no navegador, e o token expira em cerca de 1 hora.\n" +
        "No app Android, o caminho mais simples é a senha de app: ative a verificação em 2 etapas, crie a senha de 16 dígitos em myaccount.google.com/apppasswords, ative o IMAP no Gmail e cole em Configurações > Gmail sem Google Cloud. Não use sua senha normal.\n" +
        "Depois peça no chat: “mostre meus e-mails não lidos”.";
    if (has("calendario", "agenda", "compromisso", "evento"))
      return "Calendário:\n" +
        "1) Na web, os eventos ficam no calendário da própria web (neste navegador): crie pelo chat (“agende dentista amanhã às 15h”) ou em Configurações > Gmail, Calendário, Horário e Clima.\n" +
        "2) No app Android: Configurações > “Permitir calendário”, aceite as permissões e peça no chat “minha agenda de hoje”.";
    if (has("clima", "tempo agora", "previsao", "chover", "temperatura"))
      return "Clima e horário não precisam de chave de API:\n" +
        "1) Pergunte no chat “que horas são?”, “clima agora” ou “clima em São Paulo”.\n" +
        "2) Para o clima da sua localização, permita a localização quando o navegador/app pedir.\n" +
        "Se não permitir, é só dizer o nome da cidade.";
    if (has("qual provedor", "qual api", "qual ia", "melhor provedor", "gratis", "de graca", "sem pagar", "comecar"))
      return "Para começar sem pagar: Gemini e Groq têm uso gratuito com limites.\n" +
        "• Gemini: chave em aistudio.google.com/apikey (conta Google).\n• Groq: chave em console.groq.com/keys (respostas bem rápidas).\n" +
        "Claude (Anthropic) e ChatGPT (OpenAI) normalmente cobram pelo uso da API. Muse é pela Meta (dev.meta.ai).\n" +
        "Você pode preencher mais de um e trocar quando quiser em Configurações > Raciocínio LLM — trocar não apaga as outras chaves. Embaixo de cada campo tem o passo a passo do site certo.";
    if (has("privacidade", "seguranca das chaves", "minhas chaves", "onde ficam as chaves"))
      return "Suas chaves ficam guardadas no seu perfil neste navegador/aparelho, ocultas até você confirmar mostrar. O chat vai direto ao provedor de IA que você configurou, com a sua chave. Ajuda/feedback nunca inclui suas chaves.\n" +
        "Cuidados: nunca compartilhe chave/token/senha de app, não mande foto da tela com a chave visível e, se vazar, revogue/regenere a chave no site do provedor.\n" +
        "Em Configurações > Segurança e privacidade dá para exportar backup cifrado e apagar seus dados.";
    if (has("api", "chave", "preencher", "configurar a ia", "nao responde", "modo local", "sem resposta", "resposta limitada"))
      return "O KorweBot usa a SUA chave de API do provedor de IA escolhido — sem chave, ele responde só no modo local, limitado.\n" +
        "1) Escolha um provedor em Configurações > Raciocínio LLM. Para começar de graça: Gemini (aistudio.google.com/apikey) ou Groq (console.groq.com/keys).\n" +
        "2) No site do provedor, crie a chave e copie.\n3) Cole no campo “Chave de API” (embaixo dele tem o guia do provedor escolhido e o botão para abrir o site).\n" +
        "4) Toque em “Salvar motor de raciocínio” e mande uma mensagem no chat para testar. Nunca compartilhe sua chave.";
    if (has("perdi", "sumiu", "sumiram", "apagou", "outro celular", "troquei de celular", "novo celular", "configuracoes", "nao aparecem", "nao voltou", "backup"))
      return "Suas APIs e configurações ficam salvas no perfil da sua conta (ou visitante) NESTE navegador/aparelho. Sair da conta não apaga nada: entrar de novo com a mesma conta aqui traz tudo de volta já preenchido.\n" +
        "Para levar a outro aparelho ou para o app sem perder nada:\n" +
        "1) Aqui: Configurações > Segurança e privacidade > crie a senha do backup > “Exportar backup cifrado” e guarde o arquivo.\n" +
        "2) No outro aparelho/app: Configurações > Segurança e privacidade > “Importar backup”, escolha o arquivo e digite a mesma senha.\n" +
        "Tudo volta já preenchido.";
    if (has("login", "conta", "convidado", "visitante", "cadastro", "entrar", "senha da conta"))
      return "Você pode usar sem login: toque em “Continuar sem login” (visitante) — suas APIs e configurações ficam salvas neste navegador.\n" +
        "Se criar conta/entrar depois pela primeira vez, o que você já preencheu como visitante vai para a sua conta, sem perder nada.\n" +
        "Entrar de novo com a mesma conta neste navegador traz suas configurações de volta; trocar de conta não mistura perfis. Para outro aparelho, use o backup cifrado em Configurações > Segurança e privacidade.";
    if (has("nome de chamada", "ativacao", "segundo plano", "chamar pelo nome", "acordar", "wake"))
      return "O nome de chamada vale para a voz em segundo plano do app Android: Configurações > Voz, escreva o nome (ex.: Luna), salve e ligue “Segundo plano”, permitindo o microfone.\n" +
        "Ao ouvir o nome, ele cumprimenta pelo nome escolhido (ou só “Olá! Como posso ajudar?” se nenhum nome foi escolhido) e abre o microfone; diga “parar” para voltar a esperar o nome.\n" +
        "Na web não há escuta fora do navegador — a conversa por voz funciona com a aba aberta.";
    if (has("voz", "falar", "fala", "ouvir", "ouve", "microfone", "audio", "nao escuta"))
      return "Se a voz não fala ou não ouve:\n" +
        "1) Permita o microfone quando o navegador/app pedir (na web, no cadeado da barra de endereço dá para liberar).\n" +
        "2) Confira o volume e se não está no silencioso/fone desconectado. Na web, mantenha a aba aberta durante a conversa por voz.\n" +
        "3) Sem chave ElevenLabs/Cartesia, ele usa a voz do navegador/celular — isso é normal. Com chave, confira em Configurações > Voz se a chave e o ID da voz estão salvos.\n" +
        "4) No chat, tocar no alto-falante de uma mensagem de novo PARA a fala.";
    if (has("atualizar", "atualizacao", "nova versao", "versao nova"))
      return "Para atualizar o KorweBot:\n" +
        "1) A versão web se atualiza sozinha: recarregue a página (se o navegador segurar a antiga, feche e abra a aba).\n" +
        "2) No Android: korwebot.pages.dev > Downloads, baixe o APK mais novo e instale POR CIMA do atual, sem desinstalar — suas APIs e configurações ficam.\n" +
        "O KorweBot não está na Play Store; baixe só do site oficial.";
    if (has("instalar", "apk", "baixar", "download", "play store"))
      return "Para baixar e instalar (Android):\n" +
        "1) Entre em korwebot.pages.dev > Downloads e baixe o APK.\n2) Abra o arquivo baixado (mantenha o nome terminando em .apk).\n" +
        "3) Se o Android pedir, permita instalar apps do navegador/arquivos.\n4) Para atualizar depois, instale a versão nova por cima, sem desinstalar, para manter suas configurações.\n" +
        "No PC, use a versão web do site (Windows instalável ainda não existe). O KorweBot não está na Play Store.";
    if (has("privacidade", "seguranca", "seguro", "roubar", "vazar", "minhas chaves", "onde ficam"))
      return "Suas chaves ficam guardadas no seu perfil neste navegador/aparelho, ocultas até você confirmar mostrar. O chat vai direto ao provedor de IA que você configurou, com a sua chave. Ajuda/feedback nunca inclui suas chaves.\n" +
        "Cuidados: nunca compartilhe chave/token/senha de app, não mande foto da tela com a chave visível e, se vazar, revogue/regenere a chave no site do provedor.\n" +
        "Em Configurações > Segurança e privacidade dá para exportar backup cifrado e apagar seus dados.";
    if (has("idioma", "lingua", "language", "portugues", "ingles"))
      return "Para mudar o idioma: Configurações > Idioma, escolha na lista (ou “Automático” para seguir o navegador/aparelho).\n" +
        "O idioma escolhido vale para as respostas da IA, reconhecimento de voz, voz local e textos principais da interface.";
    if (has("tema", "escuro", "claro", "cor do app", "aparencia"))
      return "Para trocar o tema: Configurações > Aparência e alterne entre Roxo Escuro e Modo Claro. A troca é instantânea e fica salva no seu perfil.";
    if (has("fixar", "fixada", "pin"))
      return "Para fixar uma conversa: na lista de conversas (menu lateral), use a opção de fixar na conversa desejada. Conversas fixadas ficam no grupo “Fixadas”, no topo, para você achar rápido. Desfixar é no mesmo lugar.";
    if (has("exportar", "compartilhar conversa", "salvar conversa"))
      return "Para exportar/compartilhar uma conversa: abra a conversa e use a opção de exportar/compartilhar no menu dela. Arquivos gerados (códigos/documentos) ficam na biblioteca de arquivos.";
    if (has("memoria", "lembrar", "lembre"))
      return "Memória: diga no chat “lembre que …” ou adicione manualmente em Configurações > Memória. O KorweBot usa essas memórias nas conversas do seu perfil. Em Configurações dá para apagar memórias uma a uma ou todas.";
    if (has("imagem", "foto", "desenho", "gerar audio", "criar musica", "mp3"))
      return "O KorweBot não cria imagens nem áudios. Você pode anexar uma imagem sua no chat para ele comentar/analisar, conversar por voz — mas geração de imagem/áudio não faz parte do app.";
    if (has("lento", "demora", "processando", "trav", "nao carrega"))
      return "Demora ou “processando” longo costuma ser o provedor de IA sobrecarregado (ex.: erro 503) ou conexão fraca.\n" +
        "1) Aguarde e tente de novo.\n2) Troque o provedor/modelo em Configurações > Raciocínio LLM.\n3) Confira sua internet e se a chave está válida.\n" +
        "Se travar sempre na mesma tela, envie um bug para o desenvolvedor descrevendo o passo a passo.";
    if (has("denuncia", "denunciar", "abuso"))
      return "Para denunciar: toque na bandeira numa mensagem do chat ou vá em Configurações > Ajuda, feedback e denúncia, escolha “Denúncia”, a categoria e descreva. Depois envie para o desenvolvedor. Não inclua suas chaves de API no texto.";
    if (has("feedback", "sugestao", "bug"))
      return "Para enviar bug/feedback ao desenvolvedor: Configurações > Ajuda, feedback e denúncia, escolha o tipo, descreva o que aconteceu (o que fez, o que esperava e o que deu errado) e envie. “Responder agora” é só para dificuldades e responde na hora, mesmo sem API preenchida.";
    return "Vamos por partes — os problemas mais comuns se resolvem assim:\n" +
      "1) IA não responde direito: confira a chave em Configurações > Raciocínio LLM (embaixo do campo tem o guia com o site do provedor; Gemini e Groq são grátis com limites).\n" +
      "2) Erro com número: 401/403 = chave recusada; 404 = modelo aposentado; 429 = limite de uso; 503 = provedor sobrecarregado.\n" +
      "3) Configurações sumiram: entre com a mesma conta neste navegador ou importe o backup cifrado (Configurações > Segurança e privacidade).\n" +
      "4) Voz: permita o microfone e confira Configurações > Voz.\n" +
      "Se não resolver, troque para “Enviar para o desenvolvedor” aqui nesta tela e descreva o passo a passo do que aconteceu — ele responde ou corrige.";
  }

  // payload: {type, category, text, contact, source, appVersion, platform}
  // Só estes campos (mais data/origem técnica mínima) são enviados;
  // chaves de API nunca entram no payload.
  // Retorna Promise<{sent:boolean, queued:boolean, message:string}>
  function submit(payload) {
    var p = {
      type: payload.type || "",
      category: payload.category || "",
      rating: payload.rating || null,
      text: payload.text || "",
      contact: payload.contact || "",
      publishConsent: payload.publishConsent === true,
      displayName: String(payload.displayName || "").slice(0, 40),
      source: payload.source || "site",
      createdAt: new Date().toISOString(),
      app: "KorweBot",
      appVersion: payload.appVersion || "web",
      platform: payload.platform || "web",
      userAgent: navigator.userAgent
    };
    var url = endpoint();
    function queueIt() {
      var q = queue(); q.push(p); saveQueue(q);
      return { sent: false, queued: true, payload: p, message: formatMessage(p) };
    }
    if (!url) return Promise.resolve(queueIt());

    var labels = { dificuldade: "Dificuldade", bug: "Bug", feedback: "Feedback", denuncia: "Denúncia", avaliacao: "Avaliação" };
    var subject = /^Comprovante de pagamento\b/.test(p.text)
      ? "KorweBot — Comprovante Pix (" + p.source + ")"
      : "KorweBot — " + (labels[p.type] || p.type || "Feedback") + " (" + p.source + ")";
    var body = {
      subject: subject,
      type: p.type,
      category: p.category,
      rating: p.rating,
      text: p.text,
      contact: p.contact,
      publishConsent: p.publishConsent,
      displayName: p.displayName,
      source: p.source,
      createdAt: p.createdAt,
      app: p.app,
      appVersion: p.appVersion,
      platform: p.platform,
      userAgent: p.userAgent
    };
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (raw) {
        var data = null;
        try { data = JSON.parse(raw); } catch (e) {}
        // Só consideramos enviado quando /api/feedback confirma a
        // gravação no KV com success verdadeiro explícito.
        var ok = r.ok && data && (data.success === true || data.success === "true");
        if (!ok) throw new Error("Servidor de feedback recusou o envio");
        return { sent: true, queued: false, payload: p, message: formatMessage(p) };
      });
    }).catch(function () { return queueIt(); });
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText)
      return navigator.clipboard.writeText(text);
    var ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta);
    return Promise.resolve();
  }

  window.KorweFeedback = {
    submit: submit,
    localGuidance: localGuidance,
    formatMessage: formatMessage,
    copyText: copyText,
    hasEndpoint: function () { return !!endpoint(); },
    queuedCount: function () { return queue().length; }
  };
})();
