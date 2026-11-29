import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { seedSettings } from '../../src/prisma/seed.js';
import { DEFAULT_SETTINGS } from '../../src/settings/settings.defaults.js';
import { createTestPrisma, resetDatabase } from '../db/reset.js';

describe('migrations and seed on triade_test', () => {
  let prisma: PrismaService;

  beforeAll(async () => {
    prisma = createTestPrisma();
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('creates every table of the schema', async () => {
    const rows = await prisma.$queryRaw<{ tablename: string }[]>`
      SELECT tablename FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename`;
    expect(rows.map((r) => r.tablename)).toEqual(expect.arrayContaining(['users', 'sessions', 'setup_codes', 'settings']));
  });

  it('seeds the settings row with the defaults and never overwrites an edit', async () => {
    expect(await prisma.settings.findUnique({ where: { id: 1 } })).toMatchObject(DEFAULT_SETTINGS);
    await prisma.settings.update({ where: { id: 1 }, data: { loginSessionDays: 7 } });
    await seedSettings(prisma);
    expect((await prisma.settings.findUniqueOrThrow({ where: { id: 1 } })).loginSessionDays).toBe(7);
  });

  it('keeps e-mails unique', async () => {
    await prisma.user.create({ data: { email: 'a@example.com' } });
    await expect(prisma.user.create({ data: { email: 'a@example.com' } })).rejects.toThrow(/Unique constraint/);
  });
});
