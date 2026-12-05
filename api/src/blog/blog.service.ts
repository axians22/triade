import { Injectable } from '@nestjs/common';
import { type ChannelIdentity, parseIdentity } from '../channels/channel-identity.js';
import { type PublicOffers, publicOffers } from '../channels/channel-offers.js';
import { type PublicProduct, publicProduct } from '../channels/channel-product.js';
import { pageName } from '../channels/channels.domain.js';
import { AppException } from '../common/errors/error-codes.js';
import type { Video, YoutubeChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppConfig } from '../config/app-config.service.js';
import { excerpt, TtlCache } from './blog.domain.js';

type PublicIdentity = Pick<ChannelIdentity, 'tagline' | 'about' | 'colors'>;

export interface BlogChannelCard {
  slug: string;
  title: string;
  language: string;
  identity: PublicIdentity | null;
  posts: number;
}

export interface BlogPostCard {
  id: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  aspect: '9:16' | '16:9';
}

/** The videos of a channel page, kept for a minute; the product is read every time. */
type BlogChannelVideos = Omit<BlogChannel, 'product' | 'offers'>;

export interface BlogChannel extends BlogChannelCard {
  /** Null while the channel has no YouTube account yet (ADR 0027). */
  youtubeChannelId: string | null;
  /** What the page sells (ADR 0021); null when nothing, or while the product cannot sell yet. */
  product: PublicProduct | null;
  /** The other cards of the page (ADR 0025). */
  offers: PublicOffers;
  /** One page of the channel's public videos, newest first; `posts` is how many there are in all. */
  items: BlogPostCard[];
  page: number;
  pageSize: number;
}

export interface BlogPost extends BlogPostCard {
  description: string;
  /** The narration, as the article of the post. */
  text: string;
  tags: string[];
  channel: BlogChannelCard & { youtubeChannelId: string | null };
  /** Other posts of the channel, newest first. */
  more: BlogPostCard[];
}

export interface BlogIndex {
  /** Public pages by theme; `name` is null for the pages of channels with no theme. */
  themes: { id: string; name: string | null; channels: BlogChannelCard[] }[];
}

export const PUBLIC_CACHE_MS = 60_000;
/** Videos on one page of a channel (a multiple of 2, 3 and 4, the grid's column counts). */
export const BLOG_PAGE_SIZE = 24;
const PUBLIC_VIDEO = { state: 'UPLOADED', youtubePrivacy: 'public', youtubeVideoId: { not: null } } as const;
const NEWEST = [{ uploadedAt: 'desc' }, { id: 'desc' }] as const;
type PostRow = Pick<Video, 'youtubeVideoId' | 'title' | 'theme' | 'description' | 'uploadedAt' | 'createdAt' | 'aspect'>;
const POST_FIELDS = { youtubeVideoId: true, title: true, theme: true, description: true, uploadedAt: true, createdAt: true, aspect: true } as const;

/**
 * What the public channel pages show (ADR 0019): only channels an admin made public, and only their videos that are
 * public on YouTube. Nothing internal leaves here: no tokens, north, theme briefing, outlier or job data.
 */
@Injectable()
export class BlogService {
  /** Public answers are reused for a minute (no cache under tests, which change the data and read it at once). */
  private readonly cache: TtlCache<unknown>;

  constructor(
    private readonly prisma: PrismaService,
    config: AppConfig,
  ) {
    this.cache = new TtlCache(config.nodeEnv === 'test' ? 0 : PUBLIC_CACHE_MS);
  }

  /** Forgets the kept answers, after a YouTube check changed which videos are public. */
  invalidate(): void {
    this.cache.clear();
  }

  private cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    return this.cache.get(key, load) as Promise<T>;
  }

  index(): Promise<BlogIndex> {
    return this.cached('index', () => this.loadIndex());
  }

  private async loadIndex(): Promise<BlogIndex> {
    const rows = await this.prisma.youtubeChannel.findMany({
      where: { publicSlug: { not: null } },
      include: { niche: { select: { name: true, theme: { select: { id: true, name: true } } } }, _count: { select: { videos: { where: PUBLIC_VIDEO } } } },
      orderBy: [{ niche: { theme: { name: 'asc' } } }, { title: 'asc' }],
    });
    // By theme; channels with none go last, with no heading, so that no panel name leaves.
    const themes = new Map<string, BlogIndex['themes'][number]>();
    for (const r of rows) {
      const key = r.niche.theme?.id ?? '';
      const t = themes.get(key) ?? { id: key || 'other', name: r.niche.theme?.name ?? null, channels: [] };
      t.channels.push(toCard(r, r._count.videos));
      themes.set(key, t);
    }
    // By the name shown, which may not be the YouTube title the query ordered by.
    for (const t of themes.values()) t.channels.sort((a, b) => a.title.localeCompare(b.title));
    return { themes: [...themes.values()].toSorted((a, b) => (a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name))) };
  }

  /** The channel is looked up every time (taking a page offline counts at once); its videos are reused for a minute. */
  async channel(slug: string, page = 1): Promise<BlogChannel> {
    const row = await this.find(slug);
    const kept = await this.cached<BlogChannelVideos>(`channel:${row.id}:${slug}:${page}`, async () => {
      const where = { channelId: row.id, ...PUBLIC_VIDEO };
      const [videos, total] = await Promise.all([
        this.prisma.video.findMany({ where, select: POST_FIELDS, orderBy: [...NEWEST], skip: (page - 1) * BLOG_PAGE_SIZE, take: BLOG_PAGE_SIZE }),
        this.prisma.video.count({ where }),
      ]);
      return { ...toCard(row, total), youtubeChannelId: row.youtubeChannelId, items: videos.map(toPostCard), page, pageSize: BLOG_PAGE_SIZE };
    });
    // Outside the kept answer: saving or removing the product counts at once.
    // A disconnected channel keeps its page, but the panel no longer shows its product: it stops selling.
    // The name too: a rename counts at once.
    return { ...kept, title: pageName(row), product: row.active ? publicProduct(row.product, await this.ebookPending(row.id)) : null, offers: publicOffers(row) };
  }

  async post(slug: string, youtubeVideoId: string): Promise<BlogPost> {
    const row = await this.find(slug);
    return this.cached(`post:${row.id}:${slug}:${youtubeVideoId}`, async () => {
      const video = await this.prisma.video.findFirst({ where: { channelId: row.id, youtubeVideoId, state: 'UPLOADED', youtubePrivacy: 'public' } });
      if (!video) throw AppException.notFound('Post not found');
      const others = await this.prisma.video.findMany({ where: { channelId: row.id, ...PUBLIC_VIDEO, NOT: { id: video.id } }, select: POST_FIELDS, orderBy: [...NEWEST], take: 6 });
      const total = await this.prisma.video.count({ where: { channelId: row.id, ...PUBLIC_VIDEO } });
      return {
        ...toPostCard(video),
        description: video.description ?? '',
        text: video.script ?? '',
        tags: video.tags,
        channel: { ...toCard(row, total), youtubeChannelId: row.youtubeChannelId },
        more: others.map(toPostCard),
      };
    });
  }

  /** Every public address, for the sitemap. */
  paths(): Promise<{ path: string; updatedAt: string }[]> {
    return this.cached('paths', () => this.loadPaths());
  }

  private async loadPaths(): Promise<{ path: string; updatedAt: string }[]> {
    const rows = await this.prisma.youtubeChannel.findMany({
      where: { publicSlug: { not: null } },
      select: { publicSlug: true, updatedAt: true, videos: { where: PUBLIC_VIDEO, select: { youtubeVideoId: true, uploadedAt: true, updatedAt: true }, orderBy: [...NEWEST], take: 1000 } },
    });
    return rows.flatMap((c) => [
      { path: `/blog/${c.publicSlug}`, updatedAt: (c.videos[0]?.uploadedAt ?? c.updatedAt).toISOString() },
      ...c.videos.map((v) => ({ path: `/blog/${c.publicSlug}/${v.youtubeVideoId}`, updatedAt: (v.uploadedAt ?? v.updatedAt).toISOString() })),
    ]);
  }

  /** True while the channel has an AI-written e-book that no admin approved (ADR 0023): its product stays off the page. */
  private async ebookPending(channelId: string): Promise<boolean> {
    return (await this.prisma.channelEbook.count({ where: { channelId, approvedAt: null } })) > 0;
  }

  private async find(slug: string): Promise<YoutubeChannel> {
    const row = await this.prisma.youtubeChannel.findUnique({ where: { publicSlug: slug } });
    if (!row) throw AppException.notFound('Channel not found');
    return row;
  }
}

function toCard(r: YoutubeChannel, posts: number): BlogChannelCard {
  const i = parseIdentity(r.identity);
  return { slug: r.publicSlug!, title: pageName(r), language: r.language, identity: i ? { tagline: i.tagline, about: i.about, colors: i.colors } : null, posts };
}

function toPostCard(v: PostRow): BlogPostCard {
  return {
    id: v.youtubeVideoId!,
    title: v.title ?? v.theme,
    excerpt: excerpt(v.description ?? ''),
    publishedAt: (v.uploadedAt ?? v.createdAt).toISOString(),
    aspect: v.aspect === '9:16' ? '9:16' : '16:9',
  };
}
