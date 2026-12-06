/** A search a channel's reference videos come from: the term and the Discovery language id (en, pt, es). */
export interface ReferenceSource {
  seed: string;
  language: string;
}

/** The distinct (seed, language) pairs of the candidates attached to a channel, by seed and then language. */
export function referenceSources(rows: readonly ReferenceSource[]): ReferenceSource[] {
  const byKey = new Map<string, ReferenceSource>();
  for (const r of rows) {
    const key = `${r.language}\n${r.seed}`;
    if (!byKey.has(key)) byKey.set(key, { seed: r.seed, language: r.language });
  }
  return [...byKey.values()].toSorted((a, b) => a.seed.localeCompare(b.seed) || a.language.localeCompare(b.language));
}

/**
 * The spelling to search and store a typed term with. “Generate new video” matches a channel's seeds with exact equality, so
 * a term the channel already has in this language (ignoring case) keeps its stored spelling: searching "History" again
 * refills the pool of "history" instead of opening a second one.
 */
export function storedSeedSpelling(sources: readonly ReferenceSource[], seed: string, language: string): string {
  const typed = seed.toLowerCase();
  const exact = sources.find((s) => s.language === language && s.seed === seed);
  return (exact ?? sources.find((s) => s.language === language && s.seed.toLowerCase() === typed))?.seed ?? seed;
}
