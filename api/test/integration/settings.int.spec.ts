import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { seedSettings } from '../../src/prisma/seed.js';
import { DEFAULT_SETTINGS } from '../../src/settings/settings.defaults.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, ORIGIN } from '../helpers/app.js';

describe('settings (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(SettingsService).invalidate();
  });
  afterAll(async () => app.close());

  const http = () => request(app.getHttpServer());
  const put = (path: string, body: unknown) => http().put(path).set('Origin', ORIGIN).send(body as object);

  it('reads every setting, seeded with the defaults', async () => {
    const res = await http().get('/api/admin/settings');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...DEFAULT_SETTINGS, updatedAt: expect.stringMatching(/Z$/) });
  });

  it('updates a subset and the change persists', async () => {
    const res = await put('/api/admin/settings', { aiProviderOrder: ['groq', 'gemini'], dailyUploadCap: 5, discoveryOutlierRatio: 4.5 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ aiProviderOrder: ['groq', 'gemini'], dailyUploadCap: 5, discoveryOutlierRatio: 4.5, longMinMinutes: 8 });
    app.get(SettingsService).invalidate();
    expect((await http().get('/api/admin/settings')).body.discoveryOutlierRatio).toBe(4.5);
  });

  it('the seed never overwrites an edit', async () => {
    await put('/api/admin/settings', { longMaxMinutes: 40 });
    await seedSettings(prisma);
    expect((await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).longMaxMinutes).toBe(40);
  });

  it('rejects values out of bounds, unknown keys and min above max (merged with the stored values)', async () => {
    expect((await put('/api/admin/settings', { dailyUploadCap: 0 })).status).toBe(400);
    expect((await put('/api/admin/settings', { bogus: 1 })).status).toBe(400);
    expect((await put('/api/admin/settings', { aiProviderOrder: ['nvidia'] })).status).toBe(400);
    const res = await put('/api/admin/settings', { longMinMinutes: 30 });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: 'validation_failed', details: [{ path: 'longMinMinutes' }] });
    expect((await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).longMinMinutes).toBe(8);
  });
});
