import { DEFAULT_PROVIDER_ORDER } from '../ai/provider-ids.js';
import { DEFAULT_DISCOVERY_SEEDS } from '../discovery/discovery-languages.js';

/**
 * Default settings (docs/08-aplicacao.md section 7), written to the single `settings` row by the seed.
 * Admin edits are never overwritten by a new seed. Per-channel values start as these global defaults.
 */
export const DEFAULT_SETTINGS = {
  loginSessionDays: 30,
  /** D3: Sugestão. */
  automationMode: 'suggest',
  /** D4: Longo + Shorts de apoio. */
  videoFormat: 'long_with_shorts',
  longMinMinutes: 8,
  longMaxMinutes: 25,
  /**
   * D11 prefers Kokoro with Edge-TTS as the fallback, but no Kokoro server ships with the compose files yet, so the
   * default is Edge TTS (which the factory reaches by itself). Switch to Kokoro once a Kokoro server runs.
   */
  voiceProvider: 'edge',
  voiceName: 'en-US-AriaNeural',
  /** D5: Gemini, Groq, Cerebras, OpenRouter :free. */
  aiProviderOrder: [...DEFAULT_PROVIDER_ORDER],
  /** Free-tier models as configured in scalex (checked there on 2026-11-02). */
  geminiModel: 'gemini-2.5-flash',
  groqModel: 'openai/gpt-oss-120b',
  cerebrasModel: 'gpt-oss-120b',
  openrouterModel: 'google/gemma-4-31b-it:free',
  zaiModel: 'glm-4.7-flash',
  nvidiaModel: 'openai/gpt-oss-20b',
  cloudflareModel: '@cf/qwen/qwen3.8-27b',
  /** One AI call's time before the next provider is tried. */
  aiTimeoutSeconds: 90,
  /** Ritmo: 2 to 3 videos a week per channel. */
  weeklyVideosMin: 2,
  weeklyVideosMax: 3,
  /** Uploads per day for each channel (a channel's own cap overrides it); the project quota is shared (docs/08-aplicacao.md 4.3). */
  dailyUploadCap: 3,
  /** Radar: ratio cut 3x, reference channel up to 100k subscribers, candidate valid 14 days. */
  radarRatio: 3,
  radarMaxReferenceSubscribers: 100_000,
  radarCandidateTtlDays: 14,
  /** Discovery (ADR 0015): seeds x languages, outlier at 3x the channel median, videos of the last 30 days. */
  discoverySeeds: [...DEFAULT_DISCOVERY_SEEDS],
  discoveryLanguages: ['en', 'pt', 'es'],
  discoveryOutlierRatio: 3,
  discoveryWindowDays: 30,
  /** About 15 seed x language searches; the project has 10,000 units a day, shared with uploads. */
  discoveryQuotaUnits: 3000,
  discoveryWeekly: true,
} as const satisfies Record<string, unknown>;
