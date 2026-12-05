import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

describe('themes and their channels (real database)', () => {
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
  const send = (method: 'post' | 'patch' | 'delete', path: string, body: unknown, cookie = admin) =>
    http()[method](path).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const get = (path: string, cookie = mod) => http().get(path).set('Cookie', cookie);
  const theme = async (name: string) => (await send('post', '/api/themes', { name }).expect(201)).body as { id: string; name: string };
  const niche = async (name: string, themeId: string | null = null) => (await send('post', '/api/niches', { name, themeId }).expect(201)).body as { id: string };

  it('admin writes themes; staff read them; names are unique whatever the case', async () => {
    const sport = await theme(' Sport ');
    expect(sport.name).toBe('Sport');
    await send('post', '/api/themes', { name: 'sPORT' }).expect(409);
    await send('post', '/api/themes', { name: '<b>' }).expect(400);
    await send('post', '/api/themes', { name: 'a'.repeat(61) }).expect(400);
    await send('post', '/api/themes', { name: 'Comedy' }, mod).expect(403);
    await http().get('/api/themes').expect(401);
    await send('patch', `/api/themes/${sport.id}`, { name: 'Sports' }).expect(200);
    expect((await get('/api/themes').expect(200)).body).toEqual([{ id: sport.id, name: 'Sports' }]);
    await send('patch', '/api/themes/00000000-0000-4000-8000-000000000000', { name: 'X' }).expect(404);
  });

  it('puts a channel under a theme, moves it, and keeps it when the theme goes', async () => {
    const sport = await theme('Sport');
    const club = await niche('Cruzeiro', sport.id);
    expect((await get(`/api/niches/${club.id}`)).body).toMatchObject({ themeId: sport.id, themeName: 'Sport' });
    await send('patch', `/api/niches/${club.id}`, { themeId: '00000000-0000-4000-8000-000000000000' }).expect(404);
    await send('post', '/api/niches', { name: 'Lost', themeId: '00000000-0000-4000-8000-000000000000' }).expect(404);
    expect((await send('patch', `/api/niches/${club.id}`, { themeId: null }).expect(200)).body.themeId).toBeNull();
    await send('patch', `/api/niches/${club.id}`, { themeId: sport.id }).expect(200);
    await send('delete', `/api/themes/${sport.id}`, undefined, mod).expect(403);
    await send('delete', `/api/themes/${sport.id}`, undefined).expect(204);
    expect((await get(`/api/niches/${club.id}`)).body).toMatchObject({ themeId: null, themeName: null });
  });

  it('answers the tree by theme and name, empty themes included, channels with no theme last, page by page', async () => {
    const sport = await theme('Sport');
    const comedy = await theme('Comedy');
    const volley = await niche('Volley', sport.id);
    const club = await niche('Cruzeiro', sport.id);
    const loose = await niche('Loose');
    const youtube = await prisma.youtubeChannel.create({ data: { id: randomUUID(), youtubeChannelId: 'UC_club', title: 'Club', nicheId: club.id, language: 'pt-BR', publicSlug: 'money', connectedAt: new Date(), expiresAt: new Date(Date.now() + 6 * 86_400_000) } });

    const all = (await get('/api/themes/tree').expect(200)).body;
    expect(all).toMatchObject({ total: 4, page: 1, pageSize: 50 });
    expect(all.items.map((r: { theme: { name: string } | null; channel: { name: string } | null }) => [r.theme?.name ?? null, r.channel?.name ?? null])).toEqual([
      ['Comedy', null],
      ['Sport', 'Cruzeiro'],
      ['Sport', 'Volley'],
      [null, 'Loose'],
    ]);
    expect(all.items[0].theme).toEqual({ id: comedy.id, name: 'Comedy', channels: 0 });
    expect(all.items[1].channel).toMatchObject({ id: club.id, hasContent: false, youtube: { id: youtube.id, language: 'pt-BR', active: true, publicSlug: 'money' } });
    expect(JSON.stringify(all)).not.toMatch(/ciphertext|refresh/i);

    const second = (await get('/api/themes/tree?page=2&pageSize=2').expect(200)).body;
    expect(second.total).toBe(4);
    expect(second.items.map((r: { channel: { id: string } }) => r.channel.id)).toEqual([volley.id, loose.id]);
    expect(second.items[0].theme.channels).toBe(2);
    await get('/api/themes/tree?pageSize=101').expect(400);
  });

  it('suggests names for a new channel of a theme without storing anything, and drafts content for review', async () => {
    const sport = await theme('Sport');
    const club = await niche('Cruzeiro', sport.id);
    await send('post', `/api/themes/${sport.id}/channel-names`, { language: 'pt-BR' }, mod).expect(403);
    await send('post', '/api/themes/00000000-0000-4000-8000-000000000000/channel-names', { language: 'pt-BR' }).expect(404);
    await send('post', `/api/niches/${club.id}/content-draft`, { language: 'pt-BR', prompt: 'p' }, mod).expect(403);
    // No AI key: both say so and change nothing.
    await send('post', `/api/themes/${sport.id}/channel-names`, { language: 'pt-BR' }).expect(503);
    await send('post', `/api/niches/${club.id}/content-draft`, { language: 'pt-BR', prompt: 'p' }).expect(503);
    expect(await prisma.nicheNorth.count()).toBe(0);
  });
});
