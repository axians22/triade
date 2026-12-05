import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai/ai.service.js';
import { accountState, type ChannelTokenState } from '../channels/channels.domain.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { Prisma } from '../generated/prisma/client.js';
import { type ChannelNameIdea, channelNamesInput, channelNamesInstructions, channelNamesSchema, pickChannelNames } from '../niches/channel-names.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Themes are made by hand; the bound keeps the list of names, which the panel's selects need whole, small. */
export const THEMES_MAX = 100;

export interface ThemeView {
  id: string;
  name: string;
}

export interface TreeChannel {
  /** The niche: what the panel calls the channel. */
  id: string;
  name: string;
  /** False while no content (north) was written. */
  hasContent: boolean;
  /** Where it publishes (the active one, else the latest), with or without a YouTube account; null while not started. */
  youtube: { id: string; language: string; active: boolean; connected: boolean; tokenState: ChannelTokenState | null; publicSlug: string | null } | null;
}

/** One line of the tree: a channel under its theme, or a theme with no channel yet. */
export interface TreeRow {
  /** Null for the channels with no theme. `channels` counts all of the theme's, not only those on this page. */
  theme: (ThemeView & { channels: number }) | null;
  channel: TreeChannel | null;
}

export interface TreePage {
  items: TreeRow[];
  total: number;
  page: number;
  pageSize: number;
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Themes (ADR 0025): the broad subjects the channels (niches) are grouped under. */
@Injectable()
export class ThemesService {
  private readonly logger = new Logger(ThemesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  async list(): Promise<ThemeView[]> {
    const rows = await this.prisma.theme.findMany({ select: { id: true, name: true }, orderBy: { createdAt: 'asc' }, take: THEMES_MAX });
    return rows.toSorted(byName);
  }

  /** Themes and their channels, by name, channels with no theme last; paged by line. */
  async tree(page: number, pageSize: number, now = new Date()): Promise<TreePage> {
    const [themes, niches] = await Promise.all([this.list(), this.prisma.niche.findMany({ select: { id: true, name: true, themeId: true } })]);
    const sorted = niches.toSorted(byName);
    const lines = themes.flatMap((t): { theme: TreeRow['theme']; nicheId: string | null }[] => {
      const mine = sorted.filter((n) => n.themeId === t.id);
      const theme = { ...t, channels: mine.length };
      return mine.length === 0 ? [{ theme, nicheId: null }] : mine.map((n) => ({ theme, nicheId: n.id }));
    });
    lines.push(...sorted.filter((n) => n.themeId === null).map((n) => ({ theme: null, nicheId: n.id })));

    const shown = lines.slice((page - 1) * pageSize, page * pageSize);
    const rows = await this.prisma.niche.findMany({
      where: { id: { in: shown.flatMap((l) => (l.nicheId ? [l.nicheId] : [])) } },
      select: {
        id: true,
        name: true,
        _count: { select: { norths: true } },
        channels: { select: { id: true, language: true, active: true, youtubeChannelId: true, expiresAt: true, tokenState: true, publicSlug: true }, orderBy: [{ active: 'desc' }, { connectedAt: 'desc' }], take: 1 },
      },
    });
    const channels = new Map<string, TreeChannel>(
      rows.map((n) => {
        const y = n.channels[0];
        return [n.id, { id: n.id, name: n.name, hasContent: n._count.norths > 0, youtube: y ? { id: y.id, language: y.language, active: y.active, connected: y.youtubeChannelId !== null, tokenState: accountState(y, now), publicSlug: y.publicSlug } : null }];
      }),
    );
    return { items: shown.map((l) => ({ theme: l.theme, channel: (l.nicheId && channels.get(l.nicheId)) || null })), total: lines.length, page, pageSize };
  }

  async create(actorId: string, name: string): Promise<ThemeView> {
    const row = await unique(() =>
      this.prisma.$transaction(async (tx) => {
        // One creation at a time, so that the bound holds.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('themes'))`;
        if ((await tx.theme.count()) >= THEMES_MAX) throw new AppException(ErrorCode.CONFLICT, `At most ${THEMES_MAX} themes`, HttpStatus.CONFLICT);
        return tx.theme.create({ data: { name }, select: { id: true, name: true } });
      }),
    );
    this.logger.log(`Theme ${row.id} created by ${actorId}`);
    return row;
  }

  async rename(id: string, name: string): Promise<ThemeView> {
    const n = await unique(() => this.prisma.theme.updateMany({ where: { id }, data: { name } }));
    if (n.count === 0) throw themeNotFound();
    return { id, name };
  }

  /** Deletes the theme; its channels stay, with no theme. */
  async remove(id: string): Promise<void> {
    const n = await this.prisma.theme.deleteMany({ where: { id } });
    if (n.count === 0) throw themeNotFound();
  }

  /** Names the AI suggests for a new channel of the theme, in one language. Nothing is stored. */
  async suggestChannelNames(id: string, language: string): Promise<{ names: ChannelNameIdea[] }> {
    const theme = await this.prisma.theme.findUnique({ where: { id }, include: { niches: { select: { name: true } } } });
    if (!theme) throw themeNotFound();
    const res = await this.ai.generateJson(channelNamesSchema, {
      instructions: channelNamesInstructions(),
      input: channelNamesInput(theme, language, null, theme.niches.map((n) => n.name)),
      name: 'channel_names',
      maxOutputTokens: 1500,
    });
    const names = pickChannelNames(res.output.names);
    if (!names) throw new AppException(ErrorCode.AI_BAD_OUTPUT, 'The AI answered something unusable.', HttpStatus.BAD_GATEWAY);
    return { names };
  }
}

export function themeNotFound(): AppException {
  return AppException.notFound('Theme not found');
}

async function unique<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new AppException(ErrorCode.CONFLICT, 'There is already a theme with this name', HttpStatus.CONFLICT);
    throw err;
  }
}
