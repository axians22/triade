import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Credentials, OAuth2Client } from 'google-auth-library';
import { DecryptionError, decryptSecret, encryptSecret } from '../common/crypto/aes-gcm.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AiService } from '../ai/ai.service.js';
import { AppConfig } from '../config/app-config.service.js';
import { Prisma, type Channel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { type ChannelReferences, ChannelReferencesService } from './channel-references.service.js';
import { defaultLength } from './channel-text.js';
import { type ChannelIdentity, identityAnswerSchema, identityInput, identityInstructions, type IdentityInput, parseIdentity } from './channel-identity.js';
import { accountState, type ChannelTokenState, channelExpiresAt, EXPIRING_WITHIN_DAYS, YOUTUBE_SCOPES } from './channels.domain.js';
import { IdentityPhotoService } from './identity-photo.service.js';
import { GoogleOAuth } from './google-oauth.js';
import { browserBinding, signOAuthState, verifyOAuthState } from './oauth-state.js';

const PHOTO = { select: { provider: true, author: true, pageUrl: true, query: true, updatedAt: true } } as const;
type PhotoRow = { provider: string; author: string; pageUrl: string; query: string; updatedAt: Date } | null;

export interface ChannelView {
  id: string;
  name: string;
  language: string;
  /** What the channel is, in the owner's words; empty until written. */
  about: string;
  durationMinMinutes: number;
  durationMaxMinutes: number;
  /** Null while no YouTube account was ever connected (ADR 0027), like youtubeTitle and the dates below it. */
  youtubeChannelId: string | null;
  youtubeTitle: string | null;
  connected: boolean;
  connectedAt: string | null;
  expiresAt: string | null;
  tokenState: ChannelTokenState | null;
  lastError: string | null;
  dailyUploadCap: number | null;
  /** Tagline, about, sign-off and colours (ADR 0018); null until it is created. */
  identity: ChannelIdentity | null;
  /** The stock photo behind the avatar and the banner (GET /channels/:id/identity/photo); null when there is none. */
  identityPhoto: { provider: string; author: string; pageUrl: string; query: string; version: string } | null;
  /** The Edge TTS voice of this channel; null uses the one in Settings. */
  voiceName: string | null;
  /** False after the YouTube account was disconnected: no video is made until it is connected again. */
  active: boolean;
  createdAt: string;
}

export type ChannelDetail = ChannelView & { references: ChannelReferences };

export interface ChannelPage {
  items: ChannelView[];
  total: number;
  page: number;
  pageSize: number;
}

export interface NewChannel {
  name: string;
  language: string;
  about?: string;
  durationMinMinutes?: number;
  durationMaxMinutes?: number;
}

export type ChannelPatch = Partial<NewChannel> & { dailyUploadCap?: number | null; voiceName?: string | null };

/** Why a connection failed, shown by the panel (?result=error&reason=...). */
export type ConnectFailure =
  | 'invalid_state'
  | 'other_browser'
  | 'denied'
  | 'google_error'
  | 'no_refresh_token'
  | 'no_channel'
  | 'channel_taken'
  | 'channel_mismatch'
  | 'not_found';

export interface ChannelTokens {
  accessToken: string | null;
  accessExpiresAt: Date | null;
  refreshToken: string;
}

const aad = (id: string, kind: 'access' | 'refresh') => `channel:${id}:${kind}`;

class ConnectError extends Error {
  constructor(readonly reason: ConnectFailure) {
    super(reason);
  }
}

/** Channels (ADR 0030) and their YouTube accounts: OAuth connection (ADR 0007), encrypted tokens and their state. */
@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly google: GoogleOAuth,
    private readonly ai: AiService,
    private readonly photos: IdentityPhotoService,
    private readonly settings: SettingsService,
    private readonly references: ChannelReferencesService,
  ) {}

  /** Channels by name, a page at a time; with `attention`, only those whose YouTube connection needs a click. */
  async list(page: number, pageSize: number, attention = false, now = new Date()): Promise<ChannelPage> {
    const where: Prisma.ChannelWhereInput = attention
      ? { ...HAS_ACCOUNT, OR: [{ tokenState: { in: ['expiring', 'expired', 'error'] } }, { expiresAt: { lte: new Date(now.getTime() + EXPIRING_WITHIN_DAYS * 86_400_000) } }] }
      : {};
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.channel.count({ where }),
      this.prisma.channel.findMany({ where, include: { photo: PHOTO }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
    ]);
    return { items: rows.map((r) => toChannelView(r, now, r.photo)), total, page, pageSize };
  }

  async get(id: string, now = new Date()): Promise<ChannelDetail> {
    const row = await this.prisma.channel.findUnique({ where: { id }, include: { photo: PHOTO } });
    if (!row) throw channelNotFound();
    return { ...toChannelView(row, now, row.photo), references: await this.references.summary(id) };
  }

  /** A new channel, without a YouTube account: videos can be made at once (ADR 0027). */
  async create(input: NewChannel): Promise<ChannelDetail> {
    const length = defaultLength(await this.settings.get());
    const data = { ...length, ...input };
    // Only one end given: the other follows it when the default would be on the wrong side.
    if (input.durationMaxMinutes === undefined) data.durationMaxMinutes = Math.max(data.durationMaxMinutes, data.durationMinMinutes);
    if (input.durationMinMinutes === undefined) data.durationMinMinutes = Math.min(data.durationMinMinutes, data.durationMaxMinutes);
    checkLength(data.durationMinMinutes, data.durationMaxMinutes);
    const row = await this.prisma.channel.create({ data });
    this.logger.log(`Channel ${row.id} (${row.language}) created`);
    return this.get(row.id);
  }

  /** The language changes only while there is no account and nothing was written in it (no video). */
  async update(id: string, patch: ChannelPatch): Promise<ChannelDetail> {
    await this.prisma.$transaction(async (tx) => {
      const row = await lockChannel(tx, id);
      if (!row) throw channelNotFound();
      checkLength(patch.durationMinMinutes ?? row.durationMinMinutes, patch.durationMaxMinutes ?? row.durationMaxMinutes);
      const data: Prisma.ChannelUpdateInput = { ...patch };
      if (patch.language !== undefined && patch.language !== row.language) {
        if (row.youtubeChannelId !== null || (await tx.video.count({ where: { channelId: id } })) > 0) {
          throw new AppException(ErrorCode.INVALID_STATE, 'The language can only change before connecting YouTube, while the channel has no video', HttpStatus.CONFLICT);
        }
        // The voice, the identity and its photo are written in a language: another one starts without them.
        if (primaryLanguage(patch.language) !== primaryLanguage(row.language)) {
          Object.assign(data, { voiceName: null, identity: Prisma.DbNull });
          await tx.channelPhoto.deleteMany({ where: { channelId: id } });
        }
      }
      await tx.channel.update({ where: { id }, data });
    });
    return this.get(id);
  }

  /** Deletes a channel with its identity; 409 while it has videos or a YouTube account still connected. */
  async remove(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const row = await lockChannel(tx, id);
      if (!row) throw channelNotFound();
      const connected = row.youtubeChannelId !== null && row.active;
      if (connected || (await tx.video.count({ where: { channelId: id } })) > 0) {
        throw new AppException(ErrorCode.CHANNEL_IN_USE, 'This channel still has a YouTube connection or videos', HttpStatus.CONFLICT);
      }
      await tx.channel.delete({ where: { id } });
    });
    this.logger.log(`Channel ${id} deleted`);
  }

  /** The Google consent URL for the YouTube account of this channel: the first connection, or new tokens. */
  async connectUrl(browser: string, id: string): Promise<{ url: string }> {
    const client = await this.google.client();
    if ((await this.prisma.channel.count({ where: { id } })) === 0) throw channelNotFound();
    return { url: this.consentUrl(client, signOAuthState({ channelId: id, browser }, this.config.sessionSecret)) };
  }

  /**
   * Finishes the OAuth flow (the callback): checks the state, exchanges the code, reads the channel and stores the
   * tokens encrypted. The state is bound to the browser that started the flow (`browserToken` is its cookie), so a
   * leaked or planted consent URL is useless anywhere else. Returns the panel URL to redirect to; never throws for a
   * user-facing failure.
   */
  async completeConnection(query: { code?: string; state?: string; error?: string }, browserToken: string | null): Promise<string> {
    const state = query.state ? verifyOAuthState(query.state, this.config.sessionSecret) : null;
    // With a valid state the browser lands on the settings of that channel; else, or when it is gone, on the list.
    const back = (result: 'connected' | 'error', reason?: ConnectFailure) =>
      `${this.config.publicUrl}${state && reason !== 'not_found' ? `/channels/${state.channelId}/settings` : '/channels'}?result=${result}${reason ? `&reason=${reason}` : ''}`;
    if (!state) return back('error', 'invalid_state');
    if (!browserToken || browserBinding(browserToken) !== state.browser) return back('error', 'other_browser');
    if (query.error || !query.code) return back('error', 'denied');
    try {
      const client = await this.google.client();
      let credentials: Credentials;
      try {
        credentials = (await client.getToken(query.code)).tokens;
      } catch (err) {
        this.logger.warn(`Google refused the OAuth code: ${describe(err)}`);
        throw new ConnectError('google_error');
      }
      if (!credentials.refresh_token) throw new ConnectError('no_refresh_token');
      client.setCredentials(credentials);
      let channel: { id: string; title: string };
      try {
        const res = await this.google.youtube(client).channels.list({ part: ['snippet'], mine: true });
        const item = res.data.items?.[0];
        if (!item?.id) throw new ConnectError('no_channel');
        channel = { id: item.id, title: (item.snippet?.title ?? item.id).slice(0, 200) };
      } catch (err) {
        if (err instanceof ConnectError) throw err;
        this.logger.warn(`YouTube channels.list failed: ${describe(err)}`);
        throw new ConnectError('google_error');
      }
      const tokens = { accessToken: credentials.access_token ?? null, accessExpiresAt: credentials.expiry_date ? new Date(credentials.expiry_date) : null, refreshToken: credentials.refresh_token };
      await this.saveConnection(state.channelId, channel, tokens);
      this.logger.log(`YouTube account of channel ${state.channelId} connected`);
      return back('connected');
    } catch (err) {
      if (err instanceof ConnectError) return back('error', err.reason);
      this.logger.error(`Channel connection failed: ${describe(err)}`);
      return back('error', 'google_error');
    }
  }

  /**
   * Asks the free AI for the channel identity from its name and text, and stores it in place of the previous one. An AI
   * failure leaves what was stored.
   */
  async createIdentity(id: string): Promise<ChannelDetail> {
    const channel = await this.prisma.channel.findUnique({ where: { id }, select: { name: true, about: true, language: true } });
    if (!channel) throw channelNotFound();
    const res = await this.ai.generateJson(identityAnswerSchema, { instructions: identityInstructions(channel.language), input: identityInput(channel), name: 'channel_identity', maxOutputTokens: 1500 });
    this.logger.log(`Identity of channel ${id} written via ${res.provider}`);
    const { photoQuery, ...identity } = res.output;
    await this.saveIdentity(id, identity);
    await this.photos.pickFirst(id, photoQuery);
    return this.get(id);
  }

  /** Stores an edited identity. */
  async saveIdentity(id: string, identity: IdentityInput): Promise<ChannelDetail> {
    const stored: ChannelIdentity = { ...identity, createdAt: new Date().toISOString() };
    const n = await this.prisma.channel.updateMany({ where: { id }, data: { identity: stored as unknown as Prisma.InputJsonValue } });
    if (n.count === 0) throw channelNotFound();
    return this.get(id);
  }

  /** Wipes the tokens and deactivates the channel; its videos stay. */
  async disconnect(id: string): Promise<void> {
    const n = await this.prisma.channel.updateMany({
      where: { id, youtubeChannelId: { not: null } },
      data: { active: false, ...emptyTokens, tokenState: 'expired', lastError: null },
    });
    if (n.count === 0) throw (await this.prisma.channel.count({ where: { id } })) > 0 ? neverConnected() : channelNotFound();
    this.logger.log(`YouTube channel ${id} disconnected`);
  }

  /** Stores the token state computed now for every active channel (hourly job). Returns how many changed. */
  async refreshTokenStates(now = new Date()): Promise<number> {
    const rows = await this.prisma.channel.findMany({ where: HAS_ACCOUNT, select: { id: true, youtubeChannelId: true, expiresAt: true, tokenState: true } });
    let changed = 0;
    for (const row of rows) {
      const next = accountState(row, now);
      if (next === null || next === row.tokenState) continue;
      await this.prisma.channel.update({ where: { id: row.id }, data: { tokenState: next } });
      changed++;
    }
    return changed;
  }

  /** The decrypted tokens of an active channel. Null when it has none or they cannot be decrypted. */
  async tokens(id: string): Promise<ChannelTokens | null> {
    const row = await this.prisma.channel.findUnique({ where: { id } });
    if (!row?.active || !row.refreshCiphertext || !row.refreshIv || !row.refreshAuthTag) return null;
    const key = this.config.encryptionKey;
    try {
      const refreshToken = decryptSecret({ ciphertext: Buffer.from(row.refreshCiphertext), iv: Buffer.from(row.refreshIv), authTag: Buffer.from(row.refreshAuthTag) }, key, aad(id, 'refresh'));
      const accessToken =
        row.accessCiphertext && row.accessIv && row.accessAuthTag
          ? decryptSecret({ ciphertext: Buffer.from(row.accessCiphertext), iv: Buffer.from(row.accessIv), authTag: Buffer.from(row.accessAuthTag) }, key, aad(id, 'access'))
          : null;
      return { accessToken, accessExpiresAt: row.accessExpiresAt, refreshToken };
    } catch (err) {
      if (!(err instanceof DecryptionError)) throw err;
      this.logger.warn(`Tokens of channel ${id} are unreadable (TOKEN_ENCRYPTION_KEY changed?); reconnect it`);
      return null;
    }
  }

  /** Stores refreshed tokens (Google may rotate the refresh token too); keeps the stored one when none is given. */
  async storeTokens(id: string, tokens: { accessToken?: string | null; accessExpiresAt?: Date | null; refreshToken?: string | null }): Promise<void> {
    await this.prisma.channel.update({ where: { id }, data: this.encryptTokens(id, tokens) });
  }

  /** Marks the channel's token refused by Google: "expired" (invalid_grant) or "error". */
  async markTokenFailure(id: string, state: 'expired' | 'error', message: string): Promise<void> {
    await this.prisma.channel.update({ where: { id }, data: { tokenState: state, lastError: message.slice(0, 500) } });
  }

  private consentUrl(client: OAuth2Client, state: string): string {
    // offline + consent: Google returns a refresh token every time, also on a reconnect.
    return client.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: [...YOUTUBE_SCOPES], state, include_granted_scopes: false });
  }

  /**
   * Stores the account in the channel. While it is connected, only the same account may renew the tokens; after a
   * disconnect another one may take its place, and the channel keeps its videos and identity.
   */
  private async saveConnection(id: string, account: { id: string; title: string }, tokens: ChannelTokens): Promise<void> {
    const connectedAt = new Date();
    const fresh = { youtubeTitle: account.title, connectedAt, expiresAt: channelExpiresAt(connectedAt), tokenState: 'connected' as const, lastError: null, active: true };
    try {
      await this.prisma.$transaction(async (tx) => {
        // Two consents at once for one channel take turns: the second sees what the first connected.
        const row = await lockChannel(tx, id);
        if (!row) throw new ConnectError('not_found');
        if (row.active && row.youtubeChannelId !== null && row.youtubeChannelId !== account.id) throw new ConnectError('channel_mismatch');
        await tx.channel.update({ where: { id }, data: { ...fresh, youtubeChannelId: account.id, ...this.encryptTokens(id, tokens) } });
      });
    } catch (err) {
      // The unique index on the YouTube account: another channel has it.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConnectError('channel_taken');
      throw err;
    }
  }

  private encryptTokens(id: string, tokens: { accessToken?: string | null; accessExpiresAt?: Date | null; refreshToken?: string | null }) {
    const key = this.config.encryptionKey;
    const data: Prisma.ChannelUncheckedUpdateInput = {};
    if (tokens.accessToken !== undefined) {
      const a = tokens.accessToken ? encryptSecret(tokens.accessToken, key, aad(id, 'access')) : null;
      Object.assign(data, { accessCiphertext: bytes(a?.ciphertext), accessIv: bytes(a?.iv), accessAuthTag: bytes(a?.authTag), accessExpiresAt: tokens.accessExpiresAt ?? null });
    }
    if (tokens.refreshToken) {
      const r = encryptSecret(tokens.refreshToken, key, aad(id, 'refresh'));
      Object.assign(data, { refreshCiphertext: bytes(r.ciphertext), refreshIv: bytes(r.iv), refreshAuthTag: bytes(r.authTag), keyVersion: r.keyVersion });
    }
    return data as Record<string, never>;
  }
}

/** The channel row, locked until the transaction ends; null when it does not exist. */
async function lockChannel(tx: Prisma.TransactionClient, id: string): Promise<Channel | null> {
  await tx.$queryRaw`SELECT id FROM channels WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.channel.findUnique({ where: { id } });
}

function checkLength(min: number, max: number): void {
  if (min > max) throw AppException.validation([{ path: 'durationMinMinutes', message: 'must not be more than durationMaxMinutes' }]);
}

const primaryLanguage = (tag: string) => tag.split('-')[0]!.toLowerCase();

/** A connected account: a channel without one (ADR 0027) is active too, but has no account. */
const HAS_ACCOUNT = { active: true, youtubeChannelId: { not: null } } as const;

const emptyTokens = {
  accessCiphertext: null,
  accessIv: null,
  accessAuthTag: null,
  accessExpiresAt: null,
  refreshCiphertext: null,
  refreshIv: null,
  refreshAuthTag: null,
};

function bytes(b: Buffer | undefined): Uint8Array<ArrayBuffer> | null {
  return b ? new Uint8Array(b) : null;
}

function channelNotFound(): AppException {
  return AppException.notFound('Channel not found');
}

function neverConnected(): AppException {
  return new AppException(ErrorCode.INVALID_STATE, 'No YouTube account was ever connected to this channel', HttpStatus.CONFLICT);
}

/** An error description for the log: message only, never request bodies or tokens. */
export function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300);
  return 'unknown error';
}

export function toChannelView(r: Channel, now: Date, photo: PhotoRow = null): ChannelView {
  return {
    id: r.id,
    name: r.name,
    language: r.language,
    about: r.about,
    durationMinMinutes: r.durationMinMinutes,
    durationMaxMinutes: r.durationMaxMinutes,
    youtubeChannelId: r.youtubeChannelId,
    youtubeTitle: r.youtubeTitle,
    connected: r.youtubeChannelId !== null,
    connectedAt: r.connectedAt?.toISOString() ?? null,
    expiresAt: r.expiresAt?.toISOString() ?? null,
    tokenState: r.youtubeChannelId === null ? null : r.active ? accountState(r, now) : 'expired',
    lastError: r.lastError,
    dailyUploadCap: r.dailyUploadCap,
    identity: parseIdentity(r.identity),
    identityPhoto: photo ? { provider: photo.provider, author: photo.author, pageUrl: photo.pageUrl, query: photo.query, version: photo.updatedAt.toISOString() } : null,
    voiceName: r.voiceName,
    active: r.active,
    createdAt: r.createdAt.toISOString(),
  };
}
