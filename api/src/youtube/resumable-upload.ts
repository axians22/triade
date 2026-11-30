import { open } from 'node:fs/promises';

/** YouTube Data API v3 resumable upload endpoint (videos.insert with uploadType=resumable). */
export const YOUTUBE_UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos';
/** Chunks must be multiples of 256 KiB; 8 MiB keeps memory low and retries cheap. */
export const DEFAULT_CHUNK_BYTES = 8 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 120_000;
/** Times one attempt resumes the session after a dropped connection or a 5xx. */
const MAX_RESUMES = 5;

export interface VideoMetadata {
  snippet: { title: string; description: string; tags: string[]; defaultLanguage: string; defaultAudioLanguage: string; categoryId?: string };
  status: { privacyStatus: 'private'; selfDeclaredMadeForKids: false; containsSyntheticMedia: true };
}

export type UploadErrorKind = 'quota' | 'unauthorized' | 'forbidden' | 'rejected' | 'unavailable';

export class YoutubeUploadError extends Error {
  constructor(
    readonly kind: UploadErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'YoutubeUploadError';
  }
}

/** Reasons that mean "no more uploads today": wait for the quota reset (uploadLimitExceeded comes as a 400). */
const QUOTA_REASONS = new Set(['quotaExceeded', 'uploadLimitExceeded', 'dailyLimitExceeded']);
/** Short-term rate limits (sent as 403): retry later. */
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

/** The kind of a failed YouTube answer, by its reason first and its status second. */
export function classifyUploadError(status: number, reason: string): UploadErrorKind {
  const clientError = status >= 400 && status < 500;
  if (clientError && QUOTA_REASONS.has(reason)) return 'quota';
  if (clientError && RATE_REASONS.has(reason)) return 'unavailable';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (clientError && status !== 408 && status !== 429) return 'rejected';
  return 'unavailable';
}

async function errorOf(res: Response): Promise<YoutubeUploadError> {
  let reason = '';
  let message = `YouTube answered ${res.status}`;
  try {
    const body = (await res.json()) as { error?: { message?: string; errors?: { reason?: string }[] } };
    reason = body.error?.errors?.[0]?.reason ?? '';
    if (body.error?.message) message = `YouTube answered ${res.status} ${reason}: ${body.error.message}`.slice(0, 500);
  } catch {
    // Not JSON: keep the status.
  }
  return new YoutubeUploadError(classifyUploadError(res.status, reason), message);
}

const transient = (status: number) => status >= 500 || status === 408 || status === 429;

/** "bytes=0-1048575" -> 1048576 (the next byte to send); no header -> 0. */
export function nextOffset(range: string | null): number {
  const m = range ? /bytes=0-(\d+)/.exec(range) : null;
  return m ? Number(m[1]) + 1 : 0;
}

export interface ResumableUploadOptions {
  accessToken: string;
  filePath: string;
  metadata: VideoMetadata;
  chunkBytes?: number;
  /** A session opened by an earlier attempt: asked how far it got and continued, instead of opening another. */
  resumeSession?: string | null;
  /** Called with a new session URL before the first chunk, so the caller can store it. */
  onSession?: (sessionUrl: string) => Promise<void>;
}

const statusQuery = (session: string, accessToken: string, size: number) =>
  send(session, { method: 'PUT', headers: { authorization: `Bearer ${accessToken}`, 'content-range': `bytes */${size}` } });

/** Only sessions on YouTube's own upload host are resumed. */
function isYoutubeSession(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.host === new URL(YOUTUBE_UPLOAD_URL).host;
  } catch {
    return false;
  }
}

/**
 * Uploads an MP4 with YouTube's resumable protocol: one POST opens the session with the metadata, then the file goes
 * in chunks (PUT with Content-Range, 308 until the last one). A dropped chunk or a 5xx asks the session how far it got
 * and continues from there. A session stored by an earlier attempt is resumed the same way (a new one is opened only
 * when YouTube no longer knows it). Returns the new video id.
 */
export async function uploadResumable(opts: ResumableUploadOptions): Promise<{ id: string }> {
  const chunkBytes = opts.chunkBytes ?? DEFAULT_CHUNK_BYTES;
  const file = await open(opts.filePath, 'r');
  try {
    const size = (await file.stat()).size;
    let session: string | null = null;
    let offset = 0;
    if (opts.resumeSession && isYoutubeSession(opts.resumeSession)) {
      const status = await statusQuery(opts.resumeSession, opts.accessToken, size);
      if (status.status === 200 || status.status === 201) return finished(status);
      if (status.status === 308) {
        session = opts.resumeSession;
        offset = nextOffset(status.headers.get('range'));
      } else if (transient(status.status)) {
        // Unknown state: try again later rather than risk a second copy.
        throw await errorOf(status);
      }
      // Any other answer (404, 410...): the session is gone; open a new one.
    }
    if (!session) session = await openSession(opts, size);

    let resumes = 0;
    let rounds = 0;
    const maxRounds = Math.ceil(size / chunkBytes) * 4 + 10;
    for (;;) {
      if (++rounds > maxRounds) throw new YoutubeUploadError('unavailable', 'The upload is not making progress');
      const len = Math.min(chunkBytes, size - offset);
      const chunk = Buffer.alloc(len);
      await file.read(chunk, 0, len, offset);
      let res: Response | null;
      try {
        res = await send(session, {
          method: 'PUT',
          headers: { authorization: `Bearer ${opts.accessToken}`, 'content-type': 'video/mp4', 'content-range': `bytes ${offset}-${offset + len - 1}/${size}` },
          body: chunk,
        });
      } catch {
        res = null;
      }
      if (res && (res.status === 200 || res.status === 201)) return finished(res);
      if (res?.status === 308) {
        offset = nextOffset(res.headers.get('range'));
        continue;
      }
      if (res && !transient(res.status)) throw await errorOf(res);
      // Dropped or 5xx: ask the session what it has, then go on from there.
      if (++resumes > MAX_RESUMES) throw res ? await errorOf(res) : new YoutubeUploadError('unavailable', 'The upload kept failing');
      const status = await statusQuery(session, opts.accessToken, size).catch(() => null);
      if (status && (status.status === 200 || status.status === 201)) return finished(status);
      if (status?.status === 308) offset = nextOffset(status.headers.get('range'));
      else if (status && !transient(status.status)) throw await errorOf(status);
    }
  } finally {
    await file.close();
  }
}

async function openSession(opts: ResumableUploadOptions, size: number): Promise<string> {
  const url = new URL(YOUTUBE_UPLOAD_URL);
  url.searchParams.set('uploadType', 'resumable');
  url.searchParams.set('part', 'snippet,status');
  url.searchParams.set('notifySubscribers', 'false');
  const started = await send(url.toString(), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${opts.accessToken}`,
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': 'video/mp4',
      'x-upload-content-length': String(size),
    },
    body: JSON.stringify(opts.metadata),
  });
  if (!started.ok) throw await errorOf(started);
  const session = started.headers.get('location');
  if (!session || !isYoutubeSession(session)) throw new YoutubeUploadError('unavailable', 'YouTube did not open an upload session');
  await opts.onSession?.(session);
  return session;
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    // "manual": YouTube answers 308 (Resume Incomplete) to every chunk but the last; it is not a redirect to follow.
    return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), redirect: 'manual' });
  } catch (err) {
    throw new YoutubeUploadError('unavailable', `YouTube could not be reached (${err instanceof Error ? err.name : 'error'})`);
  }
}

async function finished(res: Response): Promise<{ id: string }> {
  const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof body?.id !== 'string' || !body.id) throw new YoutubeUploadError('unavailable', 'YouTube finished the upload without a video id');
  return { id: body.id };
}
