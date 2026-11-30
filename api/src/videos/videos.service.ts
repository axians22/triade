import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import type { NicheNorth, Video, VideoJob, YoutubeChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JobQueue } from '../queue/job-queue.service.js';
import { canCancel, canRetry } from './video-state.js';

export interface VideoJobView {
  step: VideoJob['step'];
  status: VideoJob['status'];
  attempts: number;
  runAfter: string;
  lastError: string | null;
}

export interface VideoView {
  id: string;
  channelId: string;
  channelTitle: string;
  language: string;
  northVersion: number;
  theme: string;
  howItShouldBe: string;
  state: Video['state'];
  failedStep: Video['failedStep'];
  failureReason: string | null;
  title: string | null;
  description: string | null;
  script: string | null;
  searchTerms: string[];
  tags: string[];
  youtubeVideoId: string | null;
  uploadedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  jobs?: VideoJobView[];
}

export interface VideoPage {
  items: VideoView[];
  total: number;
  page: number;
  pageSize: number;
}

const withRelations = { channel: true, north: { select: { version: true } } } as const;
type VideoRow = Video & { channel: YoutubeChannel; north: Pick<NicheNorth, 'version'> };

/** Videos asked for by staff, and their retry and cancel (plan section 2). */
@Injectable()
export class VideosService {
  private readonly logger = new Logger(VideosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: JobQueue,
  ) {}

  /** Queues a video with the north version current now and its SCRIPT job. */
  async create(actorId: string, input: { channelId: string; theme: string; howItShouldBe: string }): Promise<VideoView> {
    const channel = await this.prisma.youtubeChannel.findUnique({ where: { id: input.channelId } });
    if (!channel) throw AppException.notFound('Channel not found');
    if (!channel.active) throw new AppException(ErrorCode.CHANNEL_INACTIVE, 'This channel is disconnected', HttpStatus.CONFLICT);
    const north = await this.prisma.nicheNorth.findFirst({ where: { nicheId: channel.nicheId }, orderBy: { version: 'desc' }, select: { id: true } });
    if (!north) throw new AppException(ErrorCode.NORTH_MISSING, 'Write the niche north before asking for videos', HttpStatus.CONFLICT);
    const video = await this.prisma.$transaction(async (tx) => {
      const v = await tx.video.create({
        data: { channelId: channel.id, nicheNorthVersionId: north.id, theme: input.theme, howItShouldBe: input.howItShouldBe, createdById: actorId },
      });
      await this.queue.enqueue(tx, v.id, 'SCRIPT');
      return v;
    });
    this.logger.log(`Video ${video.id} queued by ${actorId}`);
    return this.get(video.id);
  }

  async list(page: number, pageSize: number): Promise<VideoPage> {
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.video.findMany({ include: withRelations, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.video.count(),
    ]);
    return { items: rows.map((r) => toVideoView(r)), total, page, pageSize };
  }

  async get(id: string): Promise<VideoView> {
    const row = await this.prisma.video.findUnique({ where: { id }, include: { ...withRelations, jobs: { orderBy: { createdAt: 'asc' } } } });
    if (!row) throw videoNotFound();
    return toVideoView(row, row.jobs);
  }

  /**
   * FAILED -> QUEUED: the failed step is queued again with fresh attempts. A failed RENDER forgets its factory task
   * (after render_timeout it may be hung for good), so the retry starts a new one.
   */
  async retry(id: string): Promise<VideoView> {
    await this.prisma.$transaction(async (tx) => {
      // Lock order job rows -> video row, the same as the worker's claim, so the two never deadlock.
      await tx.$queryRaw`SELECT id FROM video_jobs WHERE video_id = ${id}::uuid FOR UPDATE`;
      const video = await tx.video.findUnique({ where: { id }, select: { state: true, failedStep: true } });
      if (!video) throw videoNotFound();
      if (!canRetry(video.state)) throw invalidState(`A ${video.state} video cannot be retried`);
      const forgetTask = video.failedStep === 'RENDER' ? { factoryTaskId: null } : {};
      await tx.video.update({ where: { id }, data: { state: 'QUEUED', failedStep: null, failureReason: null, ...forgetTask } });
      await this.queue.enqueue(tx, id, video.failedStep ?? 'SCRIPT');
    });
    this.logger.log(`Video ${id} retried`);
    return this.get(id);
  }

  /** QUEUED or FAILED -> CANCELLED; its waiting jobs are dropped. */
  async cancel(id: string): Promise<VideoView> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM video_jobs WHERE video_id = ${id}::uuid FOR UPDATE`;
      const video = await tx.video.findUnique({ where: { id }, select: { state: true } });
      if (!video) throw videoNotFound();
      if (!canCancel(video.state)) throw invalidState(`A ${video.state} video cannot be cancelled`);
      await tx.video.update({ where: { id }, data: { state: 'CANCELLED' } });
      await tx.videoJob.updateMany({ where: { videoId: id, status: { in: ['PENDING', 'RUNNING'] } }, data: { status: 'DEAD', lockedUntil: null, lockedBy: null, lastError: 'Cancelled' } });
    });
    this.logger.log(`Video ${id} cancelled`);
    return this.get(id);
  }
}

function videoNotFound(): AppException {
  return AppException.notFound('Video not found');
}

function invalidState(message: string): AppException {
  return new AppException(ErrorCode.INVALID_STATE, message, HttpStatus.CONFLICT);
}

export function toVideoView(r: VideoRow, jobs?: VideoJob[]): VideoView {
  return {
    id: r.id,
    channelId: r.channelId,
    channelTitle: r.channel.title,
    language: r.channel.language,
    northVersion: r.north.version,
    theme: r.theme,
    howItShouldBe: r.howItShouldBe,
    state: r.state,
    failedStep: r.failedStep,
    failureReason: r.failureReason,
    title: r.title,
    description: r.description,
    script: r.script,
    searchTerms: r.searchTerms,
    tags: r.tags,
    youtubeVideoId: r.youtubeVideoId,
    uploadedAt: r.uploadedAt?.toISOString() ?? null,
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    ...(jobs ? { jobs: jobs.map((j) => ({ step: j.step, status: j.status, attempts: j.attempts, runAfter: j.runAfter.toISOString(), lastError: j.lastError })) } : {}),
  };
}
