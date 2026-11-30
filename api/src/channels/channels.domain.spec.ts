import { describe, expect, it } from 'vitest';
import { channelExpiresAt, computeTokenState, languageSchema } from './channels.domain.js';

const DAY = 86_400_000;
const connectedAt = new Date('2026-12-01T12:00:00Z');
const expiresAt = channelExpiresAt(connectedAt);
const at = (ms: number) => new Date(connectedAt.getTime() + ms);

describe('channelExpiresAt', () => {
  it('is 7 days after the connection (refresh tokens of an OAuth app in Testing mode)', () => {
    expect(expiresAt.toISOString()).toBe('2026-12-08T12:00:00.000Z');
  });
});

describe('computeTokenState', () => {
  it.each([
    ['right after connecting', 0, 'connected', 'connected'],
    ['more than 2 days left', 5 * DAY - 1, 'connected', 'connected'],
    ['exactly 2 days left', 5 * DAY, 'connected', 'expiring'],
    ['1 hour left', 7 * DAY - 3_600_000, 'connected', 'expiring'],
    ['at the expiry', 7 * DAY, 'expiring', 'expired'],
    ['after the expiry', 9 * DAY, 'connected', 'expired'],
    ['Google refused the token', DAY, 'error', 'error'],
    ['Google said expired before the date', DAY, 'expired', 'expired'],
    ['error and past the date', 8 * DAY, 'error', 'expired'],
  ] as const)('%s', (_label, offset, stored, expected) => {
    expect(computeTokenState({ expiresAt, tokenState: stored }, at(offset))).toBe(expected);
  });
});

describe('languageSchema', () => {
  it('accepts short BCP-47 tags and normalizes the case', () => {
    expect(languageSchema.parse('en')).toBe('en');
    expect(languageSchema.parse('PT-br')).toBe('pt-BR');
    expect(languageSchema.parse('es-419')).toBe('es-419');
    expect(languageSchema.parse('zh-hant')).toBe('zh-Hant');
  });

  it('rejects anything else', () => {
    for (const bad of ['', 'e', 'english', 'en_US', 'en-', 'en-US-x-foo', '12']) expect(languageSchema.safeParse(bad).success).toBe(false);
  });
});
