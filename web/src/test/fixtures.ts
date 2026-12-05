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
  prompt: '',
};

export const NICHE_ID = '11111111-1111-4111-8111-111111111111';

export function north(version: number) {
  return { ...NORTH_INPUT, id: `n-${version}`, nicheId: NICHE_ID, version, createdById: null, createdAt: '2026-11-29T12:00:00.000Z' };
}

export function channel(over: Record<string, unknown> = {}) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    youtubeChannelId: 'UC123',
    connected: true,
    title: 'Inventions EN',
    name: (over.name ?? over.title ?? 'Inventions EN') as string,
    themeId: null,
    themeName: null,
    offers: [],
    sellerIdentified: false,
    pageName: null,
    nicheId: NICHE_ID,
    nicheName: 'Inventions',
    language: 'en',
    connectedAt: '2026-11-29T12:00:00.000Z',
    expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    tokenState: 'connected',
    lastError: null,
    dailyUploadCap: null,
    identity: null,
    identityPhoto: null, voiceName: null,
    publicSlug: null,
    product: null,
    productMissing: [],
    ebook: null,
    active: true,
    ...over,
  };
}

/** A channel started without a YouTube account (ADR 0027), as GET /channels gives it. */
export function unconnected(over: Record<string, unknown> = {}) {
  return channel({ youtubeChannelId: null, connected: false, title: 'Inventions', connectedAt: null, expiresAt: null, tokenState: null, ...over });
}

/** One channel as GET /niches/:id gives it. */
export function niche(over: Record<string, unknown> = {}) {
  return { id: NICHE_ID, name: 'Inventions', slug: 'inventions', themeId: null, themeName: null, createdAt: '2026-11-29T12:00:00.000Z', north: null, channelNameIdeas: [], references: { sources: [], videos: 0 }, ...over };
}

/** What the screen of a channel reads besides GET /channels. */
export function channelScreen(over: Record<string, unknown> = {}) {
  return { 'GET /niches/:id': { body: niche(over) }, 'GET /niches/:id/norths': { body: [] }, 'GET /themes': { body: [] } };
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
    youtubePrivacy: null,
    uploadedAt: null,
    source: null,
    createdById: 'u-mod',
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
    ...over,
  };
}

/** A product that can sell (ADR 0021). */
export function product(over: Record<string, unknown> = {}) {
  return {
    title: 'Riqueza sem sorte',
    kicker: '8 ideias',
    headline: 'Construir riqueza sem depender da sorte',
    subtitle: 'Um guia rápido de ler, para quem quer organizar melhor o que já ganha.',
    format: 'Guia prático em PDF',
    pages: 64,
    price: 'R$ 24',
    withdrawalDays: 7,
    paymentUrl: 'https://pay.example.com/riqueza',
    fitYes: ['Você quer um plano simples.'],
    fitNo: ['Você procura dica de ação.'],
    chapters: [
      { title: 'Sorte não é plano', summary: 'Por que esperar o prêmio custa caro.' },
      { title: 'Sobra primeiro, gasto depois', summary: 'Como separar uma parte.' },
    ],
    sample: { title: 'Sobra primeiro', text: 'A maioria das pessoas guarda o que sobra.\n\nInverta a ordem.' },
    plan: [{ label: 'Semana 1', title: 'Enxergar', text: 'Ideias 1 e 2.' }],
    gifts: [{ title: 'Planilha da sobra', description: 'Uma planilha de uma aba.' }],
    faq: [{ question: 'Como recebo?', answer: 'Você recebe o link para baixar.' }],
    closing: 'Sorte ajuda. Plano não depende dela.',
    legalNotice: 'Conteúdo educativo. Não é recomendação de investimento.',
    seller: { name: 'Fulano de Tal', taxId: '00.000.000/0001-00', address: 'Rua Exemplo, 100', email: 'contato@example.com' },
    ...over,
  };
}
