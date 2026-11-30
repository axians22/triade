import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { channelExpiresAt } from '../../src/channels/channels.domain.js';
import { ChannelsService } from '../../src/channels/channels.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { validNorth } from './north.js';

export interface SeededChannel {
  nicheId: string;
  northId: string;
  channelId: string;
}

/** A niche with a north (version 1) and an active channel with encrypted tokens, straight in the database. */
export async function seedChannel(
  app: INestApplication,
  opts: { language?: string; slug?: string; refreshToken?: string; accessToken?: string | null; accessExpiresAt?: Date | null } = {},
): Promise<SeededChannel> {
  const prisma = app.get(PrismaService);
  const slug = opts.slug ?? `niche-${randomUUID().slice(0, 8)}`;
  const niche = await prisma.niche.create({ data: { name: slug, slug } });
  const north = await prisma.nicheNorth.create({ data: { ...validNorth, nicheId: niche.id, version: 1 } });
  const id = randomUUID();
  const connectedAt = new Date();
  await prisma.youtubeChannel.create({
    data: { id, youtubeChannelId: `UC_${id.slice(0, 8)}`, title: `Channel ${slug}`, nicheId: niche.id, language: opts.language ?? 'en', connectedAt, expiresAt: channelExpiresAt(connectedAt) },
  });
  await app.get(ChannelsService).storeTokens(id, {
    refreshToken: opts.refreshToken ?? 'refresh-token-1',
    accessToken: opts.accessToken === undefined ? 'access-token-1' : opts.accessToken,
    accessExpiresAt: opts.accessExpiresAt === undefined ? new Date(Date.now() + 3_600_000) : opts.accessExpiresAt,
  });
  return { nicheId: niche.id, northId: north.id, channelId: id };
}
