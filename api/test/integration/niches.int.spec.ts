import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { validNorth } from '../fixtures/north.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

describe('niches and versioned north (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  let user: string;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
    user = await loginAs(app, 'ana@example.com', 'user');
  });
  afterAll(async () => app.close());

  const http = () => request(app.getHttpServer());
  const send = (method: 'post' | 'put' | 'patch' | 'delete', path: string, body: unknown, cookie: string) =>
    http()[method](path).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);

  it('admin creates a niche with a slug from its name and a first north (version 1)', async () => {
    const res = await send('post', '/api/niches', { name: 'Calm & Breathe', north: validNorth }, admin);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ name: 'Calm & Breathe', slug: 'calm-breathe', north: { ...validNorth, version: 1 } });
    const list = await http().get('/api/niches').set('Cookie', mod);
    expect(list.status).toBe(200);
    expect(list.body).toEqual([expect.objectContaining({ slug: 'calm-breathe', northVersion: 1 })]);
  });

  it('a niche may start without a north', async () => {
    const res = await send('post', '/api/niches', { name: 'Mysteries', slug: 'mysteries' }, admin);
    expect(res.status).toBe(201);
    expect(res.body.north).toBeNull();
    expect((await http().get('/api/niches').set('Cookie', admin)).body[0].northVersion).toBeNull();
  });

  it('every north edit adds a version; the latest is current and the old ones stay', async () => {
    const { body: niche } = await send('post', '/api/niches', { name: 'Calm', north: validNorth }, admin);
    const second = await send('put', `/api/niches/${niche.id}/north`, { ...validNorth, promise: 'Ten minutes of calm' }, admin);
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ version: 2, promise: 'Ten minutes of calm' });

    const current = await http().get(`/api/niches/${niche.id}`).set('Cookie', mod);
    expect(current.body.north).toMatchObject({ version: 2, promise: 'Ten minutes of calm' });
    const versions = await http().get(`/api/niches/${niche.id}/norths`).set('Cookie', mod);
    expect(versions.body.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    const v1 = await http().get(`/api/niches/${niche.id}/norths/1`).set('Cookie', mod);
    expect(v1.body.promise).toBe(validNorth.promise);
    expect((await http().get(`/api/niches/${niche.id}/norths/9`).set('Cookie', mod)).status).toBe(404);
  });

  it('two edits at the same time get consecutive versions', async () => {
    const { body: niche } = await send('post', '/api/niches', { name: 'Calm' }, admin);
    const results = await Promise.all([1, 2, 3].map((i) => send('put', `/api/niches/${niche.id}/north`, { ...validNorth, promise: `p${i}` }, admin)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(results.map((r) => r.body.version).toSorted()).toEqual([1, 2, 3]);
  });

  it('validates the north: missing fields, unknown keys and the 10,000-character total', async () => {
    const { body: niche } = await send('post', '/api/niches', { name: 'Calm' }, admin);
    const missing = await send('put', `/api/niches/${niche.id}/north`, { ...validNorth, narrator: undefined }, admin);
    expect(missing.status).toBe(400);
    expect(missing.body.error).toBe('validation_failed');
    expect((await send('put', `/api/niches/${niche.id}/north`, { ...validNorth, extra: 1 }, admin)).status).toBe(400);
    const long = 'x'.repeat(2000);
    const tooLong = await send('put', `/api/niches/${niche.id}/north`, { ...validNorth, narrator: long, centralTheme: long, audience: long, toneAndVocabulary: long, structure: 'y'.repeat(4000) }, admin);
    expect(tooLong.status).toBe(400);
    expect(await prisma.nicheNorth.count()).toBe(0);
  });

  it('slugs are unique (409 slug_taken), on create and on rename', async () => {
    await send('post', '/api/niches', { name: 'Calm' }, admin);
    const dup = await send('post', '/api/niches', { name: 'Calm' }, admin);
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe('slug_taken');
    const { body: other } = await send('post', '/api/niches', { name: 'Other' }, admin);
    expect((await send('patch', `/api/niches/${other.id}`, { slug: 'calm' }, admin)).body.error).toBe('slug_taken');
    const renamed = await send('patch', `/api/niches/${other.id}`, { name: 'Other niche' }, admin);
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: 'Other niche', slug: 'other' });
    expect((await send('post', '/api/niches', { name: '***' }, admin)).status).toBe(400);
  });

  it('admin deletes a niche and its versions', async () => {
    const { body: niche } = await send('post', '/api/niches', { name: 'Calm', north: validNorth }, admin);
    expect((await send('delete', `/api/niches/${niche.id}`, {}, admin)).status).toBe(204);
    expect(await prisma.nicheNorth.count()).toBe(0);
    expect((await http().get(`/api/niches/${niche.id}`).set('Cookie', admin)).status).toBe(404);
  });

  it('moderators read but never write; plain users see nothing', async () => {
    const { body: niche } = await send('post', '/api/niches', { name: 'Calm', north: validNorth }, admin);
    expect((await send('post', '/api/niches', { name: 'Mine' }, mod)).status).toBe(403);
    expect((await send('put', `/api/niches/${niche.id}/north`, validNorth, mod)).status).toBe(403);
    expect((await send('patch', `/api/niches/${niche.id}`, { name: 'x' }, mod)).status).toBe(403);
    expect((await send('delete', `/api/niches/${niche.id}`, {}, mod)).status).toBe(403);
    expect((await http().get('/api/niches').set('Cookie', user)).status).toBe(403);
    expect((await http().get(`/api/niches/${niche.id}`).set('Cookie', user)).status).toBe(403);
    expect((await http().get('/api/niches')).status).toBe(401);
  });

  it('unknown ids are 404 and malformed ids 400', async () => {
    expect((await http().get('/api/niches/00000000-0000-4000-8000-000000000000').set('Cookie', admin)).status).toBe(404);
    expect((await send('put', '/api/niches/00000000-0000-4000-8000-000000000000/north', validNorth, admin)).status).toBe(404);
    expect((await http().get('/api/niches/nope').set('Cookie', admin)).status).toBe(400);
  });
});
