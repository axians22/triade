import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DiscoveryModule } from '@nestjs/core';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { GoogleTokenVerifier, type GoogleIdentity } from '../../src/auth/google-verifier.js';
import { AppException, ErrorCode } from '../../src/common/errors/error-codes.js';
import { AppConfig } from '../../src/config/app-config.service.js';
import type { UserRole } from '../../src/generated/prisma/client.js';
import { GoogleClientService } from '../../src/google/google-client.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { TEST_GOOGLE_CLIENT } from '../env.js';

export const ORIGIN = 'http://localhost:5180';

/** Fake Google verifier: the "credential" is `ok:<email>[:<name>]`; anything else is rejected. */
export class FakeGoogleVerifier {
  async verify(token: string): Promise<GoogleIdentity> {
    const m = /^ok:([^:]+)(?::(.*))?$/.exec(token);
    if (!m) throw new AppException(ErrorCode.INVALID_GOOGLE_TOKEN, 'Google sign-in failed', 401);
    return { email: m[1]!.toLowerCase(), name: m[2] ?? null, avatarUrl: 'https://lh3.googleusercontent.com/a/test-avatar' };
  }
}

export interface TestAppOptions {
  /** Extra controllers mounted next to the app's own (e.g. a probe for the role decorators). */
  controllers?: NonNullable<Parameters<typeof Test.createTestingModule>[0]['controllers']>;
  customize?: (b: TestingModuleBuilder) => TestingModuleBuilder;
}

/** Boots the whole AppModule against triade_test with the fake Google verifier. */
export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule, DiscoveryModule], controllers: options.controllers ?? [] })
    .overrideProvider(GoogleTokenVerifier)
    .useClass(FakeGoogleVerifier);
  const ref = await (options.customize ?? ((b) => b))(builder).compile();
  const app = configureApp(ref.createNestApplication({ logger: false }));
  await app.init();
  return app;
}

/** Logs in through the real route and returns the Cookie header value. */
export async function loginCookie(app: INestApplication, email: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/auth/google')
    .set('Origin', ORIGIN)
    .send({ credential: `ok:${email}:Test User` });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  const setCookie = res.headers['set-cookie'] as unknown as string[];
  return setCookie.map((c) => c.split(';')[0]).join('; ');
}

/** Logs in and gives the account a role directly in the database. */
export async function loginAs(app: INestApplication, email: string, role: UserRole): Promise<string> {
  const cookie = await loginCookie(app, email);
  await app.get(PrismaService).user.update({ where: { email }, data: { role } });
  return cookie;
}

/**
 * Saves the test Google OAuth client, as an admin does in Settings. Call it after resetDatabase (which wipes the row
 * behind the service's back): it also refreshes the service's cache.
 */
export async function setGoogleClient(app: INestApplication): Promise<void> {
  await app.get(GoogleClientService).set(TEST_GOOGLE_CLIENT);
}

/**
 * Boots with LOCAL_MODE and/or ADMIN_EMAILS changed (the environment is read once, when AppModule is imported).
 * Pass the result as `customize` to createTestApp.
 */
export function withConfig(overrides: { localMode?: boolean; adminEmails?: string[] }) {
  class TestConfig extends AppConfig {
    override get localMode(): boolean {
      return overrides.localMode ?? super.localMode;
    }
    override get adminEmails(): readonly string[] {
      return overrides.adminEmails ?? super.adminEmails;
    }
  }
  return (b: TestingModuleBuilder) =>
    b.overrideProvider(AppConfig).useFactory({ factory: (cs: ConfigService) => new TestConfig(cs as never), inject: [ConfigService] });
}
