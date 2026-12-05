import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { Credentials } from 'google-auth-library';
import { accountState } from '../channels/channels.domain.js';
import { ChannelsService } from '../channels/channels.service.js';
import { GoogleOAuth } from '../channels/google-oauth.js';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { chunk, IDS_PER_CALL, readPrivacy } from './blog.domain.js';

export const YOUTUBE_VIDEOS_URL = 'https://www.googleapis.com/youtube/v3/videos';
const REQUEST_TIMEOUT_MS = 15_000;
const REMOVED_RECHECK_MS = 86_400_000;

export interface SyncResult {
  channels: number;
  checked: number;
  public: number;
  /** Channels that could not be read (token expired, Google unavailable). */
  failed: number;
  /** True when another check was running and this one did nothing. */
  busy?: boolean;
}

/**
 * Reads from YouTube which uploaded videos the owner already made public (ADR 0019): the upload is always private,
 * and the blog shows a video only after it is public. Uses each channel's own token (youtube.readonly).
 */
@Injectable()
export class PublicationService {
  private readonly logger = new Logger(PublicationService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly channels: ChannelsService,
    private readonly google: GoogleOAuth,
    private readonly config: AppConfig,
  ) {}

  @Cron('*/30 * * * *', { name: 'youtube-visibility' })
  async cron(): Promise<void> {
    if (!this.config.workerEnabled) return;
    try {
      await this.sync();
    } catch (err) {
      this.logger.error(`Visibility check failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  }

  /** Checks every active channel, or one. A check already running makes this one a no-op. */
  async sync(channelId?: string, now = new Date()): Promise<SyncResult> {
    const result: SyncResult = { channels: 0, checked: 0, public: 0, failed: 0 };
    if (this.running) return { ...result, busy: true };
    this.running = true;
    try {
      const channels = await this.prisma.youtubeChannel.findMany({ where: { active: true, youtubeChannelId: { not: null }, ...(channelId ? { id: channelId } : {}) }, select: { id: true, youtubeChannelId: true, expiresAt: true, tokenState: true } });
      for (const channel of channels) {
        const videos = await this.prisma.video.findMany({
          where: {
            channelId: channel.id,
            youtubeVideoId: { not: null },
            // NULL (never checked) must be asked too: in SQL, NULL <> 'removed' is not true. A "removed" video is
            // asked again once a day, in case YouTube left it out of an answer by mistake.
            OR: [{ youtubePrivacy: null }, { youtubePrivacy: { not: 'removed' } }, { youtubeCheckedAt: { lt: new Date(now.getTime() - REMOVED_RECHECK_MS) } }],
          },
          select: { id: true, youtubeVideoId: true },
        });
        if (videos.length === 0) continue;
        result.channels += 1;
        const state = accountState(channel, now);
        const token = state === 'connected' || state === 'expiring' ? await this.accessToken(channel.id) : null;
        if (!token) {
          result.failed += 1;
          continue;
        }
        try {
          for (const batch of chunk(videos, IDS_PER_CALL)) {
            const ids = batch.map((v) => v.youtubeVideoId!);
            const privacy = await this.read(token, ids);
            for (const v of batch) {
              const p = privacy.get(v.youtubeVideoId!)!;
              await this.prisma.video.update({ where: { id: v.id }, data: { youtubePrivacy: p, youtubeCheckedAt: now } });
              result.checked += 1;
              if (p === 'public') result.public += 1;
            }
          }
        } catch (err) {
          result.failed += 1;
          this.logger.warn(`Visibility of channel ${channel.id} not read: ${err instanceof Error ? err.message : 'unknown error'}`);
        }
      }
      return result;
    } finally {
      this.running = false;
    }
  }

  private async read(token: string, ids: string[]) {
    const url = `${YOUTUBE_VIDEOS_URL}?part=status&maxResults=${IDS_PER_CALL}&id=${ids.map(encodeURIComponent).join(',')}`;
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), redirect: 'error' });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    const privacy = readPrivacy(ids, await res.json());
    if (!privacy) throw new Error('YouTube answered in an unexpected format');
    return privacy;
  }

  /** A valid access token of the channel, or null (no token, or Google refused the refresh: the upload step reports that). */
  private async accessToken(channelId: string): Promise<string | null> {
    const tokens = await this.channels.tokens(channelId);
    if (!tokens) return null;
    try {
      const client = await this.google.client();
      client.setCredentials({ refresh_token: tokens.refreshToken, access_token: tokens.accessToken, expiry_date: tokens.accessExpiresAt?.getTime() ?? 1 });
      const saves: Promise<void>[] = [];
      client.on('tokens', (t: Credentials) => {
        saves.push(this.channels.storeTokens(channelId, { accessToken: t.access_token ?? null, accessExpiresAt: t.expiry_date ? new Date(t.expiry_date) : null, ...(t.refresh_token ? { refreshToken: t.refresh_token } : {}) }));
      });
      const { token } = await client.getAccessToken();
      await Promise.all(saves);
      return token ?? null;
    } catch (err) {
      this.logger.warn(`No access token for channel ${channelId}: ${err instanceof Error ? err.name : 'error'}`);
      return null;
    }
  }
}
