import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { StaffOnly } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IN_PROGRESS_STATES } from '../videos/video-state.js';
import { toVideoView, type VideoView, VIDEO_RELATIONS } from '../videos/videos.service.js';

/** How many rows each list of the home page shows; the totals come with them. */
export const OVERVIEW_LIST = 5;

export interface OverviewView {
  counts: { niches: number; channels: number; videosLive: number; videosInProgress: number };
  /** Uploaded and not public yet: someone has to watch them and publish them in YouTube Studio. */
  toPublish: { total: number; items: VideoView[] };
  latest: VideoView[];
}

/** The numbers and short lists of the home page. */
@Injectable()
export class OverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async view(): Promise<OverviewView> {
    // Never checked yet (null) counts as private: every upload starts private.
    const waiting = { state: 'UPLOADED' as const, OR: [{ youtubePrivacy: null }, { youtubePrivacy: 'private' }] };
    const newest = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
    const [niches, channels, videosLive, videosInProgress, total, items, latest] = await this.prisma.$transaction([
      this.prisma.niche.count(),
      this.prisma.youtubeChannel.count({ where: { active: true, youtubeChannelId: { not: null } } }),
      this.prisma.video.count({ where: { youtubePrivacy: 'public' } }),
      // Not the ones waiting for an account to be connected: nothing is working on them.
      this.prisma.video.count({ where: { state: { in: [...IN_PROGRESS_STATES] }, NOT: { state: 'RENDERED', channel: { youtubeChannelId: null } } } }),
      this.prisma.video.count({ where: waiting }),
      this.prisma.video.findMany({ where: waiting, include: VIDEO_RELATIONS, orderBy: newest, take: OVERVIEW_LIST }),
      this.prisma.video.findMany({ include: VIDEO_RELATIONS, orderBy: newest, take: OVERVIEW_LIST }),
    ]);
    return {
      counts: { niches, channels, videosLive, videosInProgress },
      toPublish: { total, items: items.map((v) => toVideoView(v)) },
      latest: latest.map((v) => toVideoView(v)),
    };
  }
}

@StaffOnly()
@Controller('overview')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get()
  view() {
    return this.overview.view();
  }
}

@Module({ controllers: [OverviewController], providers: [OverviewService] })
export class OverviewModule {}
