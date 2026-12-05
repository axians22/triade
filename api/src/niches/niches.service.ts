import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai/ai.service.js';
import { type IdeaSource, outliersLeft } from '../ideas/ideas.domain.js';
import { youtubeWatchUrl } from '../youtube/watch-url.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { Prisma, type Niche, type NicheNorth } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { contentDraftInput, contentDraftInstructions, contentDraftSchema, contentDraftToNorth, nextNorthVersion, type NorthInput, northSchema, type NorthVariations, parseVariations, type ReferenceSource, referenceSources, slugify } from './niches.domain.js';

export interface NorthView extends Omit<NorthInput, 'variations'> {
  id: string;
  nicheId: string;
  version: number;
  variations: NorthVariations;
  createdById: string | null;
  createdAt: string;
}

/** The reference (outlier) videos "Generate new video" models the niche's videos on. */
export interface NicheReferences {
  /** The searches they come from: the distinct term and language of the Discovery candidates attached to the niche, sorted. */
  sources: ReferenceSource[];
  /** How many distinct reference videos the niche has in all, used or not. */
  videos: number;
}

export interface NicheView {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  themeId: string | null;
  themeName: string | null;
  /** The current (latest) north, or null while none was written. */
  north: NorthView | null;
  references: NicheReferences;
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

export interface NicheSummary {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  themeId: string | null;
  /** The current north version, or null. */
  northVersion: number | null;
  /**
   * The languages the niche is made in (pt-BR, en...), without duplicates and in alphabetical order: those of its
   * channels, or, while it has no channel, those of the Discovery candidates it was created from (a niche found in
   * English may get only a Brazilian channel). The panel turns them into countries.
   */
  languages: string[];
}

const THEME = { select: { id: true, name: true } } as const;
const latestNorth = { orderBy: { version: 'desc' }, take: 1 } as const;

/** Niches and their versioned north. A north row is never edited: each edit adds the next version. */
@Injectable()
export class NichesService {
  private readonly logger = new Logger(NichesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly settings: SettingsService,
  ) {}

  async list(): Promise<NicheSummary[]> {
    const rows = await this.prisma.niche.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: { norths: { ...latestNorth, select: { version: true } }, channels: { select: { language: true } }, candidates: { select: { language: true } } },
    });
    return rows.map((n) => ({
      id: n.id,
      name: n.name,
      slug: n.slug,
      createdAt: n.createdAt.toISOString(),
      themeId: n.themeId,
      northVersion: n.norths[0]?.version ?? null,
      languages: [...new Set((n.channels.length > 0 ? n.channels : n.candidates).map((r) => r.language))].toSorted(),
    }));
  }

  async get(id: string): Promise<NicheView> {
    const row = await this.prisma.niche.findUnique({ where: { id }, include: { norths: latestNorth, theme: THEME } });
    if (!row) throw nicheNotFound();
    return toNicheView(row, row.norths[0] ?? null, await this.references(id));
  }

  /** One page of the niche's reference videos, best ratio first, to watch in the panel. */
  async referenceVideos(id: string, page: number, pageSize: number): Promise<ReferenceVideoPage> {
    if ((await this.prisma.niche.count({ where: { id } })) === 0) throw nicheNotFound();
    const { videos, samples } = await this.referencePool(id);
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

  private async references(nicheId: string): Promise<NicheReferences> {
    const { sources, videos } = await this.referencePool(nicheId);
    return { sources, videos: videos.length };
  }

  /**
   * The niche's reference videos, found the way IdeasService.outliers finds them: the samples of
   * every candidate with the seed and language of a candidate attached to the niche, without duplicates. Small lists:
   * a niche has a handful of sources, and each candidate keeps at most 10 samples, so they are paged in memory.
   */
  private async referencePool(nicheId: string): Promise<{ sources: ReferenceSource[]; videos: IdeaSource[]; samples: unknown[] }> {
    const attached = await this.prisma.nicheCandidate.findMany({ where: { createdNicheId: nicheId }, distinct: ['seed', 'language'], select: { seed: true, language: true } });
    const sources = referenceSources(attached);
    if (sources.length === 0) return { sources, videos: [], samples: [] };
    const rows = await this.prisma.nicheCandidate.findMany({ where: { OR: sources.map((s) => ({ seed: s.seed, language: s.language })) }, select: { samples: true } });
    const samples = rows.map((r) => r.samples);
    return { sources, videos: outliersLeft(samples, new Set()), samples };
  }

  async versions(id: string): Promise<NorthView[]> {
    await this.ensureExists(id);
    const rows = await this.prisma.nicheNorth.findMany({ where: { nicheId: id }, orderBy: { version: 'desc' } });
    return rows.map(toNorthView);
  }

  async version(id: string, version: number): Promise<NorthView> {
    const row = await this.prisma.nicheNorth.findUnique({ where: { nicheId_version: { nicheId: id, version } } });
    if (!row) throw AppException.notFound('North version not found');
    return toNorthView(row);
  }

  /** The current north row of a niche, or null. */
  async currentNorth(nicheId: string): Promise<NicheNorth | null> {
    return this.prisma.nicheNorth.findFirst({ where: { nicheId }, orderBy: { version: 'desc' } });
  }

  async create(actorId: string, input: { name: string; slug?: string; north?: NorthInput; themeId?: string | null }): Promise<NicheView> {
    // A name in another alphabet has letters but nothing to build a slug from: it gets a made-up one.
    const slug = input.slug ?? (slugify(input.name) || (/[\p{L}\p{N}]/u.test(input.name) ? `channel-${randomUUID().slice(0, 8)}` : ''));
    if (!slug) throw AppException.validation([{ path: 'slug', message: 'Give a slug: the name has no letters or digits to build one from' }]);
    if (input.themeId) await this.ensureTheme(input.themeId);
    const niche = await this.uniqueSlug(() =>
      this.prisma.niche.create({
        data: { name: input.name, slug, themeId: input.themeId ?? null, ...(input.north ? { norths: { create: { ...northData(input.north), version: 1, createdById: actorId } } } : {}) },
        include: { norths: latestNorth, theme: THEME },
      }),
    );
    this.logger.log(`Niche ${niche.id} created by ${actorId}`);
    // A niche just made has no candidate attached yet.
    return toNicheView(niche, niche.norths[0] ?? null, NO_REFERENCES);
  }

  async rename(id: string, patch: { name?: string; slug?: string; themeId?: string | null }): Promise<NicheView> {
    await this.ensureExists(id);
    if (patch.themeId) await this.ensureTheme(patch.themeId);
    await this.uniqueSlug(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.niche.update({ where: { id }, data: patch });
        // A row without a YouTube account (ADR 0027) has no title of its own: it follows the channel's name.
        if (patch.name !== undefined) await tx.youtubeChannel.updateMany({ where: { nicheId: id, youtubeChannelId: null }, data: { title: patch.name } });
      }),
    );
    return this.get(id);
  }

  /** The AI writes every field of a north from the admin's description, to review and save (ADR 0026). */
  async contentDraft(id: string, language: string, prompt: string): Promise<NorthInput> {
    const niche = await this.prisma.niche.findUnique({ where: { id }, select: { name: true, theme: THEME } });
    if (!niche) throw nicheNotFound();
    const res = await this.ai.generateJson(contentDraftSchema, { instructions: contentDraftInstructions(), input: contentDraftInput(niche.name, niche.theme?.name ?? null, language, prompt), name: 'content_draft', maxOutputTokens: 3500 });
    const s = await this.settings.get();
    const fallback = s.videoFormat === 'short' ? { min: 1, max: 1 } : { min: s.longMinMinutes, max: s.longMaxMinutes };
    const draft = northSchema.safeParse(contentDraftToNorth(res.output, prompt, fallback));
    if (!draft.success) throw new AppException(ErrorCode.AI_BAD_OUTPUT, 'The AI answered something unusable.', HttpStatus.BAD_GATEWAY);
    return draft.data;
  }

  /** Writes a new version of the niche's north; the previous ones stay for the videos that used them. */
  async saveNorth(actorId: string, id: string, north: NorthInput): Promise<NorthView> {
    const row = await this.prisma.$transaction(async (tx) => {
      // Locks the niche row: two edits at once get consecutive versions instead of a unique violation.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM niches WHERE id = ${id}::uuid FOR UPDATE`;
      if (locked.length === 0) throw nicheNotFound();
      const latest = await tx.nicheNorth.findFirst({ where: { nicheId: id }, orderBy: { version: 'desc' }, select: { version: true } });
      return tx.nicheNorth.create({ data: { ...northData(north), nicheId: id, version: nextNorthVersion(latest?.version), createdById: actorId } });
    });
    this.logger.log(`North v${row.version} of niche ${id} saved by ${actorId}`);
    return toNorthView(row);
  }

  /** Deletes a niche and its north versions; 409 while a channel or a video still uses it. */
  async remove(id: string): Promise<void> {
    await this.ensureExists(id);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM niches WHERE id = ${id}::uuid FOR UPDATE`;
        // A row that never had an account, with no video, goes with the channel (ADR 0027).
        await tx.youtubeChannel.deleteMany({ where: { nicheId: id, youtubeChannelId: null, videos: { none: {} } } });
        await tx.niche.delete({ where: { id } });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new AppException(ErrorCode.NICHE_IN_USE, 'This niche still has channels or videos', HttpStatus.CONFLICT);
      }
      throw err;
    }
  }

  private async ensureExists(id: string): Promise<void> {
    if ((await this.prisma.niche.count({ where: { id } })) === 0) throw nicheNotFound();
  }

  private async ensureTheme(id: string): Promise<void> {
    if ((await this.prisma.theme.count({ where: { id } })) === 0) throw AppException.notFound('Theme not found');
  }

  private async uniqueSlug<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppException(ErrorCode.SLUG_TAKEN, 'Another niche already uses this slug', HttpStatus.CONFLICT);
      }
      throw err;
    }
  }
}

const NO_REFERENCES: NicheReferences = { sources: [], videos: 0 };

function nicheNotFound(): AppException {
  return AppException.notFound('Niche not found');
}

function northData(n: NorthInput) {
  return { ...n, variations: n.variations as unknown as Prisma.InputJsonValue };
}

export function toNorthView(r: NicheNorth): NorthView {
  return {
    id: r.id,
    nicheId: r.nicheId,
    version: r.version,
    narrator: r.narrator,
    centralTheme: r.centralTheme,
    promise: r.promise,
    structure: r.structure,
    durationMinMinutes: r.durationMinMinutes,
    durationMaxMinutes: r.durationMaxMinutes,
    toneAndVocabulary: r.toneAndVocabulary,
    audience: r.audience,
    forbiddenTopics: r.forbiddenTopics,
    closingCall: r.closingCall,
    variations: parseVariations(r.variations),
    prompt: r.prompt,
    createdById: r.createdById,
    createdAt: r.createdAt.toISOString(),
  };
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

function toNicheView(n: Niche & { theme: { id: string; name: string } | null }, north: NicheNorth | null, references: NicheReferences): NicheView {
  return { id: n.id, name: n.name, slug: n.slug, createdAt: n.createdAt.toISOString(), themeId: n.theme?.id ?? null, themeName: n.theme?.name ?? null, north: north ? toNorthView(north) : null, references };
}
