import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { DecryptionError, decryptSecret, encryptSecret, last4, maskSecret } from '../common/crypto/aes-gcm.js';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Where Google sends the browser back after the YouTube consent screen (registered in Google Cloud). */
export const OAUTH_CALLBACK_PATH = '/api/channels/oauth/callback';

/** The single row id and the associated data that binds the ciphertext to it. */
const ROW_ID = 1;
const AAD = 'google-client:secret';

/** The body that saves the Google OAuth client (admin page and setup screen). */
export const googleClientInput = {
  clientId: z
    .string()
    .trim()
    .min(8, 'Must be a Google OAuth client id')
    .max(300)
    .regex(/^[A-Za-z0-9._-]+$/, 'Must be a Google OAuth client id (letters, digits, dots and hyphens)'),
  clientSecret: z.string().trim().min(8, 'Must be a Google OAuth client secret').max(300).regex(/^\S+$/, 'Must not contain spaces'),
};
export const googleClientSchema = z.strictObject(googleClientInput);
export type GoogleClientInput = z.output<typeof googleClientSchema>;

export interface GoogleClientCredentials {
  clientId: string;
  /** Never log it, never return it. */
  clientSecret: string;
}

export interface GoogleClientStatus {
  configured: boolean;
  clientId: string | null;
  /** "••••" and the last 4 characters of the secret, or null. */
  secretMasked: string | null;
  /** A stored secret exists but cannot be decrypted (TOKEN_ENCRYPTION_KEY changed): enter it again. */
  unreadable?: boolean;
  /** What to register in Google Cloud on the OAuth client. */
  javascriptOrigins: readonly string[];
  redirectUri: string;
}

/**
 * The Google OAuth client (ADR 0014), stored in the database: the id in plain text, the secret AES-256-GCM
 * encrypted. Read on every sign-in and channel connection, so it is cached in memory and the cache is dropped on
 * every write. The secret is never logged nor returned.
 */
@Injectable()
export class GoogleClientService {
  private readonly logger = new Logger(GoogleClientService.name);
  private cached: { value: GoogleClientCredentials | null } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  /** PUBLIC_URL/api/channels/oauth/callback: fixed by the configuration, never taken from a request. */
  get redirectUri(): string {
    return `${this.config.publicUrl}${OAUTH_CALLBACK_PATH}`;
  }

  /** The client id and the decrypted secret, or null when there is none (or it cannot be decrypted). */
  async get(): Promise<GoogleClientCredentials | null> {
    if (this.cached) return this.cached.value;
    const value = await this.load();
    this.cached = { value };
    return value;
  }

  /** The client id alone (Sign-In audience, the panel's button), or null. */
  async clientId(): Promise<string | null> {
    return (await this.get())?.clientId ?? null;
  }

  async status(): Promise<GoogleClientStatus> {
    const registration = { javascriptOrigins: this.config.appOrigins, redirectUri: this.redirectUri };
    const row = await this.prisma.googleClient.findUnique({ where: { id: ROW_ID }, select: { clientId: true, secretLast4: true } });
    if (!row) return { configured: false, clientId: null, secretMasked: null, ...registration };
    const readable = (await this.get()) !== null;
    return { configured: readable, clientId: row.clientId, secretMasked: maskSecret(row.secretLast4), ...(readable ? {} : { unreadable: true }), ...registration };
  }

  async set(input: GoogleClientInput): Promise<GoogleClientStatus> {
    const clientId = input.clientId.trim();
    const secret = input.clientSecret.trim();
    const enc = encryptSecret(secret, this.config.encryptionKey, AAD);
    const data = {
      clientId,
      secretCiphertext: new Uint8Array(enc.ciphertext),
      secretIv: new Uint8Array(enc.iv),
      secretAuthTag: new Uint8Array(enc.authTag),
      keyVersion: enc.keyVersion,
      secretLast4: last4(secret),
    };
    try {
      await this.prisma.googleClient.upsert({ where: { id: ROW_ID }, create: { id: ROW_ID, ...data }, update: data });
    } finally {
      this.invalidate();
    }
    this.logger.log('The Google OAuth client was saved');
    return this.status();
  }

  async remove(): Promise<void> {
    try {
      await this.prisma.googleClient.deleteMany({ where: { id: ROW_ID } });
    } finally {
      this.invalidate();
    }
    this.logger.log('The Google OAuth client was removed');
  }

  /** Drops the cache (writes do it themselves; tests that wipe the database call it). */
  invalidate(): void {
    this.cached = null;
  }

  private async load(): Promise<GoogleClientCredentials | null> {
    const row = await this.prisma.googleClient.findUnique({ where: { id: ROW_ID } });
    if (!row) return null;
    try {
      const clientSecret = decryptSecret(
        { ciphertext: Buffer.from(row.secretCiphertext), iv: Buffer.from(row.secretIv), authTag: Buffer.from(row.secretAuthTag) },
        this.config.encryptionKey,
        AAD,
      );
      return { clientId: row.clientId, clientSecret };
    } catch (err) {
      if (!(err instanceof DecryptionError)) throw err;
      this.logger.warn('The stored Google client secret is unreadable (TOKEN_ENCRYPTION_KEY changed?); enter it again in Settings');
      return null;
    }
  }
}
