import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { channelExpiresAt } from '../../src/channels/channels.domain.js';
import { ChannelsService } from '../../src/channels/channels.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { ABOUT } from './about.js';

export interface SeededChannel {
  channelId: string;
}

/** What a video row copies from its channel. */
export const VIDEO_TEXT = { channelAbout: ABOUT, durationMinMinutes: 15, durationMaxMinutes: 25 };

/** A channel with its text and a connected account with encrypted tokens, straight in the database. */
export async function seedChannel(
  app: INestApplication,
  opts: { language?: string; name?: string; about?: string; refreshToken?: string; accessToken?: string | null; accessExpiresAt?: Date | null } = {},
): Promise<SeededChannel> {
  const prisma = app.get(PrismaService);
  const id = randomUUID();
  const name = opts.name ?? `Channel ${id.slice(0, 8)}`;
  const connectedAt = new Date();
  await prisma.channel.create({
    data: {
      id,
      name,
      language: opts.language ?? 'en',
      about: opts.about ?? ABOUT,
      durationMinMinutes: 15,
      durationMaxMinutes: 25,
      youtubeChannelId: `UC_${id.slice(0, 8)}`,
      youtubeTitle: `${name} on YouTube`,
      connectedAt,
      expiresAt: channelExpiresAt(connectedAt),
    },
  });
  await app.get(ChannelsService).storeTokens(id, {
    refreshToken: opts.refreshToken ?? 'refresh-token-1',
    accessToken: opts.accessToken === undefined ? 'access-token-1' : opts.accessToken,
    accessExpiresAt: opts.accessExpiresAt === undefined ? new Date(Date.now() + 3_600_000) : opts.accessExpiresAt,
  });
  return { channelId: id };
}
