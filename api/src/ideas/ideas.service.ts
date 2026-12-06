import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai/ai.service.js';
import { ChannelReferencesService } from '../channels/channel-references.service.js';
import { accountState } from '../channels/channels.domain.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import type { Channel, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VideosService } from '../videos/videos.service.js';
import { type Blocked, blockedReason, ideaInput, ideaInstructions, ideaSchema, type IdeaSource, RECENT_TOPICS } from './ideas.domain.js';

/** What "Generate new video" would find on a channel now. */
export interface NextVideoView {
  blocked: Blocked | null;
  outliersLeft: number;
}

/** What "Generate new video" did: a video was queued, the AI failed, or why the channel cannot get one. */
export type MakeResult = { result: 'video' | 'failed' | Blocked };

const IN_PROGRESS = ['QUEUED', 'SCRIPTING', 'SCRIPTED', 'RENDERING', 'RENDERED', 'UPLOADING'] as const;

/**
 * "Generate new video" (ADR 0017): the AI writes an original topic modelled on the next unused reference (outlier)
 * video of the channel, and the topic becomes a queued video at once.
 */
@Injectable()
export class IdeasService {
  private readonly logger = new Logger(IdeasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly videos: VideosService,
    private readonly references: ChannelReferencesService,
  ) {}

  async next(channelId: string, now = new Date()): Promise<NextVideoView> {
    const { blocked, left } = await this.check(await this.channel(channelId), now);
    return { blocked, outliersLeft: left.length };
  }

  async make(channelId: string, now = new Date()): Promise<MakeResult> {
    const channel = await this.channel(channelId);
    if (!channel.active) throw new AppException(ErrorCode.CHANNEL_INACTIVE, 'This channel is disconnected', HttpStatus.CONFLICT);
    const { blocked, left } = await this.check(channel, now);
    if (blocked) return { result: blocked };
    return { result: await this.write(channel, left[0]!) };
  }

  private async channel(id: string): Promise<Channel> {
    const channel = await this.prisma.channel.findUnique({ where: { id } });
    if (!channel) throw AppException.notFound('Channel not found');
    return channel;
  }

  private async check(channel: Channel, now: Date): Promise<{ blocked: Blocked | null; left: IdeaSource[] }> {
    const [used, inProgress, pool] = await Promise.all([
      this.prisma.videoIdea.findMany({ where: { channelId: channel.id }, select: { sourceVideoId: true } }),
      // Without an account a rendered video just waits: it does not keep the next one from being made.
      this.prisma.video.count({ where: { channelId: channel.id, state: { in: IN_PROGRESS.filter((state) => channel.youtubeChannelId !== null || state !== 'RENDERED') } } }),
      this.references.pool(channel.id),
    ]);
    const taken = new Set(used.map((i) => i.sourceVideoId));
    const left = pool.videos.filter((o) => !taken.has(o.videoId));
    const tokenState = accountState(channel, now);
    const blocked = blockedReason({
      // No account yet is fine: the upload waits (ADR 0027).
      uploadable: channel.youtubeChannelId === null || tokenState === 'connected' || tokenState === 'expiring',
      hasAbout: channel.about.trim() !== '',
      videoInProgress: inProgress > 0,
      outliersLeft: left.length,
    });
    return { blocked, left };
  }

  private async write(channel: Channel, outlier: IdeaSource): Promise<'video' | 'failed'> {
    try {
      const recent = await this.prisma.video.findMany({ where: { channelId: channel.id }, orderBy: { createdAt: 'desc' }, take: RECENT_TOPICS, select: { topic: true } });
      // Topics whose video was deleted since: still not to be repeated.
      const deleted = await this.prisma.videoIdea.findMany({ where: { channelId: channel.id, videoId: null }, orderBy: { createdAt: 'desc' }, take: RECENT_TOPICS, select: { topic: true } });
      const res = await this.ai.generateJson(ideaSchema, {
        instructions: ideaInstructions(channel.language),
        input: ideaInput(channel.about, outlier, [...new Set([...recent, ...deleted].map((r) => r.topic))]),
        name: 'video_idea',
        maxOutputTokens: 1200,
      });
      const { topic, howItShouldBe } = res.output;
      await this.prisma.$transaction(async (tx) => {
        const videoId = await this.videos.createIn(tx, { channelId: channel.id, topic, howItShouldBe });
        await tx.videoIdea.create({ data: { channelId: channel.id, sourceVideoId: outlier.videoId, source: outlier as unknown as Prisma.InputJsonValue, topic, howItShouldBe, videoId } });
      });
      this.logger.log(`Video queued for channel ${channel.id} from outlier ${outlier.videoId} via ${res.provider}`);
      return 'video';
    } catch (err) {
      // The admin tries again (an AI without quota, a channel disconnected meanwhile...).
      const code = err instanceof AppException ? err.code : err instanceof Error ? err.name : 'error';
      this.logger.warn(`No topic for channel ${channel.id}: ${code}`);
      return 'failed';
    }
  }
}
