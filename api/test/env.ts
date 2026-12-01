import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A complete, valid environment used by the test suite (no real secrets). */
export const TEST_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
export const TEST_SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789';

/** The Google OAuth client the integration tests save in the database (the panel's job in real life). */
export const TEST_GOOGLE_CLIENT = { clientId: 'test-client-id.apps.googleusercontent.com', clientSecret: 'test-client-secret' } as const;

/** The fake factory (msw) and a throwaway videos volume for the RENDER tests. */
export const TEST_FACTORY_URL = 'http://factory.test:8080';
export const TEST_FACTORY_API_KEY = 'test-factory-api-key-0123456789abcdef';
export const TEST_VIDEOS_DIR = join(tmpdir(), `triade-test-videos-${process.pid}`);
export const TEST_KEYS_FILE = join(tmpdir(), `triade-test-factory-${process.pid}`, 'keys.json');

/**
 * The integration-test database (triade_test on the dev compose Postgres, dev-only credentials).
 * Override with TEST_DATABASE_URL; its database name must end in "_test" because the suite wipes it.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://triade:triade-dev@127.0.0.1:5440/triade_test';

export function validTestEnv(): Record<string, string> {
  return {
    NODE_ENV: 'test',
    PORT: '3340',
    LOG_LEVEL: 'error',
    APP_ORIGINS: 'http://127.0.0.1:5180,http://localhost:5180',
    DATABASE_URL: TEST_DATABASE_URL,
    // Explicit, so a developer's .env (read when a test boots with NODE_ENV=production) never turns local mode on.
    LOCAL_MODE: 'false',
    SESSION_SECRET: TEST_SESSION_SECRET,
    TOKEN_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY,
    FACTORY_URL: TEST_FACTORY_URL,
    FACTORY_API_KEY: TEST_FACTORY_API_KEY,
    VIDEOS_DIR: TEST_VIDEOS_DIR,
    FACTORY_KEYS_FILE: TEST_KEYS_FILE,
  };
}

/** Writes the valid test environment into process.env (keeps unrelated variables). */
export function applyTestEnv(): void {
  Object.assign(process.env, validTestEnv());
}
