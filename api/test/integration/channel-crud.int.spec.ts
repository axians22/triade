import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { resetDatabase } from '../db/reset.js';
import { ABOUT } from '../fixtures/about.js';
import { seedChannel } from '../fixtures/channel.js';
import { createTestApp, ORIGIN } from '../helpers/app.js';

describe('channels: create, list, change and delete (real database)', () => {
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
  const send = (method: 'post' | 'patch' | 'delete', path: string, body: unknown = {}) => http()[method](path).set('Origin', ORIGIN).send(body as object);
  const create = (body: Record<string, unknown> = {}) => send('post', '/api/channels', { name: 'Calm', language: 'en', ...body });

  it('creates a channel with its text; the length defaults to what Settings makes', async () => {
    await app.get(SettingsService).update({ videoFormat: 'long', longMinMinutes: 8, longMaxMinutes: 25 });
    const res = await create({ about: `  ${ABOUT}  ` });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Calm', language: 'en', about: ABOUT, durationMinMinutes: 8, durationMaxMinutes: 25, connected: false, references: { sources: [], videos: 0 } });
    expect((await create({ durationMinMinutes: 30 })).body).toMatchObject({ durationMinMinutes: 30, durationMaxMinutes: 30 });
    expect((await create({ durationMaxMinutes: 2 })).body).toMatchObject({ durationMinMinutes: 2, durationMaxMinutes: 2 });
    await app.get(SettingsService).update({ videoFormat: 'short' });
    expect((await create()).body).toMatchObject({ about: '', durationMinMinutes: 1, durationMaxMinutes: 1 });
  });

  it('refuses a missing name or language, a text too long, a backwards length and unknown fields', async () => {
    for (const body of [{ name: '' }, { name: 'x'.repeat(101) }, { language: 'english' }, { about: 'x'.repeat(12_001) }, { durationMinMinutes: 0 }, { durationMaxMinutes: 181 }, { durationMinMinutes: 5, durationMaxMinutes: 4 }, { slug: 'x' }]) {
      expect({ body, status: (await create(body)).status }).toEqual({ body, status: 400 });
    }
    expect((await send('post', '/api/channels', { name: 'Calm' })).status).toBe(400);
    expect(await prisma.channel.count()).toBe(0);
  });

  it('changes the name, text and length, checking the length against what is stored', async () => {
    const { body: made } = await create({ durationMinMinutes: 8, durationMaxMinutes: 12 });
    const url = `/api/channels/${made.id}`;
    expect((await send('patch', url, { name: 'Calma', about: 'New text <b> & more' })).body).toMatchObject({ name: 'Calma', about: 'New text <b> & more', durationMinMinutes: 8 });
    const bad = await send('patch', url, { durationMinMinutes: 13 });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('validation_failed');
    expect((await send('patch', url, { durationMaxMinutes: 7 })).status).toBe(400);
    expect((await send('patch', url, { durationMinMinutes: 13, durationMaxMinutes: 14 })).body.durationMaxMinutes).toBe(14);
    expect((await send('patch', url, {})).status).toBe(400);
  });

  it('lists channels by name, a page at a time, without tokens', async () => {
    await create({ name: 'Volley' });
    await seedChannel(app, { name: 'Cruzeiro', language: 'pt-BR' });
    await create({ name: 'Loose' });
    const all = (await http().get('/api/channels').expect(200)).body;
    expect(all).toMatchObject({ total: 3, page: 1, pageSize: 50 });
    expect(all.items.map((c: { name: string }) => c.name)).toEqual(['Cruzeiro', 'Loose', 'Volley']);
    expect(JSON.stringify(all)).not.toMatch(/ciphertext|refresh/i);
    expect((await http().get('/api/channels?page=2&pageSize=2').expect(200)).body).toMatchObject({ total: 3, page: 2, pageSize: 2, items: [{ name: 'Volley' }] });
    await http().get('/api/channels?pageSize=101').expect(400);
    await http().get('/api/channels?attention=maybe').expect(400);
  });

  it('deletes a channel; unknown ids are 404 and malformed ids 400', async () => {
    expect(await prisma.channel.count()).toBe(0);
    const { body: made } = await create();
    await send('delete', `/api/channels/${made.id}`).expect(204);
    await http().get(`/api/channels/${made.id}`).expect(404);
    await send('delete', `/api/channels/${made.id}`).expect(404);
    await send('patch', `/api/channels/${made.id}`, { name: 'x' }).expect(404);
    await http().get('/api/channels/nope').expect(400);
    await http().get('/api/niches').expect(404);
  });
});
