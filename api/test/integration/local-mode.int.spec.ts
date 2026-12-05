import type { INestApplication } from '@nestjs/common';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_ADMIN_EMAIL } from '../../src/auth/local-user.service.js';
import { GoogleClientService } from '../../src/google/google-client.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SetupService } from '../../src/setup/setup.service.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_GOOGLE_CLIENT } from '../env.js';
import { fakeGoogleState, googleHandlers } from '../fakes/google.js';
import { createTestApp, loginCookie, ORIGIN, withConfig } from '../helpers/app.js';

const server = setupServer();

describe('local mode (LOCAL_MODE=true, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp({ customize: withConfig({ localMode: true }) });
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(GoogleClientService).invalidate();
  });
  afterEach(() => {
    server.resetHandlers();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await app.close();
    server.close();
  });

  const api = () => request(app.getHttpServer());

  it('GET /api/auth/config says localMode', async () => {
    expect((await api().get('/api/auth/config')).body).toEqual({ googleConfigured: false, googleClientId: null, localMode: true });
  });

  it('GET /api/auth/me without a cookie is the built-in local admin (a real users row)', async () => {
    const res = await api().get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: LOCAL_ADMIN_EMAIL, name: 'Local admin', role: 'admin', isAdmin: true, isStaff: true });
    expect(await prisma.user.findUniqueOrThrow({ where: { email: LOCAL_ADMIN_EMAIL } })).toMatchObject({ id: res.body.user.id, role: 'admin' });
    expect((await api().get('/api/auth/me')).body.user.id).toBe(res.body.user.id);
  });

  it('admin routes work without a cookie, but writes still need an allowed Origin', async () => {
    expect((await api().get('/api/admin/settings')).status).toBe(200);
    const noOrigin = await api().put('/api/admin/google-client').send(TEST_GOOGLE_CLIENT);
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error).toBe('origin_not_allowed');
    const evil = await api().post('/api/niches').set('Origin', 'https://evil.example').send({ name: 'x' });
    expect(evil.status).toBe(403);
    expect((await api().put('/api/admin/google-client').set('Origin', ORIGIN).send(TEST_GOOGLE_CLIENT)).status).toBe(200);
  });

  it('setup is never required, no code is printed, and the setup routes are closed', async () => {
    expect((await api().get('/api/setup/status')).body).toEqual({ setupRequired: false, googleConfigured: false });
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await app.get(SetupService).onApplicationBootstrap();
    expect(out.mock.calls.some((c) => String(c[0]).includes('setup code'))).toBe(false);
    out.mockRestore();
    expect(await prisma.setupCode.count()).toBe(0);
    const google = await api().post('/api/setup/google').set('Origin', ORIGIN).send({ code: 'AAAA-BBBB-CCCC-DDDD', ...TEST_GOOGLE_CLIENT });
    expect(google.status).toBe(409);
    expect(google.body.error).toBe('setup_closed');
    expect((await api().post('/api/setup/claim').set('Origin', ORIGIN).send({ code: 'AAAA-BBBB-CCCC-DDDD' })).status).toBe(409);
  });

  it('logout is a no-op', async () => {
    expect((await api().post('/api/auth/logout').set('Origin', ORIGIN)).status).toBe(204);
    expect((await api().get('/api/auth/me')).status).toBe(200);
  });

  it('a YouTube channel connects with the local admin as the one who started and finished the flow', async () => {
    const niche = await api().post('/api/niches').set('Origin', ORIGIN).send({ name: 'Calm', slug: 'calm' });
    expect(niche.status).toBe(201);
    const nicheId: string = niche.body.id;
    const before = await api().post('/api/channels/connect').set('Origin', ORIGIN).send({ nicheId, language: 'en' });
    expect(before.status).toBe(503);
    expect(before.body.error).toBe('google_not_configured');

    await api().put('/api/admin/google-client').set('Origin', ORIGIN).send(TEST_GOOGLE_CLIENT);
    const google = fakeGoogleState();
    google.codes.set('code-1', { accessToken: 'access-1', refreshToken: 'refresh-1' });
    google.channels.set('access-1', { id: 'UC_local', title: 'Local channel' });
    server.use(...googleHandlers(google));
    const connect = await api().post('/api/channels/connect').set('Origin', ORIGIN).send({ nicheId, language: 'en' });
    expect(connect.status).toBe(200);
    const state = new URL(connect.body.url).searchParams.get('state')!;
    // Google's redirect back: a top-level GET with no cookie at all.
    const back = await api().get('/api/channels/oauth/callback').query({ code: 'code-1', state });
    expect(back.headers.location).toMatch(/^http:\/\/127\.0\.0\.1:5180\/channels\/[\w-]+\/settings\?result=connected$/);
    const local = await prisma.user.findUniqueOrThrow({ where: { email: LOCAL_ADMIN_EMAIL } });
    expect(await prisma.youtubeChannel.findFirstOrThrow()).toMatchObject({ youtubeChannelId: 'UC_local', connectedById: local.id });
  });

  it('a forged state for another user is still refused', async () => {
    await api().put('/api/admin/google-client').set('Origin', ORIGIN).send(TEST_GOOGLE_CLIENT);
    const back = await api().get('/api/channels/oauth/callback').query({ code: 'x', state: 'forged.state' });
    expect(back.headers.location).toBe('http://127.0.0.1:5180/channels?result=error&reason=invalid_state');
  });
});

describe('local mode with ADMIN_EMAILS', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp({ customize: withConfig({ localMode: true, adminEmails: ['owner@example.com', 'ops@example.com'] }) });
    await resetDatabase(app.get(PrismaService));
  });
  afterAll(async () => {
    await app.close();
  });

  it('the local admin uses the first ADMIN_EMAILS entry', async () => {
    const res = await request(app.getHttpServer()).get('/api/auth/me');
    expect(res.body.user).toMatchObject({ email: 'owner@example.com', role: 'admin' });
  });
});

describe('ADMIN_EMAILS on Google sign-in (not local mode)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp({ customize: withConfig({ adminEmails: ['owner@example.com'] }) });
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
  });
  afterAll(async () => {
    await app.close();
  });

  it('a listed e-mail becomes admin on its first sign-in', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/google').set('Origin', ORIGIN).send({ credential: 'ok:Owner@Example.com:Owner' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'owner@example.com', role: 'admin', isAdmin: true });
  });

  it('a listed e-mail that exists as "user" is promoted on its next sign-in', async () => {
    await prisma.user.create({ data: { email: 'owner@example.com', role: 'user' } });
    await loginCookie(app, 'owner@example.com');
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } })).role).toBe('admin');
  });

  it('an e-mail that is not listed stays "user"; the auth config says not local', async () => {
    await loginCookie(app, 'ana@example.com');
    expect((await prisma.user.findUniqueOrThrow({ where: { email: 'ana@example.com' } })).role).toBe('user');
    expect((await request(app.getHttpServer()).get('/api/auth/config')).body.localMode).toBe(false);
    expect((await request(app.getHttpServer()).get('/api/auth/me')).status).toBe(401);
  });
});
