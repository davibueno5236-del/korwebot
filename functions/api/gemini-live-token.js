import { handler } from "../_api/gemini-live-token.js";
import { bindEnv, normalizeRequest } from "../_env.js";
export async function onRequest(context) {
  bindEnv(context.env);
  return handler(normalizeRequest(context.request));
}
