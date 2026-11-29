import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';

export const ORIGIN = 'http://localhost:5180';

/** Boots the whole AppModule against triade_test. */
export async function createTestApp(
  customize: (b: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const ref = await customize(builder).compile();
  const app = configureApp(ref.createNestApplication({ logger: false }));
  await app.init();
  return app;
}
