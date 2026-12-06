import type { Settings } from '../lib/types.ts';

export const SETTINGS: Settings = {
  videoFormat: 'long_with_shorts',
  longMinMinutes: 8,
  longMaxMinutes: 25,
  voiceProvider: 'edge',
  voiceName: 'en-US-AriaNeural',
  aiProviderOrder: ['gemini', 'groq', 'cerebras', 'openrouter'],
  geminiModel: 'gemini-2.5-flash',
  groqModel: 'openai/gpt-oss-120b',
  cerebrasModel: 'gpt-oss-120b',
  openrouterModel: 'google/gemma-4-31b-it:free',
  zaiModel: 'glm-4.7-flash',
  nvidiaModel: 'openai/gpt-oss-20b',
  cloudflareModel: '@cf/qwen/qwen3.8-27b',
  aiTimeoutSeconds: 90,
  dailyUploadCap: 3,
  discoverySeeds: ['history', 'space'],
  discoveryLanguages: ['en', 'pt', 'es'],
  discoveryOutlierRatio: 3,
  discoveryWindowDays: 30,
  discoveryQuotaUnits: 3000,
  discoveryWeekly: true,
  updatedAt: '2026-11-29T12:00:00.000Z',
};

export const CHANNEL_ID = '22222222-2222-4222-8222-222222222222';

/** One channel as GET /channels gives it. */
export function channel(over: Record<string, unknown> = {}) {
  return {
    id: CHANNEL_ID,
    name: 'Inventions',
    language: 'en',
    about: 'Forgotten inventions, told by a calm historian.',
    durationMinMinutes: 8,
    durationMaxMinutes: 12,
    youtubeChannelId: 'UC123',
    youtubeTitle: 'Inventions EN',
    connected: true,
    connectedAt: '2026-11-29T12:00:00.000Z',
    expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    tokenState: 'connected',
    lastError: null,
    dailyUploadCap: null,
    identity: null,
    identityPhoto: null,
    voiceName: null,
    active: true,
    createdAt: '2026-11-29T12:00:00.000Z',
    ...over,
  };
}

/** A channel that never had a YouTube account (ADR 0027). */
export function unconnected(over: Record<string, unknown> = {}) {
  return channel({ youtubeChannelId: null, youtubeTitle: null, connected: false, connectedAt: null, expiresAt: null, tokenState: null, ...over });
}

/** One channel as GET /channels/:id gives it. */
export function detail(over: Record<string, unknown> = {}) {
  return { ...channel(), references: { sources: [] as { seed: string; language: string }[], videos: 0 }, ...over };
}

/** A page of GET /channels. */
export function channelPage(items: unknown[], total = items.length, page = 1) {
  return { items, total, page, pageSize: 50 };
}

export const VIDEO_ID = '33333333-3333-4333-8333-333333333333';

export function video(over: Record<string, unknown> = {}) {
  return {
    id: VIDEO_ID,
    channelId: CHANNEL_ID,
    channelName: 'Inventions',
    language: 'en',
    topic: 'The stapler',
    howItShouldBe: 'Funny',
    state: 'QUEUED',
    waitingForYoutube: false,
    failedStep: null,
    failureReason: null,
    title: null,
    description: null,
    script: null,
    searchTerms: [],
    tags: [],
    hasFile: false,
    youtubeVideoId: null,
    uploadedAt: null,
    source: null,
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    ...over,
  };
}

