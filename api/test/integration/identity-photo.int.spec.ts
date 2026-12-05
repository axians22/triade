import type { INestApplication } from '@nestjs/common';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiKeysService } from '../../src/keys/api-keys.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { resetDatabase } from '../db/reset.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

const IDENTITY = { tagline: 'Um minuto para virar o dia', about: 'Todo dia, um minuto de foco para quem quer começar agora.', signOff: 'Agora vai lá e faz.', colors: { background: '#101820', primary: '#FEE715', accent: '#FF5A36' } };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const hit = (id: number, largeImageURL = `https://pixabay.com/get/large-${id}.jpg`) => ({ id, pageURL: `https://pixabay.com/photos/ruins-${id}/`, user: `author${id}`, webformatURL: `https://pixabay.com/get/web-${id}.jpg`, largeImageURL });

describe('photo of the channel identity (real database, faked AI and photo sites)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  let seeded: SeededChannel;
  let searches: string[];
  let hits: ReturnType<typeof hit>[];
  let file: Uint8Array;
  const server = setupServer();

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  afterAll(async () => {
    server.close();
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(SettingsService).invalidate();
    await app.get(SettingsService).update({ aiProviderOrder: ['groq'] });
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    seeded = await seedChannel(app, { language: 'pt-BR' });
    await app.get(ApiKeysService).set('groq', 'gsk_test-groq-key-1234');
    await app.get(ApiKeysService).set('pixabay', 'pixabay-test-key-1234');
    searches = [];
    hits = [hit(11), hit(12)];
    file = JPEG;
    server.resetHandlers(
      mswHttp.get('https://api.groq.com/openai/v1/models', () => HttpResponse.json({ data: [] })),
      mswHttp.post('https://api.groq.com/openai/v1/chat/completions', () =>
        HttpResponse.json({ id: 'c1', object: 'chat.completion', created: 1, model: 'openai/gpt-oss-120b', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ ...IDENTITY, photoQuery: 'ancient ruins' }) } }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }),
      ),
      mswHttp.get('https://pixabay.com/api/', ({ request: r }) => {
        const q = new URL(r.url).searchParams;
        const id = q.get('id');
        if (id) return HttpResponse.json({ totalHits: 1, hits: hits.filter((h) => String(h.id) === id) });
        searches.push(`${q.get('q')}|${q.get('page')}|${q.get('per_page')}`);
        return HttpResponse.json({ totalHits: 20, hits });
      }),
      mswHttp.get('https://pixabay.com/get/:name', () => HttpResponse.arrayBuffer(file.slice().buffer)),
    );
  });

  const api = () => request(app.getHttpServer());
  const send = (method: 'post' | 'put' | 'delete' | 'patch', path: string, body: unknown = {}, cookie = admin) => api()[method](path).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const base = () => `/api/channels/${seeded.channelId}`;
  const get = (path: string, cookie = admin) => api().get(`${base()}${path}`).set('Cookie', cookie);

  it('a new identity takes the first photo of the term the AI gave, and staff read its bytes', async () => {
    const res = await send('post', `${base()}/identity`);
    expect(res.status).toBe(200);
    expect(res.body.identity).not.toHaveProperty('photoQuery');
    expect(res.body.identityPhoto).toMatchObject({ provider: 'pixabay', author: 'author11', pageUrl: 'https://pixabay.com/photos/ruins-11/', query: 'ancient ruins' });
    expect(searches).toEqual(['ancient ruins|1|9']);
    const photo = await get('/identity/photo', mod).buffer(true).expect(200);
    expect(photo.headers['content-type']).toBe('image/jpeg');
    expect(new Uint8Array(photo.body)).toEqual(JPEG);
    await api().get(`${base()}/identity/photo`).expect(401);
    // Editing the texts keeps the photo.
    expect((await send('put', `${base()}/identity`, IDENTITY)).body.identityPhoto).not.toBeNull();
  });

  it('keeps the identity when there is no photo to take', async () => {
    await app.get(ApiKeysService).remove('pixabay');
    const res = await send('post', `${base()}/identity`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ identity: { tagline: IDENTITY.tagline }, identityPhoto: null });
    expect((await get('/identity/photos?query=ruins')).body.error).toBe('stock_key_missing');
  });

  it('an admin searches a page, picks a photo by id and removes it', async () => {
    expect((await get('/identity/photos?query=ruins')).status).toBe(409);
    await send('put', `${base()}/identity`, IDENTITY);
    const page = (await get('/identity/photos?query=ruins&page=2')).body;
    expect(page).toMatchObject({ provider: 'pixabay', total: 20, page: 2, pageSize: 9 });
    expect(page.items[0]).toEqual({ id: '11', thumbnail: 'https://pixabay.com/get/web-11.jpg', author: 'author11', pageUrl: 'https://pixabay.com/photos/ruins-11/' });
    // A site with thousands of results never gets pages the API would refuse.
    server.use(mswHttp.get('https://pixabay.com/api/', () => HttpResponse.json({ totalHits: 5000, hits })));
    expect((await get('/identity/photos?query=ruins&page=100')).body.total).toBe(900);
    server.resetHandlers(...server.listHandlers().slice(1));
    const chosen = await send('put', `${base()}/identity/photo`, { provider: 'pixabay', photoId: '12', query: 'ruins' });
    expect(chosen.body.identityPhoto).toMatchObject({ author: 'author12' });
    expect((await send('delete', `${base()}/identity/photo`)).body.identityPhoto).toBeNull();
    await get('/identity/photo').expect(404);
  });

  it('refuses moderators, addresses from the browser, files outside the site and files that are not images', async () => {
    await send('put', `${base()}/identity`, IDENTITY);
    await get('/identity/photos?query=ruins', mod).expect(403);
    await send('put', `${base()}/identity/photo`, { provider: 'pixabay', photoId: '11' }, mod).expect(403);
    await send('put', `${base()}/identity/photo`, { provider: 'pixabay', photoId: 'https://evil.example/x.jpg' }).expect(400);
    hits = [hit(11, 'https://evil.example/x.jpg')];
    expect((await send('put', `${base()}/identity/photo`, { provider: 'pixabay', photoId: '11' })).body.error).toBe('stock_unavailable');
    hits = [hit(11)];
    file = new TextEncoder().encode('<svg onload=alert(1)>');
    expect((await send('put', `${base()}/identity/photo`, { provider: 'pixabay', photoId: '11' })).body.error).toBe('stock_unavailable');
    expect(await prisma.channelPhoto.count()).toBe(0);
  });

  it('never passes on a credit link that is not https', async () => {
    await send('put', `${base()}/identity`, IDENTITY);
    hits = [{ ...hit(11), pageURL: 'javascript:alert(1)' }];
    expect((await get('/identity/photos?query=ruins')).body.items[0].pageUrl).toBe('https://pixabay.com/');
  });

  it('a change of language drops the identity and its photo', async () => {
    await send('post', `${base()}/identity`);
    await prisma.youtubeChannel.update({ where: { id: seeded.channelId }, data: { youtubeChannelId: null, connectedAt: null, expiresAt: null } });
    const res = await send('patch', base(), { language: 'en' });
    expect(res.body).toMatchObject({ identity: null, identityPhoto: null });
    expect(await prisma.channelPhoto.count()).toBe(0);
  });
});
