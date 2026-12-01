import { z } from 'zod';
import { AI_PROVIDERS, FALLBACK_ONLY_PROVIDERS } from '../ai/provider-ids.js';
import type { ValidationIssue } from '../common/validation/zod-validation.pipe.js';
import { DISCOVERY_LANGUAGE_IDS, MAX_DISCOVERY_UNITS } from '../discovery/discovery-languages.js';
import type { Settings } from '../generated/prisma/client.js';

export const AUTOMATION_MODES = ['auto', 'suggest', 'direct'] as const;
export const VIDEO_FORMATS = ['long', 'short', 'long_with_shorts'] as const;
export const VOICE_PROVIDERS = ['kokoro', 'edge'] as const;

// Gateways name models as vendor/model (OpenRouter, Groq), sometimes with a :variant; Cloudflare starts with @.
const modelId = z.string().trim().min(1).max(100).regex(/^@?[A-Za-z0-9._:-]+(\/[A-Za-z0-9._:-]+)*$/, 'must be a model id');
const int = (min: number, max: number) => z.number().int().min(min).max(max);

const providerOrder = z
  .array(z.enum(AI_PROVIDERS))
  .min(1)
  .max(AI_PROVIDERS.length)
  .refine((list) => new Set(list).size === list.length, 'must not repeat a provider')
  .refine((list) => !FALLBACK_ONLY_PROVIDERS.includes(list[0]!), 'must not start with a fallback-only provider (nvidia, cloudflare)');

const discoverySeeds = z
  .array(z.string().trim().min(2).max(60).regex(/^[^<>{}]+$/, 'must be a plain topic'))
  .min(1)
  .max(50)
  .refine((list) => new Set(list.map((s) => s.toLowerCase())).size === list.length, 'must not repeat a seed');

const discoveryLanguages = z
  .array(z.enum(DISCOVERY_LANGUAGE_IDS))
  .min(1)
  .max(DISCOVERY_LANGUAGE_IDS.length)
  .refine((list) => new Set(list).size === list.length, 'must not repeat a language');

/** Format, durations and voice: the part of Settings moderators may change too (docs/08-aplicacao.md section 3). */
const videoFields = {
  videoFormat: z.enum(VIDEO_FORMATS),
  longMinMinutes: int(1, 180),
  longMaxMinutes: int(1, 180),
  voiceProvider: z.enum(VOICE_PROVIDERS),
  /** Kokoro ("af_heart") or Edge-TTS ("en-US-AriaNeural") voice id. */
  voiceName: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9._:-]+$/, 'must be a voice id'),
};

/** PUT /api/admin/settings body: any subset of the editable settings, with bounds. */
export const settingsUpdateSchema = z
  .strictObject({
    loginSessionDays: int(1, 90),
    automationMode: z.enum(AUTOMATION_MODES),
    ...videoFields,
    aiProviderOrder: providerOrder,
    geminiModel: modelId,
    groqModel: modelId,
    cerebrasModel: modelId,
    openrouterModel: modelId,
    zaiModel: modelId,
    nvidiaModel: modelId,
    cloudflareModel: modelId,
    aiTimeoutSeconds: int(15, 300),
    weeklyVideosMin: int(0, 21),
    weeklyVideosMax: int(1, 21),
    dailyUploadCap: int(1, 50),
    radarRatio: z.number().min(1).max(100),
    radarMaxReferenceSubscribers: int(1000, 100_000_000),
    radarCandidateTtlDays: int(1, 365),
    discoverySeeds,
    discoveryLanguages,
    discoveryOutlierRatio: z.number().min(1.5).max(100),
    discoveryWindowDays: int(1, 365),
    // One seed x language pair needs about 100 (search) plus a few units per channel.
    discoveryQuotaUnits: int(200, MAX_DISCOVERY_UNITS),
    discoveryWeekly: z.boolean(),
  })
  .partial();

/** PUT /api/settings/video body (moderators and admins). */
export const videoSettingsUpdateSchema = z.strictObject(videoFields).partial();

export type SettingsUpdate = z.output<typeof settingsUpdateSchema>;
export type VideoSettingsUpdate = z.output<typeof videoSettingsUpdateSchema>;

type Ranged = Pick<Settings, 'longMinMinutes' | 'longMaxMinutes' | 'weeklyVideosMin' | 'weeklyVideosMax'>;

/** Cross-field rules on the settings after a patch is merged: each minimum at most its maximum. */
export function checkRanges(s: Ranged): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (s.longMinMinutes > s.longMaxMinutes) issues.push({ path: 'longMinMinutes', message: 'must not be more than longMaxMinutes' });
  if (s.weeklyVideosMin > s.weeklyVideosMax) issues.push({ path: 'weeklyVideosMin', message: 'must not be more than weeklyVideosMax' });
  return issues;
}

export interface SettingsView extends Omit<Settings, 'id' | 'updatedAt'> {
  updatedAt: string;
}

export function toSettingsView(s: Settings): SettingsView {
  const { id: _id, updatedAt, ...rest } = s;
  return { ...rest, updatedAt: updatedAt.toISOString() };
}

export type VideoSettingsView = Pick<Settings, keyof typeof videoFields>;

export function toVideoSettingsView(s: Settings): VideoSettingsView {
  return { videoFormat: s.videoFormat, longMinMinutes: s.longMinMinutes, longMaxMinutes: s.longMaxMinutes, voiceProvider: s.voiceProvider, voiceName: s.voiceName };
}
