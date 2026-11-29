import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

export const GLOBAL_PREFIX = 'api';
/** JSON body limit; zod still caps every field. */
export const JSON_BODY_LIMIT = '256kb';

/** Applies the app-wide HTTP settings shared by main.ts and the tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix(GLOBAL_PREFIX);
  (app as unknown as NestExpressApplication).useBodyParser('json', { limit: JSON_BODY_LIMIT });
  return app;
}
