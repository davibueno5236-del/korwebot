// KorweBot — leitura segura de páginas públicas (compartilhada por
// /api/browse, o painel "Agente de navegador", e /api/chat, o acesso
// à internet do chat no modo servidor).
//
// Limites honestos: isto NÃO é um navegador de verdade. Não clica,
// não preenche formulários, não faz login, não lê cookies/sessões e
// nunca envia senha nem credencial alguma. Só faz GET em página
// pública http/https, sem cookies, e devolve texto + links extraídos.
//
// Proteção SSRF:
// - só http/https, só porta padrão (80/443), sem usuário/senha na URL;
// - bloqueia localhost, nomes internos (.local/.internal/.lan/...),
//   nome sem domínio e qualquer IP privado/reservado (v4 e v6,
//   incluindo IPv4 mapeado em IPv6 e o endereço de metadados
//   169.254.169.254);
// - resolve o DNS antes e bloqueia se QUALQUER endereço resolvido for
//   privado; a conexão usa o IP já validado (lookup fixado), então
//   uma segunda resolução (DNS rebinding) não troca o destino — o
//   Host/SNI continuam sendo o nome original, com certificado válido;
// - cada redirecionamento (máx. 4) passa pela mesma validação;
// - timeout total, teto de bytes, só tipos de conteúdo de texto e
//   nenhum cookie é enviado nem guardado/devolvido.

// Cloudflare Workers: sem node:http/dns. fetch + validação de URL/IP
// literal + checagem DNS-over-HTTPS antes de buscar (anti-SSRF).
const net = {
  isIPv4: (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split(".").every((n) => Number(n) <= 255),
  isIPv6: (s) => s.includes(":") && /^[0-9a-fA-F:%.]+$/.test(s),
  isIP: (s) => (net.isIPv4(s) ? 4 : net.isIPv6(s) ? 6 : 0),
};

const MAX_BYTES = 768 * 1024;
const MAX_REDIRECTS = 4;
const DEFAULT_TIMEOUT_MS = 8000;

export class BrowseError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function isPublicIPv4(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127) return false; // "esta rede", privado, loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64/10
  if (a === 169 && b === 254) return false; // link-local + metadados de nuvem
  if (a === 172 && b >= 16 && b <= 31) return false; // privado
  if (a === 192 && b === 0) return false; // 192.0.0/24 e TEST-NET-1 192.0.2/24
  if (a === 192 && b === 88) return false; // 6to4 relay (obsoleto)
  if (a === 192 && b === 168) return false; // privado
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmark 198.18/15
  if (a === 198 && b === 51) return false; // TEST-NET-2
  if (a === 203 && b === 0) return false; // TEST-NET-3
  if (a >= 224) return false; // multicast + reservado + broadcast
  return true;
}

function ipv6Groups(ip) {
  let s = String(ip).toLowerCase().split("%")[0]; // tira zone id
  const v4 = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const p = v4[1].split(".").map(Number);
    const hi = ((p[0] << 8) | p[1]).toString(16);
    const lo = ((p[2] << 8) | p[3]).toString(16);
    s = s.slice(0, s.length - v4[1].length) + hi + ":" + lo;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  let parts;
  if (halves.length === 2) {
    const missing = 8 - left.length - right.length;
    if (missing < 0) return null;
    parts = left.concat(Array(missing).fill("0"), right);
  } else {
    parts = left;
  }
  if (parts.length !== 8) return null;
  const groups = parts.map((x) => parseInt(x || "0", 16));
  return groups.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff) ? null : groups;
}

function isPublicIPv6(ip) {
  const g = ipv6Groups(ip);
  if (!g) return false;
  // IPv4 mapeado ::ffff:a.b.c.d — vale a regra do IPv4 embutido.
  if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) {
    return isPublicIPv4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join("."));
  }
  // Só unicast global 2000::/3; loopback, link-local, ULA, multicast,
  // discard e site-local ficam fora por construção.
  if ((g[0] & 0xe000) !== 0x2000) return false;
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentação
  if (g[0] === 0x2001 && g[1] === 0x0000) return false; // Teredo (embute IPv4)
  if (g[0] === 0x2002) return false; // 6to4 (embute IPv4)
  if (g[0] === 0x0064 && g[1] === 0xff9b) return false; // NAT64 (não é 2000::/3, redundante)
  return true;
}

export function isPublicIp(ip) {
  const clean = String(ip || "").replace(/^\[|\]$/g, "");
  if (net.isIPv4(clean)) return isPublicIPv4(clean);
  if (net.isIPv6(clean)) return isPublicIPv6(clean);
  return false;
}

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".intranet", ".home", ".lan", ".corp", ".onion", ".invalid", ".test", ".example"];
const BLOCKED_NAMES = new Set(["localhost", "metadata", "metadata.google.internal", "instance-data", "instance-data-compute"]);

export function validateBrowseUrl(raw) {
  const text = String(raw || "").trim();
  if (!text || text.length > 2048) throw new BrowseError("bad_url", "Informe um endereço de site válido (http ou https).");
  let url;
  try { url = new URL(text); } catch { throw new BrowseError("bad_url", "Esse endereço não é um URL válido. Exemplo: https://www.exemplo.com/pagina"); }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new BrowseError("bad_url", "Só são aceitos endereços http:// ou https://.");
  if (url.username || url.password)
    throw new BrowseError("credentials_in_url", "Não coloque usuário nem senha no endereço. Senha nunca passa pelo KorweBot: faça login você mesmo na aba do site.");
  const defaultPort = url.protocol === "https:" ? "443" : "80";
  if (url.port && url.port !== defaultPort)
    throw new BrowseError("bad_port", "Só a porta padrão do site (80/443) é aceita.");
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!host) throw new BrowseError("bad_url", "Endereço sem site (host).");
  if (net.isIP(host)) {
    if (!isPublicIp(host)) throw new BrowseError("blocked_address", "Esse endereço IP é privado/reservado e foi bloqueado por segurança.");
  } else {
    if (BLOCKED_NAMES.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes("."))
      throw new BrowseError("blocked_address", "Esse nome é interno/local e foi bloqueado por segurança. Use o endereço público do site.");
  }
  if (url.pathname === "/api" || url.pathname.startsWith("/api/"))
    throw new BrowseError("blocked_path", "Endereços de API (/api/...) não são lidos pelo agente; informe a página pública do site.");
  url.hash = "";
  return url;
}

async function resolvePublicAddresses(url, deadline) {
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (net.isIP(host)) return [{ address: host, family: net.isIPv6(host) ? 6 : 4 }];
  // DNS-over-HTTPS: se qualquer A/AAAA for privado, bloqueia tudo.
  // Limite honesto: entre esta checagem e o fetch a Cloudflare resolve
  // de novo; a plataforma bloqueia destino privado, mas não é o
  // pinning de IP que a versão Node fazia.
  const remaining = Math.max(500, deadline - Date.now());
  const answers = [];
  for (const type of ["A", "AAAA"]) {
    try {
      const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(host)}&type=${type}`,
        { headers: { Accept: "application/dns-json" }, signal: AbortSignal.timeout(Math.min(remaining, 3000)) });
      if (res.ok) {
        const j = await res.json().catch(() => null);
        for (const a of (j && j.Answer) || []) if (a && a.data) answers.push(String(a.data).replace(/\.$/, ""));
      }
    } catch { /* sem resposta DoH: segue só com validação de nome */ }
  }
  for (const addr of answers) {
    if (net.isIP(addr) && !isPublicIp(addr))
      throw new BrowseError("blocked_address", "Esse site resolve para um endereço privado/reservado e foi bloqueado por segurança.");
  }
  return answers.filter((a) => net.isIP(a)).map((a) => ({ address: a, family: net.isIPv6(a) ? 6 : 4 }));
}

// 1.0.290 (bug do Davi): decodeBody era chamado mas não existia
// neste arquivo — toda leitura de página quebrava com erro interno,
// a busca pública voltava sempre vazia e a Tela do Agente mostrava
// "Não consegui ler páginas agora" mesmo com resultado achável.
// Decodifica respeitando o charset declarado; sem charset, UTF-8
// com reserva para windows-1252 (páginas antigas em português).
function decodeBody(bytes, contentType) {
  const m = /charset=([^;]+)/i.exec(String(contentType || ""));
  const charset = m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
  if (charset) {
    try { return new TextDecoder(charset).decode(bytes); } catch { /* charset inválido: cai no padrão */ }
  }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}

async function requestOnce(url, addresses, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new BrowseError("timeout", "A leitura da página demorou demais e foi interrompida.", 504);
  let res;
  try {
    res = await fetch(url.toString(), {
      method: "GET", redirect: "manual",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; KorweBot/1.0; +https://korwebot.pages.dev) leitura de pagina publica a pedido da pessoa",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,application/json;q=0.5,*/*;q=0.1",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.5",
      },
      signal: AbortSignal.timeout(remaining),
    });
  } catch (e) {
    if (Date.now() >= deadline || (e && e.name === "TimeoutError"))
      throw new BrowseError("timeout", "A leitura da página demorou demais e foi interrompida.", 504);
    throw new BrowseError("fetch_error", "Não foi possível alcançar esse site agora. Confira o endereço e tente de novo.", 502);
  }
  const status = res.status;
  if ([301, 302, 303, 307, 308].includes(status) && res.headers.get("location")) {
    try { await res.body?.cancel(); } catch {}
    return { redirect: res.headers.get("location"), status };
  }
  const contentType = String(res.headers.get("content-type") || "").toLowerCase();
  const allowed = !contentType || /^(text\/|application\/(xhtml\+xml|json|xml|rss\+xml|atom\+xml))/.test(contentType);
  if (!allowed) {
    try { await res.body?.cancel(); } catch {}
    throw new BrowseError("unsupported_type", `Esse endereço não é uma página de texto (tipo: ${contentType.split(";")[0]}). O agente lê páginas públicas em texto/HTML.`, 415);
  }
  const chunks = []; let size = 0, truncated = false;
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) {
        truncated = true;
        chunks.push(value.subarray(0, value.length - (size - MAX_BYTES)));
        try { await reader.cancel(); } catch {}
        break;
      }
      chunks.push(value);
    }
  } else {
    const buf = new Uint8Array(await res.arrayBuffer());
    truncated = buf.length > MAX_BYTES;
    chunks.push(truncated ? buf.subarray(0, MAX_BYTES) : buf);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Uint8Array(total); let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.length; }
  return { status, contentType, body: decodeBody(all, contentType), truncated };
}

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»", ccedil: "ç", atilde: "ã", otilde: "õ", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", agrave: "à", acirc: "â", ecirc: "ê", ocirc: "ô" };
export function decodeEntities(text) {
  return String(text || "").replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (whole, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      try { return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole; }
      catch { return whole; }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

function stripTags(html) {
  return decodeEntities(String(html || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function metaContent(html, names) {
  const tags = String(html || "").match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const key = (/(?:name|property)\s*=\s*["']([^"']+)["']/i.exec(tag) || [])[1];
    if (key && names.includes(key.toLowerCase())) {
      const content = (/content\s*=\s*["']([^"']*)["']/i.exec(tag) || [])[1];
      if (content) return decodeEntities(content).replace(/\s+/g, " ").trim().slice(0, 500);
    }
  }
  return "";
}

function extractLinks(html, baseUrl, maxLinks) {
  const links = [];
  const seen = new Set();
  const baseNoHash = baseUrl.split("#")[0];
  const re = /<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && links.length < maxLinks) {
    const href = decodeEntities(m[1] || m[2] || m[3] || "").trim();
    if (!href || /^(javascript|mailto|tel|data|blob):/i.test(href)) continue;
    let resolved;
    try { resolved = new URL(href, baseUrl); } catch { continue; }
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
    if (resolved.username || resolved.password) continue;
    resolved.hash = "";
    const url = resolved.toString();
    if (url === baseNoHash || seen.has(url)) continue;
    seen.add(url);
    links.push({ text: stripTags(m[4]).slice(0, 140), url });
  }
  return links;
}

function htmlToText(html) {
  let s = String(html || "");
  s = s.replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<(script|style|noscript|template|svg|iframe|object|head)\b[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|li|tr|h[1-6]|section|article|header|footer|nav|blockquote|pre|table|ul|ol|form|fieldset)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  const lines = [];
  for (const rawLine of s.split("\n")) {
    const line = rawLine.replace(/[ \t ]+/g, " ").trim();
    if (line && lines[lines.length - 1] !== line) lines.push(line);
  }
  return lines.join("\n");
}

// Extração de título/descrição/texto/links (exportada p/ teste).
export function parsePublicPage(body, contentType, pageUrl, maxTextChars = 12000, maxLinks = 60) {
  const isHtml = /html|xhtml/.test(contentType || "") || /^\s*<!doctype html|^\s*<html[\s>]/i.test(body);
  const title = isHtml ? stripTags((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(body) || [])[1] || "").slice(0, 300) : "";
  const description = isHtml ? metaContent(body, ["description", "og:description", "twitter:description"]) : "";
  let text = isHtml ? htmlToText(body) : decodeEntities(body.replace(/<[^>]+>/g, " ")).replace(/[ \t]+/g, " ").trim();
  const truncated = text.length > maxTextChars;
  if (truncated) text = text.slice(0, maxTextChars);
  return {
    title,
    description,
    text,
    links: isHtml ? extractLinks(body, pageUrl, maxLinks) : [],
    hasPasswordField: /<input\b[^>]*type\s*=\s*["']?password/i.test(body),
    formCount: (body.match(/<form\b/gi) || []).length,
    truncated,
  };
}

// Lê uma página pública e devolve texto/links. Lança BrowseError com
// mensagem pronta para mostrar à pessoa quando não dá.
export async function fetchPublicPage(rawUrl, options = {}) {
  const timeoutMs = Math.min(15000, Math.max(1000, options.timeoutMs || DEFAULT_TIMEOUT_MS));
  const maxTextChars = Math.min(30000, Math.max(500, options.maxTextChars || 12000));
  const maxLinks = Math.min(100, Math.max(0, options.maxLinks ?? 60));
  const deadline = Date.now() + timeoutMs;
  let url = validateBrowseUrl(rawUrl);
  const requestedUrl = url.toString();
  let result = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const addresses = await resolvePublicAddresses(url, deadline);
    result = await requestOnce(url, addresses, deadline);
    if (!result.redirect) break;
    if (hop === MAX_REDIRECTS)
      throw new BrowseError("too_many_redirects", "Esse site redirecionou vezes demais e a leitura foi interrompida.", 502);
    let next;
    try { next = new URL(result.redirect, url); }
    catch { throw new BrowseError("bad_redirect", "O site tentou redirecionar para um endereço inválido.", 502); }
    url = validateBrowseUrl(next.toString());
    result = null;
  }
  if (!result) throw new BrowseError("fetch_error", "Não foi possível ler essa página agora.", 502);
  if (result.status >= 400)
    throw new BrowseError("upstream_status", `O site respondeu HTTP ${result.status} (sem login/cookies, o agente só vê a parte pública). Se a página exige conta, abra o site em nova aba e faça login você mesmo.`, 502);
  const parsed = parsePublicPage(result.body || "", result.contentType, url.toString(), maxTextChars, maxLinks);
  return {
    url: url.toString(),
    requestedUrl,
    status: result.status,
    contentType: (result.contentType || "").split(";")[0],
    ...parsed,
    truncated: Boolean(result.truncated || parsed.truncated),
    fetchedAt: new Date().toISOString(),
  };
}

// Busca pública sem chave (DuckDuckGo, Brave e Bing) para perguntas de
// informação atual sem URL. A consulta é enviada ao buscador público — quem
// chama deve deixar isso claro. Falha vira lista vazia, nunca quebra
// o chat. Os resultados são páginas públicas, lidas depois com as
// mesmas proteções de fetchPublicPage.
export async function searchPublicWeb(query, options = {}) {
  const q = String(query || "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!q) return [];
  const timeoutMs = Math.min(10000, Math.max(1000, options.timeoutMs || 6000));
  const deadline = Date.now() + timeoutMs;
  const endpoints = [
    "https://lite.duckduckgo.com/lite/?q=" + encodeURIComponent(q),
    "https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q),
    "https://search.brave.com/search?q=" + encodeURIComponent(q) + "&source=web",
    "https://www.bing.com/search?q=" + encodeURIComponent(q),
  ];
  const engineHosts = ["duckduckgo.com", "brave.com", "bing.com", "microsoft.com", "mojeek.com", "hackerone.com", "brave.app", "cdn.search.brave.com"];
  for (const endpoint of endpoints) {
    const remaining = deadline - Date.now();
    if (remaining < 800) break;
    try {
      const page = await fetchPublicPage(endpoint, { timeoutMs: Math.min(remaining, 3500), maxTextChars: 4000, maxLinks: 250 });
      const results = [];
      const seen = new Set();
      for (const link of page.links) {
        let target = link.url;
        try {
          const parsed = new URL(target);
          const uddg = parsed.searchParams.get("uddg");
          if (uddg) target = uddg;
          const bingU = parsed.searchParams.get("u");
          if (!uddg && bingU && bingU.startsWith("a1")) {
            try { target = atob(bingU.slice(2).replace(/-/g, "+").replace(/_/g, "/")); } catch {}
          }
          const host = new URL(target).hostname.toLowerCase();
          if (engineHosts.some((h) => host === h || host.endsWith("." + h))) continue;
          if (!/^https?:\/\//i.test(target)) continue;
        } catch { continue; }
        if (seen.has(target) || !String(link.text || "").trim()) continue;
        seen.add(target);
        results.push({ title: link.text || target, url: target });
        if (results.length >= Math.min(40, Math.max(1, options.maxResults || 5))) break;
      }
      if (results.length) return results;
    } catch { /* tenta o próximo buscador; sem resultado, lista vazia */ }
  }
  return [];
}
