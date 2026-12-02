import { z } from 'zod';

/** Public channel pages (ADR 0019): the rules without I/O. */

const RESERVED_SLUGS: ReadonlySet<string> = new Set(['sitemap']);

/** The address of a channel page: lowercase letters, digits and hyphens. */
export const publicSlugSchema = z
  .string()
  .trim()
  .min(3)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'use lowercase letters, digits and hyphens')
  // GET /api/public/blog/sitemap answers before /:slug: a channel with this address would never open.
  .refine((s) => !RESERVED_SLUGS.has(s), 'this address is reserved');
/** A YouTube video id as it appears in a URL. */
export const youtubeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{6,20}$/);

export const PRIVACY = ['public', 'unlisted', 'private', 'removed'] as const;
export type YoutubePrivacy = (typeof PRIVACY)[number];

/** videos.list takes up to 50 ids per call (1 quota unit). */
export const IDS_PER_CALL = 50;

const listSchema = z.object({ items: z.array(z.object({ id: z.string(), status: z.object({ privacyStatus: z.string() }).optional() })).default([]) });

/** The visibility of each asked id from a videos.list answer; an id YouTube does not return was removed. */
export function readPrivacy(ids: readonly string[], body: unknown): Map<string, YoutubePrivacy> | null {
  const parsed = listSchema.safeParse(body);
  if (!parsed.success) return null;
  const found = new Map(parsed.data.items.map((i) => [i.id, i.status?.privacyStatus]));
  return new Map(
    ids.map((id): [string, YoutubePrivacy] => {
      const p = found.get(id);
      return [id, p === 'public' || p === 'unlisted' || p === 'private' ? p : found.has(id) ? 'private' : 'removed'];
    }),
  );
}

/** The first sentences of a text, cut at a word, for cards and meta descriptions. */
export function excerpt(text: string, max = 180): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 40)).replace(/[\s.,;:!?-]+$/, '')}…`;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** The link to a YouTube video, always built from its id (never from stored text). */
export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

/**
 * Answers kept for a short time, so a burst of public requests reads the database once. Bounded: when full, the
 * oldest entry leaves. A zero TTL keeps nothing.
 */
export class TtlCache<T> {
  private readonly entries = new Map<string, { at: number; value: T }>();

  constructor(
    private readonly ttlMs: number,
    private readonly max = 500,
  ) {}

  async get(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && now - hit.at < this.ttlMs) return hit.value;
    const value = await load();
    if (this.ttlMs > 0) {
      this.entries.delete(key);
      if (this.entries.size >= this.max) this.entries.delete(this.entries.keys().next().value!);
      this.entries.set(key, { at: now, value });
    }
    return value;
  }

  clear(): void {
    this.entries.clear();
  }
}

/** A fixed window per key (an IP): `limit` hits each `windowMs`. Bounded like the cache. */
export class RateWindow {
  private readonly hits = new Map<string, { start: number; count: number }>();

  constructor(
    readonly limit: number,
    private readonly windowMs: number,
    private readonly max = 10_000,
  ) {}

  /** Counts one hit; false when the key is over its limit in the current window. */
  allow(key: string, now = Date.now()): boolean {
    const w = this.hits.get(key);
    if (!w || now - w.start >= this.windowMs) {
      if (!w && this.hits.size >= this.max) {
        for (const [k, v] of this.hits) if (now - v.start >= this.windowMs) this.hits.delete(k);
        if (this.hits.size >= this.max) this.hits.delete(this.hits.keys().next().value!);
      }
      this.hits.set(key, { start: now, count: 1 });
      return true;
    }
    w.count += 1;
    return w.count <= this.limit;
  }
}
