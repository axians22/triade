import type { INestApplication } from '@nestjs/common';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DiscoveryService } from '../../src/discovery/discovery.service.js';
import { ApiKeysService } from '../../src/keys/api-keys.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { resetDatabase } from '../db/reset.js';
import { addChannel, fakeYoutubeData, type FakeYoutubeData, unitsOf, youtubeDataHandlers } from '../fakes/youtube-data.js';
import { seedChannel } from '../fixtures/channel.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

const GROQ_CHAT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS = 'https://api.groq.com/openai/v1/models';
const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const server = setupServer();

/**
 * The same shapes as discovery.int.spec.ts.
 * history|en: h1 (channel A, 10x its median) is an outlier; h2 (B, 2x) is not; h3 has too few views to measure.
 * history|pt: p1 (D, 15x) and p2 (A, 8x) are outliers; x1 is in English and left out.
 * space|en: s1's channel E has only 3 uploads (no median), so nothing stands out.
 */
function seedYoutube(yt: FakeYoutubeData): void {
  addChannel(yt, 'A', [{ id: 'h1', views: 50_000, title: 'The empire that vanished' }, { id: 'p2', views: 40_000, title: 'O império esquecido', language: 'pt-BR' }, ...Array(18).fill(5000)]);
  addChannel(yt, 'B', [{ id: 'h2', views: 2000, language: 'en' }, ...Array(10).fill(1000)]);
  addChannel(yt, 'C', [{ id: 'h3', views: 500, language: 'en' }, ...Array(10).fill(10)]);
  addChannel(yt, 'D', [{ id: 'p1', views: 30_000, title: 'A queda do império de Roma' }, ...Array(19).fill(2000)]);
  addChannel(yt, 'E', [{ id: 's1', views: 90_000, language: 'en' }, 10, 10]);
  addChannel(yt, 'F', [{ id: 'x1', views: 80_000, title: 'Why the Roman Empire really fell' }, ...Array(19).fill(1000)]);
  yt.searches.set('history|en', ['h1', 'h2', 'h3']);
  yt.searches.set('history|pt', ['p1', 'p2', 'x1']);
  yt.searches.set('space|en', ['s1']);
}

describe('reference videos for a niche made by hand (real database, faked YouTube Data API and AI)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let discovery: DiscoveryService;
  let admin: string;
  let mod: string;
  let yt: FakeYoutubeData;
  let aiCalls: number;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
    discovery = app.get(DiscoveryService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(SettingsService).invalidate();
    // The seeds of Settings are not searched by a niche search: only the typed term is.
    await app.get(SettingsService).update({ aiProviderOrder: ['groq'], discoverySeeds: ['stoicism', 'space'], discoveryLanguages: ['en', 'pt'], discoveryQuotaUnits: 3000 });
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    yt = fakeYoutubeData();
    seedYoutube(yt);
    aiCalls = 0;
    server.use(
      ...youtubeDataHandlers(yt),
      http.get(GROQ_MODELS, () => HttpResponse.json({ data: [] })),
      http.post(GROQ_CHAT, () => {
        aiCalls += 1;
        return HttpResponse.json({ error: { message: 'no AI call is expected here' } }, { status: 500 });
      }),
    );
    await app.get(ApiKeysService).set('youtube', yt.key);
    await app.get(ApiKeysService).set('groq', 'gsk_test-groq-key-1234');
  });
  afterEach(async () => {
    await discovery.whenIdle();
    server.resetHandlers();
  });
  afterAll(async () => {
    await discovery.whenIdle();
    await app.close();
    server.close();
  });

  const api = () => request(app.getHttpServer());
  const post = (path: string, body: unknown, cookie = admin) => api().post(`/api${path}`).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const get = (path: string, cookie = admin) => api().get(`/api${path}`).set('Cookie', cookie);
  const handMade = async (name = 'Lost empires') => (await post('/niches', { name })).body.id as string;
  const references = async (nicheId: string) => (await get(`/niches/${nicheId}`)).body.references as { sources: { seed: string; language: string }[]; videos: number };
  const searchedTerms = () => yt.calls.filter((c) => c.endpoint === 'search').map((c) => `${c.query.get('q')}|${c.query.get('relevanceLanguage')}`);
  /** Posts a search and waits for its run to end; returns the run as GET /discovery/runs shows it. */
  async function search(nicheId: string, seed: string, language: string) {
    const res = await post(`/niches/${nicheId}/reference-search`, { seed, language });
    expect(res.status).toBe(202);
    await discovery.whenIdle();
    const { recent } = (await get('/discovery/runs')).body as { recent: { id: string }[] };
    return recent.find((r) => r.id === res.body.id) as unknown as Record<string, unknown>;
  }

  it('searches only the typed term and language and attaches the candidate to the niche, without an AI draft', async () => {
    const nicheId = await handMade();
    expect((await post('/niches', { name: 'Another one' })).body.references).toEqual({ sources: [], videos: 0 });
    expect(await references(nicheId)).toEqual({ sources: [], videos: 0 });

    const started = await post(`/niches/${nicheId}/reference-search`, { seed: '  history  ', language: 'en' });
    expect(started.status).toBe(202);
    expect(started.body).toMatchObject({ trigger: 'niche', candidates: 0, error: null });
    expect(['QUEUED', 'RUNNING']).toContain(started.body.status);
    await discovery.whenIdle();

    const run = (await get('/discovery/runs')).body.latest;
    expect(run).toMatchObject({ id: started.body.id, status: 'DONE', trigger: 'niche', pairsPlanned: 1, pairsDone: 1, unitsBudget: 3000, error: null, note: null, candidates: 1 });
    // One search (100), its videos (1), one channels.list (1) and two channels x (playlistItems + videos.list).
    expect(run.unitsUsed).toBe(106);
    expect(unitsOf(yt)).toBe(106);
    expect(searchedTerms()).toEqual(['history|en']);
    expect((await prisma.discoveryRun.findUniqueOrThrow({ where: { id: run.id } })).scanned).toEqual(['history|en']);

    const [candidate] = (await get('/discovery/candidates?status=CREATED')).body;
    expect(candidate).toMatchObject({ seed: 'history', language: 'en', status: 'CREATED', createdNicheId: nicheId, draftStatus: 'skipped', draft: null, outlierCount: 1 });
    expect(candidate.samples.map((s: { videoId: string }) => s.videoId)).toEqual(['h1']);
    expect((await get('/discovery/candidates?status=NEW')).body).toEqual([]);
    // The typed term never reaches an AI.
    expect(aiCalls).toBe(0);

    expect(await references(nicheId)).toEqual({ sources: [{ seed: 'history', language: 'en' }], videos: 1 });
    // A second language is a second source; the videos of both count.
    expect(await search(nicheId, 'history', 'pt')).toMatchObject({ status: 'DONE', candidates: 1 });
    expect(await references(nicheId)).toEqual({ sources: [{ seed: 'history', language: 'en' }, { seed: 'history', language: 'pt' }], videos: 3 });
    // Staff read it; another niche is not touched.
    expect((await get(`/niches/${nicheId}`, mod)).body.references.videos).toBe(3);
    expect(await references(await handMade('Untouched'))).toEqual({ sources: [], videos: 0 });
    expect(aiCalls).toBe(0);
  });

  it('lists the reference videos to watch, best ratio first, a page at a time', async () => {
    const nicheId = await handMade();
    const list = async (query = '', cookie = mod) => get(`/niches/${nicheId}/reference-videos${query}`, cookie);
    expect((await list()).body).toEqual({ items: [], total: 0, page: 1, pageSize: 10 });
    await search(nicheId, 'history', 'pt');

    const all = (await list()).body;
    expect(all.total).toBe(2);
    expect(all.items.map((v: { videoId: string }) => v.videoId)).toEqual(['p1', 'p2']);
    expect(all.items[0]).toMatchObject({ title: 'A queda do império de Roma', url: 'https://www.youtube.com/watch?v=p1', views: 30_000, ratio: 15 });
    expect(all.items[0].thumbnail).toMatch(/^https:\/\//);
    expect((await list('?page=2&pageSize=1')).body).toMatchObject({ items: [{ videoId: 'p2' }], total: 2, page: 2, pageSize: 1 });
    expect((await list('?pageSize=51')).status).toBe(400);
    expect((await get(`/niches/${UNKNOWN}/reference-videos`)).status).toBe(404);
    expect((await api().get(`/api/niches/${nicheId}/reference-videos`)).status).toBe(401);
  });

  it('gives the channels of the niche outliers, so the automation no longer answers no_outliers', async () => {
    // seedChannel makes its niche straight in the database: a niche no Discovery candidate points to.
    const seeded = await seedChannel(app, { language: 'pt-BR' });
    await prisma.settings.update({ where: { id: 1 }, data: { automationMode: 'auto' } });
    app.get(SettingsService).invalidate();
    const plan = async () => ((await get('/automation', mod)).body.channels as { channelId: string }[]).find((c) => c.channelId === seeded.channelId);
    expect(await plan()).toMatchObject({ state: 'blocked', reason: 'no_outliers', outliersLeft: 0 });

    expect(await search(seeded.nicheId, 'history', 'pt')).toMatchObject({ status: 'DONE', candidates: 1 });
    expect(await references(seeded.nicheId)).toEqual({ sources: [{ seed: 'history', language: 'pt' }], videos: 2 });
    const after = await plan();
    expect(after).toMatchObject({ outliersLeft: 2 });
    expect((after as unknown as { reason: string | null }).reason).not.toBe('no_outliers');
  });

  it('a search that finds no outlier saves nothing and leaves the references as they were', async () => {
    const nicheId = await handMade();
    expect(await search(nicheId, 'space', 'en')).toMatchObject({ status: 'DONE', trigger: 'niche', pairsDone: 1, candidates: 0, error: null });
    expect(await references(nicheId)).toEqual({ sources: [], videos: 0 });
    expect(await prisma.nicheCandidate.count()).toBe(0);
    // A term YouTube has nothing for ends the same way.
    expect(await search(nicheId, 'nothing like this', 'en')).toMatchObject({ status: 'DONE', candidates: 0 });
    expect(await references(nicheId)).toEqual({ sources: [], videos: 0 });
  });

  it('reuses the stored spelling of a term the niche already has, whatever the case typed', async () => {
    const nicheId = await handMade();
    await search(nicheId, 'history', 'en');
    yt.calls.length = 0;
    expect(await search(nicheId, 'HiStOrY', 'en')).toMatchObject({ status: 'DONE', candidates: 1 });
    expect(searchedTerms()).toEqual(['history|en']);
    const stored = await prisma.nicheCandidate.findMany({ where: { createdNicheId: nicheId }, select: { seed: true } });
    expect(stored.map((c) => c.seed)).toEqual(['history', 'history']);
    // The same pool, refilled: one source and the same video counted once.
    expect(await references(nicheId)).toEqual({ sources: [{ seed: 'history', language: 'en' }], videos: 1 });
    // In another language the term is new, so it is kept as typed.
    yt.searches.set('History|pt', ['p1']);
    await search(nicheId, 'History', 'pt');
    const both = await references(nicheId);
    expect(both.videos).toBe(2);
    expect(both.sources.toSorted((x, y) => x.language.localeCompare(y.language))).toEqual([{ seed: 'history', language: 'en' }, { seed: 'History', language: 'pt' }]);
  });

  it('searches a term with %, _ as typed: they are not wildcards over other terms', async () => {
    await search(await handMade('First'), 'history', 'en');
    const second = await handMade('Second');
    await search(second, 'h_story', 'en');
    await search(second, 'hist%', 'en');
    expect(searchedTerms().join(' ')).toContain('h_story');
    expect(searchedTerms().join(' ')).toContain('hist%');
  });

  it('reports a rejected YouTube key on the run', async () => {
    await app.get(ApiKeysService).set('youtube', 'AIza-wrong-key-0000');
    const nicheId = await handMade();
    expect(await search(nicheId, 'history', 'en')).toMatchObject({ status: 'FAILED', error: 'youtube_key_invalid', candidates: 0 });
    expect(await references(nicheId)).toEqual({ sources: [], videos: 0 });
  });

  it('is for admins, validates the body, and answers 404 for an unknown niche and 409 while a run is active', async () => {
    const nicheId = await handMade();
    const path = `/niches/${nicheId}/reference-search`;
    const ok = { seed: 'history', language: 'en' };
    expect((await post(path, ok, mod)).status).toBe(403);
    expect((await post(path, ok, '')).status).toBe(401);

    for (const body of [{ seed: 'a', language: 'en' }, { seed: 'x'.repeat(61), language: 'en' }, { seed: 'his<tory', language: 'en' }, { seed: 'his{tory}', language: 'en' }, { seed: 'history', language: 'de' }, { seed: 'history' }, { language: 'en' }, { ...ok, nicheId }]) {
      // The body is in the failure message, to tell which one was accepted.
      expect({ body, status: (await post(path, body)).status }).toEqual({ body, status: 400 });
    }
    expect((await post('/niches/not-a-uuid/reference-search', ok)).status).toBe(400);
    expect((await post(`/niches/${UNKNOWN}/reference-search`, ok)).status).toBe(404);
    expect(await prisma.discoveryRun.count()).toBe(0);
    expect(yt.calls).toHaveLength(0);

    // One run at a time, whoever started it.
    const active = await prisma.discoveryRun.create({ data: { trigger: 'manual', status: 'RUNNING', scanned: [] } });
    const busy = await post(path, ok);
    expect(busy.status).toBe(409);
    expect(busy.body.error).toBe('discovery_running');
    await prisma.discoveryRun.update({ where: { id: active.id }, data: { status: 'DONE', finishedAt: new Date() } });
    expect((await post(path, ok)).status).toBe(202);
    await discovery.whenIdle();
    // And a niche search blocks a full run the same way: the niche run above is over, so this one starts.
    expect((await api().post('/api/discovery/runs').set('Origin', ORIGIN).set('Cookie', admin)).status).toBe(202);
    await discovery.whenIdle();
  });
});
