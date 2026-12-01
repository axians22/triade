import type { LogLevel } from '@nestjs/common';
import { resolve as resolvePath } from 'node:path';
import { z } from 'zod';

/** Origins used when APP_ORIGINS is not set outside production (the Vite dev server). */
export const DEFAULT_DEV_ORIGINS = ['http://127.0.0.1:5180', 'http://localhost:5180'] as const;

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'verbose'] as const;
export type AppLogLevel = (typeof LOG_LEVELS)[number];

const NEST_LOG_LEVELS: Record<AppLogLevel, LogLevel> = {
  fatal: 'fatal',
  error: 'error',
  warn: 'warn',
  info: 'log',
  debug: 'debug',
  verbose: 'verbose',
};

/** Nest log levels enabled by LOG_LEVEL (the level itself and every more severe one). */
export function toNestLogLevels(level: AppLogLevel): LogLevel[] {
  return LOG_LEVELS.slice(0, LOG_LEVELS.indexOf(level) + 1).map((l) => NEST_LOG_LEVELS[l]);
}

export const ENCRYPTION_KEY_BYTES = 32;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const HEX_KEY = new RegExp(`^[0-9a-fA-F]{${ENCRYPTION_KEY_BYTES * 2}}$`);

/** TOKEN_ENCRYPTION_KEY as bytes: 64 hex characters, or base64 of 32 bytes. Null when it is neither. */
export function decodeEncryptionKey(value: string): Buffer | null {
  if (HEX_KEY.test(value)) return Buffer.from(value, 'hex');
  if (BASE64.test(value)) {
    const bytes = Buffer.from(value, 'base64');
    if (bytes.length === ENCRYPTION_KEY_BYTES) return bytes;
  }
  return null;
}

function isExactOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}

/**
 * Origins local mode accepts: loopback, or an https Cloudflare quick tunnel (random *.trycloudflare.com host) used
 * to open the local panel from a phone while testing. Anyone with the tunnel link is the local admin.
 */
export function isLocalModeOrigin(value: string): boolean {
  if (isLoopbackOrigin(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.trycloudflare.com');
  } catch {
    return false;
  }
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/** An origin or URL whose host is the loopback interface. */
export function isLoopbackOrigin(value: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(value).hostname);
  } catch {
    return false;
  }
}

/** Comma-separated list: trims, drops empty entries and duplicates. */
function splitList(value: string): string[] {
  return [...new Set(value.split(',').map((item) => item.trim()).filter((item) => item !== ''))];
}

const originList = z
  .string()
  .transform(splitList)
  .refine((list) => list.length > 0, 'must list at least one origin')
  .refine(
    (list) => list.every(isExactOrigin),
    'must be a comma-separated list of exact origins (scheme://host[:port], no path or trailing slash)',
  );

const envObject = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production'], 'must be development, test or production'),
  PORT: z.coerce
    .number('must be a port number')
    .int('must be a port number')
    .min(1, 'must be between 1 and 65535')
    .max(65535, 'must be between 1 and 65535')
    .default(3340),
  /** Interface to listen on. Loopback by default; the Docker image sets 0.0.0.0. */
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  LOG_LEVEL: z.enum(LOG_LEVELS, `must be one of ${LOG_LEVELS.join(', ')}`).default('info'),
  /** Origins of the web panel; mutating requests from any other origin are refused (CSRF). */
  APP_ORIGINS: originList.optional(),
  DATABASE_URL: z.string().refine((v) => /^postgres(?:ql)?:\/\/.+/.test(v), 'must be a postgres:// or postgresql:// URL'),
  /**
   * Local mode (ADR 0014): no sign-in, every request is the built-in local admin. Only on loopback and never in
   * production. The Google OAuth client is not configured here: the admin enters it in the panel (ADR 0014).
   */
  LOCAL_MODE: z.enum(['true', 'false'], 'must be true or false').transform((v) => v === 'true').default(false),
  /** Google accounts (comma-separated e-mails) that become admin when they sign in. Optional. */
  ADMIN_EMAILS: z
    .string()
    .transform((v) => splitList(v.toLowerCase()))
    .refine((list) => list.every((email) => z.email().safeParse(email).success), 'must be a comma-separated list of e-mail addresses')
    .optional(),
  /**
   * Public base URL of the panel (scheme://host[:port]): the YouTube OAuth redirect is
   * PUBLIC_URL/api/channels/oauth/callback. Required in production; defaults to the first APP_ORIGINS entry.
   */
  PUBLIC_URL: z.string().trim().refine(isExactOrigin, 'must be an exact origin (scheme://host[:port], no path or trailing slash)').optional(),
  /** Runs the video queue worker in this process. Defaults to true, except under NODE_ENV=test. */
  WORKER_ENABLED: z.enum(['true', 'false'], 'must be true or false').transform((v) => v === 'true').optional(),
  /** How often the idle worker looks for a job, in milliseconds. */
  WORKER_POLL_MS: z.coerce.number('must be a number of milliseconds').int().min(200, 'must be at least 200').max(600_000, 'must be at most 600000').default(5000),
  /** The video factory (MoneyPrinterTurbo API, factory container). Without it the RENDER step fails. */
  FACTORY_URL: z.string().trim().refine(isHttpUrl, 'must be an http(s) URL without credentials').optional(),
  /** Shared secret sent as x-api-key to the factory (its app.api_key). Never log it. */
  FACTORY_API_KEY: z.string().trim().min(32, 'must have at least 32 characters (openssl rand -hex 32)').max(200).optional(),
  /** The videos volume shared with the factory (its storage/tasks). Relative paths resolve from the working directory. */
  VIDEOS_DIR: z.string().trim().min(1).transform((p) => resolvePath(p)).optional(),
  /** The JSON file with the Pexels/Pixabay keys the factory reads; written before each render. */
  FACTORY_KEYS_FILE: z.string().trim().min(1).transform((p) => resolvePath(p)).optional(),
  /** HMAC secret (signed OAuth state, rate-limit keys). Never log it. */
  SESSION_SECRET: z.string().min(32, 'must have at least 32 characters (openssl rand -base64 48)'),
  /** AES-256-GCM key for OAuth tokens and API keys stored in the database. Never log it. */
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .refine((v) => decodeEncryptionKey(v) !== null, `must be ${ENCRYPTION_KEY_BYTES} bytes, as base64 or hex (openssl rand -base64 32)`),
});

export const envSchema = envObject
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.APP_ORIGINS === undefined) {
      ctx.addIssue({ code: 'custom', path: ['APP_ORIGINS'], message: 'is required' });
    }
    if (env.NODE_ENV === 'production' && env.PUBLIC_URL === undefined) {
      ctx.addIssue({ code: 'custom', path: ['PUBLIC_URL'], message: 'is required' });
    }
    if ((env.FACTORY_URL === undefined) !== (env.FACTORY_API_KEY === undefined)) {
      ctx.addIssue({ code: 'custom', path: [env.FACTORY_URL === undefined ? 'FACTORY_URL' : 'FACTORY_API_KEY'], message: 'is required when FACTORY_URL or FACTORY_API_KEY is set' });
    }
    if (env.LOCAL_MODE) {
      if (env.NODE_ENV === 'production') {
        ctx.addIssue({ code: 'custom', path: ['LOCAL_MODE'], message: 'must not be true in production (NODE_ENV=production)' });
      }
      if (!(env.APP_ORIGINS ?? DEFAULT_DEV_ORIGINS).every(isLocalModeOrigin)) {
        ctx.addIssue({ code: 'custom', path: ['APP_ORIGINS'], message: 'must list only loopback origins (127.0.0.1, localhost, ::1) or an https *.trycloudflare.com tunnel when LOCAL_MODE is true' });
      }
      if (env.PUBLIC_URL !== undefined && !isLocalModeOrigin(env.PUBLIC_URL)) {
        ctx.addIssue({ code: 'custom', path: ['PUBLIC_URL'], message: 'must be a loopback URL (127.0.0.1, localhost, ::1) or an https *.trycloudflare.com tunnel when LOCAL_MODE is true' });
      }
    }
  })
  .transform((env) => {
    const origins = env.APP_ORIGINS ?? [...DEFAULT_DEV_ORIGINS];
    return { ...env, ADMIN_EMAILS: env.ADMIN_EMAILS ?? [], APP_ORIGINS: origins, PUBLIC_URL: env.PUBLIC_URL ?? origins[0]!, WORKER_ENABLED: env.WORKER_ENABLED ?? env.NODE_ENV !== 'test' };
  });

export type Env = z.output<typeof envSchema>;

export interface EnvIssue {
  variable: string;
  message: string;
}

/** Thrown when the environment is invalid. The message names each variable but never echoes values. */
export class EnvValidationError extends Error {
  constructor(readonly issues: EnvIssue[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i.variable}: ${i.message}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Validates the raw environment (process.env merged with .env). Blank values count as unset,
 * so `KEY=` in .env behaves like a missing optional variable.
 */
export function parseEnv(raw: Record<string, unknown>): Env {
  const input: Record<string, unknown> = {};
  for (const key of Object.keys(envObject.shape)) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim() !== '') input[key] = value.trim();
    else if (value !== undefined && typeof value !== 'string') input[key] = value;
  }

  const result = envSchema.safeParse(input);
  if (result.success) return result.data;

  const issues = result.error.issues.map((issue) => {
    const variable = String(issue.path[0] ?? 'environment');
    const missing = input[variable] === undefined && (issue.code === 'invalid_type' || issue.code === 'invalid_value');
    return { variable, message: missing ? 'is required' : issue.message };
  });
  throw new EnvValidationError(issues);
}
