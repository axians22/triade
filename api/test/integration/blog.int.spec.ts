import type { INestApplication } from '@nestjs/common';
import { http as mswHttp, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PublicationService, YOUTUBE_VIDEOS_URL } from '../../src/blog/publication.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { validProduct } from '../fixtures/product.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { createTestApp, loginAs, ORIGIN, setGoogleClient } from '../helpers/app.js';

const IDENTITY = { tagline: 'Um minuto para virar o dia', about: 'Todo dia, um minuto de foco para começar agora.', signOff: 'Agora vai lá e faz.', colors: { background: '#101820', primary: '#FEE715', accent: '#FF5A36' }, createdAt: '2026-12-01T00:00:00.000Z' };

describe('public channel pages (real database, faked YouTube)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  let seeded: SeededChannel;
  let privacy: Record<string, string>;
  let asked: { ids: string[]; auth: string | null }[];
  let youtubeStatus: number;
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
    await setGoogleClient(app);
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    seeded = await seedChannel(app, { language: 'pt-BR', slug: 'motivation' });
    await prisma.youtubeChannel.update({ where: { id: seeded.channelId }, data: { title: 'Energia Instantânea', identity: IDENTITY } });
    privacy = {};
    asked = [];
    youtubeStatus = 200;
    server.resetHandlers(
      mswHttp.get(YOUTUBE_VIDEOS_URL, ({ request: r }) => {
        const ids = new URL(r.url).searchParams.get('id')!.split(',');
        asked.push({ ids, auth: r.headers.get('authorization') });
        if (youtubeStatus !== 200) return HttpResponse.json({ error: {} }, { status: youtubeStatus });
        return HttpResponse.json({ items: ids.filter((id) => privacy[id]).map((id) => ({ id, status: { privacyStatus: privacy[id] } })) });
      }),
    );
  });

  const api = () => request(app.getHttpServer());
  const patch = (body: unknown, cookie = admin, id = seeded.channelId) => api().patch(`/api/channels/${id}`).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const video = (youtubeVideoId: string | null, over: Record<string, unknown> = {}) =>
    prisma.video.create({
      data: {
        channelId: seeded.channelId, nicheNorthVersionId: seeded.northId, theme: `Tema ${youtubeVideoId}`, howItShouldBe: 'segredo interno', state: youtubeVideoId ? 'UPLOADED' : 'QUEUED', youtubeVideoId,
        title: `Título ${youtubeVideoId}`, description: 'Uma descrição curta.', script: 'Respire fundo.\n\nAgora vai lá e faz.', tags: ['foco'], aspect: '9:16', uploadedAt: youtubeVideoId ? new Date() : null, ...over,
      },
    });

  it('a channel is out of the blog until an admin gives it an address', async () => {
    expect((await api().get('/api/public/blog')).body).toEqual({ themes: [] });
    expect((await api().get('/api/public/blog/energia-instantanea')).status).toBe(404);
    expect((await patch({ publicSlug: 'energia-instantanea' }, mod)).status).toBe(403);
    expect((await patch({ publicSlug: 'Energia Instantânea' })).status).toBe(400);
    const on = await patch({ publicSlug: 'energia-instantanea' });
    expect(on.body.publicSlug).toBe('energia-instantanea');

    const other = await seedChannel(app, { language: 'es' });
    expect((await patch({ publicSlug: 'energia-instantanea' }, admin, other.channelId)).status).toBe(409);

    // No session at all: the pages are public.
    const index = await api().get('/api/public/blog');
    expect(index.status).toBe(200);
    expect(index.headers['cache-control']).toBe('public, max-age=120');
    expect(index.body.themes).toEqual([{ id: 'other', name: null, channels: [{ slug: 'energia-instantanea', title: 'Energia Instantânea', language: 'pt-BR', identity: { tagline: IDENTITY.tagline, about: IDENTITY.about, colors: IDENTITY.colors }, posts: 0 }] }]);

    expect((await patch({ publicSlug: null })).body.publicSlug).toBeNull();
    expect((await api().get('/api/public/blog/energia-instantanea')).status).toBe(404);
  });

  it('lets the page have a name of its own', async () => {
    await patch({ publicSlug: 'energia-instantanea' });
    expect((await patch({ pageName: 'Energia Já' }, mod)).status).toBe(403);
    expect((await patch({ pageName: '<b>x</b>' })).status).toBe(400);
    expect((await patch({ pageName: 'a'.repeat(101) })).status).toBe(400);
    // Control characters (NUL would break the database write).
    expect((await patch({ pageName: 'a\u0000b' })).status).toBe(400);

    const named = await patch({ pageName: ' Energia Já ' });
    expect(named.body).toMatchObject({ title: 'Energia Instantânea', pageName: 'Energia Já' });
    // The public page carries the page's name, at once; the panel's channel name never leaves.
    const page = await api().get('/api/public/blog/energia-instantanea');
    expect(page.body.title).toBe('Energia Já');
    expect(JSON.stringify(page.body)).not.toContain(named.body.name);
    await video('pubVideo001');
    const list = await api().get('/api/videos?page=1&pageSize=10').set('Cookie', admin);
    expect(list.body.items[0].channelTitle).toBe(named.body.name);

    expect((await patch({ pageName: null })).body.pageName).toBeNull();
    expect((await api().get('/api/public/blog/energia-instantanea')).body.title).toBe('Energia Instantânea');
  });

  it('shows the cards of a page: paid ones only with an identified seller', async () => {
    await patch({ publicSlug: 'energia-instantanea' });
    const put = (offers: unknown, cookie = admin) => api().put(`/api/channels/${seeded.channelId}/offers`).set('Origin', ORIGIN).set('Cookie', cookie).send({ offers });
    const free = { title: 'Free guide', description: 'Three habits.', price: '', url: 'https://example.com/guide' };
    const paid = { title: 'Planner', description: 'One sheet a day.', price: 'R$ 9', url: 'https://pay.example.com/planner' };
    expect((await put([free], mod)).status).toBe(403);
    expect((await put([{ ...free, url: 'javascript:alert(1)' }])).status).toBe(400);
    expect((await put(Array.from({ length: 7 }, () => free))).status).toBe(400);
    const saved = await put([free, paid]).expect(200);
    expect(saved.body).toMatchObject({ offers: [free, paid], sellerIdentified: false });
    const page = () => api().get('/api/public/blog/energia-instantanea');
    expect((await page()).body.offers).toEqual({ items: [free], seller: null, withdrawalDays: null });

    await api().put(`/api/channels/${seeded.channelId}/product`).set('Origin', ORIGIN).set('Cookie', admin).send(validProduct()).expect(200);
    expect((await page()).body.offers).toEqual({ items: [free, paid], seller: validProduct().seller, withdrawalDays: validProduct().withdrawalDays });

    await api().delete(`/api/channels/${seeded.channelId}`).set('Origin', ORIGIN).set('Cookie', admin).expect(204);
    expect((await page()).body.offers).toEqual({ items: [], seller: null, withdrawalDays: null });
  });

  it('reads from YouTube which videos are public and shows only those, without anything internal', async () => {
    await patch({ publicSlug: 'energia-instantanea' });
    const pub = await video('pubVideo001', { uploadedAt: new Date('2026-12-01T10:00:00Z') });
    await video('privVideo01');
    await video('goneVideo01');
    await video(null);
    privacy = { pubVideo001: 'public', privVideo01: 'private' };

    expect((await api().post('/api/blog/sync').set('Origin', ORIGIN).set('Cookie', mod).send({})).status).toBe(403);
    const sync = await api().post('/api/blog/sync').set('Origin', ORIGIN).set('Cookie', admin).send({});
    expect(sync.body).toEqual({ channels: 1, checked: 3, public: 1, failed: 0 });
    expect(asked).toEqual([{ ids: expect.arrayContaining(['pubVideo001', 'privVideo01', 'goneVideo01']), auth: 'Bearer access-token-1' }]);
    expect((await prisma.video.findMany({ orderBy: { youtubeVideoId: 'asc' } })).map((v) => v.youtubePrivacy)).toEqual(['removed', 'private', 'public', null]);
    expect((await api().get(`/api/videos/${pub.id}`).set('Cookie', mod)).body.youtubePrivacy).toBe('public');

    const page = await api().get('/api/public/blog/energia-instantanea');
    expect(page.body).toMatchObject({ slug: 'energia-instantanea', title: 'Energia Instantânea', posts: 1, youtubeChannelId: expect.stringMatching(/^UC_/) });
    expect(page.body).toMatchObject({ page: 1, pageSize: 24 });
    expect(page.body.items).toEqual([{ id: 'pubVideo001', title: 'Título pubVideo001', excerpt: 'Uma descrição curta.', publishedAt: '2026-12-01T10:00:00.000Z', aspect: '9:16' }]);

    const post = await api().get('/api/public/blog/energia-instantanea/pubVideo001');
    expect(post.body).toMatchObject({ id: 'pubVideo001', text: 'Respire fundo.\n\nAgora vai lá e faz.', tags: ['foco'], more: [], channel: { slug: 'energia-instantanea', posts: 1 } });
    const leaked = JSON.stringify([page.body, post.body, (await api().get('/api/public/blog')).body]);
    for (const secret of ['segredo interno', 'signOff', 'Ciphertext', 'nicheId', seeded.channelId, pub.id, 'Tema pubVideo001']) expect(leaked).not.toContain(secret);

    expect((await api().get('/api/public/blog/energia-instantanea/privVideo01')).status).toBe(404);
    expect((await api().get('/api/public/blog/energia-instantanea/bad id')).status).toBe(400);
    expect((await api().get('/api/public/blog/sitemap')).body.map((p: { path: string }) => p.path)).toEqual(['/blog/energia-instantanea', '/blog/energia-instantanea/pubVideo001']);

    // A removed video is not asked again; a video made private again leaves the blog on the next check.
    privacy = { pubVideo001: 'private', privVideo01: 'private' };
    asked = [];
    expect(await app.get(PublicationService).sync()).toMatchObject({ checked: 2, public: 0 });
    expect(asked[0]!.ids).not.toContain('goneVideo01');
    // ...until a day has passed, in case YouTube left it out by mistake.
    asked = [];
    await app.get(PublicationService).sync(undefined, new Date(Date.now() + 25 * 3_600_000));
    expect(asked[0]!.ids).toContain('goneVideo01');
    expect((await api().get('/api/public/blog/energia-instantanea')).body.items).toEqual([]);
  });

  it('keeps what it knew when YouTube or the token fails', async () => {
    await video('pubVideo001', { youtubePrivacy: 'public' });
    youtubeStatus = 500;
    expect(await app.get(PublicationService).sync()).toEqual({ channels: 1, checked: 0, public: 0, failed: 1 });
    await prisma.youtubeChannel.update({ where: { id: seeded.channelId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    asked = [];
    expect(await app.get(PublicationService).sync()).toMatchObject({ failed: 1 });
    expect(asked).toEqual([]);
    expect((await prisma.video.findFirstOrThrow()).youtubePrivacy).toBe('public');
  });

  it('pages the videos of a channel on the server, newest first', async () => {
    await patch({ publicSlug: 'energia-instantanea' });
    for (let i = 0; i < 26; i++) await video(`pagedVid${String(i).padStart(3, '0')}`, { youtubePrivacy: 'public', uploadedAt: new Date(Date.UTC(2026, 10, 1 + i)) });
    const first = await api().get('/api/public/blog/energia-instantanea');
    expect(first.body).toMatchObject({ posts: 26, page: 1, pageSize: 24 });
    expect(first.body.items).toHaveLength(24);
    expect(first.body.items[0].id).toBe('pagedVid025');
    const second = await api().get('/api/public/blog/energia-instantanea?page=2');
    expect(second.body.items.map((p: { id: string }) => p.id)).toEqual(['pagedVid001', 'pagedVid000']);
    expect((await api().get('/api/public/blog/energia-instantanea?page=9')).body.items).toEqual([]);
    expect((await api().get('/api/public/blog/energia-instantanea?page=0')).status).toBe(400);
    expect((await api().get('/api/public/blog/energia-instantanea?page=x')).status).toBe(400);
  });
});
