import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { seedChannel } from '../fixtures/channel.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

describe('the channels of the first screen (real database)', () => {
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
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
  });
  afterAll(async () => app.close());

  const http = () => request(app.getHttpServer());
  const get = (path: string, cookie = mod) => http().get(path).set('Cookie', cookie);
  const niche = async (name: string) => (await http().post('/api/niches').set('Origin', ORIGIN).set('Cookie', admin).send({ name }).expect(201)).body as { id: string };

  it('lists channels by name, a page at a time, with where each publishes and no token', async () => {
    await niche('Volley');
    const seeded = await seedChannel(app, { language: 'pt-BR' });
    await prisma.niche.update({ where: { id: seeded.nicheId }, data: { name: 'Cruzeiro' } });
    await niche('Loose');

    const all = (await get('/api/niches/lines').expect(200)).body;
    expect(all.items.map((c: { name: string }) => c.name)).toEqual(['Cruzeiro', 'Loose', 'Volley']);
    expect(all.items[0]).toMatchObject({ id: seeded.nicheId, hasContent: true, youtube: { id: seeded.channelId, language: 'pt-BR', active: true, connected: true } });
    expect(all.items[1]).toMatchObject({ hasContent: false, youtube: null });
    expect(JSON.stringify(all)).not.toMatch(/ciphertext|refresh/i);

    const second = (await get('/api/niches/lines?page=2&pageSize=2').expect(200)).body;
    expect(second).toMatchObject({ total: 3, page: 2, pageSize: 2, items: [{ name: 'Volley' }] });
    await get('/api/niches/lines?pageSize=101').expect(400);
    await http().get('/api/niches/lines').expect(401);
  });

  it('drafts content for review only for an admin, and says when there is no AI key', async () => {
    const { id } = await niche('Cruzeiro');
    const draft = (cookie: string) => http().post(`/api/niches/${id}/content-draft`).set('Origin', ORIGIN).set('Cookie', cookie).send({ language: 'pt-BR', prompt: 'p' });
    await draft(mod).expect(403);
    await draft(admin).expect(503);
    expect(await prisma.nicheNorth.count()).toBe(0);
  });
});
