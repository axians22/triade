import { describe, expect, it } from 'vitest';
import { TEST_ENCRYPTION_KEY, TEST_SESSION_SECRET, validTestEnv } from '../../test/env.js';
import { decodeEncryptionKey, EnvValidationError, parseEnv, toNestLogLevels } from './env.schema.js';

function envWith(overrides: Record<string, string | undefined>): Record<string, string | undefined> {
  return { ...validTestEnv(), ...overrides };
}

function local(o: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return envWith({ NODE_ENV: 'development', LOCAL_MODE: 'true', ...o });
}

function errorOf(raw: Record<string, string | undefined>): EnvValidationError {
  try {
    parseEnv(raw);
  } catch (err) {
    if (err instanceof EnvValidationError) return err;
    throw err;
  }
  throw new Error('expected parseEnv to throw');
}

describe('parseEnv', () => {
  it('accepts a complete valid environment and returns typed values', () => {
    const env = parseEnv(validTestEnv());
    expect(env.NODE_ENV).toBe('test');
    expect(env.PORT).toBe(3340);
    expect(env.APP_ORIGINS).toEqual(['http://127.0.0.1:5180', 'http://localhost:5180']);
    expect(env.SESSION_SECRET).toBe(TEST_SESSION_SECRET);
    expect(env.TOKEN_ENCRYPTION_KEY).toBe(TEST_ENCRYPTION_KEY);
  });

  it('applies defaults for optional variables', () => {
    const env = parseEnv({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://u:p@127.0.0.1:5440/triade',
      SESSION_SECRET: TEST_SESSION_SECRET,
      TOKEN_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY,
    });
    expect(env.PORT).toBe(3340);
    expect(env.HOST).toBe('127.0.0.1');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.APP_ORIGINS).toEqual(['http://127.0.0.1:5180', 'http://localhost:5180']);
    expect(env.LOCAL_MODE).toBe(false);
    expect(env.ADMIN_EMAILS).toEqual([]);
  });

  it('treats blank values as unset', () => {
    const env = parseEnv(envWith({ LOCAL_MODE: '', ADMIN_EMAILS: '   ', PUBLIC_URL: '' }));
    expect(env.LOCAL_MODE).toBe(false);
    expect(env.ADMIN_EMAILS).toEqual([]);
    expect(env.PUBLIC_URL).toBe('http://127.0.0.1:5180');
  });

  it('ignores leftover GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (the Google client lives in the database now)', () => {
    const env = parseEnv(envWith({ GOOGLE_CLIENT_ID: 'old-client.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'x' }));
    expect(env).not.toHaveProperty('GOOGLE_CLIENT_ID');
    expect(env).not.toHaveProperty('GOOGLE_CLIENT_SECRET');
  });

  it('names every missing required variable', () => {
    const err = errorOf({ NODE_ENV: 'test' });
    const vars = err.issues.map((i) => i.variable);
    expect(vars).toEqual(expect.arrayContaining(['DATABASE_URL', 'SESSION_SECRET', 'TOKEN_ENCRYPTION_KEY']));
    expect(err.message).toMatch(/DATABASE_URL: is required/);
  });

  it('never echoes the invalid value', () => {
    const secret = 'short-secret';
    const badUrl = 'mysql://root:hunter2@db/x';
    const err = errorOf(envWith({ SESSION_SECRET: secret, DATABASE_URL: badUrl, TOKEN_ENCRYPTION_KEY: 'not-a-key' }));
    expect(err.message).toMatch(/SESSION_SECRET: must have at least 32 characters/);
    expect(err.message).toMatch(/DATABASE_URL: must be a postgres/);
    expect(err.message).toMatch(/TOKEN_ENCRYPTION_KEY: must be 32 bytes/);
    for (const value of [secret, 'hunter2', 'not-a-key']) expect(err.message).not.toContain(value);
  });

  it('accepts the encryption key as base64 or as hex', () => {
    const hex = Buffer.alloc(32, 9).toString('hex');
    expect(decodeEncryptionKey(parseEnv(envWith({ TOKEN_ENCRYPTION_KEY: hex })).TOKEN_ENCRYPTION_KEY)).toEqual(Buffer.alloc(32, 9));
    expect(decodeEncryptionKey(TEST_ENCRYPTION_KEY)).toEqual(Buffer.alloc(32, 7));
    expect(errorOf(envWith({ TOKEN_ENCRYPTION_KEY: Buffer.alloc(31).toString('base64') })).issues[0]!.variable).toBe('TOKEN_ENCRYPTION_KEY');
    expect(errorOf(envWith({ TOKEN_ENCRYPTION_KEY: 'ab'.repeat(31) })).issues[0]!.variable).toBe('TOKEN_ENCRYPTION_KEY');
  });

  it('rejects bad ports, log levels and origins', () => {
    expect(errorOf(envWith({ PORT: '70000' })).issues[0]!.variable).toBe('PORT');
    expect(errorOf(envWith({ LOG_LEVEL: 'loud' })).issues[0]!.variable).toBe('LOG_LEVEL');
    expect(errorOf(envWith({ APP_ORIGINS: 'http://x.com/path' })).issues[0]!.variable).toBe('APP_ORIGINS');
  });

  it('requires APP_ORIGINS in production', () => {
    const err = errorOf(envWith({ NODE_ENV: 'production', APP_ORIGINS: undefined }));
    expect(err.issues.map((i) => i.variable)).toContain('APP_ORIGINS');
  });

  it('PUBLIC_URL defaults to the first origin, must be an exact origin and is required in production', () => {
    expect(parseEnv(validTestEnv()).PUBLIC_URL).toBe('http://127.0.0.1:5180');
    expect(parseEnv(envWith({ PUBLIC_URL: 'https://triade.example.com' })).PUBLIC_URL).toBe('https://triade.example.com');
    expect(errorOf(envWith({ PUBLIC_URL: 'https://triade.example.com/' })).issues[0]!.variable).toBe('PUBLIC_URL');
    const err = errorOf(envWith({ NODE_ENV: 'production', PUBLIC_URL: undefined }));
    expect(err.issues.map((i) => i.variable)).toContain('PUBLIC_URL');
  });

  it('the worker is on by default except in tests, and polls every 5 s unless told otherwise', () => {
    expect(parseEnv(validTestEnv())).toMatchObject({ WORKER_ENABLED: false, WORKER_POLL_MS: 5000 });
    expect(parseEnv(envWith({ NODE_ENV: 'development' })).WORKER_ENABLED).toBe(true);
    expect(parseEnv(envWith({ WORKER_ENABLED: 'true', WORKER_POLL_MS: '1000' }))).toMatchObject({ WORKER_ENABLED: true, WORKER_POLL_MS: 1000 });
    expect(errorOf(envWith({ WORKER_ENABLED: 'yes' })).issues[0]!.variable).toBe('WORKER_ENABLED');
    expect(errorOf(envWith({ WORKER_POLL_MS: '10' })).issues[0]!.variable).toBe('WORKER_POLL_MS');
  });

  it('reads the factory settings, resolving paths, and wants the URL and the key together', () => {
    const env = parseEnv(envWith({ FACTORY_URL: 'http://factory:8080', FACTORY_API_KEY: 'f'.repeat(32), VIDEOS_DIR: 'data/videos', FACTORY_KEYS_FILE: '/data/factory/keys.json' }));
    expect(env.VIDEOS_DIR).toBe(`${process.cwd()}/data/videos`);
    expect(env.FACTORY_KEYS_FILE).toBe('/data/factory/keys.json');
    expect(errorOf(envWith({ FACTORY_URL: 'ftp://x' })).issues[0]!.variable).toBe('FACTORY_URL');
    expect(errorOf(envWith({ FACTORY_URL: undefined, FACTORY_API_KEY: 'f'.repeat(32) })).issues[0]!.variable).toBe('FACTORY_URL');
    expect(errorOf(envWith({ FACTORY_API_KEY: 'short' })).issues[0]!.variable).toBe('FACTORY_API_KEY');
  });

  it('boots without the factory when compose leaves FACTORY_URL and FACTORY_API_KEY blank', () => {
    const env = parseEnv(envWith({ FACTORY_URL: '', FACTORY_API_KEY: '', VIDEOS_DIR: '/data/videos', FACTORY_KEYS_FILE: '/data/factory/keys.json' }));
    expect(env.FACTORY_URL).toBeUndefined();
    expect(env.FACTORY_API_KEY).toBeUndefined();
  });

  it('ADMIN_EMAILS: a lowercase, trimmed list of e-mails without duplicates', () => {
    expect(parseEnv(envWith({ ADMIN_EMAILS: ' Owner@Example.com , ops@example.com,owner@example.com' })).ADMIN_EMAILS).toEqual(['owner@example.com', 'ops@example.com']);
    const err = errorOf(envWith({ ADMIN_EMAILS: 'owner@example.com,not-an-email' }));
    expect(err.issues[0]!.variable).toBe('ADMIN_EMAILS');
    expect(err.message).not.toContain('not-an-email');
  });

  describe('LOCAL_MODE', () => {
    it('accepts an https Cloudflare quick tunnel, but not plain http or another domain', () => {
      const t = 'https://abc-def.trycloudflare.com';
      expect(parseEnv(local({ APP_ORIGINS: `${t},http://127.0.0.1:8180`, PUBLIC_URL: t })).LOCAL_MODE).toBe(true);
      expect(errorOf(local({ APP_ORIGINS: 'http://abc-def.trycloudflare.com' })).issues[0]!.variable).toBe('APP_ORIGINS');
      expect(errorOf(local({ APP_ORIGINS: 'https://trycloudflare.com.evil.example' })).issues[0]!.variable).toBe('APP_ORIGINS');
      expect(errorOf(local({ PUBLIC_URL: 'https://panel.example.com' })).issues[0]!.variable).toBe('PUBLIC_URL');
    });
    it('is accepted on loopback origins and URLs (127.0.0.1, localhost, ::1)', () => {
      expect(parseEnv(local()).LOCAL_MODE).toBe(true);
      expect(parseEnv(local({ APP_ORIGINS: 'http://127.0.0.1:8180,http://localhost:8180,http://[::1]:8180', PUBLIC_URL: 'http://[::1]:8180' })).LOCAL_MODE).toBe(true);
      expect(parseEnv(local({ APP_ORIGINS: undefined, PUBLIC_URL: undefined })).LOCAL_MODE).toBe(true);
    });

    it('must be true or false', () => {
      expect(errorOf(local({ LOCAL_MODE: 'yes' })).issues[0]!.variable).toBe('LOCAL_MODE');
    });

    it('refuses production', () => {
      const err = errorOf(local({ NODE_ENV: 'production', PUBLIC_URL: 'http://127.0.0.1:8180' }));
      expect(err.issues.map((i) => i.variable)).toEqual(['LOCAL_MODE']);
      expect(err.message).toMatch(/LOCAL_MODE: must not be true in production/);
    });

    it('refuses a non-loopback origin or public URL, naming the variable but not the value', () => {
      const origins = errorOf(local({ APP_ORIGINS: 'http://127.0.0.1:8180,https://triade.example.com' }));
      expect(origins.issues.map((i) => i.variable)).toContain('APP_ORIGINS');
      expect(origins.message).not.toContain('triade.example.com');
      const url = errorOf(local({ PUBLIC_URL: 'http://192.168.0.10:8180' }));
      expect(url.issues.map((i) => i.variable)).toEqual(['PUBLIC_URL']);
      expect(url.message).not.toContain('192.168');
    });

    it('a public setup without LOCAL_MODE is untouched', () => {
      expect(parseEnv(envWith({ LOCAL_MODE: 'false', APP_ORIGINS: 'https://triade.example.com', PUBLIC_URL: 'https://triade.example.com' })).LOCAL_MODE).toBe(false);
    });
  });
});

describe('toNestLogLevels', () => {
  it('enables the level and every more severe one', () => {
    expect(toNestLogLevels('error')).toEqual(['fatal', 'error']);
    expect(toNestLogLevels('info')).toEqual(['fatal', 'error', 'warn', 'log']);
  });
});
