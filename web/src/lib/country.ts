/** The country a language without a region stands for here, the same flags Discovery shows. */
const DEFAULT_REGION: Record<string, string> = { en: 'US', pt: 'BR', es: 'MX' };

/**
 * The country of a language tag: its own region when it has one (pt-BR, en-GB), else the usual one for the
 * language (pt is Brazil, en the United States, es Mexico). Null for a language with neither.
 */
export function countryOf(language: string): string | null {
  const parts = language.trim().split('-');
  const region = parts.slice(1).find((p) => /^[A-Za-z]{2}$/.test(p));
  if (region) return region.toUpperCase();
  return DEFAULT_REGION[(parts[0] ?? '').toLowerCase()] ?? null;
}

/** The flag emoji of a two-letter country code. */
export function flagOf(country: string): string {
  return String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

const names = new Intl.DisplayNames(['en'], { type: 'region' });

/** The English name of a two-letter country code; the code itself when it is not a known one. */
export function countryName(country: string): string {
  try {
    return names.of(country) ?? country;
  } catch {
    return country;
  }
}

/** The countries of a list of languages, without duplicates. */
export function countriesOf(languages: readonly string[]): string[] {
  return [...new Set(languages.map(countryOf).filter((c): c is string => c !== null))];
}
