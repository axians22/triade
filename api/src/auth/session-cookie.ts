import type { Response } from 'express';
import { sessionCookieName } from './cookies.js';

/**
 * HttpOnly, Secure in production, SameSite=Lax (plan section 4): the YouTube OAuth callback is a top-level
 * navigation back from Google and must still carry the session. CSRF is covered by the Origin check.
 */
export function setSessionCookie(res: Response, secure: boolean, token: string, expiresAt: Date): void {
  res.cookie(sessionCookieName(secure), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(sessionCookieName(secure), { httpOnly: true, sameSite: 'lax', secure, path: '/' });
}
