import { z } from 'zod';

/** Public channel pages (ADR 0019): the rules without I/O. */

/** The address of a channel page: lowercase letters, digits and hyphens. */
export const publicSlugSchema = z.string().trim().min(3).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'use lowercase letters, digits and hyphens');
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
