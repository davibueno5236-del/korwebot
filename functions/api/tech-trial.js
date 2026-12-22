import { handler } from "../_api/tech-trial.js";
import { bindEnv, normalizeRequest } from "../_env.js";
export async function onRequest(context) {
  bindEnv(context.env);
  return handler(normalizeRequest(context.request));
}
