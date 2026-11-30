import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { languageSchema } from './channels.domain.js';

/** The consent screen must come back within 10 minutes (plan section 4). */
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

const payloadSchema = z.strictObject({
  nicheId: z.uuid(),
  language: languageSchema,
  userId: z.uuid(),
  /** Set when an existing channel is reconnected (new tokens for the same YouTube channel). */
  channelId: z.uuid().optional(),
});

export type OAuthStatePayload = z.output<typeof payloadSchema>;

const signedSchema = payloadSchema.extend({ exp: z.number().int(), nonce: z.string() });

/** A key for this purpose only, derived from SESSION_SECRET (so the raw secret signs nothing else here). */
function stateKey(secret: string): Buffer {
  return createHmac('sha256', secret).update('triade:youtube-oauth-state').digest();
}

function sign(body: string, secret: string): Buffer {
  return createHmac('sha256', stateKey(secret)).update(body).digest();
}

/** `<base64url JSON>.<base64url HMAC-SHA256>`, valid for OAUTH_STATE_TTL_MS. */
export function signOAuthState(payload: OAuthStatePayload, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: now + OAUTH_STATE_TTL_MS, nonce: randomBytes(12).toString('base64url') })).toString('base64url');
  return `${body}.${sign(body, secret).toString('base64url')}`;
}

/** The payload of a state this server signed and that has not expired; null otherwise. */
export function verifyOAuthState(state: string, secret: string, now = Date.now()): OAuthStatePayload | null {
  const parts = state.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const [body, sig] = parts as [string, string];
  const expected = sign(body, secret);
  const given = Buffer.from(sig, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const parsed = signedSchema.safeParse(json);
  if (!parsed.success || parsed.data.exp < now) return null;
  const { exp: _exp, nonce: _nonce, ...payload } = parsed.data;
  return payload;
}
