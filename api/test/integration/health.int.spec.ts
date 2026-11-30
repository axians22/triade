import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../helpers/app.js';

describe('GET /api/health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 200 with the database up and the factory state', async () => {
    const res = await request(app.getHttpServer()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, database: 'up', factory: expect.stringMatching(/^(up|down)$/) });
  });

  it('does not announce the framework (no X-Powered-By)', async () => {
    const res = await request(app.getHttpServer()).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('trusts X-Forwarded-For only from private proxies (the web container, Traefik)', () => {
    const express = app.getHttpAdapter().getInstance() as { get: (k: string) => unknown };
    expect(express.get('trust proxy')).toBe('loopback, linklocal, uniquelocal');
  });
});
