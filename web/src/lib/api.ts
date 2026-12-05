/** An API failure with the stable code the API sends (ADR 0005: `{ error, message?, details? }`). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Fired on any 401: the session is gone, the AuthProvider signs the screen out. */
export const UNAUTHENTICATED_EVENT = 'triade:unauthenticated';

/** Codes for failures that never reached the API's error filter. */
export const CLIENT_CODES = { NETWORK: 'network', BAD_RESPONSE: 'bad_response', UNAVAILABLE: 'service_unavailable' } as const;

function codeForStatus(status: number): string {
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 429) return 'rate_limited';
  if (status === 502 || status === 503 || status === 504) return CLIENT_CODES.UNAVAILABLE;
  return status >= 400 && status < 500 ? 'validation_failed' : 'internal';
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: { error?: unknown; message?: unknown; details?: unknown } = {};
  try {
    const parsed: unknown = await res.json();
    if (parsed && typeof parsed === 'object') body = parsed;
  } catch {
    // Not JSON: a proxy error page or an empty body.
  }
  const code = typeof body.error === 'string' && body.error ? body.error : codeForStatus(res.status);
  const message = typeof body.message === 'string' ? body.message : `HTTP ${res.status}`;
  return new ApiError(res.status, code, message, body.details);
}

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** JSON request to the same-origin API (`/api` + path). The browser adds the Origin header the API checks. */
export async function api<T>(method: Method, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = { method, headers, credentials: 'same-origin', signal };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new ApiError(0, CLIENT_CODES.NETWORK, err instanceof Error ? err.message : 'Network error');
  }
  if (!res.ok) {
    const err = await toApiError(res);
    if (res.status === 401) window.dispatchEvent(new Event(UNAUTHENTICATED_EVENT));
    throw err;
  }
  if (res.status === 204) return undefined as T;
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError(res.status, CLIENT_CODES.BAD_RESPONSE, 'The response is not JSON');
  }
}

/** Plain-English text for each API error code. The panel never shows the server's raw message for these. */
const MESSAGES: Record<string, string> = {
  validation_failed: 'Some values are not valid. Check the highlighted fields and try again.',
  unauthenticated: 'Your session ended. Sign in again.',
  forbidden: "You don't have access to this.",
  origin_not_allowed: 'This page is not allowed to talk to the API (check APP_ORIGINS).',
  not_found: 'Not found. It may have been removed.',
  stock_key_missing: 'No photo key. Add a Pexels or Pixabay key in Settings › API keys.',
  stock_unavailable: 'The photo site did not answer properly. Try again, or test the key in Settings › API keys.',
  conflict: 'This changed meanwhile. Reload the page and try again.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  database_unavailable: 'The database is not answering. Try again in a moment.',
  google_not_configured: 'The Google OAuth client is not set. An admin sets it in Settings › Google sign-in & YouTube.',
  invalid_google_token: 'Google sign-in failed. Try again.',
  google_unavailable: 'Google could not be reached to check the sign-in. Try again in a moment.',
  setup_code_invalid: 'The setup code is not valid. Copy it again from the API log.',
  setup_closed: 'An admin already exists, so the setup code is no longer accepted.',
  last_admin: 'There must always be at least one admin. Promote someone else first.',
  slug_taken: 'Another channel already uses this name or address.',
  niche_in_use: 'This channel still has a YouTube connection, a public page or videos, so it cannot be deleted.',
  channel_exists: 'This channel already has a connected YouTube account.',
  channel_inactive: 'This channel is disconnected. Reconnect it first.',
  north_missing: 'The channel has no content yet. An admin must write it first (channel settings).',
  invalid_state: 'The current state does not allow this. Reload and try again.',
  ai_key_missing: 'No AI provider has a key. Add one under Settings › API keys.',
  ai_key_invalid: 'The AI provider rejected the key.',
  ai_rate_limited: 'The AI provider is rate limiting. Wait a minute and try again.',
  ai_timeout: 'The AI took too long to answer.',
  ai_bad_output: 'The AI answered something unusable.',
  ai_unavailable: 'The AI did not answer.',
  [CLIENT_CODES.NETWORK]: 'Could not reach the server. Check your connection and try again.',
  [CLIENT_CODES.UNAVAILABLE]: 'The server is not available right now. Try again in a moment.',
  [CLIENT_CODES.BAD_RESPONSE]: 'The server sent an unexpected answer. Try again.',
};

export const GENERIC_ERROR = 'Something went wrong. Try again, and check the API log if it keeps happening.';

/** The sentence to show for a failure. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return MESSAGES[err.code] ?? GENERIC_ERROR;
  return GENERIC_ERROR;
}

/** Field errors of a 400 validation_failed, by field path ("" for the whole form). Empty for other failures. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError) || err.code !== 'validation_failed' || !Array.isArray(err.details)) return {};
  const out: Record<string, string> = {};
  for (const item of err.details as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const { path, message } = item as { path?: unknown; message?: unknown };
    if (typeof path === 'string' && typeof message === 'string' && !(path in out)) out[path] = message;
  }
  return out;
}
