import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

describe('admin user management', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  let user: string;
  const idOf = async (email: string) => (await prisma.user.findUniqueOrThrow({ where: { email } })).id;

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
  const list = (qs = '', cookie = admin) => http().get(`/api/admin/users${qs}`).set('Cookie', cookie);
  const patch = (id: string, body: unknown, cookie = admin) =>
    http().patch(`/api/admin/users/${id}`).set('Origin', ORIGIN).set('Cookie', cookie).send(body as object);

  it('lists users, most recent sign-in first', async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 3, page: 1, pageSize: 25 });
    expect(res.body.users.map((u: { email: string }) => u.email)).toEqual(['ana@example.com', 'mod@example.com', 'owner@example.com']);
    expect(res.body.users[0]).toEqual({
      id: await idOf('ana@example.com'),
      email: 'ana@example.com',
      name: 'Test User',
      avatarUrl: 'https://lh3.googleusercontent.com/a/test-avatar',
      role: 'user',
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      lastLoginAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });
  });

  it('filters by text and role, and pages', async () => {
    expect((await list('?query=MOD')).body.users.map((u: { email: string }) => u.email)).toEqual(['mod@example.com']);
    expect((await list('?role=admin')).body.users.map((u: { email: string }) => u.email)).toEqual(['owner@example.com']);
    const page2 = await list('?pageSize=2&page=2');
    expect(page2.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(page2.body.users).toHaveLength(1);
    expect((await list('?pageSize=500')).status).toBe(400);
    expect((await list('?role=owner')).status).toBe(400);
  });

  it('only admins reach the routes', async () => {
    expect((await list('', mod)).status).toBe(403);
    expect((await list('', user)).status).toBe(403);
    expect((await patch(await idOf('ana@example.com'), { role: 'admin' }, mod)).status).toBe(403);
  });

  it('an admin promotes a user to moderator, which counts on their next request', async () => {
    const res = await patch(await idOf('ana@example.com'), { role: 'moderator' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'ana@example.com', role: 'moderator' });
    const me = await http().get('/api/auth/me').set('Cookie', user);
    expect(me.body.user).toMatchObject({ role: 'moderator', isStaff: true });
  });

  it('refuses to remove the last admin, the admin themself included (409 last_admin)', async () => {
    const ownerId = await idOf('owner@example.com');
    const res = await patch(ownerId, { role: 'moderator' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('last_admin');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ownerId } })).role).toBe('admin');
  });

  it('with two admins, one may step down', async () => {
    await patch(await idOf('mod@example.com'), { role: 'admin' });
    const res = await patch(await idOf('owner@example.com'), { role: 'user' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('user');
    // The one admin left cannot.
    const last = await patch(await idOf('mod@example.com'), { role: 'user' }, mod);
    expect(last.status).toBe(409);
  });

  it('validates the id and the body', async () => {
    expect((await patch('not-a-uuid', { role: 'user' })).status).toBe(400);
    expect((await patch(randomUUID(), { role: 'user' })).status).toBe(404);
    const id = await idOf('ana@example.com');
    expect((await patch(id, { role: 'owner' })).status).toBe(400);
    expect((await patch(id, { role: 'user', email: 'x@example.com' })).status).toBe(400);
    expect((await patch(id, {})).status).toBe(400);
  });
});
