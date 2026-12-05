import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Credentials, OAuth2Client } from 'google-auth-library';
import { DecryptionError, decryptSecret, encryptSecret } from '../common/crypto/aes-gcm.js';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AiService } from '../ai/ai.service.js';
import { AppConfig } from '../config/app-config.service.js';
import { Prisma, type YoutubeChannel } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type ChannelProduct, parseProduct, type ProductInput, productMissing, type ProductRequirement } from './channel-product.js';
import { type ChannelIdentity, identityAnswerSchema, identityInput, identityInstructions, type IdentityInput, parseIdentity } from './channel-identity.js';
import { accountState, type ChannelTokenState, channelExpiresAt, YOUTUBE_SCOPES } from './channels.domain.js';
import { IdentityPhotoService } from './identity-photo.service.js';
import { GoogleOAuth } from './google-oauth.js';
import { signOAuthState, verifyOAuthState } from './oauth-state.js';
import { identifiedSeller, type Offer, parseOffers } from './channel-offers.js';

export interface EbookSummary {
  /** Names the book: a new one has a new start. */
  startedAt: string;
  status: string;
  error: string | null;
  done: number;
  total: number;
  pages: number | null;
  approved: boolean;
}

const EBOOK = { select: { startedAt: true, status: true, error: true, done: true, total: true, pages: true, approvedAt: true } } as const;
type EbookRow = { startedAt: Date; status: string; error: string | null; done: number; total: number; pages: number | null; approvedAt: Date | null } | null;

const PHOTO = { select: { provider: true, author: true, pageUrl: true, query: true, updatedAt: true } } as const;
type PhotoRow = { provider: string; author: string; pageUrl: string; query: string; updatedAt: Date } | null;

const NICHE = { select: { name: true, theme: { select: { id: true, name: true } } } } as const;
type ChannelNiche = { name: string; theme: { id: string; name: string } | null };

export interface ChannelView {
  /** The stock photo behind the avatar and the banner (GET /channels/:id/identity/photo); null when there is none. */
  identityPhoto: { provider: string; author: string; pageUrl: string; query: string; version: string } | null;
  id: string;
  /** Null while no YouTube account was ever connected (ADR 0027), like the three below it. */
  youtubeChannelId: string | null;
  connected: boolean;
  /** The title of the channel on YouTube; the panel's name while there is no account. */
  title: string;
  /** What the panel calls the channel: the niche's name. */
  name: string;
  /** The name of the public page; null uses `title`. */
  pageName: string | null;
  nicheId: string;
  nicheName: string;
  themeId: string | null;
  themeName: string | null;
  language: string;
  connectedAt: string | null;
  expiresAt: string | null;
  tokenState: ChannelTokenState | null;
  lastError: string | null;
  dailyUploadCap: number | null;
  /** Tagline, about, sign-off and colours (ADR 0018); null until an admin creates it. */
  identity: ChannelIdentity | null;
  /** The Edge TTS voice of this channel; null uses the one in Settings. */
  voiceName: string | null;
  /** The address of the channel's public page (/blog/<slug>); null when it is not public. */
  publicSlug: string | null;
  /** The cards of the page besides the product. */
  offers: Offer[];
  /** True once the seller of the product is identified: paid cards need it to show. */
  sellerIdentified: boolean;
  /** What the public page sells (ADR 0021); null when nothing. */
  product: ChannelProduct | null;
  /** What still keeps the product off the public page; empty when it is there (or when there is no product). */
  productMissing: ProductRequirement[];
  /** The e-book the AI wrote for the product (ADR 0023), in short; null when the channel has none. */
  ebook: EbookSummary | null;
  active: boolean;
}

/** Why a connection failed, shown by the panel (?result=error&reason=...). */
export type ConnectFailure =
  | 'invalid_state'
  | 'session_mismatch'
  | 'denied'
  | 'google_error'
  | 'no_refresh_token'
  | 'no_channel'
  | 'channel_exists'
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

/** YouTube channels: OAuth connection (ADR 0007), encrypted tokens and their state. */
@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly google: GoogleOAuth,
    private readonly ai: AiService,
    private readonly photos: IdentityPhotoService,
  ) {}

  async list(now = new Date()): Promise<ChannelView[]> {
    const rows = await this.prisma.youtubeChannel.findMany({
      include: { niche: NICHE, ebook: EBOOK, photo: PHOTO },
      orderBy: [{ active: 'desc' }, { niche: { name: 'asc' } }, { language: 'asc' }],
    });
    return rows.map((r) => toChannelView(r, r.niche, now, r.ebook, r.photo));
  }

  async get(id: string, now = new Date()): Promise<ChannelView> {
    const row = await this.prisma.youtubeChannel.findUnique({ where: { id }, include: { niche: NICHE, ebook: EBOOK, photo: PHOTO } });
    if (!row) throw channelNotFound();
    return toChannelView(row, row.niche, now, row.ebook, row.photo);
  }

  /**
   * Starts a channel without a YouTube account (ADR 0027), so that its page and videos can be made before connecting.
   * Only for a channel that has no row at all; connecting later fills this one.
   */
  async createUnconnected(actorId: string, input: { nicheId: string; language: string }): Promise<ChannelView> {
    const id = randomUUID();
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ name: string }[]>`SELECT name FROM niches WHERE id = ${input.nicheId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw AppException.notFound('Niche not found');
      if ((await tx.youtubeChannel.count({ where: { nicheId: input.nicheId } })) > 0) throw new AppException(ErrorCode.CHANNEL_EXISTS, 'This channel was already started', HttpStatus.CONFLICT);
      await tx.youtubeChannel.create({ data: { id, nicheId: input.nicheId, language: input.language, title: locked[0]!.name, connectedAt: null, expiresAt: null } });
    });
    this.logger.log(`Channel ${id} (${input.language}) started without a YouTube account by ${actorId}`);
    return this.get(id);
  }

  /** The Google consent URL for the YouTube account of this niche, in this language. */
  async connectUrl(userId: string, input: { nicheId: string; language: string }): Promise<{ url: string }> {
    const client = await this.google.client();
    if ((await this.prisma.niche.count({ where: { id: input.nicheId } })) === 0) throw AppException.notFound('Niche not found');
    if ((await this.prisma.youtubeChannel.count({ where: { nicheId: input.nicheId, ...HAS_ACCOUNT } })) > 0) throw channelExists();
    // What was made before connecting is in the language of its row: that one wins.
    const started = await this.prisma.youtubeChannel.findFirst({ where: { nicheId: input.nicheId, youtubeChannelId: null }, select: { language: true } });
    const state = { nicheId: input.nicheId, language: started?.language ?? input.language, userId };
    return { url: this.consentUrl(client, signOAuthState(state, this.config.sessionSecret)) };
  }

  /** The Google consent URL to renew the tokens of a connected channel (weekly while the app is in Testing mode). */
  async reconnectUrl(userId: string, id: string): Promise<{ url: string }> {
    const client = await this.google.client();
    const row = await this.prisma.youtubeChannel.findUnique({ where: { id } });
    if (!row) throw channelNotFound();
    if (row.youtubeChannelId === null) throw neverConnected();
    const state = signOAuthState({ nicheId: row.nicheId, language: row.language, userId, channelId: row.id }, this.config.sessionSecret);
    return { url: this.consentUrl(client, state) };
  }

  /**
   * Finishes the OAuth flow (the callback): checks the state, exchanges the code, reads the channel and stores the
   * tokens encrypted. The state is bound to the admin who started the flow: the callback must come from that admin's
   * signed-in browser (`sessionUserId`), and they must still be an admin. A leaked consent URL is therefore useless to
   * anyone else. Returns the panel URL to redirect to; never throws for a user-facing failure.
   */
  async completeConnection(query: { code?: string; state?: string; error?: string }, sessionUserId: string | null): Promise<string> {
    const state = query.state ? verifyOAuthState(query.state, this.config.sessionSecret) : null;
    // With a valid state the admin lands on the settings of that channel; else on the list.
    const back = (result: 'connected' | 'error', reason?: ConnectFailure) =>
      `${this.config.publicUrl}${state ? `/channels/${state.nicheId}/settings` : '/themes'}?result=${result}${reason ? `&reason=${reason}` : ''}`;
    if (!state) return back('error', 'invalid_state');
    if (sessionUserId !== state.userId) return back('error', 'session_mismatch');
    const starter = await this.prisma.user.findUnique({ where: { id: state.userId }, select: { role: true } });
    if (starter?.role !== 'admin') return back('error', 'session_mismatch');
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
      const id = await this.saveConnection(state, channel, tokens);
      this.logger.log(`YouTube channel ${id} (${state.language}) connected by ${state.userId}`);
      return back('connected');
    } catch (err) {
      if (err instanceof ConnectError) return back('error', err.reason);
      this.logger.error(`Channel connection failed: ${describe(err)}`);
      return back('error', 'google_error');
    }
  }

  /** The language changes only while there is no account and nothing was written in it (no video, no e-book). */
  async update(id: string, patch: { dailyUploadCap?: number | null; voiceName?: string | null; publicSlug?: string | null; pageName?: string | null; language?: string }): Promise<ChannelView> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM youtube_channels WHERE id = ${id}::uuid FOR UPDATE`;
        const row = await tx.youtubeChannel.findUnique({ where: { id }, include: { ebook: { select: { channelId: true } }, _count: { select: { videos: true } } } });
        if (!row) throw channelNotFound();
        const data: Prisma.YoutubeChannelUpdateInput = { ...patch };
        if (patch.language !== undefined && patch.language !== row.language) {
          if (row.youtubeChannelId !== null || row._count.videos > 0 || row.ebook) {
            throw new AppException(ErrorCode.INVALID_STATE, 'The language can only change before connecting YouTube, while the channel has no video and no e-book', HttpStatus.CONFLICT);
          }
          if (primaryLanguage(patch.language) !== primaryLanguage(row.language)) {
            Object.assign(data, { voiceName: null, identity: Prisma.DbNull });
            await tx.channelPhoto.deleteMany({ where: { channelId: id } });
          }
        }
        // A page published before there is an account keeps its name when the YouTube title arrives.
        if (patch.publicSlug && row.youtubeChannelId === null && row.pageName === null && patch.pageName === undefined) data.pageName = row.title;
        await tx.youtubeChannel.update({ where: { id }, data });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new AppException(ErrorCode.CONFLICT, 'Another channel already uses this address', HttpStatus.CONFLICT);
      }
      throw err;
    }
    return this.get(id);
  }

  /**
   * Asks the free AI for the channel identity from its name and its niche's current north, and stores it in place of
   * the previous one. An AI failure leaves what was stored.
   */
  async createIdentity(actorId: string, id: string): Promise<ChannelView> {
    const channel = await this.prisma.youtubeChannel.findUnique({ where: { id }, include: { niche: { select: { name: true } } } });
    if (!channel) throw channelNotFound();
    const north = await this.prisma.nicheNorth.findFirst({ where: { nicheId: channel.nicheId }, orderBy: { version: 'desc' } });
    const res = await this.ai.generateJson(identityAnswerSchema, { instructions: identityInstructions(channel.language), input: identityInput({ title: channel.niche.name }, north), name: 'channel_identity', maxOutputTokens: 1500 });
    this.logger.log(`Identity of channel ${id} written via ${res.provider} for ${actorId}`);
    const { photoQuery, ...identity } = res.output;
    await this.saveIdentity(id, identity);
    await this.photos.pickFirst(id, photoQuery);
    return this.get(id);
  }

  /** Stores the identity an admin edited. */
  async saveIdentity(id: string, identity: IdentityInput): Promise<ChannelView> {
    const stored: ChannelIdentity = { ...identity, createdAt: new Date().toISOString() };
    const n = await this.prisma.youtubeChannel.updateMany({ where: { id }, data: { identity: stored as unknown as Prisma.InputJsonValue } });
    if (n.count === 0) throw channelNotFound();
    return this.get(id);
  }

  /** Stores the product an admin described; it reaches the public page once nothing is missing. */
  async saveProduct(id: string, product: ProductInput): Promise<ChannelView> {
    const stored: ChannelProduct = { ...product, updatedAt: new Date().toISOString() };
    const n = await this.prisma.youtubeChannel.updateMany({ where: { id }, data: { product: stored as unknown as Prisma.InputJsonValue } });
    if (n.count === 0) throw channelNotFound();
    return this.get(id);
  }

  /** Replaces the cards of the page. */
  async saveOffers(id: string, offers: Offer[]): Promise<ChannelView> {
    const n = await this.prisma.youtubeChannel.updateMany({ where: { id }, data: { offers: offers as unknown as Prisma.InputJsonValue } });
    if (n.count === 0) throw channelNotFound();
    return this.get(id);
  }

  /** The channel sells nothing again: its public page goes back to the videos. */
  async removeProduct(id: string): Promise<ChannelView> {
    const n = await this.prisma.youtubeChannel.updateMany({ where: { id }, data: { product: Prisma.DbNull } });
    if (n.count === 0) throw channelNotFound();
    return this.get(id);
  }

  /** Wipes the tokens and deactivates the channel; the row stays for the videos that used it. */
  async disconnect(id: string): Promise<void> {
    const n = await this.prisma.youtubeChannel.updateMany({
      where: { id, youtubeChannelId: { not: null } },
      data: { active: false, ...emptyTokens, tokenState: 'expired', lastError: null },
    });
    if (n.count === 0) throw (await this.prisma.youtubeChannel.count({ where: { id } })) > 0 ? neverConnected() : channelNotFound();
    this.logger.log(`YouTube channel ${id} disconnected`);
  }

  /** Stores the token state computed now for every active channel (hourly job). Returns how many changed. */
  async refreshTokenStates(now = new Date()): Promise<number> {
    const rows = await this.prisma.youtubeChannel.findMany({ where: HAS_ACCOUNT, select: { id: true, youtubeChannelId: true, expiresAt: true, tokenState: true } });
    let changed = 0;
    for (const row of rows) {
      const next = accountState(row, now);
      if (next === null || next === row.tokenState) continue;
      await this.prisma.youtubeChannel.update({ where: { id: row.id }, data: { tokenState: next } });
      changed++;
    }
    return changed;
  }

  /** The decrypted tokens of an active channel. Null when it has none or they cannot be decrypted. */
  async tokens(id: string): Promise<ChannelTokens | null> {
    const row = await this.prisma.youtubeChannel.findUnique({ where: { id } });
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
    await this.prisma.youtubeChannel.update({ where: { id }, data: this.encryptTokens(id, tokens) });
  }

  /** Marks the channel's token refused by Google: "expired" (invalid_grant) or "error". */
  async markTokenFailure(id: string, state: 'expired' | 'error', message: string): Promise<void> {
    await this.prisma.youtubeChannel.update({ where: { id }, data: { tokenState: state, lastError: message.slice(0, 500) } });
  }

  private consentUrl(client: OAuth2Client, state: string): string {
    // offline + consent: Google returns a refresh token every time, also on a reconnect.
    return client.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: [...YOUTUBE_SCOPES], state, include_granted_scopes: false });
  }

  private async saveConnection(
    state: { nicheId: string; language: string; userId: string; channelId?: string },
    channel: { id: string; title: string },
    tokens: ChannelTokens,
  ): Promise<string> {
    const connectedAt = new Date();
    const fresh = { title: channel.title, connectedAt, expiresAt: channelExpiresAt(connectedAt), tokenState: 'connected' as const, lastError: null, active: true };
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (state.channelId) {
          const row = await tx.youtubeChannel.findUnique({ where: { id: state.channelId } });
          if (!row) throw new ConnectError('not_found');
          if (row.youtubeChannelId !== channel.id) throw new ConnectError('channel_mismatch');
          // A disconnected account does not come back while the channel has another one.
          await lockNiche(tx, row.nicheId);
          if (!row.active && (await tx.youtubeChannel.count({ where: { nicheId: row.nicheId, ...HAS_ACCOUNT } })) > 0) throw new ConnectError('channel_exists');
          await tx.youtubeChannel.update({ where: { id: row.id }, data: { ...fresh, ...this.encryptTokens(row.id, tokens) } });
          return row.id;
        }
        await lockNiche(tx, state.nicheId);
        if ((await tx.youtubeChannel.count({ where: { nicheId: state.nicheId, ...HAS_ACCOUNT } })) > 0) throw new ConnectError('channel_exists');
        const sameYoutube = await tx.youtubeChannel.findUnique({ where: { youtubeChannelId: channel.id } });
        if (sameYoutube && sameYoutube.nicheId !== state.nicheId) throw new ConnectError('channel_taken');
        // A change of language under way (update) finishes first, so that what is read here is not stale.
        await tx.$queryRaw`SELECT id FROM youtube_channels WHERE niche_id = ${state.nicheId}::uuid FOR UPDATE`;
        // A channel keeps one row: connecting again takes over the disconnected one, with its page, product and videos,
        // even in another language or with another YouTube account. A row that never had an account (ADR 0027) is
        // the only one of its channel, and keeps the language its content was made in.
        const rows = await tx.youtubeChannel.findMany({ where: { nicheId: state.nicheId }, orderBy: { connectedAt: { sort: 'desc', nulls: 'last' } } });
        const started = rows.find((r) => r.youtubeChannelId === null);
        const existing = started ?? rows.find((r) => r.id === sameYoutube?.id) ?? rows.find((r) => r.language === state.language) ?? rows[0];
        const id = existing?.id ?? randomUUID();
        const language = started?.language ?? state.language;
        const data = { ...fresh, language, youtubeChannelId: channel.id, connectedById: state.userId, ...this.encryptTokens(id, tokens) };
        // The voice and the identity are written in a language: another one starts without them, and without the photo.
        const otherLanguage = existing && primaryLanguage(existing.language) !== primaryLanguage(language);
        if (otherLanguage) await tx.channelPhoto.deleteMany({ where: { channelId: id } });
        if (existing) await tx.youtubeChannel.update({ where: { id }, data: { ...data, ...(otherLanguage ? { voiceName: null, identity: Prisma.DbNull } : {}) } });
        else await tx.youtubeChannel.create({ data: { ...data, id, nicheId: state.nicheId } });
        return id;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConnectError('channel_exists');
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') throw new ConnectError('not_found');
      throw err;
    }
  }

  private encryptTokens(id: string, tokens: { accessToken?: string | null; accessExpiresAt?: Date | null; refreshToken?: string | null }) {
    const key = this.config.encryptionKey;
    const data: Prisma.YoutubeChannelUncheckedUpdateInput = {};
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

/** Locks the channel's niche: two consents at once cannot give it two YouTube accounts. */
async function lockNiche(tx: Prisma.TransactionClient, nicheId: string): Promise<void> {
  const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM niches WHERE id = ${nicheId}::uuid FOR UPDATE`;
  if (locked.length === 0) throw new ConnectError('not_found');
}

const primaryLanguage = (tag: string) => tag.split('-')[0]!.toLowerCase();

/** A connected account: a row without one (ADR 0027) is active too, but is not an account. */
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

function channelExists(): AppException {
  return new AppException(ErrorCode.CHANNEL_EXISTS, 'This channel already has a connected YouTube account', HttpStatus.CONFLICT);
}

/** An error description for the log: message only, never request bodies or tokens. */
export function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300);
  return 'unknown error';
}

export function toChannelView(r: YoutubeChannel, niche: ChannelNiche, now: Date, ebook: EbookRow = null, photo: PhotoRow = null): ChannelView {
  const product = parseProduct(r.product);
  return {
    id: r.id,
    youtubeChannelId: r.youtubeChannelId,
    connected: r.youtubeChannelId !== null,
    title: r.title,
    name: niche.name,
    pageName: r.pageName,
    nicheId: r.nicheId,
    nicheName: niche.name,
    themeId: niche.theme?.id ?? null,
    themeName: niche.theme?.name ?? null,
    language: r.language,
    connectedAt: r.connectedAt?.toISOString() ?? null,
    expiresAt: r.expiresAt?.toISOString() ?? null,
    tokenState: r.youtubeChannelId === null ? null : r.active ? accountState(r, now) : 'expired',
    lastError: r.lastError,
    dailyUploadCap: r.dailyUploadCap,
    identity: parseIdentity(r.identity),
    identityPhoto: photo ? { provider: photo.provider, author: photo.author, pageUrl: photo.pageUrl, query: photo.query, version: photo.updatedAt.toISOString() } : null,
    voiceName: r.voiceName,
    publicSlug: r.publicSlug,
    offers: parseOffers(r.offers),
    sellerIdentified: identifiedSeller(r.product) !== null,
    product,
    productMissing: product ? productMissing(product, ebook !== null && ebook.approvedAt === null) : [],
    ebook: ebook ? { startedAt: ebook.startedAt.toISOString(), status: ebook.status, error: ebook.error, done: ebook.done, total: ebook.total, pages: ebook.pages, approved: ebook.approvedAt !== null } : null,
    active: r.active,
  };
}
