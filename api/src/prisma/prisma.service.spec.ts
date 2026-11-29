import { describe, expect, it } from 'vitest';
import { PG_POOL_OPTIONS, pgPoolConfig } from './prisma.service.js';

describe('pgPoolConfig', () => {
  it('uses the explicit pool limits', () => {
    expect(PG_POOL_OPTIONS).toEqual({ max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 300_000 });
  });

  it('combines the connection string with the pool limits', () => {
    const url = 'postgresql://u:p@127.0.0.1:5440/triade';
    expect(pgPoolConfig(url)).toEqual({ connectionString: url, ...PG_POOL_OPTIONS });
  });
});
