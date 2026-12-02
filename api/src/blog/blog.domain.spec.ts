import { describe, expect, it } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { PUBLIC_REQUESTS_PER_MINUTE, PublicRateLimit } from './blog.controller.js';
import { chunk, excerpt, publicSlugSchema, RateWindow, readPrivacy, TtlCache, youtubeIdSchema, youtubeWatchUrl } from './blog.domain.js';

const ctx = (ip: string) => ({ switchToHttp: () => ({ getRequest: () => ({ ip }) }) }) as unknown as ExecutionContext;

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

  it('refuses the address the sitemap route uses, and builds video links only from the id', () => {
    expect(publicSlugSchema.safeParse('sitemap').success).toBe(false);
    expect(publicSlugSchema.safeParse('sitemap-do-canal').success).toBe(true);
    expect(youtubeWatchUrl('a b&c')).toBe('https://www.youtube.com/watch?v=a%20b%26c');
  });

  it('reuses an answer for its time, keeps nothing with a zero time and stays bounded', async () => {
    let loads = 0;
    const load = async () => ++loads;
    const cache = new TtlCache<number>(1000, 2);
    expect(await cache.get('a', load, 0)).toBe(1);
    expect(await cache.get('a', load, 999)).toBe(1);
    expect(await cache.get('a', load, 1000)).toBe(2);
    await cache.get('b', load, 1000);
    await cache.get('c', load, 1000);
    // "a" was the oldest of a full cache: it left.
    expect(await cache.get('a', load, 1001)).toBe(5);
    cache.clear();
    expect(await cache.get('c', load, 1001)).toBe(6);
    await expect(new TtlCache<number>(1000).get('x', async () => Promise.reject(new Error('no')))).rejects.toThrow('no');
    const off = new TtlCache<number>(0);
    expect([await off.get('a', load), await off.get('a', load)]).toEqual([7, 8]);
  });

  it('gives each address its own budget per window', () => {
    const w = new RateWindow(2, 1000, 2);
    expect([w.allow('ip1', 0), w.allow('ip1', 1), w.allow('ip1', 2)]).toEqual([true, true, false]);
    expect(w.allow('ip2', 2)).toBe(true);
    expect(w.allow('ip1', 1000)).toBe(true);
    // Full of live windows: the oldest leaves, the table never grows past its bound.
    expect(w.allow('ip3', 1001)).toBe(true);
    expect(w.allow('ip4', 1001)).toBe(true);
  });

  it('the public routes answer 429 past the budget of one IP', () => {
    const guard = new PublicRateLimit();
    for (let i = 0; i < PUBLIC_REQUESTS_PER_MINUTE; i++) expect(guard.canActivate(ctx('203.0.113.9'))).toBe(true);
    expect(() => guard.canActivate(ctx('203.0.113.9'))).toThrow(/Too many requests/);
    expect(guard.canActivate(ctx('203.0.113.10'))).toBe(true);
  });
});
