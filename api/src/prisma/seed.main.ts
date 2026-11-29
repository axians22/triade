import { PrismaService } from './prisma.service.js';
import { seedSettings } from './seed.js';

// Entry point of `prisma db seed` (see prisma.config.ts), run from the compiled dist/.
// DATABASE_URL comes from the environment (prisma.config.ts loads the .env files first).
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const prisma = new PrismaService({ databaseUrl });
try {
  await seedSettings(prisma);
  console.log('Seed finished: settings row is present');
} finally {
  await prisma.$disconnect();
}
