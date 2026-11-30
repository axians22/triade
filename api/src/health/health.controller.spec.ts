import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HttpStatus, type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../app.setup.js';
import { AppConfig } from '../config/app-config.service.js';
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

  async function start(queryRaw: () => Promise<unknown>, factoryUrl: string | null = null): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: PrismaService, useValue: { $queryRaw: vi.fn<() => Promise<unknown>>(queryRaw) } },
        { provide: AppConfig, useValue: { factory: factoryUrl ? { url: factoryUrl } : null } },
      ],
    }).compile();
    app = configureApp(moduleRef.createNestApplication({ logger: false }));
    await app.init();
    return app;
  }

  it('answers 200 when the database responds', async () => {
    const res = await request((await start(async () => [{ ok: 1 }])).getHttpServer()).get('/api/health');
    expect(res.status).toBe(HttpStatus.OK);
    expect(res.body).toEqual({ ok: true, database: 'up', factory: 'not_configured' });
  });

  it('reports the factory as up or down without changing the status (ADR 0012)', async () => {
    const factory: Server = createServer((req, res) => res.writeHead(req.url === '/ping' ? 200 : 404).end('pong'));
    await new Promise<void>((r) => factory.listen(0, '127.0.0.1', r));
    const port = (factory.address() as AddressInfo).port;
    try {
      const up = await request((await start(async () => [{ ok: 1 }], `http://127.0.0.1:${port}`)).getHttpServer()).get('/api/health');
      expect(up.status).toBe(HttpStatus.OK);
      expect(up.body).toEqual({ ok: true, database: 'up', factory: 'up' });
    } finally {
      await new Promise((r) => factory.close(r));
    }
    await app?.close();
    const down = await request((await start(async () => [{ ok: 1 }], `http://127.0.0.1:${port}`)).getHttpServer()).get('/api/health');
    expect(down.status).toBe(HttpStatus.OK);
    expect(down.body).toEqual({ ok: true, database: 'up', factory: 'down' });
  });

  it('answers 503 without internal details when the database query fails', async () => {
    const res = await request(
      (await start(async () => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:5440')))).getHttpServer(),
    ).get('/api/health');
    expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(res.body).toEqual({ ok: false, database: 'down', factory: 'not_configured' });
    expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
  });

  it('gives up on a hanging database after the timeout', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        { provide: PrismaService, useValue: { $queryRaw: () => new Promise(() => {}) } },
        { provide: AppConfig, useValue: { factory: null } },
      ],
    }).compile();
    const controller = moduleRef.get(HealthController);
    vi.useFakeTimers();
    const status = vi.fn<(code: number) => void>();
    const outcome = controller.check({ status } as never);
    await vi.advanceTimersByTimeAsync(DB_CHECK_TIMEOUT_MS);
    expect(await outcome).toEqual({ ok: false, database: 'down', factory: 'not_configured' });
    expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
  });
});
