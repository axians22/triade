import type { FileHandle } from 'node:fs/promises';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import type { NicheNorth, Prisma, Video, VideoIdea, VideoJob, YoutubeChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppConfig } from '../config/app-config.service.js';
import { InvalidVideoFileError, openStoredVideo } from '../factory/video-file.js';
import { JobQueue } from '../queue/job-queue.service.js';
import { youtubeWatchUrl } from '../blog/blog.domain.js';
import { parseSource } from '../automation/ideas.domain.js';
import { canCancel, canRetry, isInProgress } from './video-state.js';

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
  nicheId: string;
  nicheName: string;
  language: string;
  northVersion: number;
  theme: string;
  howItShouldBe: string;
  state: Video['state'];
  /** Rendered, and its upload waits for a YouTube account to be connected (ADR 0027). */
  waitingForYoutube: boolean;
  failedStep: Video['failedStep'];
  failureReason: string | null;
  title: string | null;
  description: string | null;
  script: string | null;
  searchTerms: string[];
  tags: string[];
  /** True once RENDER stored the MP4 (GET /videos/:id/file). */
  hasFile: boolean;
  youtubeVideoId: string | null;
  /** public, unlisted, private or removed, as last read from YouTube; null until the first check. */
  youtubePrivacy: string | null;
  uploadedAt: string | null;
  /** The outlier video the theme was modelled on, for a video the automation wrote (ADR 0017). */
  source: { title: string; url: string; views: number; ratio: number; channelTitle: string } | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  jobs?: VideoJobView[];
}

export interface NewVideo {
  channelId: string;
  theme: string;
  howItShouldBe: string;
}

export interface VideoPage {
  items: VideoView[];
  total: number;
  page: number;
  pageSize: number;
}

/** What a video row needs to become a VideoView. */
export const VIDEO_RELATIONS = { channel: { include: { niche: { select: { name: true } } } }, north: { select: { version: true } }, idea: { select: { source: true } } } as const;
type VideoRow = Video & { channel: YoutubeChannel & { niche: { name: string } }; north: Pick<NicheNorth, 'version'>; idea: Pick<VideoIdea, 'source'> | null };

/** Videos asked for by staff, and their retry and cancel (plan section 2). */
@Injectable()
export class VideosService {
  private readonly logger = new Logger(VideosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: JobQueue,
    private readonly config: AppConfig,
  ) {}

  /** Queues a video with the north version current now and its SCRIPT job. */
  async create(actorId: string, input: NewVideo): Promise<VideoView> {
    const id = await this.prisma.$transaction((tx) => this.createIn(tx, actorId, input));
    return this.get(id);
  }

  /** The same inside a caller's transaction; `actorId` is null for a video the automation asked for (ADR 0017). */
  async createIn(tx: Prisma.TransactionClient, actorId: string | null, input: NewVideo): Promise<string> {
    const channel = await tx.youtubeChannel.findUnique({ where: { id: input.channelId } });
    if (!channel) throw AppException.notFound('Channel not found');
    if (!channel.active) throw new AppException(ErrorCode.CHANNEL_INACTIVE, 'This channel is disconnected', HttpStatus.CONFLICT);
    const north = await tx.nicheNorth.findFirst({ where: { nicheId: channel.nicheId }, orderBy: { version: 'desc' }, select: { id: true } });
    if (!north) throw new AppException(ErrorCode.NORTH_MISSING, 'Write the niche north before asking for videos', HttpStatus.CONFLICT);
    const v = await tx.video.create({
      data: { channelId: channel.id, nicheNorthVersionId: north.id, theme: input.theme, howItShouldBe: input.howItShouldBe, createdById: actorId },
    });
    await this.queue.enqueue(tx, v.id, 'SCRIPT');
    this.logger.log(`Video ${v.id} queued by ${actorId ?? 'the automation'}`);
    return v.id;
  }

  /** Newest first; with a channel, only its videos. */
  async list(page: number, pageSize: number, channelId?: string): Promise<VideoPage> {
    const where = channelId ? { channelId } : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.video.findMany({ where, include: VIDEO_RELATIONS, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.video.count({ where }),
    ]);
    return { items: rows.map((r) => toVideoView(r)), total, page, pageSize };
  }

  async get(id: string): Promise<VideoView> {
    const row = await this.prisma.video.findUnique({ where: { id }, include: { ...VIDEO_RELATIONS, jobs: { orderBy: { createdAt: 'asc' } } } });
    if (!row) throw videoNotFound();
    return toVideoView(row, row.jobs);
  }

  /** The rendered MP4, opened with the same checks as UPLOAD's; the caller closes the handle. */
  async openFile(id: string): Promise<{ handle: FileHandle; bytes: number }> {
    const video = await this.prisma.video.findUnique({ where: { id }, select: { videoPath: true } });
    if (!video) throw videoNotFound();
    const dir = this.config.factory?.videosDir;
    if (!video.videoPath || !dir) throw fileNotFound();
    try {
      return await openStoredVideo(dir, video.videoPath);
    } catch (err) {
      if (err instanceof InvalidVideoFileError) throw fileNotFound();
      throw err;
    }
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
      // Only from the state just read: the jobs lock above misses a job queued meanwhile (RENDER finishing), and a
      // worker may already have taken that upload.
      const n = await tx.video.updateMany({ where: { id, state: video.state }, data: { state: 'CANCELLED' } });
      if (n.count === 0) throw invalidState('The video moved on while it was being cancelled; reload and try again');
      await tx.videoJob.updateMany({ where: { videoId: id, status: { in: ['PENDING', 'RUNNING'] } }, data: { status: 'DEAD', lockedUntil: null, lockedBy: null, lastError: 'Cancelled' } });
    });
    this.logger.log(`Video ${id} cancelled`);
    return this.get(id);
  }

  /**
   * Removes a video that is not being made, with its jobs. Only here: the copy on YouTube stays (the channel token
   * cannot delete), and so does the idea it came from, so its outlier is not offered to the channel again.
   */
  async remove(actorId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM video_jobs WHERE video_id = ${id}::uuid FOR UPDATE`;
      const video = await tx.video.findUnique({ where: { id }, select: { state: true } });
      if (!video) throw videoNotFound();
      if (isInProgress(video.state)) throw invalidState(`A ${video.state} video cannot be deleted; cancel it first`);
      await tx.video.delete({ where: { id } });
    });
    this.logger.log(`Video ${id} deleted by ${actorId}`);
  }
}

function videoNotFound(): AppException {
  return AppException.notFound('Video not found');
}

function fileNotFound(): AppException {
  return AppException.notFound('The video file is not available');
}

function invalidState(message: string): AppException {
  return new AppException(ErrorCode.INVALID_STATE, message, HttpStatus.CONFLICT);
}

function sourceOf(idea: Pick<VideoIdea, 'source'> | null): VideoView['source'] {
  const s = idea ? parseSource(idea.source) : null;
  return s ? { title: s.title, url: youtubeWatchUrl(s.videoId), views: s.views, ratio: s.ratio, channelTitle: s.channelTitle } : null;
}

export function toVideoView(r: VideoRow, jobs?: VideoJob[]): VideoView {
  return {
    id: r.id,
    channelId: r.channelId,
    channelTitle: r.channel.niche.name,
    nicheId: r.channel.nicheId,
    nicheName: r.channel.niche.name,
    language: r.channel.language,
    northVersion: r.north.version,
    theme: r.theme,
    howItShouldBe: r.howItShouldBe,
    state: r.state,
    waitingForYoutube: r.state === 'RENDERED' && r.channel.youtubeChannelId === null,
    failedStep: r.failedStep,
    failureReason: r.failureReason,
    title: r.title,
    description: r.description,
    script: r.script,
    searchTerms: r.searchTerms,
    tags: r.tags,
    hasFile: r.videoPath !== null,
    youtubeVideoId: r.youtubeVideoId,
    youtubePrivacy: r.youtubePrivacy,
    uploadedAt: r.uploadedAt?.toISOString() ?? null,
    source: sourceOf(r.idea),
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    ...(jobs ? { jobs: jobs.map((j) => ({ step: j.step, status: j.status, attempts: j.attempts, runAfter: j.runAfter.toISOString(), lastError: j.lastError })) } : {}),
  };
}
