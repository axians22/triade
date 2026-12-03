import { describe, expect, it } from 'vitest';
import {
  BudgetExhausted,
  channelMedian,
  discoverySeedSchema,
  lastScannedMap,
  median,
  MIN_PAIR_UNITS,
  type OutlierVideo,
  outlierRatio,
  pairKey,
  parseIsoDuration,
  planPairs,
  publishedAfter,
  QuotaBudget,
  scoreOutliers,
  topSamples,
} from './discovery.domain.js';

const outlier = (patch: Partial<OutlierVideo>): OutlierVideo => ({
  videoId: 'v',
  title: 't',
  url: 'https://www.youtube.com/watch?v=v',
  views: 100_000,
  ratio: 5,
  channelId: 'c1',
  channelTitle: 'C',
  channelUrl: 'https://www.youtube.com/channel/c1',
  publishedAt: '2026-11-01T00:00:00Z',
  durationSeconds: 600,
  thumbnail: null,
  ...patch,
});

describe('median, channelMedian and outlierRatio', () => {
  it('takes the middle value, or the mean of the two middle ones', () => {
    expect(median([])).toBeNull();
    expect(median([7])).toBe(7);
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('leaves the judged video out and needs at least 5 other uploads', () => {
    const recent = [10, 20, 30, 40, 50, 9000].map((views, i) => ({ id: `u${i}`, views }));
    expect(channelMedian(recent, 'u5')).toBe(30);
    expect(channelMedian(recent, 'other')).toBe(35);
    expect(channelMedian(recent.slice(0, 5), 'u0')).toBeNull();
    expect(channelMedian(recent.slice(0, 5), 'x')).toBe(30);
  });

  it('is views over the median, null without a usable median', () => {
    expect(outlierRatio(9000, 30)).toBe(300);
    expect(outlierRatio(9000, null)).toBeNull();
    expect(outlierRatio(9000, 0)).toBeNull();
  });
});

describe('scoreOutliers and topSamples', () => {
  it('scores channels x log10(1 + median views) x min(median ratio, 20) / 3', () => {
    const list = [outlier({ channelId: 'a', views: 999, ratio: 3 }), outlier({ channelId: 'b', views: 999, ratio: 3 }), outlier({ channelId: 'b', views: 999, ratio: 3 })];
    // 2 channels x log10(1000) = 3 x 3/3 = 6
    expect(scoreOutliers(list)).toEqual({ outlierCount: 3, outlierChannels: 2, medianRatio: 3, medianOutlierViews: 999, score: 6 });
  });

  it('caps the ratio at 20 and scores nothing without outliers', () => {
    const big = scoreOutliers([outlier({ ratio: 500, views: 9 })]);
    expect(big.medianRatio).toBe(500);
    expect(big.score).toBeCloseTo((1 * 1 * 20) / 3, 3);
    expect(scoreOutliers([])).toEqual({ outlierCount: 0, outlierChannels: 0, medianRatio: 0, medianOutlierViews: 0, score: 0 });
  });

  it('keeps the 10 highest ratios', () => {
    const list = Array.from({ length: 14 }, (_, i) => outlier({ videoId: `v${i}`, ratio: i }));
    const top = topSamples(list);
    expect(top).toHaveLength(10);
    expect(top[0]!.videoId).toBe('v13');
    expect(top.at(-1)!.videoId).toBe('v4');
  });
});

describe('QuotaBudget', () => {
  it('charges search 100 and the list calls 1, and refuses a call that would exceed the budget', () => {
    const b = new QuotaBudget(103);
    b.charge('search');
    b.charge('videos');
    b.charge('channels');
    expect(b.used).toBe(102);
    expect(b.remaining).toBe(1);
    b.charge('playlistItems');
    expect(() => b.charge('videos')).toThrow(BudgetExhausted);
    expect(b.used).toBe(103);
    expect(() => new QuotaBudget(150).charge('search')).not.toThrow();
  });

  it('needs room for a search, its videos and one channels.list to start a pair', () => {
    expect(MIN_PAIR_UNITS).toBe(102);
  });
});

describe('planPairs', () => {
  it('lists every seed in every language, seed by seed, skipping repeats and unknown languages', () => {
    const pairs = planPairs(['history', 'space', 'History', ' '], ['en', 'pt', 'de'], new Map());
    expect(pairs.map(pairKey)).toEqual(['history|en', 'history|pt', 'space|en', 'space|pt']);
  });

  it('puts the pairs searched least recently first, never-searched ones before all', () => {
    const scanned = lastScannedMap([
      { startedAt: new Date('2026-11-01'), scanned: ['history|en', 'history|pt'] },
      { startedAt: new Date('2026-11-20'), scanned: ['history|en'] },
    ]);
    expect(scanned.get('history|en')).toEqual(new Date('2026-11-20'));
    const pairs = planPairs(['history', 'space'], ['en', 'pt'], scanned);
    expect(pairs.map(pairKey)).toEqual(['space|en', 'space|pt', 'history|pt', 'history|en']);
  });
});

describe('parseIsoDuration and publishedAfter', () => {
  it('reads YouTube durations', () => {
    expect(parseIsoDuration('PT1H2M3S')).toBe(3723);
    expect(parseIsoDuration('PT59S')).toBe(59);
    expect(parseIsoDuration('P1DT1M')).toBe(86_460);
    expect(parseIsoDuration('P0D')).toBe(0);
    expect(parseIsoDuration('garbage')).toBe(0);
    expect(parseIsoDuration(undefined)).toBe(0);
  });

  it('formats the window start as RFC 3339 without milliseconds', () => {
    expect(publishedAfter(new Date('2026-11-30T12:34:56.789Z'), 30)).toBe('2026-10-31T12:34:56Z');
  });
});

describe('discoverySeedSchema', () => {
  it('accepts a plain topic of 2 to 60 characters and trims it', () => {
    expect(discoverySeedSchema.parse('  ancient rome  ')).toBe('ancient rome');
    expect(discoverySeedSchema.safeParse('a'.repeat(60)).success).toBe(true);
    expect(discoverySeedSchema.safeParse('a'.repeat(61)).success).toBe(false);
    expect(discoverySeedSchema.safeParse(' a ').success).toBe(false);
    for (const bad of ['a<b', 'a>b', 'a{b', 'a}b']) expect(discoverySeedSchema.safeParse(bad).success).toBe(false);
  });
});
