import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL, validTestEnv } from '../../test/env.js';
import { AppConfig } from './app-config.service.js';
import { AppConfigModule } from './app-config.module.js';

let savedEnv: NodeJS.ProcessEnv;

/** Replaces process.env with the valid test env plus overrides (undefined removes a variable). */
function setEnv(overrides: Record<string, string | undefined> = {}): void {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...validTestEnv(), ...overrides })) {
    if (value !== undefined) next[key] = value;
  }
  process.env = next;
}

async function boot(): Promise<AppConfig> {
  const moduleRef = await Test.createTestingModule({ imports: [AppConfigModule.forRoot()] }).compile();
  moduleRef.useLogger(false);
  await moduleRef.init();
  return moduleRef.get(AppConfig);
}

describe('AppConfigModule', () => {
  beforeEach(() => {
    savedEnv = process.env;
  });

  afterEach(() => {
    process.env = savedEnv;
  });

  it('exposes typed, validated values', async () => {
    setEnv();
    const config = await boot();
    expect(config.nodeEnv).toBe('test');
    expect(config.isProduction).toBe(false);
    expect(config.cookieSecure).toBe(false);
    expect(config.port).toBe(3340);
    expect(config.databaseUrl).toBe(TEST_DATABASE_URL);
    expect(config.logLevels).toEqual(['fatal', 'error']);
    expect(config.encryptionKey).toEqual(Buffer.alloc(32, 7));
  });

  it('uses a Secure cookie in production', async () => {
    setEnv({ NODE_ENV: 'production', APP_ORIGINS: 'https://triade.example.com', PUBLIC_URL: 'https://triade.example.com' });
    expect((await boot()).cookieSecure).toBe(true);
  });

  it('fails to boot with a message naming the missing variable', async () => {
    setEnv({ DATABASE_URL: undefined });
    await expect(boot()).rejects.toThrow(/DATABASE_URL: is required/);
  });

  it('fails to boot without TOKEN_ENCRYPTION_KEY or SESSION_SECRET', async () => {
    setEnv({ TOKEN_ENCRYPTION_KEY: undefined });
    await expect(boot()).rejects.toThrow(/TOKEN_ENCRYPTION_KEY: is required/);
    setEnv({ SESSION_SECRET: undefined });
    await expect(boot()).rejects.toThrow(/SESSION_SECRET: is required/);
  });

  it('does not read .env files while testing', async () => {
    setEnv({ LOCAL_MODE: undefined, ADMIN_EMAILS: undefined });
    const config = await boot();
    expect(config.localMode).toBe(false);
    expect(config.adminEmails).toEqual([]);
  });

  it('treats blank optional variables as unset (compose passes FACTORY_API_KEY= when .env leaves it empty)', async () => {
    setEnv({ LOCAL_MODE: '', ADMIN_EMAILS: '  ', FACTORY_URL: '', FACTORY_API_KEY: '' });
    const config = await boot();
    expect(config.localMode).toBe(false);
    expect(config.factory).toBeNull();
  });

  it('boots with a leftover GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (ignored)', async () => {
    setEnv({ GOOGLE_CLIENT_ID: 'old.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'old-secret' });
    expect((await boot()).localMode).toBe(false);
  });

  it('exposes LOCAL_MODE and ADMIN_EMAILS', async () => {
    setEnv({ NODE_ENV: 'development', LOCAL_MODE: 'true', ADMIN_EMAILS: 'Owner@Example.com' });
    const config = await boot();
    expect(config.localMode).toBe(true);
    expect(config.adminEmails).toEqual(['owner@example.com']);
  });

  it('refuses to boot in local mode in production', async () => {
    setEnv({ NODE_ENV: 'production', LOCAL_MODE: 'true', PUBLIC_URL: 'http://127.0.0.1:8180' });
    await expect(boot()).rejects.toThrow(/LOCAL_MODE: must not be true in production/);
  });
});
