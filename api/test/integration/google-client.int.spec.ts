import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleClientService } from '../../src/google/google-client.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_GOOGLE_CLIENT } from '../env.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

const SECRET = 'GOCSPX-admin-page-secret-9876';
const CLIENT = { clientId: '42-admin.apps.googleusercontent.com', clientSecret: SECRET };

describe('Google OAuth client in the admin page (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(GoogleClientService).invalidate();
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
  });
  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  const api = () => request(app.getHttpServer());
  const put = (body: unknown, cookie = admin) => api().put('/api/admin/google-client').set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const get = (cookie = admin) => api().get('/api/admin/google-client').set('Cookie', cookie);
  const del = (cookie = admin) => api().delete('/api/admin/google-client').set('Origin', ORIGIN).set('Cookie', cookie);

  it('GET shows "not configured" and what to register in Google Cloud', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      configured: false,
      clientId: null,
      secretMasked: null,
      javascriptOrigins: ['http://127.0.0.1:5180', 'http://localhost:5180'],
      redirectUri: 'http://127.0.0.1:5180/api/channels/oauth/callback',
    });
  });

  it('PUT saves the client with the secret encrypted; GET shows only the last 4 characters; nothing is logged', async () => {
    const out = vi.spyOn(process.stdout, 'write');
    const res = await put(CLIENT);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ configured: true, clientId: CLIENT.clientId, secretMasked: '••••9876' });
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    const again = await get();
    expect(again.body).toMatchObject({ configured: true, clientId: CLIENT.clientId, secretMasked: '••••9876' });
    expect(JSON.stringify(again.body)).not.toContain(SECRET);
    const row = await prisma.googleClient.findUniqueOrThrow({ where: { id: 1 } });
    expect(Buffer.from(row.secretCiphertext).toString('utf8')).not.toContain('admin-page-secret');
    expect(out.mock.calls.map((c) => String(c[0])).join('')).not.toContain(SECRET);
    out.mockRestore();
  });

  it('a saved client is used at once by sign-in config and the YouTube consent URL (cache invalidated on write)', async () => {
    expect((await api().get('/api/auth/config')).body).toMatchObject({ googleConfigured: false });
    const niche = await prisma.niche.create({ data: { name: 'Calm', slug: 'calm' } });
    const before = await api().post('/api/channels/connect').set('Origin', ORIGIN).set('Cookie', admin).send({ nicheId: niche.id, language: 'en' });
    expect(before.status).toBe(503);
    expect(before.body.error).toBe('google_not_configured');

    await put(CLIENT);
    expect((await api().get('/api/auth/config')).body).toMatchObject({ googleConfigured: true, googleClientId: CLIENT.clientId });
    const connect = await api().post('/api/channels/connect').set('Origin', ORIGIN).set('Cookie', admin).send({ nicheId: niche.id, language: 'en' });
    expect(connect.status).toBe(200);
    expect(new URL(connect.body.url).searchParams.get('client_id')).toBe(CLIENT.clientId);

    await put(TEST_GOOGLE_CLIENT);
    expect((await api().get('/api/auth/config')).body.googleClientId).toBe(TEST_GOOGLE_CLIENT.clientId);

    expect((await del()).status).toBe(204);
    expect((await api().get('/api/auth/config')).body).toMatchObject({ googleConfigured: false, googleClientId: null });
    expect((await get()).body).toMatchObject({ configured: false });
  });

  it('validates the body', async () => {
    for (const body of [{}, { clientId: CLIENT.clientId }, { ...CLIENT, clientSecret: 'short' }, { ...CLIENT, clientId: 'has spaces in it' }, { ...CLIENT, extra: true }]) {
      const res = await put(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('validation_failed');
    }
    expect(await prisma.googleClient.count()).toBe(0);
  });

  it('is admin only, needs a session, and writes need an allowed Origin', async () => {
    expect((await get(mod)).status).toBe(403);
    expect((await put(CLIENT, mod)).status).toBe(403);
    expect((await del(mod)).status).toBe(403);
    expect((await api().get('/api/admin/google-client')).status).toBe(401);
    const noOrigin = await api().put('/api/admin/google-client').set('Cookie', admin).send(CLIENT);
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error).toBe('origin_not_allowed');
    expect(await prisma.googleClient.count()).toBe(0);
  });
});
