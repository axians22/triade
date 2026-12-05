import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai/ai.service.js';
import { accountState } from '../channels/channels.domain.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import type { Prisma, YoutubeChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VideosService } from '../videos/videos.service.js';
import { type Blocked, blockedReason, ideaInput, ideaInstructions, ideaSchema, type IdeaSource, outliersLeft, RECENT_THEMES } from './ideas.domain.js';

/** What "Generate new video" would find on a channel now. */
export interface NextVideoView {
  blocked: Blocked | null;
  outliersLeft: number;
}

/** What "Generate new video" did: a video was queued, the AI failed, or why the channel cannot get one. */
export type MakeResult = { result: 'video' | 'failed' | Blocked };

const IN_PROGRESS = ['QUEUED', 'SCRIPTING', 'SCRIPTED', 'RENDERING', 'RENDERED', 'UPLOADING'] as const;

/**
 * "Generate new video" (ADR 0017): the AI writes an original theme modelled on the next unused reference (outlier)
 * video of the channel, and the theme becomes a queued video at once.
 */
@Injectable()
export class IdeasService {
  private readonly logger = new Logger(IdeasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly videos: VideosService,
  ) {}

  async next(channelId: string, now = new Date()): Promise<NextVideoView> {
    const { blocked, left } = await this.check(await this.channel(channelId), now);
    return { blocked, outliersLeft: left.length };
  }

  async make(actorId: string, channelId: string, now = new Date()): Promise<MakeResult> {
    const channel = await this.channel(channelId);
    if (!channel.active) throw new AppException(ErrorCode.CHANNEL_INACTIVE, 'This channel is disconnected', HttpStatus.CONFLICT);
    const { blocked, left } = await this.check(channel, now);
    if (blocked) return { result: blocked };
    return { result: await this.write(actorId, channel, left[0]!) };
  }

  private async channel(id: string): Promise<YoutubeChannel> {
    const channel = await this.prisma.youtubeChannel.findUnique({ where: { id } });
    if (!channel) throw AppException.notFound('Channel not found');
    return channel;
  }

  private async check(channel: YoutubeChannel, now: Date): Promise<{ blocked: Blocked | null; left: IdeaSource[] }> {
    const [north, used, inProgress, outliers] = await Promise.all([
      this.prisma.nicheNorth.count({ where: { nicheId: channel.nicheId } }),
      this.prisma.videoIdea.findMany({ where: { channelId: channel.id }, select: { sourceVideoId: true } }),
      // Without an account a rendered video just waits: it does not keep the next one from being made.
      this.prisma.video.count({ where: { channelId: channel.id, state: { in: IN_PROGRESS.filter((state) => channel.youtubeChannelId !== null || state !== 'RENDERED') } } }),
      this.outliers(channel.nicheId),
    ]);
    const taken = new Set(used.map((i) => i.sourceVideoId));
    const left = outliers.filter((o) => !taken.has(o.videoId));
    const tokenState = accountState(channel, now);
    const blocked = blockedReason({
      // No account yet is fine: the upload waits (ADR 0027).
      uploadable: channel.youtubeChannelId === null || tokenState === 'connected' || tokenState === 'expiring',
      hasNorth: north > 0,
      videoInProgress: inProgress > 0,
      outliersLeft: left.length,
    });
    return { blocked, left };
  }

  /**
   * The outliers of the niche: the samples of the candidate it was created from and of every later candidate of the
   * same seed and language, so each weekly Discovery run brings new ones.
   */
  private async outliers(nicheId: string): Promise<IdeaSource[]> {
    const origins = await this.prisma.nicheCandidate.findMany({ where: { createdNicheId: nicheId }, select: { seed: true, language: true } });
    if (origins.length === 0) return [];
    const rows = await this.prisma.nicheCandidate.findMany({ where: { OR: origins.map((o) => ({ seed: o.seed, language: o.language })) }, select: { samples: true } });
    return outliersLeft(rows.map((r) => r.samples), new Set());
  }

  private async write(actorId: string, channel: YoutubeChannel, outlier: IdeaSource): Promise<'video' | 'failed'> {
    try {
      const north = await this.prisma.nicheNorth.findFirstOrThrow({ where: { nicheId: channel.nicheId }, orderBy: { version: 'desc' } });
      const recent = await this.prisma.video.findMany({ where: { channelId: channel.id }, orderBy: { createdAt: 'desc' }, take: RECENT_THEMES, select: { theme: true } });
      // Themes whose video was deleted since: still not to be repeated.
      const deleted = await this.prisma.videoIdea.findMany({ where: { channelId: channel.id, videoId: null }, orderBy: { createdAt: 'desc' }, take: RECENT_THEMES, select: { theme: true } });
      const res = await this.ai.generateJson(ideaSchema, {
        instructions: ideaInstructions(channel.language),
        input: ideaInput(north, outlier, [...new Set([...recent, ...deleted].map((r) => r.theme))]),
        name: 'video_idea',
        maxOutputTokens: 1200,
      });
      const { theme, howItShouldBe } = res.output;
      await this.prisma.$transaction(async (tx) => {
        const videoId = await this.videos.createIn(tx, actorId, { channelId: channel.id, theme, howItShouldBe });
        await tx.videoIdea.create({ data: { channelId: channel.id, sourceVideoId: outlier.videoId, source: outlier as unknown as Prisma.InputJsonValue, theme, howItShouldBe, videoId } });
      });
      this.logger.log(`Video queued for channel ${channel.id} from outlier ${outlier.videoId} via ${res.provider}`);
      return 'video';
    } catch (err) {
      // The admin tries again (an AI without quota, a channel disconnected meanwhile...).
      const code = err instanceof AppException ? err.code : err instanceof Error ? err.name : 'error';
      this.logger.warn(`No theme for channel ${channel.id}: ${code}`);
      return 'failed';
    }
  }
}
