import { z } from 'zod';
import { type DiscoveryLanguage, isDiscoveryLanguage } from './discovery-languages.js';

/**
 * Pure rules of niche Discovery (ADR 0015): quota accounting, seed x language planning, channel median, outlier ratio
 * and the candidate score. No I/O here.
 */

/** YouTube Data API v3 quota cost of each call we make (videos.list and channels.list take up to 50 ids). */
export const UNIT_COST = { search: 100, videos: 1, channels: 1, playlistItems: 1 } as const;
export type YoutubeCall = keyof typeof UNIT_COST;

/** A pair is started only with this much left: the search, the batch of its videos and one channels.list. */
export const MIN_PAIR_UNITS = UNIT_COST.search + UNIT_COST.videos + UNIT_COST.channels;

/** Uploads read per channel to compute its median, and the fewest usable ones (after excluding the video). */
export const RECENT_UPLOADS = 20;
export const MIN_RECENT_FOR_MEDIAN = 5;
/** A found video with fewer views is not worth measuring its channel (2 units). */
export const MIN_VIEWS_TO_MEASURE = 1000;
/** Sample outlier videos kept per candidate. */
export const SAMPLES_PER_CANDIDATE = 10;
/** Channel medians are reused across runs for this long. */
export const CHANNEL_CACHE_DAYS = 7;
/** The ratio counted in the score is capped here, so one freak video does not dominate. */
export const RATIO_CAP = 20;

/** Thrown when a call would spend more than the run's budget: the run stops before exceeding it. */
export class BudgetExhausted extends Error {
  constructor() {
    super('Discovery quota budget reached');
    this.name = 'BudgetExhausted';
  }
}

/** Counts the units a run spends and refuses a call that would exceed the budget. */
export class QuotaBudget {
  private spent = 0;

  constructor(readonly limit: number) {}

  get used(): number {
    return this.spent;
  }

  get remaining(): number {
    return Math.max(0, this.limit - this.spent);
  }

  canSpend(units: number): boolean {
    return this.spent + units <= this.limit;
  }

  /** Charges one call; throws BudgetExhausted (and charges nothing) when it does not fit. */
  charge(call: YoutubeCall): void {
    const units = UNIT_COST[call];
    if (!this.canSpend(units)) throw new BudgetExhausted();
    this.spent += units;
  }
}

/**
 * One search term typed by an admin: the same rules as a seed of Settings › Discovery (src/settings/settings.schema.ts),
 * a plain topic of 2 to 60 characters without < > { }.
 */
export const discoverySeedSchema = z.string().trim().min(2).max(60).regex(/^[^<>{}]+$/, 'must be a plain topic');

export interface DiscoveryPair {
  seed: string;
  language: DiscoveryLanguage;
}

export const pairKey = (p: DiscoveryPair): string => `${p.seed.toLowerCase()}|${p.language}`;

/**
 * The order a run searches in: every seed x language, seed by seed (each seed in every language), with the pairs
 * searched least recently first (never searched before all). A budget that covers only part of the list therefore
 * moves on to the rest in the next run.
 */
export function planPairs(seeds: readonly string[], languages: readonly string[], lastScanned: ReadonlyMap<string, Date>): DiscoveryPair[] {
  const langs = [...new Set(languages)].filter(isDiscoveryLanguage);
  const seen = new Set<string>();
  const pairs: DiscoveryPair[] = [];
  for (const raw of seeds) {
    const seed = raw.trim();
    if (!seed || seen.has(seed.toLowerCase())) continue;
    seen.add(seed.toLowerCase());
    for (const language of langs) pairs.push({ seed, language });
  }
  const at = (p: DiscoveryPair) => lastScanned.get(pairKey(p))?.getTime() ?? Number.NEGATIVE_INFINITY;
  // toSorted is stable: equal times keep the seed order.
  return pairs.toSorted((a, b) => at(a) - at(b));
}

/** When each pair was last searched, from recent runs (newest first is not required). */
export function lastScannedMap(runs: readonly { startedAt: Date; scanned: readonly string[] }[]): Map<string, Date> {
  const out = new Map<string, Date>();
  for (const run of runs) {
    for (const key of run.scanned) {
      const prev = out.get(key);
      if (!prev || prev < run.startedAt) out.set(key, run.startedAt);
    }
  }
  return out;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export interface RecentUpload {
  id: string;
  views: number;
}

/**
 * The channel's median views over its last uploads, leaving out the video being judged. Null with fewer than
 * MIN_RECENT_FOR_MEDIAN usable uploads (the channel is too new to judge).
 */
export function channelMedian(recent: readonly RecentUpload[], excludeVideoId: string): number | null {
  const views = recent.filter((u) => u.id !== excludeVideoId).map((u) => u.views);
  return views.length >= MIN_RECENT_FOR_MEDIAN ? median(views) : null;
}

/** views / channel median. Null when the median is unknown or zero (nothing to compare with). */
export function outlierRatio(views: number, channelMedianViews: number | null): number | null {
  if (channelMedianViews === null || channelMedianViews <= 0) return null;
  return views / channelMedianViews;
}

export interface OutlierVideo {
  videoId: string;
  title: string;
  url: string;
  views: number;
  ratio: number;
  channelId: string;
  channelTitle: string;
  channelUrl: string;
  publishedAt: string;
  durationSeconds: number;
  thumbnail: string | null;
}

export interface CandidateScore {
  outlierCount: number;
  outlierChannels: number;
  medianRatio: number;
  medianOutlierViews: number;
  score: number;
}

/**
 * The candidate's score (ADR 0015):
 *   score = outlierChannels x log10(1 + median outlier views) x min(median ratio, 20) / 3
 * Many different channels with outliers (not one lucky channel) weigh most; views count on a log scale so a viral
 * hit does not dominate; the ratio is capped at 20x and divided by the 3x cut, so a candidate at the cut scores 1 per
 * channel and decade of views.
 */
export function scoreOutliers(outliers: readonly OutlierVideo[]): CandidateScore {
  if (outliers.length === 0) return { outlierCount: 0, outlierChannels: 0, medianRatio: 0, medianOutlierViews: 0, score: 0 };
  const outlierChannels = new Set(outliers.map((o) => o.channelId)).size;
  const medianRatio = median(outliers.map((o) => o.ratio))!;
  const medianOutlierViews = median(outliers.map((o) => o.views))!;
  const score = (outlierChannels * Math.log10(1 + medianOutlierViews) * Math.min(medianRatio, RATIO_CAP)) / 3;
  return { outlierCount: outliers.length, outlierChannels, medianRatio: round(medianRatio, 2), medianOutlierViews, score: round(score, 3) };
}

/** The candidate's best outliers: highest ratio first, at most SAMPLES_PER_CANDIDATE. */
export function topSamples(outliers: readonly OutlierVideo[], n = SAMPLES_PER_CANDIDATE): OutlierVideo[] {
  return outliers.toSorted((a, b) => b.ratio - a.ratio || b.views - a.views).slice(0, n);
}

/** ISO 8601 duration of the YouTube API (PT1H2M3S, P1DT2H) in seconds; 0 when unreadable. */
export function parseIsoDuration(value: string | null | undefined): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value ?? '');
  if (!m) return 0;
  const [, d, h, min, s] = m;
  return Math.round(Number(d ?? 0) * 86_400 + Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(s ?? 0));
}

/** publishedAfter for the search: `days` before `now`, as RFC 3339 without milliseconds. */
export function publishedAfter(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function round(n: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
