import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoogleClientService } from '../../src/google/google-client.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_GOOGLE_CLIENT } from '../env.js';
import { createTestApp, ORIGIN } from '../helpers/app.js';

const SECRET = 'GOCSPX-admin-page-secret-9876';
const CLIENT = { clientId: '42-admin.apps.googleusercontent.com', clientSecret: SECRET };

describe('Google OAuth client in the admin page (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(GoogleClientService).invalidate();
  });
  afterAll(async () => {
    await app.close();
    vi.restoreAllMocks();
  });

  const api = () => request(app.getHttpServer());
  const put = (body: unknown) => api().put('/api/admin/google-client').set('Origin', ORIGIN).send(body as object);
  const get = () => api().get('/api/admin/google-client');
  const del = () => api().delete('/api/admin/google-client').set('Origin', ORIGIN);

  it('GET shows "not configured" and what to register in Google Cloud', async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      configured: false,
      clientId: null,
      secretMasked: null,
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

  it('a saved client is used at once by the YouTube consent URL (cache invalidated on write)', async () => {
    const channel = await prisma.channel.create({ data: { name: 'Calm', language: 'en', durationMinMinutes: 1, durationMaxMinutes: 1 } });
    const before = await api().post(`/api/channels/${channel.id}/connect`).set('Origin', ORIGIN).send({});
    expect(before.status).toBe(503);
    expect(before.body.error).toBe('google_not_configured');

    await put(CLIENT);
    const connect = await api().post(`/api/channels/${channel.id}/connect`).set('Origin', ORIGIN).send({});
    expect(connect.status).toBe(200);
    expect(new URL(connect.body.url).searchParams.get('client_id')).toBe(CLIENT.clientId);

    await put(TEST_GOOGLE_CLIENT);

    expect((await del()).status).toBe(204);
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
});
