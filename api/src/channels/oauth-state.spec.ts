import { describe, expect, it } from 'vitest';
import { browserBinding, newBrowserToken, OAUTH_STATE_TTL_MS, signOAuthState, verifyOAuthState } from './oauth-state.js';

const SECRET = 'a-session-secret-of-at-least-32-characters!!';
const payload = { nicheId: '00000000-0000-4000-8000-000000000001', language: 'en', browser: browserBinding('a-cookie-token') };
const NOW = 1_800_000_000_000;

describe('OAuth state', () => {
  it('round-trips the payload within 10 minutes', () => {
    const state = signOAuthState(payload, SECRET, NOW);
    expect(verifyOAuthState(state, SECRET, NOW + OAUTH_STATE_TTL_MS - 1)).toEqual(payload);
    const withChannel = { ...payload, channelId: '00000000-0000-4000-8000-000000000003' };
    expect(verifyOAuthState(signOAuthState(withChannel, SECRET, NOW), SECRET, NOW)).toEqual(withChannel);
  });

  it('is URL-safe and differs each time (random nonce)', () => {
    const a = signOAuthState(payload, SECRET, NOW);
    expect(a).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(signOAuthState(payload, SECRET, NOW)).not.toBe(a);
  });

  it('rejects an expired, tampered, foreign or malformed state', () => {
    const state = signOAuthState(payload, SECRET, NOW);
    expect(verifyOAuthState(state, SECRET, NOW + OAUTH_STATE_TTL_MS + 1)).toBeNull();
    expect(verifyOAuthState(state, 'another-secret-of-at-least-32-characters!!', NOW)).toBeNull();
    const [body, sig] = state.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), language: 'pt' })).toString('base64url');
    expect(verifyOAuthState(`${forged}.${sig}`, SECRET, NOW)).toBeNull();
    for (const bad of ['', 'x', 'a.b.c', `${body}.`, `.${sig}`]) expect(verifyOAuthState(bad, SECRET, NOW)).toBeNull();
  });

  it('rejects a correctly signed state whose payload has the wrong shape', () => {
    const state = signOAuthState({ ...payload, language: 'not a language!' } as typeof payload, SECRET, NOW);
    expect(verifyOAuthState(state, SECRET, NOW)).toBeNull();
  });

  it('binds a state to a cookie token by its hash only', () => {
    const { token, binding } = newBrowserToken();
    expect(binding).toBe(browserBinding(token));
    expect(binding).not.toContain(token);
    expect(newBrowserToken().token).not.toBe(token);
  });
});
