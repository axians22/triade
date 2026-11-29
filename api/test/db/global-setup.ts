import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testDatabaseUrl } from './test-database.js';

const apiDir = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Runs once before the integration project: applies every migration to triade_test (creating the
 * database if needed). Each test file then truncates and re-seeds with resetDatabase().
 * Needs the compose database running: `docker compose up -d db`.
 */
export default function setup(): void {
  const url = testDatabaseUrl();
  try {
    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: apiDir,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    });
  } catch (err) {
    const output = (err as { stdout?: Buffer; stderr?: Buffer }).stderr?.toString() ?? '';
    throw new Error(
      `prisma migrate deploy failed on the test database (is it running? docker compose up -d db)\n${output}`,
      { cause: err },
    );
  }
}
