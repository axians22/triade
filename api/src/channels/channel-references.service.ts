import { Injectable } from '@nestjs/common';
import { type IdeaSource, outliersLeft } from '../ideas/ideas.domain.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { youtubeWatchUrl } from '../youtube/watch-url.js';
import { AppException } from '../common/errors/error-codes.js';
import { type ReferenceSource, referenceSources } from './references.domain.js';

/** The reference (outlier) videos "Generate new video" models the channel's videos on. */
export interface ChannelReferences {
  /** The searches they come from: the distinct term and language of the Discovery candidates attached to the channel, sorted. */
  sources: ReferenceSource[];
  /** How many distinct reference videos the channel has in all, used or not. */
  videos: number;
}

export interface ReferenceVideo {
  videoId: string;
  title: string;
  url: string;
  thumbnail: string | null;
  views: number;
  ratio: number;
  durationSeconds: number;
  channelTitle: string;
}

export interface ReferenceVideoPage {
  items: ReferenceVideo[];
  total: number;
  page: number;
  pageSize: number;
}

@Injectable()
export class ChannelReferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(channelId: string): Promise<ChannelReferences> {
    const { sources, videos } = await this.pool(channelId);
    return { sources, videos: videos.length };
  }

  /** One page of the channel's reference videos, best ratio first, to watch in the panel. */
  async videos(channelId: string, page: number, pageSize: number): Promise<ReferenceVideoPage> {
    if ((await this.prisma.channel.count({ where: { id: channelId } })) === 0) throw AppException.notFound('Channel not found');
    const { videos, samples } = await this.pool(channelId);
    const thumbnails = thumbnailsById(samples);
    const items = videos.slice((page - 1) * pageSize, page * pageSize).map((v) => ({
      videoId: v.videoId,
      title: v.title,
      url: youtubeWatchUrl(v.videoId),
      thumbnail: thumbnails.get(v.videoId) ?? null,
      views: v.views,
      ratio: v.ratio,
      durationSeconds: v.durationSeconds,
      channelTitle: v.channelTitle,
    }));
    return { items, total: videos.length, page, pageSize };
  }

  /**
   * The samples of every candidate with the seed and language of a candidate attached to the channel, without
   * duplicates, so each weekly Discovery run brings new ones. Small lists: a channel has a handful of sources and each
   * candidate keeps at most 10 samples, so they are paged in memory.
   */
  async pool(channelId: string): Promise<{ sources: ReferenceSource[]; videos: IdeaSource[]; samples: unknown[] }> {
    const attached = await this.prisma.nicheCandidate.findMany({ where: { createdChannelId: channelId }, distinct: ['seed', 'language'], select: { seed: true, language: true } });
    const sources = referenceSources(attached);
    if (sources.length === 0) return { sources, videos: [], samples: [] };
    const rows = await this.prisma.nicheCandidate.findMany({ where: { OR: sources.map((s) => ({ seed: s.seed, language: s.language })) }, select: { samples: true } });
    const samples = rows.map((r) => r.samples);
    return { sources, videos: outliersLeft(samples, new Set()), samples };
  }
}

/** The thumbnail of each stored sample that has an https one. */
function thumbnailsById(samples: readonly unknown[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const raw of samples.flatMap((list) => (Array.isArray(list) ? list : []))) {
    const { videoId, thumbnail } = (raw ?? {}) as { videoId?: unknown; thumbnail?: unknown };
    if (typeof videoId === 'string' && typeof thumbnail === 'string' && thumbnail.startsWith('https://')) found.set(videoId, thumbnail);
  }
  return found;
}
