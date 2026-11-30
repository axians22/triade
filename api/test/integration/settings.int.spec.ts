import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { seedSettings } from '../../src/prisma/seed.js';
import { DEFAULT_SETTINGS } from '../../src/settings/settings.defaults.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

describe('settings (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  let user: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(SettingsService).invalidate();
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    user = await loginAs(app, 'ana@example.com', 'user');
  });
  afterAll(async () => app.close());

  const http = () => request(app.getHttpServer());
  const put = (path: string, body: unknown, cookie: string) => http().put(path).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);

  it('admin reads every setting, seeded with the defaults', async () => {
    const res = await http().get('/api/admin/settings').set('Cookie', admin);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...DEFAULT_SETTINGS, updatedAt: expect.stringMatching(/Z$/) });
  });

  it('admin updates a subset and the change persists', async () => {
    const res = await put('/api/admin/settings', { automationMode: 'direct', aiProviderOrder: ['groq', 'gemini'], dailyUploadCap: 5, radarRatio: 4.5 }, admin);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ automationMode: 'direct', aiProviderOrder: ['groq', 'gemini'], dailyUploadCap: 5, radarRatio: 4.5, longMinMinutes: 8 });
    app.get(SettingsService).invalidate();
    expect((await http().get('/api/admin/settings').set('Cookie', admin)).body.automationMode).toBe('direct');
  });

  it('the seed never overwrites an admin edit', async () => {
    await put('/api/admin/settings', { longMaxMinutes: 40 }, admin);
    await seedSettings(prisma);
    expect((await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).longMaxMinutes).toBe(40);
  });

  it('rejects values out of bounds, unknown keys and min above max (merged with the stored values)', async () => {
    expect((await put('/api/admin/settings', { dailyUploadCap: 0 }, admin)).status).toBe(400);
    expect((await put('/api/admin/settings', { bogus: 1 }, admin)).status).toBe(400);
    expect((await put('/api/admin/settings', { aiProviderOrder: ['nvidia'] }, admin)).status).toBe(400);
    const res = await put('/api/admin/settings', { longMinMinutes: 30 }, admin);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: 'validation_failed', details: [{ path: 'longMinMinutes' }] });
    expect((await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).longMinMinutes).toBe(8);
  });

  it('the admin routes are admin only', async () => {
    expect((await http().get('/api/admin/settings').set('Cookie', mod)).status).toBe(403);
    expect((await put('/api/admin/settings', { videoFormat: 'short' }, mod)).status).toBe(403);
    expect((await http().get('/api/admin/settings').set('Cookie', user)).status).toBe(403);
  });

  it('a moderator reads and changes format, durations and voice', async () => {
    const got = await http().get('/api/settings/video').set('Cookie', mod);
    expect(got.status).toBe(200);
    expect(got.body).toEqual({ videoFormat: 'long_with_shorts', longMinMinutes: 8, longMaxMinutes: 25, voiceProvider: 'edge', voiceName: 'en-US-AriaNeural' });
    const res = await put('/api/settings/video', { videoFormat: 'long', longMinMinutes: 10, longMaxMinutes: 20, voiceProvider: 'edge', voiceName: 'en-US-AriaNeural' }, mod);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ videoFormat: 'long', longMinMinutes: 10, longMaxMinutes: 20, voiceProvider: 'edge', voiceName: 'en-US-AriaNeural' });
    expect(await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ videoFormat: 'long', voiceProvider: 'edge' });
  });

  it('a moderator cannot change anything else through the staff route', async () => {
    for (const body of [{ automationMode: 'auto' }, { aiProviderOrder: ['groq'] }, { dailyUploadCap: 9 }, { videoFormat: 'short', radarRatio: 5 }]) {
      expect((await put('/api/settings/video', body, mod)).status).toBe(400);
    }
    expect(await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).toMatchObject({ automationMode: 'suggest', dailyUploadCap: 3, videoFormat: 'long_with_shorts' });
  });

  it('a plain user reaches neither route', async () => {
    expect((await http().get('/api/settings/video').set('Cookie', user)).status).toBe(403);
    expect((await put('/api/settings/video', { videoFormat: 'short' }, user)).status).toBe(403);
  });
});
