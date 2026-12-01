import { parseIsoDuration, type QuotaBudget, type RecentUpload, type YoutubeCall } from './discovery.domain.js';

export const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3';
const TIMEOUT_MS = 20_000;

/** The project's daily quota is spent (403 quotaExceeded / dailyLimitExceeded): stop and keep what was found. */
export class YoutubeQuotaError extends Error {
  constructor() {
    super('YouTube Data API quota exceeded');
    this.name = 'YoutubeQuotaError';
  }
}

/** The key is rejected or the API is not enabled for it: nothing works until the admin fixes it. */
export class YoutubeKeyError extends Error {
  constructor() {
    super('YouTube Data API key rejected');
    this.name = 'YoutubeKeyError';
  }
}

/** Any other failure (network, 5xx, unexpected answer). */
export class YoutubeUnavailableError extends Error {
  constructor(detail: string) {
    super(`YouTube Data API unavailable (${detail})`);
    this.name = 'YoutubeUnavailableError';
  }
}

export interface FoundVideo {
  id: string;
  title: string;
  channelId: string;
  channelTitle: string;
  views: number;
  publishedAt: string;
  durationSeconds: number;
  thumbnail: string | null;
  /** The language the video declares (defaultAudioLanguage, else defaultLanguage), e.g. "pt-BR"; null when none. */
  language: string | null;
}

export interface ChannelInfo {
  id: string;
  title: string;
  uploadsPlaylistId: string | null;
  subscribers: number | null;
}

const QUOTA = /quotaExceeded|dailyLimitExceeded|rateLimitExceeded|userRateLimitExceeded/;

type Json = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});
const items = (body: Json): Json[] => (Array.isArray(body.items) ? (body.items as unknown[]).map(obj) : []);

/**
 * The read-only YouTube Data API v3 calls Discovery makes, with an API key (never logged). Every call is charged to
 * the run's QuotaBudget before it is sent, so a run never spends more than its budget.
 */
export class YoutubeDataClient {
  constructor(
    private readonly key: string,
    private readonly budget: QuotaBudget,
    private readonly fetchFn: typeof fetch,
  ) {}

  /** search.list: the most viewed videos about `q` published after `after`. 100 units. */
  async searchVideos(q: string, opts: { relevanceLanguage: string; regionCode: string; publishedAfter: string; maxResults?: number }): Promise<string[]> {
    const body = await this.get('search', 'search', {
      part: 'id',
      type: 'video',
      order: 'viewCount',
      q,
      relevanceLanguage: opts.relevanceLanguage,
      regionCode: opts.regionCode,
      publishedAfter: opts.publishedAfter,
      maxResults: String(opts.maxResults ?? 50),
    });
    return items(body)
      .map((i) => str(obj(i.id).videoId))
      .filter(Boolean);
  }

  /** videos.list with snippet, statistics and contentDetails, 50 ids per call (1 unit each). */
  async videos(ids: readonly string[]): Promise<FoundVideo[]> {
    const out: FoundVideo[] = [];
    for (const chunk of chunks(ids, 50)) {
      const body = await this.get('videos', 'videos', { part: 'snippet,statistics,contentDetails', id: chunk.join(','), maxResults: '50' });
      for (const it of items(body)) {
        const snippet = obj(it.snippet);
        const thumbs = obj(snippet.thumbnails);
        const thumb = obj(thumbs.medium ?? thumbs.high ?? thumbs.default);
        out.push({
          id: str(it.id),
          title: str(snippet.title),
          channelId: str(snippet.channelId),
          channelTitle: str(snippet.channelTitle),
          views: num(obj(it.statistics).viewCount),
          publishedAt: str(snippet.publishedAt),
          durationSeconds: parseIsoDuration(str(obj(it.contentDetails).duration)),
          thumbnail: str(thumb.url) || null,
          language: str(snippet.defaultAudioLanguage) || str(snippet.defaultLanguage) || null,
        });
      }
    }
    return out.filter((v) => v.id && v.channelId);
  }

  /** Views only (videos.list part=statistics), 50 ids per call (1 unit each). */
  async viewCounts(ids: readonly string[]): Promise<RecentUpload[]> {
    const out: RecentUpload[] = [];
    for (const chunk of chunks(ids, 50)) {
      const body = await this.get('videos', 'videos', { part: 'statistics', id: chunk.join(','), maxResults: '50' });
      for (const it of items(body)) out.push({ id: str(it.id), views: num(obj(it.statistics).viewCount) });
    }
    // Keep the upload order (newest first), which videos.list does not promise.
    const byId = new Map(out.map((u) => [u.id, u]));
    return ids.map((id) => byId.get(id)).filter((u): u is RecentUpload => u !== undefined);
  }

  /** channels.list with the uploads playlist, statistics and snippet, 50 ids per call (1 unit each). */
  async channels(ids: readonly string[]): Promise<ChannelInfo[]> {
    const out: ChannelInfo[] = [];
    for (const chunk of chunks(ids, 50)) {
      const body = await this.get('channels', 'channels', { part: 'contentDetails,statistics,snippet', id: chunk.join(','), maxResults: '50' });
      for (const it of items(body)) {
        const stats = obj(it.statistics);
        out.push({
          id: str(it.id),
          title: str(obj(it.snippet).title),
          uploadsPlaylistId: str(obj(obj(it.contentDetails).relatedPlaylists).uploads) || null,
          subscribers: stats.hiddenSubscriberCount === true || stats.subscriberCount === undefined ? null : num(stats.subscriberCount),
        });
      }
    }
    return out;
  }

  /** playlistItems.list: the latest video ids of a playlist (1 unit). An unknown playlist gives none. */
  async playlistVideoIds(playlistId: string, max: number): Promise<string[]> {
    const body = await this.get('playlistItems', 'playlistItems', { part: 'contentDetails', playlistId, maxResults: String(max) }, { notFoundIsEmpty: true });
    return items(body)
      .map((i) => str(obj(i.contentDetails).videoId))
      .filter(Boolean);
  }

  private async get(call: YoutubeCall, path: string, params: Record<string, string>, opts: { notFoundIsEmpty?: boolean } = {}): Promise<Json> {
    this.budget.charge(call);
    const url = new URL(`${YOUTUBE_API}/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('key', this.key);
    let res: Response;
    try {
      res = await this.fetchFn(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw new YoutubeUnavailableError(err instanceof Error ? err.name : 'network');
    }
    if (res.ok) {
      try {
        return obj(await res.json());
      } catch {
        throw new YoutubeUnavailableError('not JSON');
      }
    }
    const text = await res.text().catch(() => '');
    if (res.status === 404 && opts.notFoundIsEmpty) return {};
    if ((res.status === 403 || res.status === 429) && QUOTA.test(text)) throw new YoutubeQuotaError();
    if (res.status === 400 && /keyInvalid|API key not valid|badRequest.*key/i.test(text)) throw new YoutubeKeyError();
    if (res.status === 401 || res.status === 403) throw new YoutubeKeyError();
    throw new YoutubeUnavailableError(`HTTP ${res.status}`);
  }
}

function chunks<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
