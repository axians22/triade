import { describe, expect, it } from 'vitest';
import { chunk, excerpt, publicSlugSchema, readPrivacy, youtubeIdSchema } from './blog.domain.js';

describe('blog rules', () => {
  it('accepts only clean slugs and YouTube ids', () => {
    expect(publicSlugSchema.safeParse('energia-instantanea').success).toBe(true);
    for (const bad of ['Ab', 'a', 'has space', '-x-', 'a--b', '../etc', 'x'.repeat(61)]) expect(publicSlugSchema.safeParse(bad).success).toBe(false);
    expect(youtubeIdSchema.safeParse('VwSCg49tqDo').success).toBe(true);
    expect(youtubeIdSchema.safeParse('a/b?c=1').success).toBe(false);
  });

  it('reads the visibility of each id; a missing one was removed', () => {
    const body = { items: [{ id: 'a', status: { privacyStatus: 'public' } }, { id: 'b', status: { privacyStatus: 'private' } }, { id: 'c', status: { privacyStatus: 'weird' } }, { id: 'd' }] };
    expect([...readPrivacy(['a', 'b', 'c', 'd', 'gone'], body)!]).toEqual([['a', 'public'], ['b', 'private'], ['c', 'private'], ['d', 'private'], ['gone', 'removed']]);
    expect(readPrivacy(['a'], { items: 'no' })).toBeNull();
    expect([...readPrivacy(['a'], {})!]).toEqual([['a', 'removed']]);
  });

  it('cuts an excerpt at a word and batches ids', () => {
    expect(excerpt('Short  text.\nSecond line.')).toBe('Short text. Second line.');
    const cut = excerpt(`${'palavra '.repeat(40)}fim`, 60);
    expect(cut.length).toBeLessThanOrEqual(61);
    expect(cut.endsWith('palavra…')).toBe(true);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});
