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
  youtube: { id: string; language: string; active: boolean; connected: boolean; tokenState: TokenState | null; publicSlug: string | null } | null;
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

/** A card of a channel page besides its product; an empty price means free. */
export interface Offer {
  title: string;
  description: string;
  price: string;
  url: string;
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

/** What a channel sells on its public page (ADR 0021). Every text is plain text. */
export interface ProductInput {
  title: string;
  /** The number and its unit, such as "8 ideias". */
  kicker: string;
  headline: string;
  subtitle: string;
  format: string;
  pages: number | null;
  price: string;
  withdrawalDays: number;
  paymentUrl: string | null;
  fitYes: string[];
  fitNo: string[];
  chapters: { title: string; summary: string }[];
  sample: { title: string; text: string } | null;
  plan: { label: string; title: string; text: string }[];
  gifts: { title: string; description: string }[];
  faq: { question: string; answer: string }[];
  closing: string;
  legalNotice: string;
  seller: { name: string; taxId: string; address: string; email: string };
}
export type ChannelProduct = ProductInput & { updatedAt: string };
/** The product as the public page gets it: only when it can sell. */
export type PublicProduct = ProductInput & { paymentUrl: string };
export type ProductRequirement = 'paymentUrl' | 'seller.name' | 'seller.taxId' | 'seller.address' | 'seller.email' | 'ebook';

/** The e-book the AI writes for the product of a channel (ADR 0023), as the channel list carries it. */
export interface EbookSummary {
  /** Names the book: a new one has a new start. */
  startedAt: string;
  status: 'WRITING' | 'READY' | 'FAILED';
  /** Why the writing stopped (an error code). */
  error: string | null;
  done: number;
  total: number;
  pages: number | null;
  approved: boolean;
}

/** What the sales page can say about the book, taken from the book. */
export type ProductDraft = Pick<ProductInput, 'title' | 'kicker' | 'headline' | 'subtitle' | 'format' | 'pages' | 'fitYes' | 'fitNo' | 'chapters' | 'sample' | 'plan' | 'gifts' | 'faq' | 'closing' | 'legalNotice'>;

export interface Ebook extends EbookSummary {
  brief: { topic: string; chapters: number; notes: string } | null;
  /** 0 is the book; the gifts follow. */
  files: { index: number; title: string; name: string }[];
  productDraft: ProductDraft | null;
  finishedAt: string | null;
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
  /** The name of the public page; null uses `title`. */
  pageName: string | null;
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
  /** The address of the channel's public page (/blog/<slug>); null when it is not public. */
  publicSlug: string | null;
  offers: Offer[];
  sellerIdentified: boolean;
  product: ChannelProduct | null;
  /** What still keeps the product off the public page. */
  productMissing: ProductRequirement[];
  ebook: EbookSummary | null;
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
  /** public, unlisted, private or removed, as last read from YouTube; null until the first check. */
  youtubePrivacy: string | null;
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
  counts: { niches: number; channels: number; videosLive: number; videosInProgress: number };
  /** Uploaded and not public yet. */
  toPublish: { total: number; items: Video[] };
  latest: Video[];
}

export interface VideoPage {
  items: Video[];
  total: number;
  page: number;
  pageSize: number;
}

/** The public channel pages (/blog). */
export interface BlogChannelCard {
  slug: string;
  title: string;
  language: string;
  identity: Pick<ChannelIdentity, 'tagline' | 'about' | 'colors'> | null;
  posts: number;
}

export interface BlogPostCard {
  /** The YouTube video id. */
  id: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  aspect: '9:16' | '16:9';
}

export interface BlogChannel extends BlogChannelCard {
  youtubeChannelId: string | null;
  /** What the page sells; null when nothing. */
  product: PublicProduct | null;
  /** The other cards; the seller comes with them when one is paid. */
  offers: { items: Offer[]; seller: ProductInput['seller'] | null; withdrawalDays: number | null };
  /** One page of videos; `posts` is the total. */
  items: BlogPostCard[];
  page: number;
  pageSize: number;
}

export interface BlogPost extends BlogPostCard {
  description: string;
  text: string;
  tags: string[];
  channel: BlogChannelCard & { youtubeChannelId: string | null };
  more: BlogPostCard[];
}

export interface BlogIndex {
  themes: { id: string; name: string | null; channels: BlogChannelCard[] }[];
}

export interface BlogSync {
  channels: number;
  checked: number;
  public: number;
  failed: number;
  /** Another check was running: this one did nothing. */
  busy?: boolean;
}
