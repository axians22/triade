import { Injectable } from '@nestjs/common';
import { accountState, type ChannelTokenState } from '../channels/channels.domain.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ChannelLine {
  /** The niche: what the panel calls the channel. */
  id: string;
  name: string;
  /** False while no content (north) was written. */
  hasContent: boolean;
  /** Where it publishes (the active one, else the latest), with or without a YouTube account; null while not started. */
  youtube: { id: string; language: string; active: boolean; connected: boolean; tokenState: ChannelTokenState | null } | null;
}

export interface ChannelLinePage {
  items: ChannelLine[];
  total: number;
  page: number;
  pageSize: number;
}

/** The first screen: every channel by name, a page at a time. */
@Injectable()
export class ChannelLinesService {
  constructor(private readonly prisma: PrismaService) {}

  async page(page: number, pageSize: number, now = new Date()): Promise<ChannelLinePage> {
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.niche.count(),
      this.prisma.niche.findMany({
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          _count: { select: { norths: true } },
          channels: { select: { id: true, language: true, active: true, youtubeChannelId: true, expiresAt: true, tokenState: true }, orderBy: [{ active: 'desc' }, { connectedAt: 'desc' }], take: 1 },
        },
      }),
    ]);
    const items = rows.map((n) => {
      const y = n.channels[0];
      return { id: n.id, name: n.name, hasContent: n._count.norths > 0, youtube: y ? { id: y.id, language: y.language, active: y.active, connected: y.youtubeChannelId !== null, tokenState: accountState(y, now) } : null };
    });
    return { items, total, page, pageSize };
  }
}
