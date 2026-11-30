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
    setEnv({ GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: undefined });
    expect((await boot()).googleClientId).toBeUndefined();
  });

  it('treats blank optional variables as unset (compose passes GOOGLE_CLIENT_ID= when .env leaves it empty)', async () => {
    setEnv({ GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '  ', FACTORY_URL: '', FACTORY_API_KEY: '' });
    const config = await boot();
    expect(config.googleClientId).toBeUndefined();
    expect(config.googleClientSecret).toBeUndefined();
    expect(config.factory).toBeNull();
  });
});
