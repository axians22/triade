import { Injectable, type LogLevel } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { decodeEncryptionKey, type Env, toNestLogLevels } from './env.schema.js';

/** Typed, read-only access to the validated environment. */
@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  private get<K extends keyof Env>(key: K): Env[K] {
    return this.config.get(key, { infer: true });
  }

  get nodeEnv(): Env['NODE_ENV'] {
    return this.get('NODE_ENV');
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get port(): number {
    return this.get('PORT');
  }

  get host(): string {
    return this.get('HOST');
  }

  get logLevels(): LogLevel[] {
    return toNestLogLevels(this.get('LOG_LEVEL'));
  }

  get appOrigins(): readonly string[] {
    return this.get('APP_ORIGINS');
  }

  /** Public base URL of the panel (no trailing slash). */
  get publicUrl(): string {
    return this.get('PUBLIC_URL');
  }

  get workerEnabled(): boolean {
    return this.get('WORKER_ENABLED');
  }

  get workerPollMs(): number {
    return this.get('WORKER_POLL_MS');
  }

  /** The factory connection, or null when FACTORY_URL, FACTORY_API_KEY, VIDEOS_DIR or FACTORY_KEYS_FILE is missing. */
  get factory(): { url: string; apiKey: string; videosDir: string; keysFile: string } | null {
    const url = this.get('FACTORY_URL');
    const apiKey = this.get('FACTORY_API_KEY');
    const videosDir = this.get('VIDEOS_DIR');
    const keysFile = this.get('FACTORY_KEYS_FILE');
    return url && apiKey && videosDir && keysFile ? { url: url.replace(/\/+$/, ''), apiKey, videosDir, keysFile } : null;
  }

  get databaseUrl(): string {
    return this.get('DATABASE_URL');
  }

  /** Local mode (ADR 0014): no sign-in; every request is the built-in local admin. Loopback only, never production. */
  get localMode(): boolean {
    return this.get('LOCAL_MODE');
  }

  /** Lowercase e-mails that become admin when they sign in with Google (ADMIN_EMAILS); may be empty. */
  get adminEmails(): readonly string[] {
    return this.get('ADMIN_EMAILS');
  }

  /** The session cookie is Secure (and __Host- prefixed) in production, which always runs behind HTTPS. */
  get cookieSecure(): boolean {
    return this.isProduction;
  }

  /** HMAC secret. Never log it. */
  get sessionSecret(): string {
    return this.get('SESSION_SECRET');
  }

  /** The 32-byte AES-256 key. Never log it. */
  get encryptionKey(): Buffer {
    const key = decodeEncryptionKey(this.get('TOKEN_ENCRYPTION_KEY'));
    if (!key) throw new Error('TOKEN_ENCRYPTION_KEY is invalid');
    return key;
  }
}
