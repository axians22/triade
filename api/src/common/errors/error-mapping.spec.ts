import { Body, Controller, Get, type INestApplication, Logger, Module, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../../app.setup.js';
import { Prisma } from '../../generated/prisma/client.js';

const SECRET = 'channel notes of Ana, ana@example.com, postgresql://u:hunter2@db';

function known(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(`Invalid invocation: ${SECRET}`, { code, clientVersion: 'test', meta: { modelName: 'User' } });
}

@Controller('t')
class TestController {
  @Post('echo')
  echo(@Body() body: unknown) {
    return { ok: true, size: JSON.stringify(body).length };
  }

  @Get('p2025')
  p2025() {
    throw known('P2025');
  }

  @Get('p2002')
  p2002() {
    throw known('P2002');
  }

  @Get('p2003')
  p2003() {
    throw known('P2003');
  }

  @Get('p2034')
  p2034() {
    throw known('P2034');
  }

  @Get('db-down')
  dbDown() {
    throw known('P1001');
  }

  @Get('pool-timeout')
  poolTimeout() {
    throw known('P2024');
  }

  @Get('db-init')
  dbInit() {
    throw new Prisma.PrismaClientInitializationError(`Can't reach ${SECRET}`, 'test');
  }

  @Get('prisma-validation')
  prismaValidation() {
    throw new Prisma.PrismaClientValidationError(`Argument text: ${SECRET}`, { clientVersion: 'test' });
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

describe('error mapping', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const ref = await Test.createTestingModule({ imports: [TestModule] }).compile();
    app = configureApp(ref.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('malformed JSON is 400 VALIDATION_FAILED with a clear message', async () => {
    const res = await request(app.getHttpServer()).post('/api/t/echo').set('Content-Type', 'application/json').send('{"a":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'validation_failed', message: 'Malformed request body' });
  });

  it('a body over the limit is 413 PAYLOAD_TOO_LARGE (never INTERNAL)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/t/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ x: 'a'.repeat(300_000) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'payload_too_large', message: 'Payload too large' });
  });

  it('accepts a legitimate large body (a 12,000-character channel text in non-Latin text is over 100 kB)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/t/echo')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ north: '北'.repeat(10_000), theme: '題'.repeat(200), notes: 'é'.repeat(20_000) }));
    expect(res.status).toBe(201);
  });

  it('an unsupported content encoding is a client error, not INTERNAL', async () => {
    const res = await request(app.getHttpServer()).post('/api/t/echo').set('Content-Type', 'application/json').set('Content-Encoding', 'zzz').send('{}');
    expect(res.status).toBe(415);
    expect(res.body.error).toBe('validation_failed');
  });

  it.each([
    ['p2025', 404, 'not_found'],
    ['p2002', 409, 'conflict'],
    ['p2003', 409, 'conflict'],
    ['p2034', 409, 'conflict'],
    ['db-down', 503, 'database_unavailable'],
    ['pool-timeout', 503, 'database_unavailable'],
    ['db-init', 503, 'database_unavailable'],
    ['prisma-validation', 500, 'internal'],
  ])('Prisma error %s -> %i %s without leaking the driver message', async (path, status, code) => {
    const res = await request(app.getHttpServer()).get(`/api/t/${path}`);
    expect(res.status).toBe(status);
    expect(res.body.error).toBe(code);
    expect(JSON.stringify(res.body)).not.toMatch(/hunter2|ana@example|channel notes/);
  });

  it('logs Prisma errors by class and code only: the message can carry query arguments', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await request(app.getHttpServer()).get('/api/t/prisma-validation');
    await request(app.getHttpServer()).get('/api/t/db-down');
    const logged = JSON.stringify([...error.mock.calls, ...warn.mock.calls]);
    expect(error).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(logged).toContain('PrismaClientValidationError');
    expect(logged).toContain('P1001');
    expect(logged).not.toMatch(/hunter2|ana@example|channel notes/);
  });
});
