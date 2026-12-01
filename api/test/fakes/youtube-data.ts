import { http, HttpResponse } from 'msw';

const API = 'https://www.googleapis.com/youtube/v3';

export interface FakeVideo {
  title: string;
  /** Sent as snippet.defaultAudioLanguage when set. */
  language?: string;
  channelId: string;
  views: number;
  durationSeconds?: number;
}

export interface FakeYoutubeData {
  /** The API key the fake accepts. */
  key: string;
  /** search.list results by "q|relevanceLanguage". */
  searches: Map<string, string[]>;
  videos: Map<string, FakeVideo>;
  channels: Map<string, { title: string; subscribers: number; uploads: string[] }>;
  /** Calls made, by endpoint, with their query. */
  calls: { endpoint: string; query: URLSearchParams }[];
  /** search.list answers 403 quotaExceeded from this call on (1-based); Infinity never. */
  quotaAfterSearches: number;
}

export function fakeYoutubeData(key = 'AIza-test-youtube-key'): FakeYoutubeData {
  return { key, searches: new Map(), videos: new Map(), channels: new Map(), calls: [], quotaAfterSearches: Number.POSITIVE_INFINITY };
}

/** Adds a channel whose uploads (newest first) have these views; ids are `<channel>-u<i>` unless given. */
export function addChannel(state: FakeYoutubeData, id: string, uploads: (number | { id: string; views: number; title?: string; language?: string })[], title = `Channel ${id}`): void {
  const ids = uploads.map((u, i) => {
    const v = typeof u === 'number' ? { id: `${id}-u${i}`, views: u } : u;
    state.videos.set(v.id, { title: (typeof u === 'object' && u.title) || `Upload ${v.id}`, ...(typeof u === 'object' && u.language ? { language: u.language } : {}), channelId: id, views: v.views, durationSeconds: 900 });
    return v.id;
  });
  state.channels.set(id, { title, subscribers: 12_000, uploads: ids });
}

const err = (status: number, reason: string) => HttpResponse.json({ error: { code: status, message: reason, errors: [{ reason, domain: 'youtube.quota' }] } }, { status });

/** msw handlers for the read-only YouTube Data API v3 calls Discovery makes. */
export function youtubeDataHandlers(state: FakeYoutubeData) {
  const guard = (endpoint: string, request: Request) => {
    const query = new URL(request.url).searchParams;
    state.calls.push({ endpoint, query });
    return query.get('key') === state.key ? null : err(400, 'keyInvalid');
  };
  const videoItem = (id: string, v: FakeVideo, parts: string) => ({
    kind: 'youtube#video',
    id,
    statistics: { viewCount: String(v.views) },
    ...(parts.includes('snippet')
      ? {
          snippet: { title: v.title, ...(v.language ? { defaultAudioLanguage: v.language } : {}), channelId: v.channelId, channelTitle: state.channels.get(v.channelId)?.title ?? v.channelId, publishedAt: '2026-11-20T10:00:00Z', thumbnails: { medium: { url: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` } } },
          contentDetails: { duration: `PT${Math.floor((v.durationSeconds ?? 900) / 60)}M${(v.durationSeconds ?? 900) % 60}S` },
        }
      : {}),
  });
  return [
    http.get(`${API}/search`, ({ request }) => {
      const bad = guard('search', request);
      if (bad) return bad;
      const q = new URL(request.url).searchParams;
      if (state.calls.filter((c) => c.endpoint === 'search').length >= state.quotaAfterSearches) return err(403, 'quotaExceeded');
      const ids = state.searches.get(`${q.get('q')}|${q.get('relevanceLanguage')}`) ?? [];
      return HttpResponse.json({ kind: 'youtube#searchListResponse', items: ids.map((videoId) => ({ id: { kind: 'youtube#video', videoId } })) });
    }),
    http.get(`${API}/videos`, ({ request }) => {
      const bad = guard('videos', request);
      if (bad) return bad;
      const q = new URL(request.url).searchParams;
      const ids = (q.get('id') ?? '').split(',').filter(Boolean);
      if (ids.length > 50) return err(400, 'tooManyIds');
      const parts = q.get('part') ?? '';
      return HttpResponse.json({ items: ids.flatMap((id) => (state.videos.has(id) ? [videoItem(id, state.videos.get(id)!, parts)] : [])) });
    }),
    http.get(`${API}/channels`, ({ request }) => {
      const bad = guard('channels', request);
      if (bad) return bad;
      const ids = (new URL(request.url).searchParams.get('id') ?? '').split(',').filter(Boolean);
      return HttpResponse.json({
        items: ids.flatMap((id) => {
          const c = state.channels.get(id);
          return c ? [{ id, snippet: { title: c.title }, statistics: { subscriberCount: String(c.subscribers) }, contentDetails: { relatedPlaylists: { uploads: `UU-${id}` } } }] : [];
        }),
      });
    }),
    http.get(`${API}/playlistItems`, ({ request }) => {
      const bad = guard('playlistItems', request);
      if (bad) return bad;
      const q = new URL(request.url).searchParams;
      const c = state.channels.get((q.get('playlistId') ?? '').replace(/^UU-/, ''));
      if (!c) return err(404, 'playlistNotFound');
      const max = Number(q.get('maxResults') ?? 5);
      return HttpResponse.json({ items: c.uploads.slice(0, max).map((videoId) => ({ contentDetails: { videoId } })) });
    }),
  ];
}

/** Quota units the recorded calls cost (search 100, the rest 1). */
export function unitsOf(state: FakeYoutubeData): number {
  return state.calls.reduce((sum, c) => sum + (c.endpoint === 'search' ? 100 : 1), 0);
}
