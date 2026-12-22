// KorweBot — armazenamento na Vercel (substitui o Cloudflare KV).
// Usa o Upstash Redis (plano gratuito) pela API REST, com as
// variáveis UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN
// (a integração da Vercel também injeta KV_REST_API_URL/TOKEN —
// aceitamos os dois nomes). Sem essas variáveis, storeConfigured()
// é false e as rotas degradam honestamente: feedback/visitas
// respondem 503 (o cliente guarda na fila local).
// Nenhuma chave neste arquivo — só variáveis de ambiente.

const URL_ = () => String(process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").replace(/\/$/, "");
const TOKEN = () => String(process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "");

export function storeConfigured() {
  return Boolean(URL_() && TOKEN());
}

// 2026-12-19: com o uso intenso do painel da família no mesmo Redis,
// o Upstash passou a recusar rajadas (429) e /api/visits respondia
// 502 mesmo com os dados intactos. Repetir só quando o servidor
// recusa sem executar (429/503), com espera crescente — nunca
// repetir erro de rede, para não duplicar INCR/RPUSH já executado.
async function redisFetch(path, body) {
  // Esperas curtas no começo: a recusa em rajada costuma liberar em
  // 1-2s; esperar 400+1200+2500+4000 fazia cada comando levar ~9s e
  // o login Google da família (vários comandos em sequência) caía em
  // "Erro no servidor de mensagens" (2026-12-20).
  const waits = [400, 1200];
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${URL_()}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    // Diagnóstico ao vivo em 2026-12-19: a recusa em rajada vinha
    // como HTTP 400 intermitente do Upstash, não 429.
    if ((res.status === 400 || res.status === 429 || res.status === 503) && attempt < waits.length) {
      await new Promise((r) => setTimeout(r, waits[attempt] + Math.random() * 250));
      continue;
    }
    if (!res.ok) throw new Error(`redis ${res.status}`);
    return res.json().catch(() => null);
  }
}

export async function redis(command) {
  const waits = [400, 1200, 2500];
  for (let attempt = 0; ; attempt++) {
    const data = await redisFetch("", command);
    if (data && data.error) {
      const msg = String(data.error);
      if (/max|rate|limit|too many/i.test(msg) && attempt < waits.length) {
        await new Promise((r) => setTimeout(r, waits[attempt] + Math.random() * 250));
        continue;
      }
      throw new Error(msg);
    }
    return data ? data.result : null;
  }
}

const READ_ONLY = new Set(["GET", "ZRANGE", "ZREVRANGE", "ZCARD", "HGETALL", "HKEYS", "HEXISTS", "LRANGE", "TTL"]);
export async function redisPipeline(commands, opts = {}) {
  const waits = [250, 600, 1200, 2000];
  for (let attempt = 0; ; attempt++) {
    const data = await redisFetch("/pipeline", commands);
    if (!Array.isArray(data)) throw new Error("redis pipeline");
    // Em rajada o Upstash devolve erro por comando dentro da
    // pipeline (HTTP 200), e a listagem vinha vazia/zerada.
    // Pipeline só de leitura pode repetir sem duplicar nada; pipeline
    // de escrita só repete se TODOS os comandos falharam (nada foi
    // executado, repetir não duplica RPUSH/INCR).
    const failed = data.some((d) => d && d.error);
    const allFailed = data.length > 0 && data.every((d) => d && d.error);
    const readOnly = commands.every((c) => READ_ONLY.has(String(c[0]).toUpperCase()));
    if (failed && (readOnly || allFailed) && attempt < waits.length) {
      await new Promise((r) => setTimeout(r, waits[attempt] + Math.random() * 250));
      continue;
    }
    if (failed && opts.throwOnError) throw new Error("redis pipeline: " + String(data.find((d) => d && d.error).error).slice(0, 80));
    return data.map((d) => (d && !d.error ? d.result : null));
  }
}

// Registros (feedback/visita/download): hash JSON em korwe:<tipo>:<id>
// + índice ordenado korwe:index:<tipo> por timestamp (ms).
export async function storeRecord(type, record, ttlSeconds) {
  const key = `korwe:${type}:${record.id}`;
  const ts = Date.parse(record.receivedAt || record.at || "") || Date.now();
  const cmds = [
    ["SET", key, JSON.stringify(record), ...(ttlSeconds ? ["EX", String(ttlSeconds)] : [])],
    ["ZADD", `korwe:index:${type}`, String(ts), key],
  ];
  if (ttlSeconds) cmds.push(["ZREMRANGEBYSCORE", `korwe:index:${type}`, "-inf", String(Date.now() - ttlSeconds * 1000)]);
  await redisPipeline(cmds);
  return key;
}

export async function listRecords(types, limit) {
  // Uma pipeline só para os índices, com o horário de cada chave, e
  // GET apenas das `limit` mais recentes entre todos os tipos.
  // Antes: 1 comando por tipo + GET de limit×tipos chaves (200 numa
  // listagem de 50 visitas), rajada que o Redis recusava.
  const indexes = [];
  for (const type of types)
    indexes.push(await redis(["ZRANGE", `korwe:index:${type}`, "0", String(limit - 1), "REV", "WITHSCORES"]));
  const scored = [];
  indexes.forEach((rows) => {
    if (!Array.isArray(rows)) return;
    for (let i = 0; i + 1 < rows.length; i += 2)
      scored.push({ key: rows[i], score: Number(rows[i + 1]) || 0 });
  });
  scored.sort((a, b) => b.score - a.score);
  const found = scored.slice(0, limit).map((s) => s.key);
  if (!found.length) return [];
  // MGET: um comando só em vez de um GET por registro na pipeline.
  const values = await redis(["MGET", ...found]);
  const records = [];
  (Array.isArray(values) ? values : []).forEach((v, i) => {
    if (!v) return;
    try {
      const obj = JSON.parse(v);
      if (obj && typeof obj === "object") records.push({ key: found[i], ...obj });
    } catch {}
  });
  records.sort((a, b) => String(b.receivedAt || b.at || "").localeCompare(String(a.receivedAt || a.at || "")));
  return records.slice(0, limit);
}

// Totais reais registrados por tipo (1.0.119): ZCARD no índice
// korwe:index:<tipo>, sem o limite da listagem de recentes.
export async function countRecords(types) {
  // Um ZCARD por vez, com a repetição do redis(): na pipeline o
  // erro por comando vinha como total zerado, parecendo sem visitas.
  const results = [];
  for (const type of types) results.push(await redis(["ZCARD", `korwe:index:${type}`]));
  const totals = {};
  types.forEach((type, i) => {
    const n = Number(results[i]);
    totals[type] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  });
  return totals;
}

export async function setCounter(key, value) {
  await redis(["SET", `korwe:${key}`, String(value), "EX", String(40 * 24 * 60 * 60)]);
}

export function originAllowed(req, origin) {
  if (!origin) return true; // app Android não manda Origin
  try {
    const o = new URL(origin);
    const self = new URL(req.url);
    if (o.host === self.host) return true;
    if (o.hostname === "korwebot.pages.dev" || o.hostname === "korwebot.vercel.app") return true;
    if (o.hostname === "localhost" || o.hostname === "127.0.0.1") return true;
    // 1.0.121 (auditoria): NADA de liberar qualquer *.vercel.app —
    // qualquer pessoa publica um site nesse domínio e poderia chamar
    // as APIs do KorweBot de lá. Preview nosso já passa pelo host
    // igual ao da requisição (acima).
    return false;
  } catch {
    return false;
  }
}

export function tokensMatch(provided, expected) {
  const a = new TextEncoder().encode(String(provided || ""));
  const b = new TextEncoder().encode(String(expected || ""));
  if (!b.length) return false;
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    diff |= (a[i % Math.max(a.length, 1)] || 0) ^ (b[i % b.length] || 0);
  }
  return diff === 0;
}

// Limite de tentativas de token de administração (1.0.121): conta
// falhas por IP (só o hash do IP, expira em 1 dia) no Redis, para
// ninguém ficar chutando o FEEDBACK_TOKEN sem limite. Sem Redis ou
// em erro, não bloqueia o administrador legítimo.
export async function adminAttemptBlocked(req) {
  try {
    if (!storeConfigured()) return false;
    const ip = String(req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sem-ip";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("korwe-admin:" + ip));
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const key = `korwe:admin:attempts:${hex}`;
    const n = Number(await redis(["INCR", key])) || 0;
    if (n === 1) await redis(["EXPIRE", key, "86400"]);
    return n > 30;
  } catch { return false; }
}

// === Banco próprio do Voxcall (2026-12-20) ===
// O Davi aprovou um banco gratuito NOVO só para o Voxcall. Um segundo
// Upstash Redis gratuito não existe na mesma conta (plano Free é
// limitado a 1 banco por conta; a Vercel recusou a criação com
// "No free billing plans are available"). O caminho gratuito é um
// Postgres Neon novo pelo Marketplace da Vercel (plano Free, sem
// cartão), conectado a este projeto com prefixo VOXCALL_ nas
// variáveis. Assim que VOXCALL_DATABASE_URL existir, o Voxcall passa
// a gravar nele e para de gastar comandos do Redis do KorweBot; a
// leitura junta banco novo + antigo para não perder contatos,
// conversas nem histórico na migração. Sem a variável, tudo continua
// como estava (Redis compartilhado), sem quebrar nada.
const VOXCALL_DB_URL = () =>
  process.env.VOXCALL_DATABASE_URL ||
  (process.env.VOXCALL_USE_DATABASE_URL === "1" ? process.env.DATABASE_URL : "") || "";
export function voxcallConfigured() {
  return Boolean(VOXCALL_DB_URL());
}
let voxcallTabelaPronta = false;
async function voxcallSql(query, params = []) {
  const url = VOXCALL_DB_URL();
  const host = new URL(url).host;
  const res = await fetch(`https://${host}/sql`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Neon-Connection-String": url },
    body: JSON.stringify({ query, params }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`voxcall-db ${res.status}`);
  const data = await res.json().catch(() => null);
  return (data && data.rows) || [];
}
async function voxcallGarantirTabela() {
  if (voxcallTabelaPronta) return;
  await voxcallSql(
    "CREATE TABLE IF NOT EXISTS voxcall_kv (k text NOT NULL, field text NOT NULL DEFAULT '', value text, expires_at bigint, PRIMARY KEY (k, field))"
  );
  voxcallTabelaPronta = true;
}
// Traduz os comandos que o Voxcall usa (GET/SET/DEL/HSET/HGETALL/
// HKEYS/HEXISTS/HDEL/EXPIRE/TTL/INCR) para a tabela voxcall_kv.
export async function redisVoxcall(command) {
  await voxcallGarantirTabela();
  const [cmdRaw, ...a] = command.map((x) => String(x));
  const cmd = cmdRaw.toUpperCase();
  const agora = Date.now();
  const vivo = "(expires_at IS NULL OR expires_at > $2)";
  if (cmd === "GET") {
    const rows = await voxcallSql(`SELECT value FROM voxcall_kv WHERE k=$1 AND field='' AND ${vivo}`, [a[0], agora]);
    return rows.length ? rows[0].value : null;
  }
  if (cmd === "SET") {
    let expira = null, nx = false;
    for (let i = 2; i < a.length; i++) {
      if (a[i].toUpperCase() === "EX") expira = agora + Number(a[i + 1]) * 1000;
      if (a[i].toUpperCase() === "NX") nx = true;
    }
    if (nx) {
      const rows = await voxcallSql(
        "INSERT INTO voxcall_kv(k,field,value,expires_at) VALUES($1,'',$2,$3) ON CONFLICT(k,field) DO UPDATE SET value=EXCLUDED.value, expires_at=EXCLUDED.expires_at WHERE voxcall_kv.expires_at IS NOT NULL AND voxcall_kv.expires_at <= $4 RETURNING value",
        [a[0], a[1], expira, agora]);
      return rows.length ? "OK" : null;
    }
    await voxcallSql(
      "INSERT INTO voxcall_kv(k,field,value,expires_at) VALUES($1,'',$2,$3) ON CONFLICT(k,field) DO UPDATE SET value=EXCLUDED.value, expires_at=EXCLUDED.expires_at",
      [a[0], a[1], expira]);
    return "OK";
  }
  if (cmd === "DEL") {
    const rows = await voxcallSql("DELETE FROM voxcall_kv WHERE k=$1 RETURNING k", [a[0]]);
    return rows.length;
  }
  if (cmd === "HSET") {
    // expires_at=NULL ao (re)gravar: registro que tinha expirado e
    // era regravado continuava invisível nas leituras (que filtram
    // expires_at > agora). O prazo da chave volta no próximo
    // EXPIRE, que atualiza todas as linhas dela de uma vez.
    await voxcallSql(
      "INSERT INTO voxcall_kv(k,field,value,expires_at) VALUES($1,$2,$3,NULL) ON CONFLICT(k,field) DO UPDATE SET value=EXCLUDED.value, expires_at=NULL",
      [a[0], a[1], a[2]]);
    return 1;
  }
  if (cmd === "HGETALL") {
    const rows = await voxcallSql(`SELECT field,value FROM voxcall_kv WHERE k=$1 AND field<>'' AND ${vivo}`, [a[0], agora]);
    const out = [];
    for (const r of rows) out.push(r.field, r.value);
    return out;
  }
  if (cmd === "HKEYS") {
    const rows = await voxcallSql(`SELECT field FROM voxcall_kv WHERE k=$1 AND field<>'' AND ${vivo}`, [a[0], agora]);
    return rows.map((r) => r.field);
  }
  if (cmd === "HEXISTS") {
    const rows = await voxcallSql(`SELECT 1 AS um FROM voxcall_kv WHERE k=$1 AND field=$3 AND ${vivo}`, [a[0], agora, a[1]]);
    return rows.length ? 1 : 0;
  }
  if (cmd === "HDEL") {
    const rows = await voxcallSql("DELETE FROM voxcall_kv WHERE k=$1 AND field=$2 RETURNING k", [a[0], a[1]]);
    return rows.length;
  }
  if (cmd === "EXPIRE") {
    await voxcallSql("UPDATE voxcall_kv SET expires_at=$2 WHERE k=$1", [a[0], agora + Number(a[1]) * 1000]);
    return 1;
  }
  if (cmd === "TTL") {
    const rows = await voxcallSql("SELECT expires_at FROM voxcall_kv WHERE k=$1 AND field=''", [a[0]]);
    if (!rows.length) return -2;
    if (!rows[0].expires_at) return -1;
    return Math.max(0, Math.round((Number(rows[0].expires_at) - agora) / 1000));
  }
  if (cmd === "INCR") {
    const rows = await voxcallSql(
      "INSERT INTO voxcall_kv(k,field,value) VALUES($1,'','1') ON CONFLICT(k,field) DO UPDATE SET value=(COALESCE(NULLIF(voxcall_kv.value,'')::bigint,0)+1)::text RETURNING value",
      [a[0]]);
    return Number(rows[0]?.value || 0);
  }
  if (cmd === "LRANGE") return []; // listas antigas só existem no Redis antigo
  throw new Error("voxcall-db comando " + cmd);
}
