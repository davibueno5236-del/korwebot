// Registra visita à página inicial e downloads (APK/extensão) no
// Upstash Redis, sem atrasar a resposta (waitUntil). Mesma regra da
// Vercel: cookie/?korwe_no_visit=1 exclui; sem Redis, não registra.
import { bindEnv } from "./_env.js";

export async function onRequest(context) {
  bindEnv(context.env);
  const req = context.request;
  try {
    if (req.method === "GET") {
      const url = new URL(req.url);
      let type = null;
      if (url.pathname === "/" || url.pathname === "/index.html") type = "visit";
      else if (url.pathname.startsWith("/downloads/") && url.pathname.toLowerCase().endsWith(".apk")) {
        const range = req.headers.get("range") || "";
        if (!range || /^bytes=0-/.test(range)) type = "download";
      } else if (url.pathname === "/downloads/KorweBotExtensao.zip") {
        const range = req.headers.get("range") || "";
        if (!range || /^bytes=0-/.test(range)) type = "extension-download";
      }
      const cookie = req.headers.get("cookie") || "";
      const excluded = /(?:^|;\s*)korwe_no_visit=1(?:;|$)/.test(cookie) || url.searchParams.get("korwe_no_visit") === "1";
      const env = context.env || {};
      const base = String(env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || "").replace(/\/$/, "");
      const token = String(env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || "");
      if (type && !excluded && base && token) {
        const country = String(req.headers.get("cf-ipcountry") || "").slice(0, 8);
        let source = "direto";
        try {
          const ref = req.headers.get("referer") || req.headers.get("referrer") || "";
          if (ref) {
            const host = new URL(ref).hostname.toLowerCase().replace(/^www\./, "");
            if (host && host !== url.hostname.toLowerCase().replace(/^www\./, "") && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host))
              source = host.slice(0, 80);
          }
        } catch {}
        const record = { id: crypto.randomUUID(), type, path: url.pathname, country, source, at: new Date().toISOString() };
        const key = `korwe:${type}:${record.id}`;
        const ttl = 90 * 24 * 60 * 60;
        const put = fetch(`${base}/pipeline`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify([
            ["SET", key, JSON.stringify(record), "EX", String(ttl)],
            ["ZADD", `korwe:index:${type}`, String(Date.now()), key],
            ["ZREMRANGEBYSCORE", `korwe:index:${type}`, "-inf", String(Date.now() - ttl * 1000)],
          ]),
        }).catch(() => {});
        context.waitUntil(put);
      }
    }
  } catch {}
  return context.next();
}
