import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdeasService } from '../../src/automation/ideas.service.js';
import { ChannelsService } from '../../src/channels/channels.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { JobQueue } from '../../src/queue/job-queue.service.js';
import { VideoWorker } from '../../src/queue/video-worker.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { VideosService } from '../../src/videos/videos.service.js';
import { type ResumableYoutubePublisher, YOUTUBE_PUBLISHER } from '../../src/youtube/youtube-publisher.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_VIDEOS_DIR } from '../env.js';
import { fakeGoogleState, googleHandlers, type FakeGoogleState } from '../fakes/google.js';
import { fakeYoutube, type FakeYoutube, youtubeUploadHandlers } from '../fakes/youtube-upload.js';
import { validNorth } from '../fixtures/north.js';
import { createTestApp, loginAs, ORIGIN, setGoogleClient } from '../helpers/app.js';

const server = setupServer();

describe('A channel before its YouTube account is connected (ADR 0027)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: JobQueue;
  let admin: string;
  let mod: string;
  let nicheId: string;
  let northId: string;
  let google: FakeGoogleState;
  let yt: FakeYoutube;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
    queue = app.get(JobQueue);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    await setGoogleClient(app);
    app.get(SettingsService).invalidate();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
    await mkdir(join(TEST_VIDEOS_DIR, 'task-1'), { recursive: true });
    await writeFile(join(TEST_VIDEOS_DIR, 'task-1', 'final-1.mp4'), Buffer.alloc(1024, 7));
    google = fakeGoogleState();
    yt = fakeYoutube();
    app.get<ResumableYoutubePublisher>(YOUTUBE_PUBLISHER).chunkBytes = 256 * 1024;
    server.use(...googleHandlers(google), ...youtubeUploadHandlers(yt));
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    nicheId = (await prisma.niche.create({ data: { name: 'Calm', slug: 'calm' } })).id;
    northId = (await prisma.nicheNorth.create({ data: { ...validNorth, nicheId, version: 1 } })).id;
  });
  afterEach(() => {
    server.resetHandlers();
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await app.close();
    server.close();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
  });

  const http = () => request(app.getHttpServer());
  const send = (method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: unknown, cookie = admin) =>
    http()[method](path).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const get = (path: string, cookie = admin) => http().get(path).set('Cookie', cookie);
  const start = async (language = 'pt-br') => (await send('post', '/api/channels', { nicheId, language }).expect(201)).body as { id: string };

  /** A video that RENDER just finished: its UPLOAD job is queued. */
  async function rendered(channelId: string) {
    const v = await prisma.video.create({
      data: { channelId, nicheNorthVersionId: northId, theme: 't', howItShouldBe: '', state: 'RENDERED', title: 'Respire', description: 'd', script: 's', searchTerms: ['a'], tags: ['calma'], videoPath: 'task-1/final-1.mp4' },
    });
    await prisma.$transaction((tx) => queue.enqueue(tx, v.id, 'UPLOAD'));
    return v.id;
  }

  /** Connects a YouTube account through the whole OAuth flow; returns where the callback sent the browser. */
  async function connect(youtube = { id: 'UC_calm', title: 'Calma no YouTube' }, language = 'en', niche = nicheId) {
    const res = await send('post', '/api/channels/connect', { nicheId: niche, language }).expect(200);
    const state = new URL(res.body.url).searchParams.get('state')!;
    google.codes.set('code', { accessToken: 'access-1', refreshToken: 'refresh-1' });
    google.channels.set('access-1', youtube);
    return (await get(`/api/channels/oauth/callback?code=code&state=${state}`)).headers.location as string;
  }

  it('an admin starts it with a language: no account, no token state, once per channel', async () => {
    await send('post', '/api/channels', { nicheId, language: 'pt-BR' }, mod).expect(403);
    await send('post', '/api/channels', { nicheId: '00000000-0000-4000-8000-000000000000', language: 'pt-BR' }).expect(404);
    const both = await Promise.all([send('post', '/api/channels', { nicheId, language: 'pt-br' }), send('post', '/api/channels', { nicheId, language: 'en' })]);
    expect(both.map((r) => r.status).toSorted()).toEqual([201, 409]);
    const made = both.find((r) => r.status === 201)!.body;
    expect(made).toMatchObject({ youtubeChannelId: null, connected: false, tokenState: null, connectedAt: null, expiresAt: null, title: 'Calm', active: true });
    expect((await get('/api/channels', mod)).body).toHaveLength(1);
    // Nothing to reconnect or disconnect, and the hourly job leaves it alone.
    await send('post', `/api/channels/${made.id}/reconnect`).expect(409);
    await send('delete', `/api/channels/${made.id}`).expect(409);
    expect(await app.get(ChannelsService).refreshTokenStates()).toBe(0);
    const tree = (await get('/api/themes/tree?page=1&pageSize=50', mod)).body;
    expect(tree.items[0].channel.youtube).toMatchObject({ connected: false, tokenState: null, active: true });
    expect((await get('/api/overview', mod)).body.counts.channels).toBe(0);
  });

  it('makes videos; the upload waits untouched, other steps do not', async () => {
    const { id } = await start();
    const video = (await send('post', '/api/videos', { channelId: id, theme: 'Respirar', howItShouldBe: '' }, mod).expect(201)).body;
    const claimed = await queue.claim();
    expect(claimed).toMatchObject({ videoId: video.id, step: 'SCRIPT' });

    const waiting = await rendered(id);
    expect(await queue.claim()).toBeNull();
    const view = (await get(`/api/videos/${waiting}`)).body;
    expect(view).toMatchObject({ state: 'RENDERED', waitingForYoutube: true, jobs: [expect.objectContaining({ step: 'UPLOAD', status: 'PENDING', attempts: 0 })] });
    expect((await get('/api/overview')).body.counts.videosInProgress).toBe(1);
    // It can be given up, then deleted.
    await send('delete', `/api/videos/${waiting}`).expect(409);
    await send('post', `/api/videos/${waiting}/cancel`, {}, mod).expect(200);
    await send('delete', `/api/videos/${waiting}`).expect(204);
  });

  it('connecting fills the same row in its own language and then posts what waited, private', async () => {
    const { id } = await start('pt-BR');
    await send('patch', `/api/channels/${id}`, { publicSlug: 'calma' }).expect(200);
    const video = await rendered(id);
    expect(await connect(undefined, 'en')).toContain('result=connected');

    const rows = await prisma.youtubeChannel.findMany();
    expect(rows).toHaveLength(1);
    // The page keeps its name; the language stays the one the content was made in.
    expect(rows[0]).toMatchObject({ id, youtubeChannelId: 'UC_calm', title: 'Calma no YouTube', pageName: 'Calm', language: 'pt-BR', publicSlug: 'calma', active: true });
    expect(await app.get(VideoWorker).runOnce()).toBe(true);
    expect(await prisma.video.findUniqueOrThrow({ where: { id: video } })).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1' });
    expect(yt.sessions[0]!.metadata).toMatchObject({ status: { privacyStatus: 'private' }, snippet: { defaultLanguage: 'pt-BR' } });
  });

  it('a YouTube account of another channel is refused and the waiting video stays', async () => {
    const other = (await prisma.niche.create({ data: { name: 'Other', slug: 'other' } })).id;
    expect(await connect({ id: 'UC_taken', title: 'Taken' }, 'en', other)).toContain('result=connected');
    const { id } = await start();
    await rendered(id);
    expect(await connect({ id: 'UC_taken', title: 'Taken' })).toContain('reason=channel_taken');
    expect(await prisma.youtubeChannel.findUniqueOrThrow({ where: { id } })).toMatchObject({ youtubeChannelId: null });
    expect(await queue.claim()).toBeNull();
  });

  it('a cancel that lost the race to the worker does not mark an upload under way as cancelled', async () => {
    const { id } = await start();
    const video = await rendered(id);
    const videos = app.get(VideosService);
    // The worker takes the video between the read and the write of the cancel.
    const real = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(((fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
      real(async (tx) => {
        const read = tx.video.findUnique.bind(tx.video);
        vi.spyOn(tx.video, 'findUnique').mockImplementationOnce((async (args: Parameters<typeof read>[0]) => {
          const row = await read(args);
          await prisma.video.update({ where: { id: video }, data: { state: 'UPLOADING' } });
          return row;
        }) as never);
        return fn(tx);
      })) as never);
    await expect(videos.cancel(video)).rejects.toMatchObject({ code: 'invalid_state' });
    expect(await prisma.video.findUniqueOrThrow({ where: { id: video } })).toMatchObject({ state: 'UPLOADING' });
  });

  it('the language changes only while nothing was written in it; the name follows the channel', async () => {
    const { id } = await start('pt-BR');
    expect((await send('patch', `/api/channels/${id}`, { language: 'es' }).expect(200)).body.language).toBe('es');
    await send('patch', `/api/niches/${nicheId}`, { name: 'Calma Total' }).expect(200);
    expect((await get('/api/channels')).body[0].title).toBe('Calma Total');
    await rendered(id);
    await send('patch', `/api/channels/${id}`, { language: 'en' }).expect(409);
  });

  it('the public page works without an account, with nothing new in it', async () => {
    const { id } = await start();
    await http().get('/api/public/blog/calma').expect(404);
    await send('patch', `/api/channels/${id}`, { publicSlug: 'calma' }).expect(200);
    await send('put', `/api/channels/${id}/offers`, { offers: [{ kind: 'paid', title: 'Course', text: 't', button: 'Buy', url: 'https://pay.example.com/x', price: '10' }] });
    const page = (await http().get('/api/public/blog/calma').expect(200)).body;
    // Paid cards still need an identified seller.
    expect(page).toMatchObject({ title: 'Calm', youtubeChannelId: null, items: [], product: null, offers: { items: [] } });
  });

  it('automation: not scheduled, but a video can be asked now even with one waiting', async () => {
    const { id } = await start();
    const ideas = app.get(IdeasService);
    await app.get(SettingsService).update({ automationMode: 'auto' });
    expect(await ideas.tick()).toEqual([]);
    expect((await ideas.view()).channels).toEqual([expect.objectContaining({ channelId: id, state: 'blocked', reason: 'unconnected' })]);
    await rendered(id);
    // No outliers here: the answer is about them, not about the connection or the waiting video.
    expect(await ideas.makeNow(id)).toEqual({ result: 'no_outliers' });
  });

  it('the channel can be deleted while its row holds nothing public and no video', async () => {
    const { id } = await start();
    await send('patch', `/api/channels/${id}`, { publicSlug: 'calma' }).expect(200);
    await send('delete', `/api/niches/${nicheId}`).expect(409);
    await send('patch', `/api/channels/${id}`, { publicSlug: null }).expect(200);
    await prisma.video.create({ data: { channelId: id, nicheNorthVersionId: northId, theme: 't', howItShouldBe: '', state: 'CANCELLED', searchTerms: [], tags: [] } });
    await send('delete', `/api/niches/${nicheId}`).expect(409);
    await prisma.video.deleteMany();
    await send('delete', `/api/niches/${nicheId}`).expect(204);
    expect(await prisma.youtubeChannel.count()).toBe(0);
  });
});
