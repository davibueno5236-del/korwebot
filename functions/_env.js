// Liga as variáveis da Cloudflare (context.env) no process.env que o
// código original lê. Valores só no painel/cofre — nunca neste arquivo.
export function bindEnv(env) {
  if (!globalThis.process) globalThis.process = { env: {} };
  globalThis.process.env = { ...(env || {}) };
}
export function normalizeRequest(request) {
  const headers = new Headers(request.headers);
  const ip = headers.get("cf-connecting-ip");
  if (ip && !headers.get("x-forwarded-for")) headers.set("x-forwarded-for", ip);
  const country = headers.get("cf-ipcountry");
  if (country && !headers.get("x-vercel-ip-country")) headers.set("x-vercel-ip-country", country);
  return new Request(request, { headers });
}
