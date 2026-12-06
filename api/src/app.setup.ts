import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';

export const GLOBAL_PREFIX = 'api';
/** JSON body limit (a 12,000-character channel text in non-Latin text is about 30 kB); zod still caps every field. */
export const JSON_BODY_LIMIT = '256kb';
/** Applies the app-wide HTTP settings shared by main.ts and the tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix(GLOBAL_PREFIX);
  (app as unknown as NestExpressApplication).disable('x-powered-by');
  (app as unknown as NestExpressApplication).useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useGlobalFilters(new AllExceptionsFilter());
  return app;
}
