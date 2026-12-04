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
import { type ChannelIdentity, identityInput, identityInstructions, identitySchema, type IdentityInput, parseIdentity } from './channel-identity.js';
import { type ChannelTokenState, channelExpiresAt, computeTokenState, YOUTUBE_SCOPES } from './channels.domain.js';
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

const NICHE = { select: { name: true, theme: { select: { id: true, name: true } } } } as const;
type ChannelNiche = { name: string; theme: { id: string; name: string } | null };

export interface ChannelView {
  id: string;
  youtubeChannelId: string;
  /** The title of the channel on YouTube. */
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
  connectedAt: string;
  expiresAt: string;
  tokenState: ChannelTokenState;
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
  ) {}

  async list(now = new Date()): Promise<ChannelView[]> {
    const rows = await this.prisma.youtubeChannel.findMany({
      include: { niche: NICHE, ebook: EBOOK },
      orderBy: [{ active: 'desc' }, { niche: { name: 'asc' } }, { language: 'asc' }],
    });
    return rows.map((r) => toChannelView(r, r.niche, now, r.ebook));
  }

  async get(id: string, now = new Date()): Promise<ChannelView> {
    const row = await this.prisma.youtubeChannel.findUnique({ where: { id }, include: { niche: NICHE, ebook: EBOOK } });
    if (!row) throw channelNotFound();
    return toChannelView(row, row.niche, now, row.ebook);
  }

  /** The Google consent URL for a new channel of this niche and language. */
  async connectUrl(userId: string, input: { nicheId: string; language: string }): Promise<{ url: string }> {
    const client = await this.google.client();
    if ((await this.prisma.niche.count({ where: { id: input.nicheId } })) === 0) throw AppException.notFound('Niche not found');
    if ((await this.prisma.youtubeChannel.count({ where: { nicheId: input.nicheId, active: true } })) > 0) throw channelExists();
    return { url: this.consentUrl(client, signOAuthState({ ...input, userId }, this.config.sessionSecret)) };
  }

  /** The Google consent URL to renew the tokens of a connected channel (weekly while the app is in Testing mode). */
  async reconnectUrl(userId: string, id: string): Promise<{ url: string }> {
    const client = await this.google.client();
    const row = await this.prisma.youtubeChannel.findUnique({ where: { id } });
    if (!row) throw channelNotFound();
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

  async update(id: string, patch: { dailyUploadCap?: number | null; voiceName?: string | null; publicSlug?: string | null; pageName?: string | null }): Promise<ChannelView> {
    try {
      const n = await this.prisma.youtubeChannel.updateMany({ where: { id }, data: patch });
      if (n.count === 0) throw channelNotFound();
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
    const res = await this.ai.generateJson(identitySchema, { instructions: identityInstructions(channel.language), input: identityInput({ title: channel.niche.name }, north), name: 'channel_identity', maxOutputTokens: 1500 });
    this.logger.log(`Identity of channel ${id} written via ${res.provider} for ${actorId}`);
    return this.saveIdentity(id, res.output);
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
      where: { id },
      data: { active: false, ...emptyTokens, tokenState: 'expired', lastError: null },
    });
    if (n.count === 0) throw channelNotFound();
    this.logger.log(`YouTube channel ${id} disconnected`);
  }

  /** Stores the token state computed now for every active channel (hourly job). Returns how many changed. */
  async refreshTokenStates(now = new Date()): Promise<number> {
    const rows = await this.prisma.youtubeChannel.findMany({ where: { active: true }, select: { id: true, expiresAt: true, tokenState: true } });
    let changed = 0;
    for (const row of rows) {
      const next = computeTokenState(row, now);
      if (next === row.tokenState) continue;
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
          if (!row.active && (await tx.youtubeChannel.count({ where: { nicheId: row.nicheId, active: true } })) > 0) throw new ConnectError('channel_exists');
          await tx.youtubeChannel.update({ where: { id: row.id }, data: { ...fresh, ...this.encryptTokens(row.id, tokens) } });
          return row.id;
        }
        await lockNiche(tx, state.nicheId);
        if ((await tx.youtubeChannel.count({ where: { nicheId: state.nicheId, active: true } })) > 0) throw new ConnectError('channel_exists');
        const sameYoutube = await tx.youtubeChannel.findUnique({ where: { youtubeChannelId: channel.id } });
        if (sameYoutube && sameYoutube.nicheId !== state.nicheId) throw new ConnectError('channel_taken');
        // A channel keeps one row: connecting again takes over the disconnected one, with its page, product and videos,
        // even in another language or with another YouTube account.
        const rows = await tx.youtubeChannel.findMany({ where: { nicheId: state.nicheId }, orderBy: { connectedAt: 'desc' } });
        const existing = rows.find((r) => r.id === sameYoutube?.id) ?? rows.find((r) => r.language === state.language) ?? rows[0];
        const id = existing?.id ?? randomUUID();
        const data = { ...fresh, language: state.language, youtubeChannelId: channel.id, connectedById: state.userId, ...this.encryptTokens(id, tokens) };
        // The voice and the identity are written in a language: another one starts without them.
        const otherLanguage = existing && primaryLanguage(existing.language) !== primaryLanguage(state.language);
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

function channelExists(): AppException {
  return new AppException(ErrorCode.CHANNEL_EXISTS, 'This channel already has a connected YouTube account', HttpStatus.CONFLICT);
}

/** An error description for the log: message only, never request bodies or tokens. */
export function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`.slice(0, 300);
  return 'unknown error';
}

export function toChannelView(r: YoutubeChannel, niche: ChannelNiche, now: Date, ebook: EbookRow = null): ChannelView {
  const product = parseProduct(r.product);
  return {
    id: r.id,
    youtubeChannelId: r.youtubeChannelId,
    title: r.title,
    name: niche.name,
    pageName: r.pageName,
    nicheId: r.nicheId,
    nicheName: niche.name,
    themeId: niche.theme?.id ?? null,
    themeName: niche.theme?.name ?? null,
    language: r.language,
    connectedAt: r.connectedAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    tokenState: r.active ? computeTokenState(r, now) : 'expired',
    lastError: r.lastError,
    dailyUploadCap: r.dailyUploadCap,
    identity: parseIdentity(r.identity),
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
