import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { AuthGuard } from './auth.guard.js';
import { ADMIN_ONLY, IS_PUBLIC, STAFF_ONLY } from './decorators.js';
import { parseCookies, sessionCookieName } from './cookies.js';
import { classifyGoogleError } from './google-verifier.js';
import { hashToken, SessionService } from './session.service.js';

describe('parseCookies', () => {
  it('parses pairs, trims and decodes', () => {
    expect(parseCookies('a=1; b=hello%20world; c="q"')).toEqual({ a: '1', b: 'hello world', c: 'q' });
  });
  it('keeps the first occurrence and ignores junk', () => {
    expect(parseCookies('a=1; a=2; junk; =x')).toEqual({ a: '1' });
  });
  it('handles undefined and bad encoding', () => {
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies('a=%E0%A4%A')).toEqual({ a: '%E0%A4%A' });
  });
});

describe('sessionCookieName', () => {
  it('uses __Host- only when secure', () => {
    expect(sessionCookieName(true)).toBe('__Host-triade_session');
    expect(sessionCookieName(false)).toBe('triade_session');
  });
});

describe('classifyGoogleError', () => {
  it('maps messages to classes without exposing them', () => {
    expect(classifyGoogleError(new Error('Token used too late, 123 > 100: {"email":"a@b.c"}'))).toBe('expired');
    expect(classifyGoogleError(new Error('Wrong recipient, payload audience != requiredAudience'))).toBe('wrong_audience');
    expect(classifyGoogleError(new Error('Invalid token signature: xyz'))).toBe('bad_signature');
    expect(classifyGoogleError(new Error('Wrong number of segments in token: abc'))).toBe('malformed');
    expect(classifyGoogleError('weird')).toBe('invalid');
  });
});

describe('hashToken', () => {
  it('is a stable sha256 hex', () => {
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken('abc')).toBe(hashToken('abc'));
    expect(hashToken('abc')).not.toBe(hashToken('abd'));
  });
});

describe('SessionService.validate', () => {
  const DAY = 86_400_000;
  it('a session deleted while being renewed (concurrent logout) is "signed out", not an error', async () => {
    const session = { id: 's1', userId: 'u1', expiresAt: new Date(Date.now() + DAY) };
    const prisma = {
      session: {
        findUnique: async () => session,
        update: async () => {
          throw new Prisma.PrismaClientKnownRequestError('Record to update not found', { code: 'P2025', clientVersion: 'test' });
        },
        updateMany: async () => ({ count: 0 }),
        deleteMany: async () => ({ count: 0 }),
      },
    };
    const settings = { get: async () => ({ loginSessionDays: 30 }) };
    const service = new SessionService(prisma as never, settings as never);
    await expect(service.validate('token')).resolves.toBeNull();
  });
});

const outcome = (p: Promise<unknown>) => p.then(() => 'passed', (e: { code?: string; getStatus?: () => number }) => `${e.getStatus?.()} ${e.code}`);

describe('AuthGuard', () => {
  type Role = 'user' | 'moderator' | 'admin';
  function guardFor(role: Role | null, meta: { isPublic?: boolean; adminOnly?: boolean; staffOnly?: boolean }, req: { method?: string; origin?: string } = {}) {
    const values: Record<string, boolean | undefined> = { [IS_PUBLIC]: meta.isPublic, [ADMIN_ONLY]: meta.adminOnly, [STAFF_ONLY]: meta.staffOnly };
    const reflector = { getAllAndOverride: (key: string) => values[key] };
    const config = { appOrigins: ['http://localhost:5180'], cookieSecure: false };
    const user = role ? { id: 'u', email: 'a@example.com', name: null, avatarUrl: null, role } : null;
    const sessions = { validate: async () => (user ? { userId: user.id, renewedUntil: null } : null) };
    const users = { findById: async () => user };
    const guard = new AuthGuard(reflector as never, config as never, sessions as never, users as never);
    const request = { method: req.method ?? 'GET', headers: { cookie: user ? 'triade_session=t' : undefined, origin: req.origin } };
    const ctx = { getType: () => 'http', getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({}) }) };
    return guard.canActivate(ctx as never);
  }

  it('no session is 401 on a protected route, and passes on a public one', async () => {
    expect(await outcome(guardFor(null, {}))).toBe('401 unauthenticated');
    expect(await outcome(guardFor(null, { isPublic: true }))).toBe('passed');
  });

  it('@AdminOnly lets only admins through', async () => {
    expect(await outcome(guardFor('admin', { adminOnly: true }))).toBe('passed');
    expect(await outcome(guardFor('moderator', { adminOnly: true }))).toBe('403 forbidden');
    expect(await outcome(guardFor('user', { adminOnly: true }))).toBe('403 forbidden');
  });

  it('@StaffOnly lets admins and moderators through', async () => {
    expect(await outcome(guardFor('admin', { staffOnly: true }))).toBe('passed');
    expect(await outcome(guardFor('moderator', { staffOnly: true }))).toBe('passed');
    expect(await outcome(guardFor('user', { staffOnly: true }))).toBe('403 forbidden');
  });

  it('a mutating request needs an allowed Origin, even on a public route', async () => {
    expect(await outcome(guardFor(null, { isPublic: true }, { method: 'POST' }))).toBe('403 origin_not_allowed');
    expect(await outcome(guardFor(null, { isPublic: true }, { method: 'POST', origin: 'https://evil.example' }))).toBe('403 origin_not_allowed');
    expect(await outcome(guardFor(null, { isPublic: true }, { method: 'POST', origin: 'http://localhost:5180' }))).toBe('passed');
  });
});
