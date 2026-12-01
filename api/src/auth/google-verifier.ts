import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { gaxios, OAuth2Client } from 'google-auth-library';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { GoogleClientService } from '../google/google-client.service.js';

export interface GoogleIdentity {
  email: string;
  name: string | null;
  /** Google profile photo; only kept when it is an https googleusercontent.com URL. */
  avatarUrl?: string | null;
}

/** Host of Google profile photos; nothing else is kept. */
const AVATAR_HOST_SUFFIX = 'googleusercontent.com';

/** Keeps a profile photo only when it is an https URL on Google's photo host. */
export function safeAvatarUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const host = url.hostname;
    const ok = host === AVATAR_HOST_SUFFIX || host.endsWith(`.${AVATAR_HOST_SUFFIX}`);
    return url.protocol === 'https:' && !url.username && !url.password && ok ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Per request to Google (its signing certificates); the library adds its own retries on top. */
export const GOOGLE_TIMEOUT_MS = 5000;

/**
 * Google could not be asked (network, timeout, Google error while fetching its certificates): the token itself
 * may be fine, so this is not "sign-in failed".
 */
function isUnreachable(err: unknown): boolean {
  if (err instanceof gaxios.GaxiosError) return true;
  if (!(err instanceof Error)) return false;
  if (err.name === 'TimeoutError' || err.name === 'AbortError') return true;
  if (err instanceof TypeError && /fetch failed/i.test(err.message)) return true;
  return err.message.startsWith('Failed to retrieve verification certificates');
}

/** Classifies a verification failure for the log, never logging err.message itself (it can embed the payload). */
export function classifyGoogleError(err: unknown): string {
  if (isUnreachable(err)) return 'unreachable';
  const text = err instanceof Error ? err.message : '';
  if (/too late|expired/i.test(text)) return 'expired';
  if (/too early|not yet/i.test(text)) return 'not_yet_valid';
  if (/audience/i.test(text)) return 'wrong_audience';
  if (/issuer/i.test(text)) return 'wrong_issuer';
  if (/signature|pem|certificate|kid/i.test(text)) return 'bad_signature';
  if (/wrong number of segments|parse|json|token used/i.test(text)) return 'malformed';
  return 'invalid';
}

/** Verifies Google ID tokens against the client saved in Settings (ADR 0014) (audience, issuer, expiry, signature, email_verified). Overridden in tests. */
@Injectable()
export class GoogleTokenVerifier {
  private readonly logger = new Logger(GoogleTokenVerifier.name);
  private readonly client = new OAuth2Client({ transporterOptions: { timeout: GOOGLE_TIMEOUT_MS } });

  constructor(private readonly googleClient: GoogleClientService) {}

  async verify(idToken: string): Promise<GoogleIdentity> {
    const audience = await this.googleClient.clientId();
    if (!audience) {
      throw new AppException(ErrorCode.GOOGLE_NOT_CONFIGURED, 'Google login is not configured', HttpStatus.SERVICE_UNAVAILABLE);
    }
    let payload: { email?: string; email_verified?: boolean; name?: string; picture?: string } | undefined;
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience });
      payload = ticket.getPayload();
    } catch (err) {
      const reason = classifyGoogleError(err);
      if (reason === 'unreachable') {
        this.logger.warn('Google sign-in could not be checked (Google unreachable)');
        throw new AppException(ErrorCode.GOOGLE_UNAVAILABLE, 'Google could not be reached. Try signing in again in a moment.', HttpStatus.SERVICE_UNAVAILABLE);
      }
      this.logger.warn(`Google ID token rejected (${reason})`);
      throw invalidToken();
    }
    if (!payload?.email || payload.email_verified !== true) {
      this.logger.warn('Google ID token rejected (email missing or not verified)');
      throw invalidToken();
    }
    return { email: payload.email.trim().toLowerCase(), name: payload.name ?? null, avatarUrl: safeAvatarUrl(payload.picture) };
  }
}

function invalidToken(): AppException {
  return new AppException(ErrorCode.INVALID_GOOGLE_TOKEN, 'Google sign-in failed', HttpStatus.UNAUTHORIZED);
}
