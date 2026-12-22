// KorweBot 1.0.200 — banco de frases da voz clonada.
// Ideia do Davi: pré-gerar frases comuns uma vez e reutilizar,
// gastando menos pedidos da nuvem gratuita (50/dia). Frases
// prontas, não palavras soltas coladas (entonação robótica).
// Toda frase gerada na voz clonada/importada fica guardada no
// Redis do servidor, sem prazo, por voz + estilo + texto
// normalizado. Resposta nova é dividida em frases: as que já
// estão no banco tocam do cache sem nenhum pedido ao provedor
// e só as frases novas são geradas (e guardadas para sempre).
// O banco NÃO enche sozinho queimando cota: enche sob demanda
// e pelo botão opcional de preparar até 10 por clique.

export const PHRASE_BANK_STYLE = "dublador";
export const PHRASE_BANK_MAX_PHRASES = 300;
export const PHRASE_BANK_MAX_BYTES = 18_000_000;
export const PHRASE_BANK_PREPARE_CAP = 10;

// Frases curtas mais repetidas do Modo Tecnologia, em ordem de
// prioridade de preparo. Nenhuma afirma sucesso falso: frases
// de confirmação só são faladas pelos fluxos que já verificaram
// a ação. Sem apelido inventado — variantes com nome são
// montadas só com o apelido escrito pelo Davi (ver abaixo).
export const PHRASE_BANK_PHRASES = [
  // Chamada pelo nome e escuta
  "Sim?", "Estou ouvindo.", "Pode falar.", "Estou escutando.",
  "Não ouvi nada.", "Pode repetir?", "Não entendi.",
  "Fale mais perto do microfone.", "Escuta ativada.",
  "Escuta desativada.", "Microfone ligado.", "Microfone desligado.",
  "Não estou ouvindo o microfone.", "Permita o microfone no navegador.",
  // Confirmações e andamento
  "Pronto.", "Feito.", "Entendido.", "Certo.", "Perfeito.",
  "Combinado.", "Claro.", "Com certeza.", "Um momento.",
  "Só um instante.", "Estou verificando.", "Verificando agora.",
  "Já vou fazer isso.", "Já estou cuidando disso.",
  "Pode deixar comigo.", "Quase lá.", "Concluído.", "Salvo.",
  "Guardado.", "Atualizado.", "Cancelado.", "Parado.",
  "Continuando.", "Voltando.", "Parei de falar.",
  // Abrir e fechar áreas, sites e painéis
  "Abrindo as configurações.", "Abrindo a biblioteca.",
  "Abrindo as funções.", "Abrindo a ajuda.", "Abrindo o mapa.",
  "Abrindo a câmera.", "Abrindo a programação.",
  "Abrindo os estudos de tecnologia.", "Abrindo o WhatsApp.",
  "Abrindo o YouTube.", "Abrindo o Google.", "Abrindo o site.",
  "Abrindo o link salvo.", "Fechando a janela.",
  "Fechando o painel.", "Fechando o site.",
  "Voltando para a tela principal.", "Entrando no Modo Tecnologia.",
  "Saindo do Modo Tecnologia.",
  // WhatsApp (envio só depois de confirmação e verificação)
  "Para quem você quer mandar?", "Qual é a mensagem?",
  "Quer que eu envie essa mensagem?",
  "Confirme dizendo autorizo.",
  "Vou enviar depois da sua confirmação.",
  "Não encontrei esse contato.", "Encontrei o contato.",
  "Mensagem enviada e conferida na conversa.",
  "Não consegui confirmar o envio.",
  "O WhatsApp Web não está aberto.",
  "O WhatsApp Web está aguardando login pelo QR Code.",
  "Nova mensagem de contato principal.",
  "Quer que eu leia a mensagem?", "Não vou abrir a conversa.",
  "Chamada encerrada.",
  // Sistemas, internet e câmera (só quando perguntado)
  "Sistemas verificados e funcionando.",
  "Verificação de sistemas concluída.", "Internet conectada.",
  "Sem internet no momento.", "Câmera ligada.", "Câmera desligada.",
  "Não consigo acessar a câmera.", "Permita a câmera no navegador.",
  "Você está sentado.", "Você está de pé.",
  "Não vejo ninguém na câmera agora.", "Vejo uma pessoa na câmera.",
  // Erros honestos e limite do provedor
  "O provedor de voz atingiu o limite gratuito.",
  "Vou falar com William como reserva.",
  "A voz clonada falhou agora.",
  "Tente de novo em alguns minutos.", "Algo deu errado.",
  "Não consegui fazer isso agora.", "Houve um erro de conexão.",
  // Música
  "Tocando a música.", "Música pausada.", "Música retomada.",
  "Parando a música.", "Próxima música.", "Volume aumentado.",
  "Volume diminuído.", "Não encontrei essa música.",
  "Música salva.", "Música removida.",
  // Lembretes, busca e arquivos
  "Lembrete criado.", "Lembrete apagado.", "Para que horas?",
  "Qual é o lembrete?", "Não há lembretes para hoje.",
  "Pesquisando agora.", "Encontrei o resultado.",
  "Não encontrei nada sobre isso.", "Vou abrir o resultado.",
  "Resumo pronto.", "Texto criado.", "Arquivo criado.",
  "Download iniciado.", "Download concluído.",
  // Saudação e despedida
  "Bom dia.", "Boa tarde.", "Boa noite.",
  // Respostas automáticas locais (1.0.203) — na conta do Davi
  // saem na voz Microsoft na hora; aqui ficam para o preparo
  // opcional do banco, sem nunca esperar geração para responder.
  "Disponha, chefe.", "Aguardo, chefe.", "Estou bem, chefe.",
  "Sem problemas, chefe.", "Parei, chefe.", "Até mais, chefe.",
  "Estou ouvindo, chefe.", "Obrigado, chefe.",
  "No que posso ser útil hoje?", "Como posso ajudar?",
  "Até logo.", "Até mais.", "Obrigado.", "De nada.",
  "Desculpe.", "Sem problemas.", "Boa pergunta.", "Vamos lá.",
];

// Variantes com o apelido escrito por ele (nunca inventado).
export function phraseBankList(nickname) {
  const nick = String(nickname || "").trim().slice(0, 40);
  if (!nick) return [...PHRASE_BANK_PHRASES];
  return [
    `Sim, ${nick}?`, `Estou ouvindo, ${nick}.`, `Pode falar, ${nick}.`,
    `No que posso ser útil hoje ${nick}?`,
    ...PHRASE_BANK_PHRASES,
  ];
}

// Normalização da chave: caixa, espaços e pontuação final são
// equivalentes ("Pronto", "pronto." e " PRONTO! " são a mesma
// frase). Números, nomes e palavras diferentes nunca colidem.
export function normalizePhrase(text) {
  return String(text || "")
    .replace(/[#*`>"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[.!?…;:,]+$/u, "")
    .trim();
}

// Divide a resposta em frases naturais sem juntar frases
// diferentes (juntar impediria reutilizar). Frase longa demais
// quebra em vírgulas/ponto e vírgula e, se preciso, em palavras.
export function splitPhrases(text, maxLen = 240) {
  const clean = String(text || "").replace(/[#*`>]/g, "")
    .replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]*["”)]?\s*/g) || [clean];
  const out = [];
  const pushLong = (part) => {
    let rest = part.trim();
    while (rest.length > maxLen) {
      let cut = rest.lastIndexOf(", ", maxLen);
      if (cut < 60) cut = rest.lastIndexOf("; ", maxLen);
      if (cut < 60) cut = rest.lastIndexOf(" ", maxLen);
      if (cut < 40) cut = maxLen;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
  };
  for (const s of sentences) {
    const part = s.trim();
    if (part) pushLong(part);
  }
  return out.filter(Boolean);
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Núcleo do banco com armazenamento injetado (Redis no servidor,
// memória nos testes). kv: get/set/del/hgetall/hset/hdel/incr.
// generate(phrase) -> Buffer MP3 ou lança erro (limite/falha).
export class PhraseBank {
  constructor({ kv, scope, sampleVersion, style, generate, legacyGet,
    maxPhrases = PHRASE_BANK_MAX_PHRASES,
    maxBytes = PHRASE_BANK_MAX_BYTES, now = () => Date.now() }) {
    this.kv = kv;
    this.scope = String(scope || "voz");
    this.sampleVersion = String(sampleVersion || "");
    this.style = String(style || PHRASE_BANK_STYLE);
    this.generate = generate;
    this.legacyGet = legacyGet || null;
    this.maxPhrases = maxPhrases;
    this.maxBytes = maxBytes;
    this.now = now;
    const base = `korwe:owner:phrase-bank:${this.scope}:`;
    this.metaKey = base + "meta";
    this.entriesKey = base + "entries";
    this.audioPrefix = base + "audio:";
    this.hitsKey = base + "hits";
    this.generatedKey = base + "generated";
    this._versionChecked = false;
  }

  async phraseHash(text) {
    return sha256Hex(this.style + "|" + normalizePhrase(text));
  }

  // Amostra trocada (reimportou a voz) = áudio antigo é de outra
  // voz: limpa o banco antes de qualquer uso.
  async ensureVersion() {
    if (this._versionChecked) return;
    this._versionChecked = true;
    let meta = null;
    try { meta = JSON.parse(String(await this.kv.get(this.metaKey) || "null")); }
    catch { meta = null; }
    if (meta && String(meta.sampleVersion || "") !== this.sampleVersion) {
      await this.clear();
    }
    if (!meta || String(meta.sampleVersion || "") !== this.sampleVersion) {
      await this.kv.set(this.metaKey,
        JSON.stringify({ sampleVersion: this.sampleVersion }));
    }
  }

  async entries() {
    const raw = await this.kv.hgetall(this.entriesKey);
    const map = new Map();
    if (raw && typeof raw === "object") {
      // Upstash devolve objeto; alguns clientes devolvem lista
      // alternada campo/valor. Aceita os dois.
      const pairs = Array.isArray(raw)
        ? Array.from({ length: Math.floor(raw.length / 2) },
            (_, i) => [raw[i * 2], raw[i * 2 + 1]])
        : Object.entries(raw);
      for (const [field, value] of pairs) {
        try { map.set(String(field), JSON.parse(String(value))); }
        catch { /* entrada corrompida é ignorada */ }
      }
    }
    return map;
  }

  async _recordHit(hash, entry) {
    await this.kv.incr(this.hitsKey);
    if (entry) {
      entry.hits = Number(entry.hits || 0) + 1;
      entry.lastUsedAt = this.now();
      await this.kv.hset(this.entriesKey, hash, JSON.stringify(entry));
    }
  }

  // Só cache, sem gerar nada (pré-aquecimento não queima cota).
  async getCached(text) {
    await this.ensureVersion();
    const hash = await this.phraseHash(text);
    const hit = await this.kv.get(this.audioPrefix + hash);
    if (hit) {
      const entries = await this.entries();
      await this._recordHit(hash, entries.get(hash));
      return Buffer.from(String(hit), "base64");
    }
    if (this.legacyGet) {
      const legacy = await this.legacyGet(text);
      if (legacy) {
        const buf = Buffer.from(String(legacy), "base64");
        await this._put(hash, text, buf, false);
        const entries = await this.entries();
        await this._recordHit(hash, entries.get(hash));
        return buf;
      }
    }
    return null;
  }

  async _put(hash, text, buf, countGenerated = true) {
    const b64 = buf.toString("base64");
    await this.kv.set(this.audioPrefix + hash, b64);
    const entry = { text: String(text).slice(0, 240), bytes: b64.length,
      createdAt: this.now(), lastUsedAt: this.now(), hits: 0 };
    await this.kv.hset(this.entriesKey, hash, JSON.stringify(entry));
    if (countGenerated) await this.kv.incr(this.generatedKey);
    await this._enforceCap(hash);
    return entry;
  }

  // Teto honesto: no máximo maxPhrases frases e maxBytes de
  // áudio guardado; passou, sai a menos usada recentemente
  // (nunca a que acabou de entrar).
  async _enforceCap(keepHash) {
    const entries = await this.entries();
    let total = 0;
    for (const e of entries.values()) total += Number(e.bytes || 0);
    if (entries.size <= this.maxPhrases && total <= this.maxBytes) return;
    const sorted = [...entries.entries()]
      .filter(([h]) => h !== keepHash)
      .sort((a, b) => Number(a[1].lastUsedAt || 0) - Number(b[1].lastUsedAt || 0));
    for (const [hash, entry] of sorted) {
      if (entries.size <= this.maxPhrases && total <= this.maxBytes) break;
      await this.kv.del([this.audioPrefix + hash]);
      await this.kv.hdel(this.entriesKey, hash);
      total -= Number(entry.bytes || 0);
      entries.delete(hash);
    }
  }

  // Fala um texto: reutiliza frases do banco sem pedido ao
  // provedor e gera só as que faltam, guardando cada uma.
  async speak(text) {
    await this.ensureVersion();
    const phrases = splitPhrases(text);
    if (!phrases.length) throw new Error("empty_text");
    const parts = [];
    let hits = 0, generated = 0;
    for (const phrase of phrases) {
      const cached = await this.getCached(phrase);
      if (cached) { parts.push(cached); hits++; continue; }
      const buf = await this.generate(phrase);
      if (!buf || !buf.length) throw new Error("voice_failed");
      const hash = await this.phraseHash(phrase);
      await this._put(hash, phrase, buf);
      parts.push(buf);
      generated++;
    }
    return { buf: Buffer.concat(parts),
      cache: generated === 0 ? "hit" : hits === 0 ? "miss" : "partial",
      phrases: phrases.length, hits, generated };
  }

  async status(nickname) {
    await this.ensureVersion();
    const entries = await this.entries();
    const present = new Set();
    for (const e of entries.values()) present.add(normalizePhrase(e.text));
    const list = phraseBankList(nickname);
    const missing = list.filter((p) => !present.has(normalizePhrase(p)));
    const hits = Number(await this.kv.get(this.hitsKey)) || 0;
    const generated = Number(await this.kv.get(this.generatedKey)) || 0;
    let bytes = 0;
    for (const e of entries.values()) bytes += Number(e.bytes || 0);
    return { phrases: entries.size, hits, generated,
      savedRequests: hits, bytes,
      maxPhrases: this.maxPhrases, maxBytes: this.maxBytes,
      curatedTotal: list.length,
      curatedReady: list.length - missing.length,
      nextMissing: missing.slice(0, PHRASE_BANK_PREPARE_CAP) };
  }

  // Preparo em lote pequeno com teto duro por clique: para no
  // primeiro erro/limite do provedor, sem fingir que preparou.
  async prepare({ limit, nickname, shouldStop } = {}) {
    const cap = Math.max(0, Math.min(PHRASE_BANK_PREPARE_CAP,
      Math.floor(Number(limit) || PHRASE_BANK_PREPARE_CAP)));
    const before = await this.status(nickname);
    const todo = before.nextMissing.slice(0, cap);
    let prepared = 0, error = null;
    for (const phrase of todo) {
      if (shouldStop && shouldStop()) break;
      try {
        const r = await this.speak(phrase);
        if (r.generated > 0) prepared++;
      } catch (e) {
        error = String(e?.message || "voice_failed");
        break;
      }
    }
    const after = await this.status(nickname);
    return { prepared, requested: todo.length, error,
      remaining: after.curatedTotal - after.curatedReady,
      status: after };
  }

  async clear() {
    const entries = await this.entries();
    const keys = [...entries.keys()].map((h) => this.audioPrefix + h);
    keys.push(this.entriesKey, this.hitsKey, this.generatedKey, this.metaKey);
    await this.kv.del(keys);
    this._versionChecked = false;
  }
}
