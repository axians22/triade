import type { INestApplication } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { GoogleClientService } from '../../src/google/google-client.service.js';
import { TEST_GOOGLE_CLIENT } from '../env.js';

/** The panel's address in tests: the first APP_ORIGINS entry, so also PUBLIC_URL. */
export const ORIGIN = 'http://127.0.0.1:5180';

export interface TestAppOptions {
  /** Extra controllers mounted next to the app's own. */
  controllers?: NonNullable<Parameters<typeof Test.createTestingModule>[0]['controllers']>;
  customize?: (b: TestingModuleBuilder) => TestingModuleBuilder;
}

/** Boots the whole AppModule against triade_test. */
export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule, DiscoveryModule], controllers: options.controllers ?? [] });
  const ref = await (options.customize ?? ((b) => b))(builder).compile();
  const app = configureApp(ref.createNestApplication({ logger: false }));
  await app.init();
  return app;
}

export interface Consent {
  /** The signed state of the consent URL. */
  state: string;
  /** The Cookie header of the browser that started it. */
  cookie: string;
}

/** Starts a YouTube connection (POST connect or reconnect) from the panel's address. */
export async function startConsent(app: INestApplication, path: string, body: object = {}): Promise<Consent> {
  const res = await request(app.getHttpServer()).post(path).set('Origin', ORIGIN).send(body);
  if (res.status !== 200) throw new Error(`connection not started: ${res.status} ${JSON.stringify(res.body)}`);
  const setCookie = res.headers['set-cookie'] as unknown as string[];
  return { state: new URL(res.body.url).searchParams.get('state')!, cookie: setCookie.map((c) => c.split(';')[0]).join('; ') };
}

/**
 * Saves the test Google OAuth client, as an admin does in Settings. Call it after resetDatabase (which wipes the row
 * behind the service's back): it also refreshes the service's cache.
 */
export async function setGoogleClient(app: INestApplication): Promise<void> {
  await app.get(GoogleClientService).set(TEST_GOOGLE_CLIENT);
}
