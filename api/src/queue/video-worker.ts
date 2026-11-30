import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { AppConfig } from '../config/app-config.service.js';
import type { NicheNorth, Video, VideoStep, YoutubeChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decideOutcome, errorText, RetryableStepError } from './job-outcome.js';
import { type ClaimedJob, JobQueue, LOCK_MS, type VideoStepResult } from './job-queue.service.js';

export type WorkVideo = Video & { channel: YoutubeChannel; north: NicheNorth };

export interface StepContext {
  job: ClaimedJob;
  video: WorkVideo;
}

/** Runs one step of a video. Throws PermanentStepError, RetryableStepError or DeferStepError to steer the queue. */
export interface StepHandler {
  readonly step: VideoStep;
  run(ctx: StepContext): Promise<VideoStepResult>;
}

/**
 * The queue worker, inside the API process (ADR 0008): one job at a time, polling every WORKER_POLL_MS.
 * Off under NODE_ENV=test unless start() is called; tests usually call runOnce().
 */
@Injectable()
export class VideoWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VideoWorker.name);
  private readonly handlers = new Map<VideoStep, StepHandler>();
  private timer: NodeJS.Timeout | null = null;
  private busy: Promise<unknown> | null = null;

  constructor(
    private readonly queue: JobQueue,
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  /** Each step module registers its handler; a later registration replaces the earlier one (tests use fakes). */
  register(handler: StepHandler): void {
    this.handlers.set(handler.step, handler);
  }

  onApplicationBootstrap(): void {
    if (this.config.workerEnabled) this.start();
  }

  async onModuleDestroy(): Promise<void> {
    await this.stop();
  }

  start(pollMs = this.config.workerPollMs): void {
    if (this.timer) return;
    this.logger.log(`Video worker started (every ${pollMs} ms)`);
    this.timer = setInterval(() => void this.tick(), pollMs);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.busy;
  }

  private async tick(): Promise<void> {
    if (this.busy) return;
    const run = (async () => {
      // Drain what is due, one job at a time.
      while (this.timer && (await this.runOnce())) {
        // next job
      }
    })().catch((err: unknown) => this.logger.error(`Worker tick failed: ${errorText(err)}`));
    this.busy = run;
    await run;
    this.busy = null;
  }

  /** Claims and runs one due job. False when none was due. */
  async runOnce(now = new Date()): Promise<boolean> {
    const job = await this.queue.claim(now);
    if (!job) return false;
    await this.execute(job);
    return true;
  }

  async execute(job: ClaimedJob): Promise<void> {
    const beat = setInterval(() => void this.queue.heartbeat(job).catch(() => undefined), LOCK_MS / 3);
    let result: VideoStepResult;
    try {
      const handler = this.handlers.get(job.step);
      if (!handler) throw new RetryableStepError(`${job.step.toLowerCase()}_failed`, `No handler for ${job.step}`);
      const video = await this.prisma.video.findUniqueOrThrow({ where: { id: job.videoId }, include: { channel: true, north: true } });
      result = await handler.run({ job, video });
    } catch (err) {
      clearInterval(beat);
      const outcome = decideOutcome(err, job.step, job.attempt, new Date());
      if (outcome.kind !== 'dead') this.logger.warn(`Job ${job.step} of video ${job.videoId} (attempt ${job.attempt}): ${outcome.error}`);
      await this.queue.fail(job, outcome);
      return;
    }
    clearInterval(beat);
    try {
      await this.queue.complete(job, result);
    } catch (err) {
      // The step's work is done; a failed commit is not a step failure. The lock expires and the job is reclaimed,
      // and the step (which keeps what it did: task id, YouTube id) finishes without redoing it.
      this.logger.error(`Could not complete ${job.step} of video ${job.videoId}; it will be reclaimed when its lock expires: ${errorText(err)}`);
    }
  }
}
