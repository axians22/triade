import { describe, expect, it } from 'vitest';
import { referenceSources, storedSeedSpelling } from './references.domain.js';

describe('reference sources of a channel', () => {
  it('lists each term and language once, by term and then language', () => {
    const rows = [{ seed: 'space', language: 'pt' }, { seed: 'history', language: 'pt' }, { seed: 'space', language: 'pt' }, { seed: 'history', language: 'en' }, { seed: 'History', language: 'en' }];
    const sources = referenceSources(rows);
    expect(sources.filter((s) => s.seed === 'space')).toEqual([{ seed: 'space', language: 'pt' }]);
    expect(sources.filter((s) => s.seed === 'history')).toEqual([{ seed: 'history', language: 'en' }, { seed: 'history', language: 'pt' }]);
    expect(sources.at(-1)).toEqual({ seed: 'space', language: 'pt' });
    expect(sources).toHaveLength(4);
    expect(referenceSources([])).toEqual([]);
  });

  it('keeps the stored spelling of a term the channel already has in that language', () => {
    const sources = [{ seed: 'Ancient Rome', language: 'en' }, { seed: 'stoicism', language: 'pt' }];
    expect(storedSeedSpelling(sources, 'ancient rome', 'en')).toBe('Ancient Rome');
    expect(storedSeedSpelling(sources, 'ANCIENT ROME', 'en')).toBe('Ancient Rome');
    // Another language is another pool, and a new term is kept as typed.
    expect(storedSeedSpelling(sources, 'ancient rome', 'pt')).toBe('ancient rome');
    expect(storedSeedSpelling(sources, 'Stoicism', 'en')).toBe('Stoicism');
    expect(storedSeedSpelling([], 'Space', 'en')).toBe('Space');
    // Two stored spellings: the one typed wins.
    expect(storedSeedSpelling([{ seed: 'space', language: 'en' }, { seed: 'Space', language: 'en' }], 'Space', 'en')).toBe('Space');
  });
});
