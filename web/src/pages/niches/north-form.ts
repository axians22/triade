import type { NorthInput } from '../../lib/types.ts';

/** The same limits as api/src/niches/niches.domain.ts. */
export const NORTH_MAX_TEXT = 10_000;
export const PROMPT_MAX = 4000;
export const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$/;
export const LANGUAGE_ERROR = 'A language tag such as en, es or pt-BR.';

export interface NorthTextField {
  key: 'narrator' | 'centralTheme' | 'promise' | 'structure' | 'toneAndVocabulary' | 'audience' | 'closingCall';
  label: string;
  max: number;
  hint: string;
  optional?: boolean;
  rows?: number;
}

export const NORTH_TEXT_FIELDS: readonly NorthTextField[] = [
  { key: 'narrator', label: 'Narrator', max: 2000, hint: 'Who tells the story, and how they sound.' },
  { key: 'centralTheme', label: 'Central topic', max: 2000, hint: 'What every video of this theme is about.' },
  { key: 'promise', label: 'Promise', max: 1000, hint: 'What the viewer gets from watching.' },
  { key: 'structure', label: 'Structure', max: 4000, hint: 'The parts of a video, in order.', rows: 6 },
  { key: 'toneAndVocabulary', label: 'Tone and vocabulary', max: 2000, hint: 'How it is written: register, words to use and avoid.' },
  { key: 'audience', label: 'Audience', max: 2000, hint: 'Who watches.' },
  { key: 'closingCall', label: 'Closing call', max: 1000, hint: 'Optional: how each video ends.', optional: true },
];

export const LIST_FIELDS = [
  { key: 'forbiddenTopics', label: 'Forbidden topics', max: 50, hint: 'One per line. The script never touches these.' },
  { key: 'voices', label: 'Variations: voices', max: 20, hint: 'One per line. Alternated between videos.' },
  { key: 'music', label: 'Variations: music', max: 20, hint: 'One per line.' },
  { key: 'openings', label: 'Variations: openings', max: 20, hint: 'One per line.' },
  { key: 'visuals', label: 'Variations: visuals', max: 20, hint: 'One per line.' },
] as const;

export type ListKey = (typeof LIST_FIELDS)[number]['key'];

/** The north form's values, all text (lists one item per line). */
export type NorthDraft = Record<'prompt' | NorthTextField['key'] | ListKey | 'durationMinMinutes' | 'durationMaxMinutes', string>;

export function emptyNorthDraft(): NorthDraft {
  return {
    prompt: '',
    narrator: '',
    centralTheme: '',
    promise: '',
    structure: '',
    toneAndVocabulary: '',
    audience: '',
    closingCall: '',
    durationMinMinutes: '8',
    durationMaxMinutes: '12',
    forbiddenTopics: '',
    voices: '',
    music: '',
    openings: '',
    visuals: '',
  };
}

export function northToDraft(n: NorthInput): NorthDraft {
  return {
    prompt: n.prompt,
    narrator: n.narrator,
    centralTheme: n.centralTheme,
    promise: n.promise,
    structure: n.structure,
    toneAndVocabulary: n.toneAndVocabulary,
    audience: n.audience,
    closingCall: n.closingCall,
    durationMinMinutes: String(n.durationMinMinutes),
    durationMaxMinutes: String(n.durationMaxMinutes),
    forbiddenTopics: n.forbiddenTopics.join('\n'),
    voices: n.variations.voices.join('\n'),
    music: n.variations.music.join('\n'),
    openings: n.variations.openings.join('\n'),
    visuals: n.variations.visuals.join('\n'),
  };
}

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

export function draftToNorth(d: NorthDraft): NorthInput {
  return {
    prompt: d.prompt.trim(),
    narrator: d.narrator.trim(),
    centralTheme: d.centralTheme.trim(),
    promise: d.promise.trim(),
    structure: d.structure.trim(),
    toneAndVocabulary: d.toneAndVocabulary.trim(),
    audience: d.audience.trim(),
    closingCall: d.closingCall.trim(),
    durationMinMinutes: Number(d.durationMinMinutes),
    durationMaxMinutes: Number(d.durationMaxMinutes),
    forbiddenTopics: lines(d.forbiddenTopics),
    variations: { voices: lines(d.voices), music: lines(d.music), openings: lines(d.openings), visuals: lines(d.visuals) },
  };
}

/** Characters of free text, counted like the API: every text field, topic and variation. */
export function northTextLength(n: Omit<NorthInput, 'prompt'>): number {
  const fields = [n.narrator, n.centralTheme, n.promise, n.structure, n.toneAndVocabulary, n.audience, n.closingCall];
  const lists = [n.forbiddenTopics, n.variations.voices, n.variations.music, n.variations.openings, n.variations.visuals];
  return [...fields, ...lists.flat()].reduce((sum, s) => sum + s.length, 0);
}

export function validateNorth(d: NorthDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  const n = draftToNorth(d);
  if (n.prompt.length > PROMPT_MAX) errors.prompt = `At most ${PROMPT_MAX.toLocaleString('en')} characters.`;
  for (const f of NORTH_TEXT_FIELDS) {
    const v = n[f.key];
    if (!f.optional && !v) errors[f.key] = 'Required.';
    else if (v.length > f.max) errors[f.key] = `At most ${f.max.toLocaleString('en')} characters.`;
  }
  for (const key of ['durationMinMinutes', 'durationMaxMinutes'] as const) {
    const v = Number(d[key]);
    if (d[key].trim() === '' || !Number.isInteger(v) || v < 1 || v > 180) errors[key] = 'A whole number of minutes from 1 to 180.';
  }
  if (!errors.durationMinMinutes && !errors.durationMaxMinutes && n.durationMinMinutes > n.durationMaxMinutes) errors.durationMinMinutes = 'Must not be more than the maximum.';
  for (const f of LIST_FIELDS) {
    const items = lines(d[f.key]);
    if (items.length > f.max) errors[f.key] = `At most ${f.max} lines.`;
    else if (items.some((i) => i.length > 200)) errors[f.key] = 'Each line has at most 200 characters.';
  }
  if (northTextLength(n) > NORTH_MAX_TEXT) errors[''] = `The north has more than ${NORTH_MAX_TEXT.toLocaleString('en')} characters of text in total. Shorten it.`;
  return errors;
}

/** API field paths ("variations.voices") to the form's keys ("voices"). */
export function apiPathToKey(path: string): string {
  return path.startsWith('variations.') ? (path.split('.')[1] ?? path) : (path.split('.')[0] ?? path);
}
