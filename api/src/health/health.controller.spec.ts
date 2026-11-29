import { HttpStatus, type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../app.setup.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { DB_CHECK_TIMEOUT_MS, HealthController } from './health.controller.js';

describe('GET /api/health (database mocked)', () => {
  let app: INestApplication | undefined;

  beforeEach(() => {
    // The failure paths log an error on purpose; keep the test output clean.
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    await app?.close();
    app = undefined;
  });

  async function start(queryRaw: () => Promise<unknown>): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: { $queryRaw: vi.fn<() => Promise<unknown>>(queryRaw) } }],
    }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    return app;
  }

  it('answers 200 when the database responds', async () => {
    const res = await request((await start(async () => [{ ok: 1 }])).getHttpServer()).get('/api/health');
    expect(res.status).toBe(HttpStatus.OK);
    expect(res.body).toEqual({ ok: true, database: 'up' });
  });

  it('answers 503 without internal details when the database query fails', async () => {
    const res = await request(
      (await start(async () => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:5440')))).getHttpServer(),
    ).get('/api/health');
    expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(res.body).toEqual({ ok: false, database: 'down' });
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
  });

  it('gives up on a hanging database after the timeout', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: { $queryRaw: () => new Promise(() => {}) } }],
    }).compile();
    const controller = moduleRef.get(HealthController);
    vi.useFakeTimers();
    const status = vi.fn<(code: number) => void>();
    const outcome = controller.check({ status } as never);
    await vi.advanceTimersByTimeAsync(DB_CHECK_TIMEOUT_MS);
    expect(await outcome).toEqual({ ok: false, database: 'down' });
    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
  });
});
