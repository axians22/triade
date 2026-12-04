import { rm } from 'node:fs/promises';
import type { INestApplication } from '@nestjs/common';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { VideoWorker } from '../../src/queue/video-worker.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { RenderStep } from '../../src/steps/render.step.js';
import { type ResumableYoutubePublisher, YOUTUBE_PUBLISHER } from '../../src/youtube/youtube-publisher.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_GOOGLE_CLIENT, TEST_KEYS_FILE, TEST_VIDEOS_DIR } from '../env.js';
import { factoryHandlers, fakeFactory, renderedFile } from '../fakes/factory.js';
import { fakeGoogleState, googleHandlers } from '../fakes/google.js';
import { fakeYoutube, youtubeUploadHandlers } from '../fakes/youtube-upload.js';
import { validNorth } from '../fixtures/north.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';
import { GoogleClientService } from '../../src/google/google-client.service.js';

const GROQ_CHAT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODELS = 'https://api.groq.com/openai/v1/models';
const server = setupServer();

const scriptAnswer = {
  title: 'Breathe after a long day',
  description: 'Ten calm minutes.',
  script: `Opening. ${'calm '.repeat(1000)}`,
  searchTerms: ['ocean waves', 'forest path', 'sunset sky'],
  tags: ['calm', 'breathing'],
};
const completion = (content: string) => ({
  id: 'c1', object: 'chat.completion', created: 1, model: 'openai/gpt-oss-120b',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
  usage: { prompt_tokens: 500, completion_tokens: 3000, total_tokens: 3500 },
});

/**
 * The whole Phase 1 flow through the HTTP API, as the panel drives it: an admin sets keys and settings, creates a
 * niche with its north and connects a channel (Google faked); a moderator asks for a video; the worker runs SCRIPT
 * (AI faked), RENDER (MoneyPrinterTurbo faked) and UPLOAD (YouTube faked) and the video ends UPLOADED, private.
 */
describe('pipeline end to end (real database, every outside service faked)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let worker: VideoWorker;
  let admin: string;
  let mod: string;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
    worker = app.get(VideoWorker);
    app.get(RenderStep).pollMs = 5;
    app.get(RenderStep).timeoutMs = 2000;
    app.get<ResumableYoutubePublisher>(YOUTUBE_PUBLISHER).chunkBytes = 256 * 1024;
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(GoogleClientService).invalidate();
    app.get(SettingsService).invalidate();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
    await rm(TEST_KEYS_FILE, { force: true });
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
  });
  afterEach(() => server.resetHandlers());
  afterAll(async () => {
    await app.close();
    server.close();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
  });

  const api = () => request(app.getHttpServer());
  const send = (method: 'post' | 'put', path: string, body: unknown, cookie = admin) => api()[method](path).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);
  const get = (path: string, cookie = admin) => api().get(path).set('Cookie', cookie);

  it('takes a typed theme to a private YouTube upload', async () => {
    // Admin: the Google OAuth client, keys (all encrypted in the database), settings, niche + north.
    expect((await send('put', '/api/admin/google-client', TEST_GOOGLE_CLIENT)).status).toBe(200);
    expect((await send('put', '/api/admin/keys/groq', { key: 'gsk_test-groq-key-1234' })).status).toBe(200);
    expect((await send('put', '/api/admin/keys/pexels', { key: 'pexels-secret-key-1111' })).status).toBe(200);
    expect((await send('put', '/api/admin/settings', { aiProviderOrder: ['groq'], videoFormat: 'long', voiceProvider: 'edge', voiceName: 'en-US-AriaNeural' })).status).toBe(200);
    const niche = await send('post', '/api/niches', { name: 'Calm evenings', north: validNorth });
    expect(niche.status).toBe(201);
    expect(niche.body.north.version).toBe(1);

    // Admin: connect the channel through Google's consent round trip.
    const google = fakeGoogleState();
    google.codes.set('code-1', { accessToken: 'access-1', refreshToken: 'refresh-token-1' });
    google.channels.set('access-1', { id: 'UC_e2e', title: 'Calm Evenings EN' });
    server.use(...googleHandlers(google));
    const connect = await send('post', '/api/channels/connect', { nicheId: niche.body.id, language: 'en' });
    expect(connect.status).toBe(200);
    const state = new URL(connect.body.url).searchParams.get('state')!;
    const back = await api().get('/api/channels/oauth/callback').query({ code: 'code-1', state }).set('Cookie', admin);
    expect(back.headers.location).toMatch(/\/channels\/[\w-]+\/settings\?result=connected$/);
    server.resetHandlers();
    const channels = await get('/api/channels', mod);
    expect(channels.body).toHaveLength(1);
    expect(channels.body[0]).toMatchObject({ title: 'Calm Evenings EN', nicheName: 'Calm evenings', language: 'en', tokenState: 'connected', active: true });

    // Moderator: ask for the video.
    const created = await send('post', '/api/videos', { channelId: channels.body[0].id, theme: 'Breathing after work', howItShouldBe: 'Warm and slow' }, mod);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ state: 'QUEUED', northVersion: 1 });
    const id: string = created.body.id;

    // Worker, SCRIPT: the free AI writes from the north.
    server.use(
      http.get(GROQ_MODELS, () => HttpResponse.json({ data: [] })),
      http.post(GROQ_CHAT, () => HttpResponse.json(completion(JSON.stringify(scriptAnswer)))),
    );
    expect(await worker.runOnce()).toBe(true);
    expect((await get(`/api/videos/${id}`, mod)).body).toMatchObject({ state: 'SCRIPTED', title: scriptAnswer.title, searchTerms: scriptAnswer.searchTerms });
    server.resetHandlers();

    // Worker, RENDER: MoneyPrinterTurbo gets the script and terms and leaves an MP4 in the shared folder.
    const factory = fakeFactory();
    factory.nextTask = { id: 'task-e2e', sequence: [{ state: 4, progress: 50 }, { state: 1, progress: 100, videos: [await renderedFile('task-e2e', 300 * 1024)] }] };
    server.use(...factoryHandlers(factory));
    expect(await worker.runOnce()).toBe(true);
    expect((await get(`/api/videos/${id}`, mod)).body.state).toBe('RENDERED');
    expect(factory.created[0]).toMatchObject({ video_subject: scriptAnswer.title, video_script: scriptAnswer.script.trim(), voice_name: 'en-US-AriaNeural' });
    server.resetHandlers();

    // Worker, UPLOAD: resumable, private.
    const yt = fakeYoutube();
    yt.refresh.set('refresh-token-1', { accessToken: 'access-2' });
    server.use(...youtubeUploadHandlers(yt));
    expect(await worker.runOnce()).toBe(true);

    const done = await get(`/api/videos/${id}`, mod);
    expect(done.body).toMatchObject({ state: 'UPLOADED', youtubeVideoId: 'yt-video-1', failureReason: null });
    expect(done.body.uploadedAt).toEqual(expect.any(String));
    expect(done.body.jobs.map((j: { step: string; status: string }) => [j.step, j.status])).toEqual([['SCRIPT', 'DONE'], ['RENDER', 'DONE'], ['UPLOAD', 'DONE']]);
    expect(yt.sessions[0]!.metadata).toMatchObject({ snippet: { title: scriptAnswer.title }, status: { privacyStatus: 'private' } });
    expect(yt.received).toBe(300 * 1024);
    // Nothing left to do.
    expect(await worker.runOnce()).toBe(false);
    const list = await get('/api/videos', mod);
    expect(list.body.items[0]).toMatchObject({ id, state: 'UPLOADED' });
  });
});
