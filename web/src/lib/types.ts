/** API shapes the panel reads (ADR 0005: the types live here, mirrored from api/src by hand). */

export type UserRole = 'user' | 'moderator' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: UserRole;
  isAdmin: boolean;
  isStaff: boolean;
}

/** GET /api/auth/config: whether Google Sign-In is configured, its public client id, and local mode (no sign-in). */
export interface AuthConfig {
  googleConfigured: boolean;
  googleClientId: string | null;
  localMode?: boolean;
}

/** GET /api/setup/status. While setup is open it also says what to register in Google Cloud. */
export interface SetupStatus {
  setupRequired: boolean;
  googleConfigured?: boolean;
  javascriptOrigins?: string[];
  redirectUri?: string;
}

/** GET/PUT /api/admin/google-client (admins). The secret itself never comes back. */
export interface GoogleClientStatus {
  configured: boolean;
  clientId: string | null;
  secretMasked: string | null;
  unreadable?: boolean;
  javascriptOrigins: string[];
  redirectUri: string;
}

export const VIDEO_FORMATS = ['long', 'short', 'long_with_shorts'] as const;
export const VOICE_PROVIDERS = ['kokoro', 'edge'] as const;
export const AUTOMATION_MODES = ['auto', 'suggest', 'direct'] as const;
export const AI_PROVIDERS = ['gemini', 'groq', 'cerebras', 'openrouter', 'zai', 'nvidia', 'cloudflare'] as const;
/** Allowed in the provider order, never first (credits or a daily quota rather than a free tier). */
export const FALLBACK_ONLY_PROVIDERS: readonly AiProvider[] = ['nvidia', 'cloudflare'];

export type VideoFormat = (typeof VIDEO_FORMATS)[number];
export type VoiceProvider = (typeof VOICE_PROVIDERS)[number];
export type AutomationMode = (typeof AUTOMATION_MODES)[number];
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** GET/PUT /api/settings/video (staff). */
export interface VideoSettings {
  videoFormat: VideoFormat;
  longMinMinutes: number;
  longMaxMinutes: number;
  voiceProvider: VoiceProvider;
  voiceName: string;
}

/** GET/PUT /api/admin/settings (admins). */
export interface Settings extends VideoSettings {
  loginSessionDays: number;
  automationMode: AutomationMode;
  aiProviderOrder: AiProvider[];
  geminiModel: string;
  groqModel: string;
  cerebrasModel: string;
  openrouterModel: string;
  zaiModel: string;
  nvidiaModel: string;
  cloudflareModel: string;
  aiTimeoutSeconds: number;
  weeklyVideosMin: number;
  weeklyVideosMax: number;
  dailyUploadCap: number;
  radarRatio: number;
  radarMaxReferenceSubscribers: number;
  radarCandidateTtlDays: number;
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
  /** 'manual', 'weekly', or 'niche': a search for the reference videos of one niche, started from the niche page. */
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
  createdNicheId: string | null;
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

export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminUserPage {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface NorthVariations {
  voices: string[];
  music: string[];
  openings: string[];
  visuals: string[];
}

/** PUT /api/niches/:id/north body. */
export interface NorthInput {
  narrator: string;
  centralTheme: string;
  promise: string;
  structure: string;
  durationMinMinutes: number;
  durationMaxMinutes: number;
  toneAndVocabulary: string;
  audience: string;
  forbiddenTopics: string[];
  closingCall: string;
  variations: NorthVariations;
  /** The free text the fields were written from; empty when typed by hand. */
  prompt: string;
}

export interface North extends NorthInput {
  id: string;
  nicheId: string;
  version: number;
  createdById: string | null;
  createdAt: string;
}

export interface NicheSummary {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  themeId: string | null;
  northVersion: number | null;
  /** The languages of its channels or, while it has none, of the Discovery candidates it came from (pt-BR, en...). */
  languages: string[];
}

export interface ChannelNameIdeas {
  language: string;
  names: { name: string; why: string }[];
  createdAt: string;
  /** The idea picked to name the channel of this language. */
  chosen: string | null;
}

/** The reference (outlier) videos the automatic videos of a niche are modelled on. */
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

export interface NicheReferences {
  /** The searches they come from: a term and a Discovery language, sorted. */
  sources: { seed: string; language: string }[];
  /** How many distinct reference videos the niche has in all, used or not. */
  videos: number;
}

export interface Niche {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  themeId: string | null;
  themeName: string | null;
  north: North | null;
  /** AI ideas for a channel name, one entry per language, newest first. */
  channelNameIdeas: ChannelNameIdeas[];
  references: NicheReferences;
}

/** A broad subject that groups channels (ADR 0025). */
export interface Theme {
  id: string;
  name: string;
}

/** A channel (a niche) as the tree of themes lists it. */
export interface TreeChannel {
  id: string;
  name: string;
  hasContent: boolean;
  youtube: { id: string; language: string; active: boolean; connected: boolean; tokenState: TokenState | null } | null;
}

/** One line of GET /themes/tree: a channel under its theme, or a theme with no channel yet. */
export interface TreeRow {
  theme: (Theme & { channels: number }) | null;
  channel: TreeChannel | null;
}

export interface TreePage {
  items: TreeRow[];
  total: number;
  page: number;
  pageSize: number;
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

export interface Channel {
  id: string;
  /** Null while no YouTube account was ever connected (ADR 0027), like connectedAt, expiresAt and tokenState. */
  youtubeChannelId: string | null;
  connected: boolean;
  /** The title on YouTube; the channel's name while there is no account. */
  title: string;
  /** What the panel calls the channel: the niche's name. */
  name: string;
  nicheId: string;
  nicheName: string;
  themeId: string | null;
  themeName: string | null;
  language: string;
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
  active: boolean;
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

/** An outlier video of the niche (Discovery) a theme is modelled on. */
export interface VideoSource {
  title: string;
  url: string;
  views: number;
  ratio: number;
  channelTitle: string;
}

export interface VideoIdea {
  id: string;
  channelId: string;
  channelTitle: string;
  theme: string;
  howItShouldBe: string;
  status: 'SUGGESTED' | 'ACCEPTED' | 'DISMISSED';
  videoId: string | null;
  source: (VideoSource & { videoId: string }) | null;
  createdAt: string;
}

export interface AutomationChannel {
  channelId: string;
  channelTitle: string;
  nicheName: string;
  state: 'due' | 'waiting' | 'blocked';
  reason: 'off' | 'unconnected' | 'token' | 'no_north' | 'pending' | 'no_outliers' | 'busy' | null;
  nextAt: string | null;
  outliersLeft: number;
}

export interface Automation {
  mode: AutomationMode;
  channels: AutomationChannel[];
  ideas: VideoIdea[];
}

export interface Video {
  id: string;
  channelId: string;
  channelTitle: string;
  nicheId: string;
  nicheName: string;
  language: string;
  northVersion: number;
  theme: string;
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
  /** The outlier video the theme was modelled on, when the automation wrote it. */
  source: VideoSource | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  jobs?: VideoJob[];
}

/** What "Generate new video" did for a channel (POST /automation/channels/:id/make). */
export interface MakeResult {
  result: 'video' | 'failed' | NonNullable<AutomationChannel['reason']>;
}

/** The home page (GET /overview). */
export interface Overview {
  counts: { niches: number; channels: number; videosInProgress: number };
  latest: Video[];
}

export interface VideoPage {
  items: Video[];
  total: number;
  page: number;
  pageSize: number;
}
