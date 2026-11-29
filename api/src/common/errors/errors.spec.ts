import { Body, Controller, Get, HttpStatus, type INestApplication, Module, NotFoundException, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { configureApp } from '../../app.setup.js';
import { ZodValidationPipe } from '../validation/zod-validation.pipe.js';
import { AppException, ErrorCode } from './error-codes.js';

const bodySchema = z.strictObject({ name: z.string().min(1), age: z.number().int().optional() });

@Controller('t')
class TestController {
  @Post('validate')
  validate(@Body(new ZodValidationPipe(bodySchema)) body: z.output<typeof bodySchema>) {
    return body;
  }

  @Get('app-error')
  appError() {
    throw new AppException(ErrorCode.CONFLICT, 'Already there', HttpStatus.CONFLICT);
  }

  @Get('nest-404')
  nest404() {
    throw new NotFoundException('secret internal detail');
  }

  @Get('crash')
  crash() {
    throw new Error('SELECT * FROM users WHERE password = hunter2');
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

describe('error format and validation', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const ref = await Test.createTestingModule({ imports: [TestModule] }).compile();
    app = configureApp(ref.createNestApplication({ logger: false }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns validated body', async () => {
    const res = await request(app.getHttpServer()).post('/api/t/validate').send({ name: 'Ana' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ name: 'Ana' });
  });

  it('returns 400 VALIDATION_FAILED with details', async () => {
    const res = await request(app.getHttpServer()).post('/api/t/validate').send({ name: '', age: 1.5 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('validation_failed');
    expect(res.body).not.toHaveProperty('statusCode');
    expect(res.body.details.map((d: { path: string }) => d.path).toSorted()).toEqual(['age', 'name']);
  });

  it('rejects unknown keys', async () => {
    const res = await request(app.getHttpServer()).post('/api/t/validate').send({ name: 'x', extra: true });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('validation_failed');
  });

  it('keeps AppException code and status', async () => {
    const res = await request(app.getHttpServer()).get('/api/t/app-error');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'conflict', message: 'Already there' });
  });

  it('maps plain Nest exceptions to a code with a generic message', async () => {
    const res = await request(app.getHttpServer()).get('/api/t/nest-404');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'not_found', message: 'Not found' });
  });

  it('unknown routes are 404 NOT_FOUND', async () => {
    const res = await request(app.getHttpServer()).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('not_found');
  });

  it('500 never leaks the error message or stack', async () => {
    const res = await request(app.getHttpServer()).get('/api/t/crash');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'internal', message: 'Internal server error' });
    expect(JSON.stringify(res.body)).not.toContain('hunter2');
  });
});
