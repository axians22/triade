import type { Settings } from '../lib/types.ts';

export const SETTINGS: Settings = {
  loginSessionDays: 30,
  automationMode: 'suggest',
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
  weeklyVideosMin: 2,
  weeklyVideosMax: 3,
  dailyUploadCap: 3,
  radarRatio: 3,
  radarMaxReferenceSubscribers: 100000,
  radarCandidateTtlDays: 14,
  discoverySeeds: ['history', 'space'],
  discoveryLanguages: ['en', 'pt', 'es'],
  discoveryOutlierRatio: 3,
  discoveryWindowDays: 30,
  discoveryQuotaUnits: 3000,
  discoveryWeekly: true,
  updatedAt: '2026-11-29T12:00:00.000Z',
};

export const NORTH_INPUT = {
  narrator: 'A calm historian',
  centralTheme: 'Forgotten inventions',
  promise: 'One surprising story per video',
  structure: 'Hook, story, twist, lesson',
  durationMinMinutes: 8,
  durationMaxMinutes: 12,
  toneAndVocabulary: 'Plain, warm',
  audience: 'Curious adults',
  forbiddenTopics: ['politics'],
  closingCall: '',
  variations: { voices: [], music: ['piano'], openings: [], visuals: [] },
};

export const NICHE_ID = '11111111-1111-4111-8111-111111111111';

export function north(version: number) {
  return { ...NORTH_INPUT, id: `n-${version}`, nicheId: NICHE_ID, version, createdById: null, createdAt: '2026-11-29T12:00:00.000Z' };
}

export function channel(over: Record<string, unknown> = {}) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    youtubeChannelId: 'UC123',
    title: 'Inventions EN',
    nicheId: NICHE_ID,
    nicheName: 'Inventions',
    language: 'en',
    connectedAt: '2026-11-29T12:00:00.000Z',
    expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    tokenState: 'connected',
    lastError: null,
    dailyUploadCap: null,
    identity: null,
    voiceName: null,
    publicSlug: null,
    active: true,
    ...over,
  };
}

export const VIDEO_ID = '33333333-3333-4333-8333-333333333333';

export function video(over: Record<string, unknown> = {}) {
  return {
    id: VIDEO_ID,
    channelId: '22222222-2222-4222-8222-222222222222',
    channelTitle: 'Inventions EN',
    nicheId: NICHE_ID,
    nicheName: 'Inventions',
    language: 'en',
    northVersion: 2,
    theme: 'The stapler',
    howItShouldBe: 'Funny',
    state: 'QUEUED',
    failedStep: null,
    failureReason: null,
    title: null,
    description: null,
    script: null,
    searchTerms: [],
    tags: [],
    youtubeVideoId: null,
    youtubePrivacy: null,
    uploadedAt: null,
    source: null,
    createdById: 'u-mod',
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    ...over,
  };
}
