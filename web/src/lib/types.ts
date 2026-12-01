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
  updatedAt: string;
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
  northVersion: number | null;
}

export interface Niche {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  north: North | null;
}

export type TokenState = 'connected' | 'expiring' | 'expired' | 'error';

export interface Channel {
  id: string;
  youtubeChannelId: string;
  title: string;
  nicheId: string;
  nicheName: string;
  language: string;
  connectedAt: string;
  expiresAt: string;
  tokenState: TokenState;
  lastError: string | null;
  dailyUploadCap: number | null;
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

export interface Video {
  id: string;
  channelId: string;
  channelTitle: string;
  language: string;
  northVersion: number;
  theme: string;
  howItShouldBe: string;
  state: VideoState;
  failedStep: VideoStep | null;
  failureReason: string | null;
  title: string | null;
  description: string | null;
  script: string | null;
  searchTerms: string[];
  tags: string[];
  youtubeVideoId: string | null;
  uploadedAt: string | null;
  createdById: string | null;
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
