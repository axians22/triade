import { afterEach, describe, expect, it, vi } from 'vitest';

describe('testDatabaseUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('accepts a database whose name ends in _test', async () => {
    const { testDatabaseUrl } = await import('./test-database.js');
    expect(testDatabaseUrl()).toMatch(/\/triade_test$/);
  });

  it('refuses any other database', async () => {
    vi.stubEnv('TEST_DATABASE_URL', 'postgresql://triade:triade-dev@127.0.0.1:5440/triade');
    vi.resetModules();
    const { testDatabaseUrl } = await import('./test-database.js');
    expect(() => testDatabaseUrl()).toThrow(/Refusing to use database "triade"/);
  });
});
