/** API shapes the panel reads (ADR 0005: the types live here, mirrored from api/src by hand). */

/** GET/PUT /api/admin/google-client. The secret itself never comes back. */
export interface GoogleClientStatus {
  configured: boolean;
  clientId: string | null;
  secretMasked: string | null;
  unreadable?: boolean;
  redirectUri: string;
}

export const VIDEO_FORMATS = ['long', 'short', 'long_with_shorts'] as const;
export const VOICE_PROVIDERS = ['kokoro', 'edge'] as const;
export const AI_PROVIDERS = ['gemini', 'groq', 'cerebras', 'openrouter', 'zai', 'nvidia', 'cloudflare'] as const;
/** Allowed in the provider order, never first (credits or a daily quota rather than a free tier). */
export const FALLBACK_ONLY_PROVIDERS: readonly AiProvider[] = ['nvidia', 'cloudflare'];

export type VideoFormat = (typeof VIDEO_FORMATS)[number];
export type VoiceProvider = (typeof VOICE_PROVIDERS)[number];
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** GET/PUT /api/admin/settings. */
export interface Settings {
  videoFormat: VideoFormat;
  longMinMinutes: number;
  longMaxMinutes: number;
  voiceProvider: VoiceProvider;
  voiceName: string;
  aiProviderOrder: AiProvider[];
  geminiModel: string;
  groqModel: string;
  cerebrasModel: string;
  openrouterModel: string;
  zaiModel: string;
  nvidiaModel: string;
  cloudflareModel: string;
  aiTimeoutSeconds: number;
  dailyUploadCap: number;
  discoverySeeds: string[];
  discoveryLanguages: DiscoveryLanguage[];
  discoveryOutlierRatio: number;
  discoveryWindowDays: number;
  discoveryQuotaUnits: number;
  discoveryWeekly: boolean;
  updatedAt: string;
}

export const DISCOVERY_LANGUAGES = ['en', 'pt', 'es'] as const;
export type DiscoveryLanguage = (typeof DISCOVERY_LANGUAGES)[number];

/** GET /api/discovery/runs. */
export interface DiscoveryRun {
  id: string;
  status: 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED';
  /** 'manual', 'weekly', or 'channel': a search for the reference videos of one channel, started from its page. */
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  unitsUsed: number;
  unitsBudget: number;
  pairsPlanned: number;
  pairsDone: number;
  error: string | null;
  note: string | null;
  candidates: number;
}

export interface DiscoveryRuns {
  latest: DiscoveryRun | null;
  recent: DiscoveryRun[];
}

export interface OutlierVideo {
  videoId: string;
  title: string;
  url: string;
  views: number;
  ratio: number;
  channelId: string;
  channelTitle: string;
  channelUrl: string;
  publishedAt: string;
  durationSeconds: number;
  thumbnail: string | null;
}

export interface NicheDraft {
  nicheName: string;
  summary: string;
  format: 'long' | 'short';
  north: { narrator: string; theme: string; promise: string; structure: string; tone: string; audience: string; forbidden: string[] };
}

export type CandidateStatus = 'NEW' | 'CREATED' | 'DISMISSED';

/** GET /api/discovery/candidates. */
export interface NicheCandidate {
  id: string;
  runId: string;
  runStartedAt: string;
  seed: string;
  language: string;
  score: number;
  outlierCount: number;
  outlierChannels: number;
  medianRatio: number;
  medianOutlierViews: number;
  samples: OutlierVideo[];
  draftStatus: string;
  draftError: string | null;
  draft: NicheDraft | null;
  status: CandidateStatus;
  createdChannelId: string | null;
  createdAt: string;
}

export type KeySlot = AiProvider | 'pexels' | 'pixabay' | 'youtube';

export interface KeyStatus {
  slot: KeySlot;
  kind: 'ai' | 'stock' | 'data';
  configured: boolean;
  masked: string | null;
  unreadable?: boolean;
}

export type KeyTestResult = { slot: KeySlot; ok: true; ms: number; model?: string } | { slot: KeySlot; ok: false; ms: number; code: string; model?: string };

/** GET /api/channels/:id/reference-videos. */
export interface ReferenceVideoPage {
  items: { videoId: string; title: string; url: string; thumbnail: string | null; views: number; ratio: number; durationSeconds: number; channelTitle: string }[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PhotoPage {
  provider: 'pexels' | 'pixabay';
  items: { id: string; thumbnail: string; author: string; pageUrl: string }[];
  total: number;
  page: number;
  pageSize: number;
}

/** The reference (outlier) videos "Generate new video" models the videos of a channel on. */
export interface ChannelReferences {
  /** The searches they come from: a term and a Discovery language, sorted. */
  sources: { seed: string; language: string }[];
  /** How many distinct reference videos the channel has in all, used or not. */
  videos: number;
}

export type TokenState = 'connected' | 'expiring' | 'expired' | 'error';

/** What makes a channel recognisable from one video to the next. */
export interface ChannelIdentity {
  tagline: string;
  about: string;
  signOff: string;
  colors: { background: string; primary: string; accent: string };
  createdAt: string;
}

/** GET /api/channels (an item). */
export interface Channel {
  id: string;
  name: string;
  language: string;
  /** What the channel is, in the owner's words; empty until written. */
  about: string;
  durationMinMinutes: number;
  durationMaxMinutes: number;
  /** Null while no YouTube account was ever connected, like youtubeTitle, connectedAt, expiresAt and tokenState. */
  youtubeChannelId: string | null;
  youtubeTitle: string | null;
  connected: boolean;
  connectedAt: string | null;
  expiresAt: string | null;
  tokenState: TokenState | null;
  lastError: string | null;
  dailyUploadCap: number | null;
  identity: ChannelIdentity | null;
  /** The stock photo behind the avatar and the banner; null when there is none. */
  identityPhoto: { provider: string; author: string; pageUrl: string; query: string; version: string } | null;
  /** The Edge TTS voice of this channel; null uses the one in Settings. */
  voiceName: string | null;
  /** False after the YouTube account was disconnected: no video is made until it is connected again. */
  active: boolean;
  createdAt: string;
}

/** GET /api/channels/:id. */
export type ChannelDetail = Channel & { references: ChannelReferences };

/** GET /api/channels: a page at a time. */
export interface ChannelPage {
  items: Channel[];
  total: number;
  page: number;
  pageSize: number;
}

export type VideoState = 'QUEUED' | 'SCRIPTING' | 'SCRIPTED' | 'RENDERING' | 'RENDERED' | 'UPLOADING' | 'UPLOADED' | 'FAILED' | 'CANCELLED';
export type VideoStep = 'SCRIPT' | 'RENDER' | 'UPLOAD';

export interface VideoJob {
  step: VideoStep;
  status: 'PENDING' | 'RUNNING' | 'DONE' | 'DEAD';
  attempts: number;
  runAfter: string;
  lastError: string | null;
}

/** An outlier video (Discovery) a topic is modelled on. */
export interface VideoSource {
  title: string;
  url: string;
  views: number;
  ratio: number;
  channelTitle: string;
}

export interface Video {
  id: string;
  channelId: string;
  channelName: string;
  language: string;
  topic: string;
  howItShouldBe: string;
  state: VideoState;
  /** Rendered, and its upload waits for a YouTube account to be connected (ADR 0027). */
  waitingForYoutube: boolean;
  failedStep: VideoStep | null;
  failureReason: string | null;
  title: string | null;
  description: string | null;
  script: string | null;
  searchTerms: string[];
  tags: string[];
  /** True once the MP4 is rendered: GET /api/videos/:id/file. */
  hasFile: boolean;
  youtubeVideoId: string | null;
  uploadedAt: string | null;
  /** The outlier video the topic was modelled on, when it was made from one. */
  source: VideoSource | null;
  createdAt: string;
  updatedAt: string;
  jobs?: VideoJob[];
}

export interface VideoPage {
  items: Video[];
  total: number;
  page: number;
  pageSize: number;
}

/** GET /channels/:id/next-video: whether "Generate new video" can make one now. */
export interface NextVideo {
  blocked: 'token' | 'no_about' | 'no_outliers' | 'busy' | null;
  outliersLeft: number;
}

/** What "Generate new video" did (POST /channels/:id/next-video). */
export interface MakeResult {
  result: 'video' | 'failed' | NonNullable<NextVideo['blocked']>;
}
