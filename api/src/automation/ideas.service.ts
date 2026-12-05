import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AiService } from '../ai/ai.service.js';
import { youtubeWatchUrl } from '../youtube/watch-url.js';
import { accountState } from '../channels/channels.domain.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AppConfig } from '../config/app-config.service.js';
import { type AutomationMode, Prisma, type VideoIdea, type YoutubeChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { VideosService } from '../videos/videos.service.js';
import { type Blocked, type ChannelPlan, ideaInput, ideaInstructions, ideaSchema, type IdeaSource, outliersLeft, paceMs, parseSource, planChannel, RECENT_THEMES } from './ideas.domain.js';

export interface IdeaView {
  id: string;
  channelId: string;
  channelTitle: string;
  theme: string;
  howItShouldBe: string;
  status: VideoIdea['status'];
  videoId: string | null;
  /** The outlier the theme is modelled on. */
  source: { videoId: string; title: string; url: string; views: number; ratio: number; channelTitle: string } | null;
  createdAt: string;
}

export interface ChannelAutomationView {
  channelId: string;
  channelTitle: string;
  nicheName: string;
  state: ChannelPlan['state'];
  reason: Blocked | null;
  nextAt: string | null;
  outliersLeft: number;
}

export interface AutomationView {
  mode: AutomationMode;
  channels: ChannelAutomationView[];
  /** Suggestions waiting for staff, oldest first. */
  ideas: IdeaView[];
}

/** What "make one now" did: a video was queued, the AI failed, or why the channel cannot get one. */
export type MakeResult = { result: 'video' | 'failed' | Blocked };

/** What one pass did for a channel. */
export type TickOutcome = { channelId: string; result: 'video' | 'suggested' | 'failed' | Blocked | 'waiting' };

const IN_PROGRESS = ['QUEUED', 'SCRIPTING', 'SCRIPTED', 'RENDERING', 'RENDERED', 'UPLOADING'] as const;
type ChannelRow = YoutubeChannel & { niche: { name: string } };

/**
 * Automatic themes (ADR 0017): every 10 minutes, each channel that is due gets a theme the AI models on the next
 * unused outlier of its niche. In Automatic mode the theme becomes a video at once; in Suggest mode it waits for staff.
 */
@Injectable()
export class IdeasService {
  private readonly logger = new Logger(IdeasService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly ai: AiService,
    private readonly videos: VideosService,
    private readonly config: AppConfig,
  ) {}

  @Cron('*/10 * * * *', { name: 'automatic-themes' })
  async cron(): Promise<void> {
    // The same switch as the video worker: off under tests, which call tick() themselves.
    if (!this.config.workerEnabled) return;
    try {
      await this.tick();
    } catch (err) {
      this.logger.error(`Automatic themes failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }

  /** One pass over the channels. A pass already running makes this one a no-op. */
  async tick(now = new Date()): Promise<TickOutcome[]> {
    if (this.running) return [];
    this.running = true;
    try {
      const s = await this.settings.get();
      if (s.automationMode === 'direct') return [];
      // Not for channels without an account (ADR 0027): their videos are only made when someone asks.
      const channels = await this.prisma.youtubeChannel.findMany({ where: { active: true, youtubeChannelId: { not: null } }, include: { niche: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
      const out: TickOutcome[] = [];
      for (const channel of channels) {
        const { plan, left } = await this.plan(channel, s, now);
        if (plan.state === 'blocked') out.push({ channelId: channel.id, result: plan.reason });
        else if (plan.state === 'waiting') out.push({ channelId: channel.id, result: 'waiting' });
        else out.push({ channelId: channel.id, result: await this.write(channel, left[0]!, s.automationMode) });
      }
      return out;
    } finally {
      this.running = false;
    }
  }

  /**
   * A video for one channel now, from its next unused outlier: the weekly pace and the mode are ignored (the admin
   * asked for it), the other conditions still apply (token, north, outliers, no video being made).
   */
  async makeNow(channelId: string, now = new Date()): Promise<MakeResult> {
    const channel = await this.prisma.youtubeChannel.findUnique({ where: { id: channelId }, include: { niche: { select: { name: true } } } });
    if (!channel) throw AppException.notFound('Channel not found');
    if (!channel.active) throw new AppException(ErrorCode.CHANNEL_INACTIVE, 'This channel is disconnected', HttpStatus.CONFLICT);
    const s = await this.settings.get();
    const { plan, left } = await this.plan(channel, { ...s, automationMode: 'auto' }, now, true);
    if (plan.state === 'blocked') return { result: plan.reason };
    return { result: (await this.write(channel, left[0]!, 'auto')) as 'video' | 'failed' };
  }

  /** The mode, what the scheduler will do for each channel and the suggestions waiting. */
  async view(now = new Date()): Promise<AutomationView> {
    const s = await this.settings.get();
    const channels = await this.prisma.youtubeChannel.findMany({ where: { active: true }, include: { niche: { select: { name: true } } }, orderBy: { createdAt: 'asc' } });
    const views: ChannelAutomationView[] = [];
    for (const c of channels) {
      const planned = await this.plan(c, s, now);
      const { left } = planned;
      const plan: ChannelPlan = c.youtubeChannelId === null && s.automationMode !== 'direct' ? { state: 'blocked', reason: 'unconnected' } : planned.plan;
      views.push({
        channelId: c.id,
        channelTitle: c.niche.name,
        nicheName: c.niche.name,
        state: plan.state,
        reason: plan.state === 'blocked' ? plan.reason : null,
        nextAt: plan.state === 'waiting' ? plan.nextAt.toISOString() : null,
        outliersLeft: left.length,
      });
    }
    const ideas = await this.prisma.videoIdea.findMany({ where: { status: 'SUGGESTED', channel: { active: true } }, include: { channel: { select: { niche: { select: { name: true } } } } }, orderBy: { createdAt: 'asc' } });
    return { mode: s.automationMode, channels: views, ideas: ideas.map((i) => toIdeaView(i, i.channel.niche.name)) };
  }

  /** SUGGESTED -> ACCEPTED: the theme becomes a queued video. */
  async accept(actorId: string, id: string): Promise<IdeaView> {
    await this.prisma.$transaction(async (tx) => {
      const idea = await lockSuggested(tx, id);
      const videoId = await this.videos.createIn(tx, actorId, { channelId: idea.channelId, theme: idea.theme, howItShouldBe: idea.howItShouldBe });
      await tx.videoIdea.update({ where: { id }, data: { status: 'ACCEPTED', videoId, decidedAt: new Date() } });
    });
    this.logger.log(`Idea ${id} accepted by ${actorId}`);
    return this.get(id);
  }

  /** SUGGESTED -> DISMISSED: its outlier is not offered to this channel again, and the next pass writes another theme. */
  async dismiss(actorId: string, id: string): Promise<IdeaView> {
    await this.prisma.$transaction(async (tx) => {
      await lockSuggested(tx, id);
      await tx.videoIdea.update({ where: { id }, data: { status: 'DISMISSED', decidedAt: new Date() } });
    });
    this.logger.log(`Idea ${id} dismissed by ${actorId}`);
    return this.get(id);
  }

  private async get(id: string): Promise<IdeaView> {
    const row = await this.prisma.videoIdea.findUniqueOrThrow({ where: { id }, include: { channel: { select: { niche: { select: { name: true } } } } } });
    return toIdeaView(row, row.channel.niche.name);
  }

  private async plan(channel: ChannelRow, s: Awaited<ReturnType<SettingsService['get']>>, now: Date, ignorePace = false): Promise<{ plan: ChannelPlan; left: IdeaSource[] }> {
    const [north, ideas, inProgress, left] = await Promise.all([
      this.prisma.nicheNorth.count({ where: { nicheId: channel.nicheId } }),
      this.prisma.videoIdea.findMany({ where: { channelId: channel.id }, select: { sourceVideoId: true, status: true, createdAt: true } }),
      // Without an account a rendered video just waits: it does not keep the next one from being made.
      this.prisma.video.count({ where: { channelId: channel.id, state: { in: IN_PROGRESS.filter((state) => channel.youtubeChannelId !== null || state !== 'RENDERED') } } }),
      this.outliers(channel.nicheId),
    ]);
    const used = new Set(ideas.map((i) => i.sourceVideoId));
    const kept = ideas.filter((i) => i.status !== 'DISMISSED').map((i) => i.createdAt.getTime());
    const unused = left.filter((o) => !used.has(o.videoId));
    const tokenState = accountState(channel, now);
    const plan = planChannel(
      {
        mode: s.automationMode,
        // No account yet is fine for a video asked by hand: its upload waits (ADR 0027).
        uploadable: channel.youtubeChannelId === null || tokenState === 'connected' || tokenState === 'expiring',
        hasNorth: north > 0,
        pendingIdea: ideas.some((i) => i.status === 'SUGGESTED'),
        videoInProgress: inProgress > 0,
        outliersLeft: unused.length,
        lastIdeaAt: kept.length ? new Date(Math.max(...kept)) : null,
        paceMs: ignorePace ? 0 : paceMs(s),
      },
      now,
    );
    return { plan, left: unused };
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

  private async write(channel: ChannelRow, outlier: IdeaSource, mode: AutomationMode): Promise<'video' | 'suggested' | 'failed'> {
    try {
      const north = await this.prisma.nicheNorth.findFirstOrThrow({ where: { nicheId: channel.nicheId }, orderBy: { version: 'desc' } });
      const recent = await this.prisma.video.findMany({ where: { channelId: channel.id }, orderBy: { createdAt: 'desc' }, take: RECENT_THEMES, select: { theme: true } });
      const pending = await this.prisma.videoIdea.findMany({ where: { channelId: channel.id, videoId: null }, orderBy: { createdAt: 'desc' }, take: RECENT_THEMES, select: { theme: true } });
      const res = await this.ai.generateJson(ideaSchema, {
        instructions: ideaInstructions(channel.language),
        input: ideaInput(north, outlier, [...new Set([...recent, ...pending].map((r) => r.theme))]),
        name: 'video_idea',
        maxOutputTokens: 1200,
      });
      const data = { channelId: channel.id, sourceVideoId: outlier.videoId, source: outlier as unknown as Prisma.InputJsonValue, theme: res.output.theme, howItShouldBe: res.output.howItShouldBe };
      if (mode === 'suggest') {
        await this.prisma.videoIdea.create({ data });
        this.logger.log(`Theme suggested for channel ${channel.id} from outlier ${outlier.videoId} via ${res.provider}`);
        return 'suggested';
      }
      await this.prisma.$transaction(async (tx) => {
        const videoId = await this.videos.createIn(tx, null, { channelId: channel.id, theme: data.theme, howItShouldBe: data.howItShouldBe });
        await tx.videoIdea.create({ data: { ...data, status: 'ACCEPTED', videoId, decidedAt: new Date() } });
      });
      this.logger.log(`Video queued for channel ${channel.id} from outlier ${outlier.videoId} via ${res.provider}`);
      return 'video';
    } catch (err) {
      // The next pass tries again (an AI without quota, a channel disconnected meanwhile...).
      const code = err instanceof AppException ? err.code : err instanceof Error ? err.name : 'error';
      this.logger.warn(`No theme for channel ${channel.id}: ${code}`);
      return 'failed';
    }
  }
}

async function lockSuggested(tx: Prisma.TransactionClient, id: string): Promise<VideoIdea> {
  await tx.$queryRaw`SELECT id FROM video_ideas WHERE id = ${id}::uuid FOR UPDATE`;
  const idea = await tx.videoIdea.findUnique({ where: { id } });
  if (!idea) throw AppException.notFound('Idea not found');
  if (idea.status !== 'SUGGESTED') throw new AppException(ErrorCode.INVALID_STATE, 'This idea was already accepted or dismissed', HttpStatus.CONFLICT);
  return idea;
}

export function toIdeaView(i: VideoIdea, channelTitle: string): IdeaView {
  const s = parseSource(i.source);
  return {
    id: i.id,
    channelId: i.channelId,
    channelTitle,
    theme: i.theme,
    howItShouldBe: i.howItShouldBe,
    status: i.status,
    videoId: i.videoId,
    source: s ? { videoId: s.videoId, title: s.title, url: youtubeWatchUrl(s.videoId), views: s.views, ratio: s.ratio, channelTitle: s.channelTitle } : null,
    createdAt: i.createdAt.toISOString(),
  };
}
