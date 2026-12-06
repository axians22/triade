import type { FileHandle } from 'node:fs/promises';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Credentials } from 'google-auth-library';
import { ChannelsService } from '../channels/channels.service.js';
import { GoogleOAuth } from '../channels/google-oauth.js';
import { AppConfig } from '../config/app-config.service.js';
import { InvalidVideoFileError, openStoredVideo } from '../factory/video-file.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DeferStepError, PermanentStepError, RetryableStepError } from '../queue/job-outcome.js';
import type { VideoStepResult } from '../queue/job-queue.service.js';
import { type StepContext, type StepHandler, VideoWorker, type WorkVideo } from '../queue/video-worker.js';
import { SettingsService } from '../settings/settings.service.js';
import { nextPacificMidnight, pacificDayStart } from '../youtube/pacific-time.js';
import { type VideoMetadata, YoutubeUploadError } from '../youtube/resumable-upload.js';
import { YOUTUBE_PUBLISHER, type YoutubePublisher } from '../youtube/youtube-publisher.js';

/** YouTube's limits: title 100 characters, description 5000 UTF-8 bytes, tags 500 characters as YouTube counts them. */
const TITLE_MAX_CHARS = 100;
const DESCRIPTION_MAX_BYTES = 5000;
const TAGS_MAX_TOTAL = 500;

/** At most `max` characters (code points: an emoji is never split). */
function cutChars(text: string, max: number): string {
  return [...text].slice(0, max).join('');
}

/** At most `max` UTF-8 bytes, cut on a character boundary. */
function cutBytes(text: string, max: number): string {
  let bytes = 0;
  let out = '';
  for (const ch of text) {
    bytes += Buffer.byteLength(ch, 'utf8');
    if (bytes > max) break;
    out += ch;
  }
  return out;
}

/** A tag's share of the 500 characters: YouTube quotes a tag with a space (+2) and puts a comma between tags. */
const tagCost = (tag: string) => tag.length + (/\s/.test(tag) ? 2 : 0);

export function uploadMetadata(video: Pick<WorkVideo, 'title' | 'description' | 'tags' | 'topic'>, language: string): VideoMetadata {
  const tags: string[] = [];
  let total = 0;
  for (const t of video.tags) {
    const tag = t.replaceAll(/[<>]/g, '').trim();
    if (!tag) continue;
    const cost = tagCost(tag) + (tags.length > 0 ? 1 : 0);
    if (total + cost > TAGS_MAX_TOTAL) continue;
    tags.push(tag);
    total += cost;
  }
  return {
    snippet: {
      // YouTube refuses < and > in titles and descriptions.
      title: cutChars((video.title ?? video.topic).replaceAll(/[<>]/g, ''), TITLE_MAX_CHARS),
      description: cutBytes((video.description ?? '').replaceAll(/[<>]/g, ''), DESCRIPTION_MAX_BYTES),
      tags,
      defaultLanguage: language,
      defaultAudioLanguage: language,
    },
    status: { privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true },
  };
}

/** A token-endpoint error code (invalid_grant...) from a google-auth-library failure, or null. */
function oauthErrorCode(err: unknown): string | null {
  const data = (err as { response?: { data?: { error?: unknown } } } | null)?.response?.data;
  return typeof data?.error === 'string' ? data.error : null;
}

/**
 * UPLOAD: sends the MP4 to the channel as a private video (ADR 0007), with YouTube's resumable protocol. Refreshes the
 * access token with the stored refresh token (re-encrypting what Google rotates), respects the daily upload cap and
 * waits for the quota reset (midnight Pacific) instead of failing. Never uploads a video twice: the session is stored
 * before the first chunk (a restart resumes it) and the YouTube id right after the upload (a re-run skips it).
 */
@Injectable()
export class UploadStep implements StepHandler, OnModuleInit {
  readonly step = 'UPLOAD' as const;
  private readonly logger = new Logger(UploadStep.name);

  constructor(
    private readonly worker: VideoWorker,
    private readonly channels: ChannelsService,
    private readonly google: GoogleOAuth,
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    @Inject(YOUTUBE_PUBLISHER) private readonly publisher: YoutubePublisher,
  ) {}

  onModuleInit(): void {
    this.worker.register(this);
  }

  async run({ video }: StepContext): Promise<VideoStepResult> {
    if (video.youtubeVideoId) {
      // An earlier attempt finished the upload but not the job (restart, failed commit).
      this.logger.log(`Video ${video.id} was already uploaded as ${video.youtubeVideoId}; not uploading again`);
      return { youtubeVideoId: video.youtubeVideoId, uploadedAt: video.uploadedAt ?? new Date(), uploadSessionUrl: null };
    }
    const conf = this.config.factory;
    if (!conf) throw new PermanentStepError('factory_not_configured', 'Set VIDEOS_DIR to upload rendered videos');
    const file = await this.videoFile(conf.videosDir, video.videoPath);
    try {
      return await this.upload(video, file);
    } finally {
      await file.close();
    }
  }

  private async upload(video: WorkVideo, file: FileHandle): Promise<VideoStepResult> {
    const channel = video.channel;
    // The queue holds these back; this keeps an account that never existed from being marked expired.
    if (channel.youtubeChannelId === null) throw new DeferStepError(new Date(Date.now() + 3_600_000), 'No YouTube account is connected yet');
    if (!channel.active) throw new PermanentStepError('channel_inactive', 'The channel was disconnected');
    await this.checkDailyCap(channel.id, channel.dailyUploadCap);

    const accessToken = await this.accessToken(channel.id);
    let result: { id: string };
    try {
      result = await this.publisher.upload({
        accessToken,
        file,
        metadata: uploadMetadata(video, channel.language),
        resumeSession: video.uploadSessionUrl,
        onSession: async (uploadSessionUrl) => {
          await this.prisma.video.update({ where: { id: video.id }, data: { uploadSessionUrl } });
        },
      });
    } catch (err) {
      if (!(err instanceof YoutubeUploadError)) throw err;
      if (err.kind === 'quota') throw new DeferStepError(nextPacificMidnight(new Date()), err.message);
      if (err.kind === 'unauthorized') {
        // Forget the access token so the next attempt refreshes it.
        await this.channels.storeTokens(channel.id, { accessToken: null, accessExpiresAt: null });
        throw new RetryableStepError('upload_failed', err.message);
      }
      if (err.kind === 'forbidden') throw new PermanentStepError('upload_forbidden', err.message);
      if (err.kind === 'rejected') throw new PermanentStepError('upload_rejected', err.message);
      throw new RetryableStepError('upload_failed', err.message);
    }
    // Stored in its own write, before the job completes: whatever happens next, this video is not uploaded again.
    const uploadedAt = new Date();
    await this.prisma.video.update({ where: { id: video.id }, data: { youtubeVideoId: result.id, uploadedAt, uploadSessionUrl: null } });
    this.logger.log(`Video ${video.id} uploaded as private YouTube video ${result.id}`);
    return { youtubeVideoId: result.id, uploadedAt, uploadSessionUrl: null };
  }

  /** Opens the MP4 with RENDER's checks done again on the handle (the factory can write to the folder meanwhile). */
  private async videoFile(videosDir: string, relativePath: string | null): Promise<FileHandle> {
    if (!relativePath) throw new PermanentStepError('render_invalid', 'The video has no rendered file');
    try {
      return (await openStoredVideo(videosDir, relativePath)).handle;
    } catch (err) {
      throw new PermanentStepError('render_invalid', err instanceof InvalidVideoFileError ? err.message : 'The rendered file is missing');
    }
  }

  /** Settings' daily cap, or the channel's own; at the cap the upload waits for the next quota day. */
  private async checkDailyCap(channelId: string, override: number | null): Promise<void> {
    const cap = override ?? (await this.settings.get()).dailyUploadCap;
    const now = new Date();
    const today = await this.prisma.video.count({ where: { channelId, uploadedAt: { gte: pacificDayStart(now) } } });
    if (today >= cap) throw new DeferStepError(nextPacificMidnight(now), `The channel reached its daily upload cap (${cap})`);
  }

  /** A valid access token, refreshed with the refresh token when needed; rotated tokens are stored encrypted. */
  private async accessToken(channelId: string): Promise<string> {
    const tokens = await this.channels.tokens(channelId);
    if (!tokens) {
      await this.channels.markTokenFailure(channelId, 'expired', 'The channel has no usable token; reconnect it');
      throw new PermanentStepError('token_expired', 'The channel has no usable token');
    }
    const client = await this.google.client();
    client.setCredentials({ refresh_token: tokens.refreshToken, access_token: tokens.accessToken, expiry_date: tokens.accessExpiresAt?.getTime() ?? 1 });
    const saves: Promise<void>[] = [];
    client.on('tokens', (t: Credentials) => {
      saves.push(
        this.channels.storeTokens(channelId, {
          accessToken: t.access_token ?? null,
          accessExpiresAt: t.expiry_date ? new Date(t.expiry_date) : null,
          ...(t.refresh_token ? { refreshToken: t.refresh_token } : {}),
        }),
      );
    });
    try {
      const { token } = await client.getAccessToken();
      await Promise.all(saves);
      if (!token) throw new RetryableStepError('upload_failed', 'Google returned no access token');
      return token;
    } catch (err) {
      if (err instanceof RetryableStepError) throw err;
      const code = oauthErrorCode(err);
      if (code === 'invalid_grant') {
        await this.channels.markTokenFailure(channelId, 'expired', 'Google refused the refresh token (expired or revoked); reconnect the channel');
        throw new PermanentStepError('token_expired', 'Google refused the refresh token');
      }
      if (code === 'invalid_client' || code === 'unauthorized_client') {
        await this.channels.markTokenFailure(channelId, 'error', `Google refused the OAuth client (${code})`);
        throw new PermanentStepError('token_error', `Google refused the OAuth client (${code})`);
      }
      throw new RetryableStepError('upload_failed', `The token refresh failed: ${err instanceof Error ? err.message.slice(0, 200) : 'unknown error'}`);
    }
  }
}
