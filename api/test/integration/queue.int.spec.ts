import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { DeferStepError, MAX_ATTEMPTS, PermanentStepError, RetryableStepError } from '../../src/queue/job-outcome.js';
import { JobQueue } from '../../src/queue/job-queue.service.js';
import { type StepHandler, VideoWorker } from '../../src/queue/video-worker.js';
import { createTestPrisma, resetDatabase } from '../db/reset.js';
import { seedChannel, type SeededChannel } from '../fixtures/channel.js';
import { createTestApp } from '../helpers/app.js';

describe('video job queue and worker (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: JobQueue;
  let worker: VideoWorker;
  let seeded: SeededChannel;
  const calls: string[] = [];

  /** A handler that records its call and returns or throws what `impl` says. */
  const fake = (step: StepHandler['step'], impl: () => Promise<Record<string, unknown>> = async () => ({})): StepHandler => ({
    step,
    run: async ({ video }) => {
      calls.push(`${step}:${video.id}`);
      return impl();
    },
  });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    queue = app.get(JobQueue);
    worker = app.get(VideoWorker);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    calls.length = 0;
    seeded = await seedChannel(app);
    for (const step of ['SCRIPT', 'RENDER', 'UPLOAD'] as const) worker.register(fake(step));
  });
  afterAll(async () => app.close());

  async function newVideo(): Promise<string> {
    const v = await prisma.video.create({ data: { channelId: seeded.channelId, nicheNorthVersionId: seeded.northId, theme: 't', howItShouldBe: '' } });
    await prisma.$transaction((tx) => queue.enqueue(tx, v.id, 'SCRIPT'));
    return v.id;
  }
  const videoOf = (id: string) => prisma.video.findUniqueOrThrow({ where: { id }, include: { jobs: { orderBy: { createdAt: 'asc' } } } });

  it('runs a video through SCRIPT, RENDER and UPLOAD with the steps results', async () => {
    worker.register(fake('SCRIPT', async () => ({ title: 'T', script: 'S' })));
    worker.register(fake('UPLOAD', async () => ({ youtubeVideoId: 'yt1' })));
    const id = await newVideo();
    expect(await worker.runOnce()).toBe(true);
    expect((await videoOf(id)).state).toBe('SCRIPTED');
    await worker.runOnce();
    expect((await videoOf(id)).state).toBe('RENDERED');
    await worker.runOnce();
    const done = await videoOf(id);
    expect(done).toMatchObject({ state: 'UPLOADED', title: 'T', script: 'S', youtubeVideoId: 'yt1' });
    expect(done.jobs.map((j) => [j.step, j.status])).toEqual([['SCRIPT', 'DONE'], ['RENDER', 'DONE'], ['UPLOAD', 'DONE']]);
    expect(await worker.runOnce()).toBe(false);
    expect(calls).toEqual([`SCRIPT:${id}`, `RENDER:${id}`, `UPLOAD:${id}`]);
  });

  it('two concurrent claimers on separate connections never get the same job', async () => {
    const other = createTestPrisma();
    const queue2 = new JobQueue(other);
    try {
      for (let round = 0; round < 10; round++) {
        await prisma.videoJob.deleteMany();
        await newVideo();
        const [a, b] = await Promise.all([queue.claim(), queue2.claim()]);
        expect([a, b].filter(Boolean)).toHaveLength(1);
      }
      // With two due jobs, each claimer gets a different one.
      await prisma.videoJob.deleteMany();
      await newVideo();
      await newVideo();
      const [a, b] = await Promise.all([queue.claim(), queue2.claim()]);
      expect(a && b && a.id !== b.id).toBe(true);
    } finally {
      await other.$disconnect();
    }
  });

  it('a job runs once even with two workers racing', async () => {
    const id = await newVideo();
    const worker2 = new VideoWorker(queue, prisma, { workerPollMs: 1000, workerEnabled: false } as never);
    worker2.register(fake('SCRIPT'));
    const ran = await Promise.all([worker.runOnce(), worker2.runOnce()]);
    expect(ran.filter(Boolean)).toHaveLength(1);
    expect(calls.filter((c) => c === `SCRIPT:${id}`)).toHaveLength(1);
  });

  it('retries with 30 s * 2^n backoff and fails the video after 5 attempts', async () => {
    worker.register(fake('SCRIPT', async () => {
      throw new RetryableStepError('ai_unavailable', 'provider down');
    }));
    const id = await newVideo();
    let now = new Date();
    const waits: number[] = [];
    const seen: { attempts: number; status: string; lastError: string | null; state: string; dueNow: boolean }[] = [];
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      expect(await worker.runOnce(now)).toBe(true);
      const v = await videoOf(id);
      const job = v.jobs[0]!;
      const dueNow = job.status === 'PENDING' && (await worker.runOnce(now));
      seen.push({ attempts: job.attempts, status: job.status, lastError: job.lastError, state: v.state, dueNow });
      waits.push(Math.round((job.runAfter.getTime() - Date.now()) / 1000));
      now = new Date(job.runAfter.getTime() + 1);
    }
    expect(seen.slice(0, 4)).toEqual([1, 2, 3, 4].map((attempts) => ({ attempts, status: 'PENDING', lastError: 'RetryableStepError: provider down', state: 'SCRIPTING', dueNow: false })));
    expect(seen[4]).toMatchObject({ attempts: 5, status: 'DEAD' });
    waits.pop();
    expect(waits.map((w) => Math.round(w / 30) * 30)).toEqual([30, 60, 120, 240]);
    const failed = await videoOf(id);
    expect(failed).toMatchObject({ state: 'FAILED', failedStep: 'SCRIPT', failureReason: 'ai_unavailable' });
    expect(failed.jobs[0]!.status).toBe('DEAD');
  });

  it('a permanent error fails the video at once; a deferral waits without using an attempt', async () => {
    worker.register(fake('SCRIPT', async () => {
      throw new PermanentStepError('script_invalid', 'bad JSON');
    }));
    const a = await newVideo();
    await worker.runOnce();
    expect(await videoOf(a)).toMatchObject({ state: 'FAILED', failureReason: 'script_invalid', failedStep: 'SCRIPT' });

    const later = new Date(Date.now() + 3_600_000);
    worker.register(fake('SCRIPT', async () => {
      throw new DeferStepError(later, 'quota');
    }));
    const b = await newVideo();
    await worker.runOnce();
    const job = (await videoOf(b)).jobs[0]!;
    expect(job).toMatchObject({ status: 'PENDING', attempts: 0 });
    expect(job.runAfter.getTime()).toBe(later.getTime());
  });

  it('restart recovery: a RUNNING job whose lock expired is claimed again; a live lock is not', async () => {
    const id = await newVideo();
    const first = await queue.claim();
    expect(first).not.toBeNull();
    expect((await videoOf(id)).state).toBe('SCRIPTING');
    // The worker "dies": nobody finishes or extends the lock.
    expect(await queue.claim()).toBeNull();
    const afterExpiry = new Date(Date.now() + 121_000);
    expect(await worker.runOnce(afterExpiry)).toBe(true);
    const v = await videoOf(id);
    expect(v.state).toBe('SCRIPTED');
    expect(v.jobs[0]).toMatchObject({ status: 'DONE', attempts: 2 });
    // The dead worker's late finish is ignored: it no longer holds the lock.
    expect(await queue.complete(first!, { title: 'stale' })).toBe(false);
    expect((await videoOf(id)).title).toBeNull();
  });

  it('a job of a cancelled video is dropped when claimed', async () => {
    const id = await newVideo();
    await prisma.video.update({ where: { id }, data: { state: 'CANCELLED' } });
    expect(await worker.runOnce()).toBe(false);
    expect((await videoOf(id)).jobs[0]).toMatchObject({ status: 'DEAD', lastError: 'The video is CANCELLED' });
    expect(calls).toEqual([]);
  });

  it('retry after a failure resumes at the failed step (QUEUED -> RENDERING)', async () => {
    worker.register(fake('RENDER', async () => {
      throw new PermanentStepError('render_invalid', 'empty mp4');
    }));
    const id = await newVideo();
    await worker.runOnce();
    await worker.runOnce();
    expect(await videoOf(id)).toMatchObject({ state: 'FAILED', failedStep: 'RENDER' });
    await app.get((await import('../../src/videos/videos.service.js')).VideosService).retry(id);
    worker.register(fake('RENDER'));
    await worker.runOnce();
    expect((await videoOf(id)).state).toBe('RENDERED');
  });

  it('the polling loop drains due jobs when started', async () => {
    const id = await newVideo();
    worker.start(50);
    try {
      for (let i = 0; i < 100 && (await videoOf(id)).state !== 'UPLOADED'; i++) await new Promise((r) => setTimeout(r, 50));
    } finally {
      await worker.stop();
    }
    expect((await videoOf(id)).state).toBe('UPLOADED');
  });
});
