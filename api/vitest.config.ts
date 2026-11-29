import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// esbuild (Vitest's default transformer) does not emit decorator metadata, which Nest dependency injection
// relies on. SWC reads experimentalDecorators and emitDecoratorMetadata from tsconfig.json and emits it.
//
// Two projects: "unit" (no database, parallel) and "integration" (*.int.spec.ts, real Postgres triade_test,
// one file at a time because the files share and truncate the same database). `npm test` runs the two
// projects one after the other so integration files never truncate each other's data.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
          exclude: ['**/*.int.spec.ts', '**/node_modules/**'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['src/**/*.int.spec.ts', 'test/**/*.int.spec.ts'],
          globalSetup: ['./test/db/global-setup.ts'],
          fileParallelism: false,
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
