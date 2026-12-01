import { gaxios } from 'google-auth-library';
import { describe, expect, it } from 'vitest';
import { classifyGoogleError, GOOGLE_TIMEOUT_MS, GoogleTokenVerifier } from './google-verifier.js';

const verifier = (fail: unknown) => {
  const v = new GoogleTokenVerifier({ clientId: async () => 'cid.apps.googleusercontent.com' } as never);
  (v as unknown as { client: { verifyIdToken: () => Promise<never> } }).client.verifyIdToken = () => Promise.reject(fail);
  return v;
};

describe('GoogleTokenVerifier failures', () => {
  it('Google unreachable while fetching its certificates is 503 google_unavailable, not "sign-in failed"', async () => {
    const err = new gaxios.GaxiosError('Failed to retrieve verification certificates: request failed, reason: connect ECONNREFUSED', {
      url: new URL('https://www.googleapis.com/oauth2/v1/certs'),
      headers: new Headers(),
    } as never);
    await expect(verifier(err).verify('token')).rejects.toMatchObject({ code: 'google_unavailable', status: 503 });
    expect(classifyGoogleError(err)).toBe('unreachable');
  });

  it('a timeout or a plain network error is also google_unavailable', async () => {
    const timeout = Object.assign(new Error('Failed to retrieve verification certificates: The operation was aborted due to timeout'), { name: 'TimeoutError' });
    await expect(verifier(timeout).verify('token')).rejects.toMatchObject({ code: 'google_unavailable' });
    await expect(verifier(new TypeError('fetch failed')).verify('token')).rejects.toMatchObject({ code: 'google_unavailable' });
  });

  it('a bad token is still 401 invalid_google_token', async () => {
    await expect(verifier(new Error('Token used too late, 1 > 0')).verify('token')).rejects.toMatchObject({ code: 'invalid_google_token', status: 401 });
    await expect(verifier(new Error('Invalid token signature: abc')).verify('token')).rejects.toMatchObject({ code: 'invalid_google_token' });
  });

  it('the certificate request has a timeout (no hanging sign-in)', () => {
    const v = new GoogleTokenVerifier({ clientId: async () => 'cid' } as never);
    const transporter = (v as unknown as { client: { transporter: { defaults: { timeout?: number } } } }).client.transporter;
    expect(transporter.defaults.timeout).toBe(GOOGLE_TIMEOUT_MS);
  });
});

const withPayload = (payload: unknown) => {
  const v = new GoogleTokenVerifier({ clientId: async () => 'cid.apps.googleusercontent.com' } as never);
  (v as unknown as { client: { verifyIdToken: () => Promise<unknown> } }).client.verifyIdToken = async () => ({ getPayload: () => payload });
  return v;
};

describe('GoogleTokenVerifier payload checks', () => {
  it('returns the lowercase e-mail, the name and a safe photo', async () => {
    const id = await withPayload({ email: ' Ana@Example.com', email_verified: true, name: 'Ana', picture: 'https://lh3.googleusercontent.com/a/x' }).verify('t');
    expect(id).toEqual({ email: 'ana@example.com', name: 'Ana', avatarUrl: 'https://lh3.googleusercontent.com/a/x' });
  });

  it('rejects an unverified e-mail', async () => {
    await expect(withPayload({ email: 'ana@example.com', email_verified: false }).verify('t')).rejects.toMatchObject({ code: 'invalid_google_token' });
  });

  it('checks the audience against the client id saved in the database', async () => {
    const v = new GoogleTokenVerifier({ clientId: async () => 'db-client.apps.googleusercontent.com' } as never);
    let audience: unknown;
    (v as unknown as { client: { verifyIdToken: (o: { audience: unknown }) => Promise<unknown> } }).client.verifyIdToken = async (o) => {
      audience = o.audience;
      return { getPayload: () => ({ email: 'ana@example.com', email_verified: true }) };
    };
    await v.verify('t');
    expect(audience).toBe('db-client.apps.googleusercontent.com');
  });

  it('answers 503 google_not_configured without a Google client', async () => {
    const v = new GoogleTokenVerifier({ clientId: async () => null } as never);
    await expect(v.verify('t')).rejects.toMatchObject({ code: 'google_not_configured', status: 503 });
  });
});
