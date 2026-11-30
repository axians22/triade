/** A complete, valid environment used by the test suite (no real secrets). */
export const TEST_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
export const TEST_SESSION_SECRET = 'test-session-secret-0123456789abcdef0123456789';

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
    GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    SESSION_SECRET: TEST_SESSION_SECRET,
    TOKEN_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY,
  };
}

/** Writes the valid test environment into process.env (keeps unrelated variables). */
export function applyTestEnv(): void {
  Object.assign(process.env, validTestEnv());
}
