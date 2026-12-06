import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { IdeasService } from '../../src/ideas/ideas.service.js';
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
import { VIDEO_TEXT } from '../fixtures/channel.js';
import { ABOUT } from '../fixtures/about.js';
import { createTestApp, ORIGIN, setGoogleClient, startConsent } from '../helpers/app.js';

const server = setupServer();

describe('A channel before its YouTube account is connected (ADR 0027)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: JobQueue;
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
  const send = (method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: unknown) =>
    http()[method](path).set('Origin', ORIGIN).send(body as object);
  const get = (path: string) => http().get(path);
  const start = async (language = 'pt-br', name = 'Calm') => (await send('post', '/api/channels', { name, language, about: ABOUT }).expect(201)).body as { id: string };

  /** A video that RENDER just finished: its UPLOAD job is queued. */
  async function rendered(channelId: string) {
    const v = await prisma.video.create({
      data: { channelId, ...VIDEO_TEXT, topic: 't', howItShouldBe: '', state: 'RENDERED', title: 'Respire', description: 'd', script: 's', searchTerms: ['a'], tags: ['calma'], videoPath: 'task-1/final-1.mp4' },
    });
    await prisma.$transaction((tx) => queue.enqueue(tx, v.id, 'UPLOAD'));
    return v.id;
  }

  /** Connects a YouTube account through the whole OAuth flow; returns where the callback sent the browser. */
  async function connect(channelId: string, youtube = { id: 'UC_calm', title: 'Calma no YouTube' }) {
    const { state, cookie } = await startConsent(app, `/api/channels/${channelId}/connect`, {});
    google.codes.set('code', { accessToken: 'access-1', refreshToken: 'refresh-1' });
    google.channels.set('access-1', youtube);
    return (await get(`/api/channels/oauth/callback?code=code&state=${state}`).set('Cookie', cookie)).headers.location as string;
  }

  it('is created without an account: no token state, nothing to disconnect', async () => {
    const made = (await send('post', '/api/channels', { name: 'Calm', language: 'pt-br' }).expect(201)).body;
    expect(made).toMatchObject({ language: 'pt-BR', about: '', youtubeChannelId: null, youtubeTitle: null, connected: false, tokenState: null, connectedAt: null, expiresAt: null, active: true });
    await send('delete', `/api/channels/${made.id}/youtube`).expect(409);
    expect(await app.get(ChannelsService).refreshTokenStates()).toBe(0);
    expect((await get('/api/channels?attention=true')).body.total).toBe(0);
  });

  it('makes videos; the upload waits untouched, other steps do not', async () => {
    const { id } = await start();
    const video = (await send('post', '/api/videos', { channelId: id, topic: 'Respirar', howItShouldBe: '' }).expect(201)).body;
    const claimed = await queue.claim();
    expect(claimed).toMatchObject({ videoId: video.id, step: 'SCRIPT' });

    const waiting = await rendered(id);
    expect(await queue.claim()).toBeNull();
    const view = (await get(`/api/videos/${waiting}`)).body;
    expect(view).toMatchObject({ state: 'RENDERED', waitingForYoutube: true, jobs: [expect.objectContaining({ step: 'UPLOAD', status: 'PENDING', attempts: 0 })] });
    // It can be given up, then deleted.
    await send('delete', `/api/videos/${waiting}`).expect(409);
    await send('post', `/api/videos/${waiting}/cancel`, {}).expect(200);
    await send('delete', `/api/videos/${waiting}`).expect(204);
  });

  it('connecting posts what waited, private, in the language of the channel', async () => {
    const { id } = await start('pt-BR');
    const video = await rendered(id);
    expect(await connect(id)).toContain('result=connected');
    expect(await prisma.channel.findUniqueOrThrow({ where: { id } })).toMatchObject({ youtubeChannelId: 'UC_calm', youtubeTitle: 'Calma no YouTube', name: 'Calm', language: 'pt-BR', active: true });
    expect(await app.get(VideoWorker).runOnce()).toBe(true);
    expect(await prisma.video.findUniqueOrThrow({ where: { id: video } })).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1' });
    expect(yt.sessions[0]!.metadata).toMatchObject({ status: { privacyStatus: 'private' }, snippet: { defaultLanguage: 'pt-BR' } });
  });

  it('a YouTube account of another channel is refused and the waiting video stays', async () => {
    const other = await start('en', 'Other');
    expect(await connect(other.id, { id: 'UC_taken', title: 'Taken' })).toContain('result=connected');
    const { id } = await start();
    await rendered(id);
    expect(await connect(id, { id: 'UC_taken', title: 'Taken' })).toContain('reason=channel_taken');
    expect(await prisma.channel.findUniqueOrThrow({ where: { id } })).toMatchObject({ youtubeChannelId: null });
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

  it('the language changes only while nothing was written in it, and another one drops the voice and identity', async () => {
    const { id } = await start('pt-BR');
    await prisma.channel.update({ where: { id }, data: { voiceName: 'pt-BR-FranciscaNeural' } });
    expect((await send('patch', `/api/channels/${id}`, { language: 'pt-PT' }).expect(200)).body.voiceName).toBe('pt-BR-FranciscaNeural');
    expect((await send('patch', `/api/channels/${id}`, { language: 'es' }).expect(200)).body).toMatchObject({ language: 'es', voiceName: null });
    await rendered(id);
    await send('patch', `/api/channels/${id}`, { language: 'en' }).expect(409);
    expect((await send('patch', `/api/channels/${id}`, { name: 'Calma Total' }).expect(200)).body.name).toBe('Calma Total');
  });

  it('a video can be asked from a reference even with one waiting for YouTube', async () => {
    const { id } = await start();
    const ideas = app.get(IdeasService);
    await rendered(id);
    // No outliers here: the answer is about them, not about the connection or the waiting video.
    expect(await ideas.next(id)).toEqual({ blocked: 'no_outliers', outliersLeft: 0 });
    await send('patch', `/api/channels/${id}`, { about: '' }).expect(200);
    expect(await ideas.next(id)).toEqual({ blocked: 'no_about', outliersLeft: 0 });
  });

  it('the channel can be deleted while it holds no video', async () => {
    const { id } = await start();
    await prisma.video.create({ data: { channelId: id, ...VIDEO_TEXT, topic: 't', howItShouldBe: '', state: 'CANCELLED', searchTerms: [], tags: [] } });
    expect((await send('delete', `/api/channels/${id}`).expect(409)).body.error).toBe('channel_in_use');
    await prisma.video.deleteMany();
    await send('delete', `/api/channels/${id}`).expect(204);
    expect(await prisma.channel.count()).toBe(0);
  });
});
