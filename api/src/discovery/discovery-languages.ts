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

const STOPWORDS: Readonly<Record<DiscoveryLanguage, ReadonlySet<string>>> = {
  en: new Set(
    'the and of to is are was were you your why how what this that these those with for never ever every most from will can about they them their it its who when which would should could just only all not have has secret secrets real truth things thing people world why'.split(' '),
  ),
  pt: new Set('não você vocês do da dos das no na nos nas uma um são é mais isso esse essa seu sua ele ela eles elas quando onde muito coisa coisas pra também então sempre pessoas porquê ninguém história ao aos às pelo pela'.split(' ')),
  es: new Set('el los las del una un es está qué cómo más muy también este eso ese cuando donde siempre hoy ya y lo le su sus tu tus pero hay ellos ella nadie personas historia al cosas'.split(' ')),
};

/** Letters only one of the three languages uses. */
const MARKS: Readonly<Record<DiscoveryLanguage, RegExp>> = { en: /(?!)/, pt: /[ãõçâêô]/u, es: /[ñ¿¡]/u };

/** "pt-BR", "pt" → "pt"; null when missing. */
export function baseLanguage(code: string | null | undefined): string | null {
  const base = code?.trim().toLowerCase().split(/[-_]/)[0];
  return base ? base : null;
}

/**
 * Guesses the language of a title from common words and letters only one language uses. Null when it cannot tell
 * (too few clues, or a tie), e.g. a title made only of names and emojis.
 */
export function guessTitleLanguage(title: string): DiscoveryLanguage | null {
  const lower = title.toLowerCase();
  const words = lower.match(/\p{L}+/gu) ?? [];
  const score = (lang: DiscoveryLanguage) => new Set(words.filter((w) => STOPWORDS[lang].has(w))).size + (MARKS[lang].test(lower) ? 2 : 0);
  const ranked = DISCOVERY_LANGUAGE_IDS.map((l) => [l, score(l)] as const).toSorted((a, b) => b[1] - a[1]);
  const [first, second] = ranked;
  return first && first[1] > 0 && (!second || first[1] > second[1]) ? first[0] : null;
}

/**
 * Whether a video is in the language of the search (ADR 0015): YouTube's relevanceLanguage is only a preference,
 * and the video must go to the channel of its own language. The language the video declares wins; otherwise the
 * title decides; unknown is left out.
 */
export function videoInLanguage(video: { language: string | null; title: string }, target: DiscoveryLanguage): boolean {
  const declared = baseLanguage(video.language);
  if (declared && isDiscoveryLanguage(declared)) return declared === target;
  if (declared && !isDiscoveryLanguage(declared)) return false;
  return guessTitleLanguage(video.title) === target;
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
