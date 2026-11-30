import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';

export const GLOBAL_PREFIX = 'api';
/** JSON body limit (a 10,000-character north in non-Latin text is about 30 kB); zod still caps every field. */
export const JSON_BODY_LIMIT = '256kb';
/**
 * Proxies whose X-Forwarded-For is believed: private and loopback addresses only (the web container and Coolify's
 * Traefik), so req.ip is the visitor's address and a client cannot forge it from outside.
 */
export const TRUSTED_PROXIES = 'loopback, linklocal, uniquelocal';

/** Applies the app-wide HTTP settings shared by main.ts and the tests. */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix(GLOBAL_PREFIX);
  (app as unknown as NestExpressApplication).set('trust proxy', TRUSTED_PROXIES);
  (app as unknown as NestExpressApplication).disable('x-powered-by');
  (app as unknown as NestExpressApplication).useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useGlobalFilters(new AllExceptionsFilter());
  return app;
}
