import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { hashSetupCode } from '../../src/setup/setup-code.domain.js';
import { SetupController } from '../../src/setup/setup.controller.js';
import { SetupService } from '../../src/setup/setup.service.js';
import { AttemptLimiter } from '../../src/common/rate-limit/attempt-limiter.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, loginAs, loginCookie, ORIGIN, setGoogleClient } from '../helpers/app.js';
import { GoogleClientService } from '../../src/google/google-client.service.js';

describe('first-admin setup code (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let setup: SetupService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    setup = app.get(SetupService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(GoogleClientService).invalidate();
    // A fresh limiter per test: the counts are per minute and every test claims.
    (app.get(SetupController) as { limiter: AttemptLimiter }).limiter = new AttemptLimiter(5, 60_000);
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  const http = () => request(app.getHttpServer());
  const saveGoogle = (body: object, origin = ORIGIN) => http().post('/api/setup/google').set('Origin', origin).send(body);
  const claim = (cookie: string, code: string) => http().post('/api/setup/claim').set('Origin', ORIGIN).set('Cookie', cookie).send({ code });

  it('on boot with no admin, stores only the hash and logs the plain code once, on one line', async () => {
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await setup.onApplicationBootstrap();
    const lines = out.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('setup code'));
    out.mockRestore();
    expect(lines).toHaveLength(1);
    expect(lines[0]!.trimEnd()).not.toContain('\n');
    const code = /([A-Z0-9]{4}(?:-[A-Z0-9]{4}){3})/.exec(lines[0]!)![1]!;
    const rows = await prisma.setupCode.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.codeHash).toBe(hashSetupCode(code));
    expect(JSON.stringify(rows)).not.toContain(code);
    expect(rows[0]!.createdAt).toBeInstanceOf(Date);
  });

  it('issues nothing and logs nothing when an admin exists', async () => {
    await loginAs(app, 'admin@example.com', 'admin');
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await setup.onApplicationBootstrap();
    const printed = out.mock.calls.some((c) => String(c[0]).includes('setup code'));
    out.mockRestore();
    expect(printed).toBe(false);
    expect(await prisma.setupCode.count()).toBe(0);
  });

  it('a new boot retires the previous unused code', async () => {
    const first = (await setup.issueIfNoAdmin())!;
    const second = (await setup.issueIfNoAdmin())!;
    const cookie = await loginCookie(app, 'ana@example.com');
    expect((await claim(cookie, first)).status).toBe(403);
    expect((await claim(cookie, second)).status).toBe(200);
  });

  it('GET /api/setup/status is public and says whether setup is still needed and Google is set', async () => {
    expect((await http().get('/api/setup/status')).body).toEqual({
      setupRequired: true,
      googleConfigured: false,
      javascriptOrigins: ['http://127.0.0.1:5180', 'http://localhost:5180'],
      redirectUri: 'http://127.0.0.1:5180/api/channels/oauth/callback',
    });
    await setGoogleClient(app);
    expect((await http().get('/api/setup/status')).body).toMatchObject({ setupRequired: true, googleConfigured: true });
    await loginAs(app, 'admin@example.com', 'admin');
    expect((await http().get('/api/setup/status')).body).toEqual({ setupRequired: false, googleConfigured: true });
  });

  describe('POST /api/setup/google (save the Google client with the setup code)', () => {
    const CLIENT = { clientId: '77-setup.apps.googleusercontent.com', clientSecret: 'GOCSPX-setup-secret-5555' };

    it('with the right code saves the client (no session needed) without using the code up; the claim still works', async () => {
      const code = (await setup.issueIfNoAdmin())!;
      const res = await saveGoogle({ code, ...CLIENT });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ configured: true, clientId: CLIENT.clientId, secretMasked: '••••5555' });
      expect(JSON.stringify(res.body)).not.toContain(CLIENT.clientSecret);
      expect((await prisma.setupCode.findFirstOrThrow()).usedAt).toBeNull();
      expect((await http().get('/api/auth/config')).body).toMatchObject({ googleConfigured: true, googleClientId: CLIENT.clientId });

      const ana = await loginCookie(app, 'ana@example.com');
      expect((await claim(ana, code)).status).toBe(200);
      expect((await prisma.setupCode.findFirstOrThrow()).usedAt).not.toBeNull();
    });

    it('a wrong code is 403 setup_code_invalid and saves nothing', async () => {
      await setup.issueIfNoAdmin();
      const res = await saveGoogle({ code: 'AAAA-BBBB-CCCC-DDDD', ...CLIENT });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('setup_code_invalid');
      expect(await prisma.googleClient.count()).toBe(0);
    });

    it('is closed (409 setup_closed) once an admin exists, even with a code', async () => {
      const code = (await setup.issueIfNoAdmin())!;
      await loginAs(app, 'admin@example.com', 'admin');
      const res = await saveGoogle({ code, ...CLIENT });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('setup_closed');
      expect(await prisma.googleClient.count()).toBe(0);
    });

    it('validates the body and needs an allowed Origin', async () => {
      const code = (await setup.issueIfNoAdmin())!;
      expect((await saveGoogle({ code, clientId: CLIENT.clientId })).status).toBe(400);
      expect((await saveGoogle({ code, ...CLIENT, clientSecret: 'a b c d e f' })).status).toBe(400);
      const evil = await saveGoogle({ code, ...CLIENT }, 'https://evil.example');
      expect(evil.status).toBe(403);
      expect(evil.body.error).toBe('origin_not_allowed');
      expect(await prisma.googleClient.count()).toBe(0);
    });

    it('allows 5 attempts a minute per IP, then 429 even with the right code', async () => {
      const code = (await setup.issueIfNoAdmin())!;
      for (let i = 0; i < 5; i++) expect((await saveGoogle({ code: 'AAAA-BBBB-CCCC-DDDD', ...CLIENT })).status).toBe(403);
      const limited = await saveGoogle({ code, ...CLIENT });
      expect(limited.status).toBe(429);
      expect(limited.body.error).toBe('rate_limited');
      expect(await prisma.googleClient.count()).toBe(0);
    });
  });

  it('a signed-in user with the right code becomes admin, and the code stops working', async () => {
    const code = (await setup.issueIfNoAdmin())!;
    const ana = await loginCookie(app, 'ana@example.com');
    const res = await claim(ana, code.toLowerCase());
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'ana@example.com', role: 'admin', isAdmin: true });
    expect((await prisma.setupCode.findFirstOrThrow()).usedAt).not.toBeNull();
    // A second use: an admin exists now, so the route is closed.
    const bob = await loginCookie(app, 'bob@example.com');
    const again = await claim(bob, code);
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('setup_closed');
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'bob@example.com' } })).role).toBe('user');
  });

  it('a wrong code is 403 and changes nothing', async () => {
    await setup.issueIfNoAdmin();
    const ana = await loginCookie(app, 'ana@example.com');
    const res = await claim(ana, 'AAAA-BBBB-CCCC-DDDD');
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('setup_code_invalid');
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'ana@example.com' } })).role).toBe('user');
    expect((await prisma.setupCode.findFirstOrThrow()).usedAt).toBeNull();
  });

  it('needs a session and an allowed Origin', async () => {
    const code = (await setup.issueIfNoAdmin())!;
    expect((await http().post('/api/setup/claim').set('Origin', ORIGIN).send({ code })).status).toBe(401);
    const ana = await loginCookie(app, 'ana@example.com');
    expect((await http().post('/api/setup/claim').set('Cookie', ana).send({ code })).status).toBe(403);
  });

  it('allows 5 attempts a minute, then answers 429 even with the right code', async () => {
    const code = (await setup.issueIfNoAdmin())!;
    const ana = await loginCookie(app, 'ana@example.com');
    for (let i = 0; i < 5; i++) expect((await claim(ana, 'AAAA-BBBB-CCCC-DDDD')).status).toBe(403);
    const limited = await claim(ana, code);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('rate_limited');
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'ana@example.com' } })).role).toBe('user');
  });

  it('the limit also holds per IP across sessions', async () => {
    await setup.issueIfNoAdmin();
    for (let i = 0; i < 5; i++) {
      const cookie = await loginCookie(app, `u${i}@example.com`);
      expect((await claim(cookie, 'AAAA-BBBB-CCCC-DDDD')).status).toBe(403);
    }
    const fresh = await loginCookie(app, 'fresh@example.com');
    expect((await claim(fresh, 'AAAA-BBBB-CCCC-DDDD')).status).toBe(429);
  });

  it('answers 409 when an admin already exists, before checking the code', async () => {
    await loginAs(app, 'admin@example.com', 'admin');
    const ana = await loginCookie(app, 'ana@example.com');
    const res = await claim(ana, 'whatever');
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('setup_closed');
  });
});
