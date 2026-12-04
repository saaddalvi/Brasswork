const SETTINGS = ['LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY'];

/** The model's settings from the environment. Throws, naming them, if any is missing. */
export function modelSettings(env) {
  const missing = SETTINGS.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(`Set ${missing.join(' and ')}, or run with --offline`);
  }
  return { baseUrl: env.LLM_BASE_URL, model: env.LLM_MODEL, apiKey: env.LLM_API_KEY };
}
