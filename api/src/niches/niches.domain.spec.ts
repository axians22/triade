import { describe, expect, it } from 'vitest';
import { validNorth } from '../../test/fixtures/north.js';
import { NORTH_MAX_TEXT, nextNorthVersion, northSchema, northTextLength, parseVariations, slugify, slugSchema } from './niches.domain.js';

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
