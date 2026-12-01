/** The languages Discovery searches in, each with the YouTube search parameters it uses (ADR 0015). */
export const DISCOVERY_LANGUAGES = {
  en: { relevanceLanguage: 'en', regionCode: 'US' },
  pt: { relevanceLanguage: 'pt', regionCode: 'BR' },
  es: { relevanceLanguage: 'es', regionCode: 'MX' },
} as const;

export const DISCOVERY_LANGUAGE_IDS = Object.keys(DISCOVERY_LANGUAGES) as [DiscoveryLanguage, ...DiscoveryLanguage[]];
export type DiscoveryLanguage = keyof typeof DISCOVERY_LANGUAGES;

export function isDiscoveryLanguage(value: string): value is DiscoveryLanguage {
  return Object.hasOwn(DISCOVERY_LANGUAGES, value);
}

/** Broad, faceless-friendly topics searched by default; the admin edits the list in Settings. */
export const DEFAULT_DISCOVERY_SEEDS = [
  'history',
  'unsolved mysteries',
  'personal finance',
  'stoicism',
  'spirituality',
  'true crime',
  'space',
  'ancient civilizations',
  'psychology facts',
  'horror stories',
  'motivation',
  'geography facts',
  'science explained',
  'biographies',
  'strange facts',
] as const;

/** A run may spend at most this many of the project's 10,000 daily units (uploads need the rest). */
export const MAX_DISCOVERY_UNITS = 9000;
