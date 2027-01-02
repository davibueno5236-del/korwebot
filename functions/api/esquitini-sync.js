import { handler } from "../_api/esquitini-sync.js";
import { bindEnv, normalizeRequest } from "../_env.js";
export async function onRequest(context) {
  bindEnv(context.env);
  return handler(normalizeRequest(context.request));
}
