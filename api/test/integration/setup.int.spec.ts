import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { hashSetupCode } from '../../src/setup/setup-code.domain.js';
import { SetupController } from '../../src/setup/setup.controller.js';
import { SetupService } from '../../src/setup/setup.service.js';
import { AttemptLimiter } from '../../src/common/rate-limit/attempt-limiter.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, loginAs, loginCookie, ORIGIN } from '../helpers/app.js';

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
    // A fresh limiter per test: the counts are per minute and every test claims.
    (app.get(SetupController) as { limiter: AttemptLimiter }).limiter = new AttemptLimiter(5, 60_000);
  });

  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  const http = () => request(app.getHttpServer());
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

  it('GET /api/setup/status is public and says whether setup is still needed', async () => {
    expect((await http().get('/api/setup/status')).body).toEqual({ setupRequired: true });
    await loginAs(app, 'admin@example.com', 'admin');
    expect((await http().get('/api/setup/status')).body).toEqual({ setupRequired: false });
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
