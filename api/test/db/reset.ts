import { PrismaService } from '../../src/prisma/prisma.service.js';
import { seedSettings } from '../../src/prisma/seed.js';
import { testDatabaseUrl } from './test-database.js';

/** A PrismaService bound to triade_test, for integration tests that do not boot the whole app. */
export function createTestPrisma(): PrismaService {
  return new PrismaService({ databaseUrl: testDatabaseUrl() });
}

/** Empties every application table (keeps the migration history) and re-runs the seed. */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  if (rows.length > 0) {
    const tables = rows.map(({ tablename }) => `"${tablename.replaceAll('"', '""')}"`).join(', ');
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
  }
  await seedSettings(prisma);
}
