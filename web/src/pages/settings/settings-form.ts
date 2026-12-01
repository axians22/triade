import { AI_PROVIDERS, type AiProvider, DISCOVERY_LANGUAGES, FALLBACK_ONLY_PROVIDERS, type Settings, type VideoSettings } from '../../lib/types.ts';

/** A number setting and its bounds (the same as api/src/settings/settings.schema.ts). */
export interface NumberField {
  key: keyof Settings;
  label: string;
  min: number;
  max: number;
  /** Decimals allowed (radarRatio); integers otherwise. */
  decimal?: boolean;
  hint?: string;
}

export const VIDEO_NUMBER_FIELDS: readonly NumberField[] = [
  { key: 'longMinMinutes', label: 'Long video: minimum minutes', min: 1, max: 180 },
  { key: 'longMaxMinutes', label: 'Long video: maximum minutes', min: 1, max: 180 },
];

export const CADENCE_NUMBER_FIELDS: readonly NumberField[] = [
  { key: 'weeklyVideosMin', label: 'Videos per week per channel: minimum', min: 0, max: 21 },
  { key: 'weeklyVideosMax', label: 'Videos per week per channel: maximum', min: 1, max: 21 },
  { key: 'dailyUploadCap', label: 'Uploads per day per channel', min: 1, max: 50, hint: 'Applies to each channel. The YouTube quota of one Google Cloud project is shared by all channels and fits only a few uploads a day in total.' },
  { key: 'loginSessionDays', label: 'Sign-in lasts (days)', min: 1, max: 90 },
];

export const AI_NUMBER_FIELDS: readonly NumberField[] = [
  { key: 'aiTimeoutSeconds', label: 'AI timeout (seconds)', min: 15, max: 300, hint: 'Time for one AI call before the next provider is tried.' },
];

export const RADAR_NUMBER_FIELDS: readonly NumberField[] = [
  { key: 'radarRatio', label: 'Outlier ratio (views ÷ subscribers)', min: 1, max: 100, decimal: true },
  { key: 'radarMaxReferenceSubscribers', label: 'Reference channel: max subscribers', min: 1000, max: 100_000_000 },
  { key: 'radarCandidateTtlDays', label: 'Candidate valid for (days)', min: 1, max: 365 },
];

export const DISCOVERY_NUMBER_FIELDS: readonly NumberField[] = [
  { key: 'discoveryOutlierRatio', label: 'Outlier ratio (views ÷ channel median)', min: 1.5, max: 100, decimal: true },
  { key: 'discoveryWindowDays', label: 'Videos published in the last (days)', min: 1, max: 365 },
  {
    key: 'discoveryQuotaUnits',
    label: 'YouTube quota units per run',
    min: 200,
    max: 9000,
    hint: 'Each seed × language costs about 100 to 200 units. The project has 10,000 a day, shared with uploads (about 1,600 each).',
  },
];

export const DISCOVERY_LANGUAGE_LABELS: Readonly<Record<string, string>> = { en: 'English (US)', pt: 'Portuguese (Brazil)', es: 'Spanish (Mexico)' };

export const MODEL_FIELDS: Readonly<Record<AiProvider, keyof Settings>> = {
  gemini: 'geminiModel',
  groq: 'groqModel',
  cerebras: 'cerebrasModel',
  openrouter: 'openrouterModel',
  zai: 'zaiModel',
  nvidia: 'nvidiaModel',
  cloudflare: 'cloudflareModel',
};

export const PROVIDER_LABELS: Readonly<Record<string, string>> = {
  gemini: 'Google Gemini',
  groq: 'Groq',
  cerebras: 'Cerebras',
  openrouter: 'OpenRouter',
  zai: 'Z.ai',
  nvidia: 'NVIDIA',
  cloudflare: 'Cloudflare Workers AI',
  pexels: 'Pexels',
  pixabay: 'Pixabay',
  youtube: 'YouTube Data API',
};

const VIDEO_KEYS = ['videoFormat', 'longMinMinutes', 'longMaxMinutes', 'voiceProvider', 'voiceName'] as const;
const ADMIN_NUMBER_FIELDS = [...VIDEO_NUMBER_FIELDS, ...CADENCE_NUMBER_FIELDS, ...AI_NUMBER_FIELDS, ...RADAR_NUMBER_FIELDS, ...DISCOVERY_NUMBER_FIELDS];
const MODEL_ID = /^@?[A-Za-z0-9._:-]+(\/[A-Za-z0-9._:-]+)*$/;
const VOICE_ID = /^[A-Za-z0-9._:-]+$/;

/** The form's values: numbers are kept as typed text until saved. */
export type Draft = Record<string, string | string[]>;

export function toDraft(s: Partial<Settings>): Draft {
  const out: Draft = {};
  for (const [k, v] of Object.entries(s)) {
    if (k === 'updatedAt') continue;
    out[k] = Array.isArray(v) ? [...(v as string[])] : String(v);
  }
  return out;
}

function numberError(raw: string, f: NumberField): string | null {
  if (raw.trim() === '') return 'Required.';
  const n = Number(raw);
  if (!Number.isFinite(n)) return 'Must be a number.';
  if (!f.decimal && !Number.isInteger(n)) return 'Must be a whole number.';
  if (n < f.min || n > f.max) return `Must be between ${f.min.toLocaleString('en')} and ${f.max.toLocaleString('en')}.`;
  return null;
}

/** Field errors of the draft, by setting name. `admin` checks every setting; otherwise only format, durations and voice. */
export function validateDraft(d: Draft, admin: boolean): Record<string, string> {
  const errors: Record<string, string> = {};
  const fields = admin ? ADMIN_NUMBER_FIELDS : VIDEO_NUMBER_FIELDS;
  for (const f of fields) {
    const e = numberError(String(d[f.key] ?? ''), f);
    if (e) errors[f.key] = e;
  }
  const voice = String(d.voiceName ?? '').trim();
  if (!voice) errors.voiceName = 'Required.';
  else if (voice.length > 100 || !VOICE_ID.test(voice)) errors.voiceName = 'Use a voice id such as af_heart or en-US-AriaNeural.';
  if (!errors.longMinMinutes && !errors.longMaxMinutes && Number(d.longMinMinutes) > Number(d.longMaxMinutes)) {
    errors.longMinMinutes = 'Must not be more than the maximum.';
  }
  if (admin) {
    if (!errors.weeklyVideosMin && !errors.weeklyVideosMax && Number(d.weeklyVideosMin) > Number(d.weeklyVideosMax)) {
      errors.weeklyVideosMin = 'Must not be more than the maximum.';
    }
    for (const p of AI_PROVIDERS) {
      const key = MODEL_FIELDS[p];
      const v = String(d[key] ?? '').trim();
      if (!v) errors[key] = 'Required.';
      else if (v.length > 100 || !MODEL_ID.test(v)) errors[key] = 'Must be a model id, such as vendor/model.';
    }
    const order = (d.aiProviderOrder as string[] | undefined) ?? [];
    if (order.length === 0) errors.aiProviderOrder = 'Keep at least one provider.';
    else if (FALLBACK_ONLY_PROVIDERS.includes(order[0] as AiProvider)) errors.aiProviderOrder = `${PROVIDER_LABELS[order[0]!]} can only be a fallback: put another provider first.`;
    if (d.discoverySeeds !== undefined) {
      const seeds = seedList(d.discoverySeeds);
      const lower = seeds.map((s) => s.toLowerCase());
      if (seeds.length === 0) errors.discoverySeeds = 'Keep at least one seed topic.';
      else if (seeds.length > 50) errors.discoverySeeds = 'At most 50 seeds.';
      else if (seeds.some((s) => s.length < 2 || s.length > 60 || /[<>{}]/.test(s))) errors.discoverySeeds = 'Each seed is a plain topic of 2 to 60 characters.';
      else if (new Set(lower).size !== lower.length) errors.discoverySeeds = 'A seed is repeated.';
    }
    if (d.discoveryLanguages !== undefined && (d.discoveryLanguages as string[]).length === 0) errors.discoveryLanguages = 'Pick at least one language.';
  }
  return errors;
}

/** Seeds as typed in the text box (one per line), trimmed, empty lines dropped. */
export function seedList(v: string | string[] | undefined): string[] {
  const lines = Array.isArray(v) ? v : (v ?? '').split('\n');
  return lines.map((s) => s.trim()).filter(Boolean);
}

/** The PUT body: every editable setting with numbers parsed (admin), or only the video settings. */
export function toPayload(d: Draft, admin: boolean): Partial<Settings> | VideoSettings {
  const keys = admin
    ? [...VIDEO_KEYS, 'automationMode', ...ADMIN_NUMBER_FIELDS.map((f) => f.key), ...Object.values(MODEL_FIELDS), 'aiProviderOrder', 'discoverySeeds', 'discoveryLanguages', 'discoveryWeekly']
    : VIDEO_KEYS;
  const numeric = new Set<string>(ADMIN_NUMBER_FIELDS.map((f) => f.key));
  const out: Record<string, unknown> = {};
  for (const k of new Set<string>(keys)) {
    const v = d[k];
    if (v === undefined) continue;
    if (k === 'discoverySeeds') out[k] = seedList(v);
    else if (k === 'discoveryLanguages') out[k] = DISCOVERY_LANGUAGES.filter((l) => (v as string[]).includes(l));
    else if (k === 'discoveryWeekly') out[k] = v === 'true';
    else out[k] = Array.isArray(v) ? v : numeric.has(k) ? Number(v) : v.trim();
  }
  return out as Partial<Settings>;
}
