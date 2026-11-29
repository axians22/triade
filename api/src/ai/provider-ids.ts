/**
 * Free AI providers (docs/08-aplicacao.md section 7). All speak the OpenAI chat format. Paid providers
 * (Claude, OpenAI, AIML API, Bytez) are not supported.
 */
export const AI_PROVIDERS = ['gemini', 'groq', 'cerebras', 'openrouter', 'zai', 'nvidia', 'cloudflare'] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

/** Credits or a daily quota rather than a free tier: allowed in the order, never first. */
export const FALLBACK_ONLY_PROVIDERS: readonly AiProviderId[] = ['nvidia', 'cloudflare'];

export const DEFAULT_PROVIDER_ORDER: readonly AiProviderId[] = ['gemini', 'groq', 'cerebras', 'openrouter'];

/** The settings column holding each provider's model. */
export const MODEL_FIELD = {
  gemini: 'geminiModel',
  groq: 'groqModel',
  cerebras: 'cerebrasModel',
  openrouter: 'openrouterModel',
  zai: 'zaiModel',
  nvidia: 'nvidiaModel',
  cloudflare: 'cloudflareModel',
} as const satisfies Record<AiProviderId, string>;

export type ModelField = (typeof MODEL_FIELD)[AiProviderId];

export function modelOf(settings: Record<ModelField, string>, provider: AiProviderId): string {
  return settings[MODEL_FIELD[provider]];
}
