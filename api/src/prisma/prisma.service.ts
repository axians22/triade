import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import type { PoolConfig } from 'pg';
import { AppConfig } from '../config/app-config.service.js';
import { PrismaClient } from '../generated/prisma/client.js';

/** Explicit pg pool limits: never rely on the driver defaults. */
export const PG_POOL_OPTIONS = {
  max: 10,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 300_000,
} as const satisfies PoolConfig;

export function pgPoolConfig(connectionString: string): PoolConfig {
  return { connectionString, ...PG_POOL_OPTIONS };
}

/**
 * The Prisma client for the app. Prisma 7 needs a driver adapter: the connection string comes from
 * the validated environment, not from the schema. Connections open lazily on the first query, so the
 * API still boots (and /api/health reports it) while the database is down.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(AppConfig) config: Pick<AppConfig, 'databaseUrl'>) {
    super({ adapter: new PrismaPg(pgPoolConfig(config.databaseUrl)) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
