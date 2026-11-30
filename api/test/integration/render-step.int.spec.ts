import { readFile, rm } from 'node:fs/promises';
import type { INestApplication } from '@nestjs/common';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiKeysService } from '../../src/keys/api-keys.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { JobQueue } from '../../src/queue/job-queue.service.js';
import { VideoWorker } from '../../src/queue/video-worker.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { RenderStep } from '../../src/steps/render.step.js';
import { resetDatabase } from '../db/reset.js';
import { TEST_KEYS_FILE, TEST_VIDEOS_DIR } from '../env.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { factoryHandlers, fakeFactory, type FakeFactory, renderedFile } from '../fakes/factory.js';
import { createTestApp } from '../helpers/app.js';

const server = setupServer();
const PROCESSING = { state: 4, progress: 50 };

describe('RENDER step (real database, faked MoneyPrinterTurbo)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let worker: VideoWorker;
  let seeded: SeededChannel;
  let factory: FakeFactory;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
    worker = app.get(VideoWorker);
    const step = app.get(RenderStep);
    step.pollMs = 5;
    step.timeoutMs = 2000;
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(SettingsService).invalidate();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
    await rm(TEST_KEYS_FILE, { force: true });
    factory = fakeFactory();
    server.use(...factoryHandlers(factory));
    seeded = await seedChannel(app, { language: 'es' });
    await app.get(ApiKeysService).set('pexels', 'pexels-secret-key-1111');
  });
  afterEach(() => server.resetHandlers());
  afterAll(async () => {
    await app.close();
    server.close();
    await rm(TEST_VIDEOS_DIR, { recursive: true, force: true });
  });

  /** A video that finished SCRIPT, with its RENDER job due. */
  async function scriptedVideo(extra: { factoryTaskId?: string } = {}) {
    const v = await prisma.video.create({
      data: {
        channelId: seeded.channelId, nicheNorthVersionId: seeded.northId, theme: 't', howItShouldBe: '', state: 'SCRIPTED',
        title: 'Respira', script: 'Hola. Respira despacio.', searchTerms: ['ocean', 'forest', 'sky'], description: 'd', ...extra,
      },
    });
    await prisma.$transaction((tx) => app.get(JobQueue).enqueue(tx, v.id, 'RENDER'));
    return v.id;
  }
  const videoOf = (id: string) => prisma.video.findUniqueOrThrow({ where: { id }, include: { jobs: true } });

  it('creates the task, polls it to the end and stores the MP4 path; the keys file has the admin key', async () => {
    await app.get(SettingsService).update({ videoFormat: 'long', voiceProvider: 'edge', voiceName: 'es-ES-ElviraNeural' });
    factory.nextTask = { id: 'task-1', sequence: [PROCESSING, PROCESSING, { state: 1, progress: 100, videos: [await renderedFile('task-1')] }] };
    const id = await scriptedVideo();
    expect(await worker.runOnce()).toBe(true);

    const v = await videoOf(id);
    expect(v).toMatchObject({ state: 'RENDERED', factoryTaskId: 'task-1', videoPath: 'task-1/final-1.mp4' });
    expect(v.jobs.find((j) => j.step === 'UPLOAD')).toMatchObject({ status: 'PENDING' });
    expect(factory.created).toEqual([expect.objectContaining({
      video_subject: 'Respira', video_script: 'Hola. Respira despacio.', video_terms: ['ocean', 'forest', 'sky'],
      video_aspect: '16:9', video_language: 'es', voice_name: 'es-ES-ElviraNeural', video_source: 'pexels', subtitle_enabled: true,
    })]);
    expect(factory.polls).toEqual(['task-1', 'task-1', 'task-1']);
    expect(JSON.parse(await readFile(TEST_KEYS_FILE, 'utf8'))).toEqual({ pexels: 'pexels-secret-key-1111' });
  });

  it('a Short is 9:16 and Kokoro voices get the kokoro: prefix', async () => {
    await app.get(SettingsService).update({ videoFormat: 'short', voiceProvider: 'kokoro', voiceName: 'ef_dora' });
    factory.nextTask = { id: 'task-s', sequence: [{ state: 1, videos: [await renderedFile('task-s')] }] };
    await scriptedVideo();
    await worker.runOnce();
    expect(factory.created[0]).toMatchObject({ video_aspect: '9:16', voice_name: 'kokoro:ef_dora' });
  });

  it('after a restart during RENDER it polls the same task instead of creating another', async () => {
    factory.tasks.set('task-old', [PROCESSING, { state: 1, videos: [await renderedFile('task-old')] }]);
    const id = await scriptedVideo({ factoryTaskId: 'task-old' });
    // The previous worker died holding the job: its lock expired.
    await prisma.video.update({ where: { id }, data: { state: 'RENDERING' } });
    await prisma.videoJob.updateMany({ where: { videoId: id }, data: { status: 'RUNNING', attempts: 1, lockedUntil: new Date(Date.now() - 1000) } });
    expect(await worker.runOnce()).toBe(true);
    expect(factory.created).toHaveLength(0);
    expect(factory.polls).toEqual(['task-old', 'task-old']);
    expect(await videoOf(id)).toMatchObject({ state: 'RENDERED', videoPath: 'task-old/final-1.mp4' });
  });

  it('a failed factory task is retried with a new task; a forgotten task too', async () => {
    factory.nextTask = { id: 'task-f', sequence: [{ state: -1, failed_stage: 'materials', error: 'no footage' }] };
    const id = await scriptedVideo();
    await worker.runOnce();
    let v = await videoOf(id);
    expect(v).toMatchObject({ state: 'RENDERING', factoryTaskId: null });
    expect(v.jobs[0]).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'RetryableStepError: The factory failed: materials: no footage' });

    const lost = await scriptedVideo({ factoryTaskId: 'task-gone' });
    await worker.runOnce(new Date(Date.now() + 10_000_000)); // the first video is due again too; take the oldest first
    await worker.runOnce(new Date(Date.now() + 10_000_000));
    v = await videoOf(lost);
    expect(v.factoryTaskId).toBeNull();
    expect(v.jobs[0]).toMatchObject({ status: 'PENDING', attempts: 1 });
  });

  it('a factory that is down is retried and fails the video as factory_unavailable after 5 attempts', async () => {
    const id = await scriptedVideo();
    let now = new Date();
    for (let i = 0; i < 5; i++) {
      await worker.runOnce(now);
      now = new Date(now.getTime() + 3_600_000);
    }
    expect(await videoOf(id)).toMatchObject({ state: 'FAILED', failedStep: 'RENDER', failureReason: 'factory_unavailable' });
  });

  it('an empty MP4 fails the video with render_invalid', async () => {
    factory.nextTask = { id: 'task-e', sequence: [{ state: 1, videos: [await renderedFile('task-e', 0)] }] };
    const id = await scriptedVideo();
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'FAILED', failureReason: 'render_invalid', factoryTaskId: null });
  });

  it('a path outside the videos volume fails the video with render_invalid', async () => {
    factory.nextTask = { id: 'task-x', sequence: [{ state: 1, videos: ['/tasks/../../etc/passwd.mp4'] }] };
    const id = await scriptedVideo();
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'FAILED', failureReason: 'render_invalid' });
  });

  it('a render that takes too long keeps its task id for the next attempt', async () => {
    factory.nextTask = { id: 'task-slow', sequence: [PROCESSING] };
    const step = app.get(RenderStep);
    step.timeoutMs = 30;
    try {
      const id = await scriptedVideo();
      await worker.runOnce();
      const v = await videoOf(id);
      expect(v).toMatchObject({ state: 'RENDERING', factoryTaskId: 'task-slow' });
      expect(v.jobs[0]!.lastError).toMatch(/taking too long/);
    } finally {
      step.timeoutMs = 2000;
    }
  });

  it('without a Pexels or Pixabay key the video fails with stock_key_missing', async () => {
    await app.get(ApiKeysService).remove('pexels');
    const id = await scriptedVideo();
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'FAILED', failureReason: 'stock_key_missing' });
    expect(factory.created).toHaveLength(0);
  });
});
