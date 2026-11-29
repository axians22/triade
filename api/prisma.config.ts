import { defineConfig } from 'prisma/config';

// Prisma 7 CLI config (migrate, generate, studio). The connection string lives here, not in the
// schema. Same .env lookup as the app: real environment first, then api/.env, then the root
// ../.env (loadEnvFile never overwrites a variable that is already set).
for (const file of ['.env', '../.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Missing file: rely on the real environment.
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // The seed is compiled with the app (src/prisma/seed.main.ts); run `npm run build` first.
    seed: 'node dist/prisma/seed.main.js',
  },
  datasource: {
    // `prisma generate` needs no database, so a missing URL only fails commands that connect.
    url: process.env.DATABASE_URL ?? '',
  },
});
