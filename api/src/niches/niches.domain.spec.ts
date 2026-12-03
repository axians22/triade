import { describe, expect, it } from 'vitest';
import { validNorth } from '../../test/fixtures/north.js';
import { NORTH_MAX_TEXT, nextNorthVersion, northSchema, northTextLength, parseVariations, referenceSources, slugify, slugSchema, storedSeedSpelling } from './niches.domain.js';

const bad = (patch: Record<string, unknown>) => northSchema.safeParse({ ...validNorth, ...patch }).success === false;

describe('northSchema', () => {
  it('accepts a full north and fills the optional parts', () => {
    expect(northSchema.parse(validNorth)).toEqual(validNorth);
    const { forbiddenTopics: _f, closingCall: _c, variations: _v, ...required } = validNorth;
    expect(northSchema.parse(required)).toMatchObject({ forbiddenTopics: [], closingCall: '', variations: { voices: [], music: [], openings: [], visuals: [] } });
  });

  it('rejects missing or empty required fields, unknown keys and bad durations', () => {
    expect(bad({ narrator: '' })).toBe(true);
    expect(bad({ narrator: '   ' })).toBe(true);
    expect(bad({ bogus: 1 })).toBe(true);
    expect(bad({ durationMinMinutes: 0 })).toBe(true);
    expect(bad({ durationMaxMinutes: 181 })).toBe(true);
    expect(bad({ durationMinMinutes: 30, durationMaxMinutes: 20 })).toBe(true);
    expect(bad({ forbiddenTopics: [''] })).toBe(true);
    expect(bad({ variations: { voices: [], extra: [] } })).toBe(true);
  });

  it('caps the total text at 10,000 characters even when each field is within its own limit', () => {
    const long = 'x'.repeat(2000);
    const res = northSchema.safeParse({ ...validNorth, narrator: long, centralTheme: long, structure: 'y'.repeat(4000), audience: long, toneAndVocabulary: long });
    expect(res.success).toBe(false);
    expect(res.error?.issues.some((i) => i.message.includes(String(NORTH_MAX_TEXT)))).toBe(true);
  });

  it('counts every string, list item and variation', () => {
    const n = northSchema.parse(validNorth);
    const expected = [n.narrator, n.centralTheme, n.promise, n.structure, n.toneAndVocabulary, n.audience, n.closingCall, ...n.forbiddenTopics, 'af_heart', 'piano', 'nature'].join('').length;
    expect(northTextLength(n)).toBe(expected);
  });
});

describe('slugify and slugSchema', () => {
  it('builds a slug from a name', () => {
    expect(slugify('Mistérios do Mundo!')).toBe('misterios-do-mundo');
    expect(slugify('  Calm  &  Breathe  ')).toBe('calm-breathe');
    expect(slugify('***')).toBe('');
    expect(slugify('a'.repeat(59) + ' b')).toBe('a'.repeat(59));
  });

  it('accepts only lowercase words joined by single hyphens', () => {
    expect(slugSchema.safeParse('calm-breathe').success).toBe(true);
    expect(slugSchema.safeParse('Calm').success).toBe(false);
    expect(slugSchema.safeParse('calm--breathe').success).toBe(false);
    expect(slugSchema.safeParse('-calm').success).toBe(false);
    expect(slugSchema.safeParse('').success).toBe(false);
  });
});

describe('nextNorthVersion and parseVariations', () => {
  it('numbers versions from 1', () => {
    expect(nextNorthVersion(null)).toBe(1);
    expect(nextNorthVersion(3)).toBe(4);
  });

  it('reads stored variations defensively', () => {
    expect(parseVariations({ voices: ['a'], music: [], openings: [], visuals: [] }).voices).toEqual(['a']);
    expect(parseVariations('garbage')).toEqual({ voices: [], music: [], openings: [], visuals: [] });
  });
});

describe('reference sources of a niche', () => {
  it('lists each term and language once, by term and then language', () => {
    const rows = [{ seed: 'space', language: 'pt' }, { seed: 'history', language: 'pt' }, { seed: 'space', language: 'pt' }, { seed: 'history', language: 'en' }, { seed: 'History', language: 'en' }];
    const sources = referenceSources(rows);
    expect(sources.filter((s) => s.seed === 'space')).toEqual([{ seed: 'space', language: 'pt' }]);
    expect(sources.filter((s) => s.seed === 'history')).toEqual([{ seed: 'history', language: 'en' }, { seed: 'history', language: 'pt' }]);
    expect(sources.at(-1)).toEqual({ seed: 'space', language: 'pt' });
    expect(sources).toHaveLength(4);
    expect(referenceSources([])).toEqual([]);
  });

  it('keeps the stored spelling of a term the niche already has in that language', () => {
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
