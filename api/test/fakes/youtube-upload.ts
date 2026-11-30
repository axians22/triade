import { http, HttpResponse } from 'msw';
import { GOOGLE_TOKEN_URL } from './google.js';

export const UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos';
export const SESSION = `${UPLOAD_URL}?uploadType=resumable&upload_id=session-1`;

export interface FakeYoutube {
  /** Refresh tokens Google accepts; each maps to the tokens it returns. */
  refresh: Map<string, { accessToken: string; rotatedRefreshToken?: string }>;
  tokenRequests: URLSearchParams[];
  sessions: { auth: string | null; query: URLSearchParams; headers: Record<string, string>; metadata: unknown }[];
  received: number;
  total: number;
  chunks: string[];
  /** Answers for the session POST (default: open the session). */
  openReply: (() => Response) | null;
  /** Fail the next N chunk PUTs with this status. */
  failChunks: { count: number; status: number };
  /** The stored session expired: it answers 404 until a new session is opened. */
  sessionGone: boolean;
}

export function fakeYoutube(): FakeYoutube {
  return { refresh: new Map(), tokenRequests: [], sessions: [], received: 0, total: 0, chunks: [], openReply: null, failChunks: { count: 0, status: 503 }, sessionGone: false };
}

const done = () => HttpResponse.json({ kind: 'youtube#video', id: 'yt-video-1', status: { privacyStatus: 'private' } });

export const quotaExceeded = () =>
  HttpResponse.json({ error: { code: 403, message: 'The request cannot be completed because you have exceeded your quota.', errors: [{ reason: 'quotaExceeded', domain: 'youtube.quota' }] } }, { status: 403 });

/** msw handlers: Google's token endpoint (refresh grant) and YouTube's resumable upload. */
export function youtubeUploadHandlers(y: FakeYoutube) {
  return [
    http.post(GOOGLE_TOKEN_URL, async ({ request }) => {
      const form = new URLSearchParams(await request.text());
      y.tokenRequests.push(form);
      const grant = y.refresh.get(form.get('refresh_token') ?? '');
      if (form.get('grant_type') !== 'refresh_token' || !grant) {
        return HttpResponse.json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, { status: 400 });
      }
      return HttpResponse.json({ access_token: grant.accessToken, expires_in: 3599, token_type: 'Bearer', ...(grant.rotatedRefreshToken ? { refresh_token: grant.rotatedRefreshToken } : {}) });
    }),
    http.post(UPLOAD_URL, async ({ request }) => {
      const url = new URL(request.url);
      y.sessions.push({
        auth: request.headers.get('authorization'),
        query: url.searchParams,
        headers: { type: request.headers.get('x-upload-content-type') ?? '', length: request.headers.get('x-upload-content-length') ?? '' },
        metadata: await request.json(),
      });
      if (y.openReply) return y.openReply();
      y.sessionGone = false;
      y.total = Number(request.headers.get('x-upload-content-length'));
      y.received = 0;
      return new HttpResponse(null, { status: 200, headers: { location: SESSION } });
    }),
    http.put(UPLOAD_URL, async ({ request }) => {
      const range = request.headers.get('content-range') ?? '';
      y.chunks.push(range);
      const status = /^bytes \*\/(\d+)$/.exec(range);
      const partial = () => new HttpResponse(null, { status: 308, headers: y.received > 0 ? { range: `bytes=0-${y.received - 1}` } : {} });
      if (y.sessionGone) return HttpResponse.json({ error: { code: 404, message: 'Not Found' } }, { status: 404 });
      if (status) return y.received >= y.total ? done() : partial();
      if (y.failChunks.count > 0) {
        y.failChunks.count--;
        return new HttpResponse(null, { status: y.failChunks.status });
      }
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      const body = Buffer.from(await request.arrayBuffer());
      if (!m || Number(m[1]) !== y.received || body.length !== Number(m[2]) - Number(m[1]) + 1) return new HttpResponse(null, { status: 400 });
      y.received += body.length;
      return y.received >= y.total ? done() : partial();
    }),
  ];
}
