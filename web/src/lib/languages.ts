import { localeLabel } from './edge-voices.ts';

/** Common YouTube audience languages (the API accepts any BCP-47 tag). */
export const LANGUAGES = ['en', 'es', 'pt-BR', 'pt-PT', 'fr', 'de', 'it', 'hi', 'ja', 'ko', 'id', 'ar', 'ru', 'tr', 'pl', 'nl'];

/** The same tags api/src/channels/channels.domain.ts accepts. */
export const LANGUAGE_TAG = /^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$/;
export const LANGUAGE_ERROR = 'A language tag such as en, es or pt-BR.';
export const LANGUAGE_MISSING = 'Choose a language.';

/** The choices of a language select, readable; a stored tag outside the list stays among them. */
export function languageOptions(current: string): { tag: string; label: string }[] {
  const tags = current && !LANGUAGES.includes(current) ? [current, ...LANGUAGES] : LANGUAGES;
  return tags.map((tag) => ({ tag, label: localeLabel(tag) }));
}
