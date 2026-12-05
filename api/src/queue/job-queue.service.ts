import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type VideoStep } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canTransition, DONE_STATE, NEXT_STEP, RUNNING_STATE } from '../videos/video-state.js';
import type { JobOutcome } from './job-outcome.js';

/** How long a claim holds a job without a heartbeat; after that the job counts as abandoned. */
export const LOCK_MS = 120_000;

export interface ClaimedJob {
  id: string;
  videoId: string;
  step: VideoStep;
  /** This attempt's number, 1-based. */
  attempt: number;
  /** Proves this claim still owns the job when it finishes. */
  lockToken: string;
}

/** What a finished step writes on the video (besides the state). */
export type VideoStepResult = Prisma.VideoUncheckedUpdateInput;

type Tx = Prisma.TransactionClient;

/** The video job queue in Postgres (ADR 0008): claim with FOR UPDATE SKIP LOCKED, lock with expiry, retries. */
@Injectable()
export class JobQueue {
  private readonly logger = new Logger(JobQueue.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Queues a step (or re-arms it: back to PENDING with no attempts). Runs inside the caller's transaction. */
  async enqueue(tx: Tx, videoId: string, step: VideoStep, runAfter = new Date()): Promise<void> {
    const fresh = { status: 'PENDING' as const, attempts: 0, runAfter, lockedUntil: null, lockedBy: null, lastError: null };
    await tx.videoJob.upsert({ where: { videoId_step: { videoId, step } }, create: { videoId, step, ...fresh }, update: fresh });
  }

  /**
   * Claims the next due job: PENDING with runAfter passed, or RUNNING with an expired lock (its worker died).
   * Concurrent claimers never get the same job (SKIP LOCKED). The video moves to the step's running state in the
   * same transaction; a job whose video cannot run it (cancelled, already done) is marked DEAD and skipped.
   */
  async claim(now = new Date(), lockMs = LOCK_MS): Promise<ClaimedJob | null> {
    for (;;) {
      const result = await this.prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string; video_id: string; step: VideoStep; attempts: number }[]>`
          SELECT id, video_id, step, attempts FROM video_jobs
          WHERE ((status = 'PENDING' AND run_after <= ${now})
             OR (status = 'RUNNING' AND locked_until < ${now}))
            -- An upload waits, untouched, while its channel has no YouTube account (ADR 0027).
            AND NOT (step = 'UPLOAD' AND EXISTS (
              SELECT 1 FROM videos v JOIN youtube_channels c ON c.id = v.channel_id
              WHERE v.id = video_jobs.video_id AND c.youtube_channel_id IS NULL))
          ORDER BY run_after, created_at
          LIMIT 1
          FOR UPDATE SKIP LOCKED`;
        const row = rows[0];
        if (!row) return null;
        const video = await tx.video.findUniqueOrThrow({ where: { id: row.video_id }, select: { state: true } });
        const running = RUNNING_STATE[row.step];
        if (video.state !== running && !canTransition(video.state, running)) {
          await tx.videoJob.update({ where: { id: row.id }, data: { status: 'DEAD', lockedUntil: null, lockedBy: null, lastError: `The video is ${video.state}` } });
          return 'skipped' as const;
        }
        if (video.state !== running) await tx.video.update({ where: { id: row.video_id }, data: { state: running } });
        const lockToken = randomUUID();
        const attempt = row.attempts + 1;
        await tx.videoJob.update({
          where: { id: row.id },
          data: { status: 'RUNNING', attempts: attempt, lockedUntil: new Date(now.getTime() + lockMs), lockedBy: lockToken },
        });
        return { id: row.id, videoId: row.video_id, step: row.step, attempt, lockToken };
      });
      if (result !== 'skipped') return result;
    }
  }

  /** Extends the lock of a running job. False when this claim lost it (expired and claimed by another worker). */
  async heartbeat(job: ClaimedJob, lockMs = LOCK_MS): Promise<boolean> {
    const n = await this.prisma.videoJob.updateMany({
      where: { id: job.id, status: 'RUNNING', lockedBy: job.lockToken },
      data: { lockedUntil: new Date(Date.now() + lockMs) },
    });
    return n.count === 1;
  }

  /** Marks the step done, writes its result on the video and queues the next step. */
  async complete(job: ClaimedJob, result: VideoStepResult = {}): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.release(tx, job, { status: 'DONE', lastError: null }))) return false;
      await tx.video.update({ where: { id: job.videoId }, data: { ...result, state: DONE_STATE[job.step] } });
      const next = NEXT_STEP[job.step];
      if (next) await this.enqueue(tx, job.videoId, next);
      return true;
    });
  }

  /** Applies a failure outcome: retry later, defer without using an attempt, or dead with the video FAILED. */
  async fail(job: ClaimedJob, outcome: JobOutcome): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      if (outcome.kind === 'dead') {
        if (!(await this.release(tx, job, { status: 'DEAD', lastError: outcome.error }))) return false;
        await tx.video.update({ where: { id: job.videoId }, data: { state: 'FAILED', failedStep: job.step, failureReason: outcome.reason } });
        this.logger.warn(`Video ${job.videoId} failed at ${job.step}: ${outcome.reason}`);
        return true;
      }
      const attempts = outcome.kind === 'defer' ? job.attempt - 1 : job.attempt;
      if (!(await this.release(tx, job, { status: 'PENDING', runAfter: outcome.runAfter, attempts, lastError: outcome.error }))) return false;
      // An upload put off to later (daily cap, quota) is a rendered video waiting, not one being uploaded.
      if (outcome.kind === 'defer' && job.step === 'UPLOAD') await tx.video.update({ where: { id: job.videoId }, data: { state: 'RENDERED' } });
      return true;
    });
  }

  private async release(tx: Tx, job: ClaimedJob, data: Prisma.VideoJobUpdateManyMutationInput): Promise<boolean> {
    const n = await tx.videoJob.updateMany({
      where: { id: job.id, status: 'RUNNING', lockedBy: job.lockToken },
      data: { ...data, lockedUntil: null, lockedBy: null },
    });
    if (n.count === 0) this.logger.warn(`Job ${job.id} (${job.step}) was no longer held by this worker`);
    return n.count === 1;
  }
}
