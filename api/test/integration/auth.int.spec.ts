import { Controller, Get, type INestApplication, RequestMethod } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AdminOnly, IS_PUBLIC, StaffOnly } from '../../src/auth/decorators.js';
import { hashToken } from '../../src/auth/session.service.js';
import { GoogleClientService } from '../../src/google/google-client.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, loginAs, loginCookie, ORIGIN, setGoogleClient } from '../helpers/app.js';

/** Test-only routes to check the role decorators through the real guard. */
@Controller('probe')
class RoleProbeController {
  @AdminOnly()
  @Get('admin')
  admin() {
    return { ok: true };
  }

  @StaffOnly()
  @Get('staff')
  staff() {
    return { ok: true };
  }
}

describe('auth (real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp({ controllers: [RoleProbeController] });
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    await setGoogleClient(app);
    app.get(SettingsService).invalidate();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('GET /api/auth/config is public', async () => {
    const res = await http().get('/api/auth/config');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ googleConfigured: true, googleClientId: 'test-client-id.apps.googleusercontent.com', localMode: false });
  });

  it('GET /api/auth/config reads the Google client from the database: not configured without one', async () => {
    await app.get(GoogleClientService).remove();
    expect((await http().get('/api/auth/config')).body).toEqual({ googleConfigured: false, googleClientId: null, localMode: false });
  });

  it('logs in any verified Google account as "user", sets a Lax httpOnly cookie and stores only the hash', async () => {
    const res = await http().post('/api/auth/google').set('Origin', ORIGIN).send({ credential: 'ok:Ana@Example.com:Ana' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'ana@example.com', name: 'Ana', role: 'user', isAdmin: false, isStaff: false });
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!;
    expect(cookie).toMatch(/^triade_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Secure/i);
    const token = cookie.split(';')[0]!.split('=')[1]!;
    const sessions = await prisma.session.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.tokenHash).toBe(hashToken(decodeURIComponent(token)));
    expect(sessions[0]!.tokenHash).not.toBe(token);
  });

  it('rejects an invalid Google token', async () => {
    const res = await http().post('/api/auth/google').set('Origin', ORIGIN).send({ credential: 'garbage-token' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('invalid_google_token');
    expect(await prisma.user.count()).toBe(0);
  });

  it('rejects POST without an allowed Origin (CSRF), even on public routes', async () => {
    const noOrigin = await http().post('/api/auth/google').send({ credential: 'ok:ana@example.com' });
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error).toBe('origin_not_allowed');
    const evil = await http().post('/api/auth/google').set('Origin', 'https://evil.example').send({ credential: 'ok:ana@example.com' });
    expect(evil.status).toBe(403);
  });

  it('GET /api/auth/me needs a session and reports the role', async () => {
    const none = await http().get('/api/auth/me');
    expect(none.status).toBe(401);
    expect(none.body.error).toBe('unauthenticated');
    const cookie = await loginCookie(app, 'ana@example.com');
    const me = await http().get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email: 'ana@example.com', role: 'user', avatarUrl: 'https://lh3.googleusercontent.com/a/test-avatar' });
  });

  it('logout revokes the session', async () => {
    const cookie = await loginCookie(app, 'ana@example.com');
    const out = await http().post('/api/auth/logout').set('Origin', ORIGIN).set('Cookie', cookie);
    expect(out.status).toBe(204);
    expect(await prisma.session.count()).toBe(0);
    expect((await http().get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('expired sessions are rejected and deleted', async () => {
    const cookie = await loginCookie(app, 'ana@example.com');
    await prisma.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await http().get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
    expect(await prisma.session.count()).toBe(0);
  });

  it('renews a session with less than half of its TTL left', async () => {
    const cookie = await loginCookie(app, 'ana@example.com');
    const soon = new Date(Date.now() + 2 * 24 * 3600 * 1000);
    await prisma.session.updateMany({ data: { expiresAt: soon } });
    const res = await http().get('/api/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie']).toBeDefined();
    const session = await prisma.session.findFirstOrThrow();
    expect(session.expiresAt.getTime()).toBeGreaterThan(soon.getTime() + 20 * 24 * 3600 * 1000);
  });

  it('answers 403 by role: admin routes for admins, staff routes for admins and moderators', async () => {
    const user = await loginAs(app, 'user@example.com', 'user');
    const mod = await loginAs(app, 'mod@example.com', 'moderator');
    const admin = await loginAs(app, 'admin@example.com', 'admin');
    const status = async (path: string, cookie: string) => (await http().get(path).set('Cookie', cookie)).status;
    expect(await status('/api/probe/admin', user)).toBe(403);
    expect(await status('/api/probe/admin', mod)).toBe(403);
    expect(await status('/api/probe/admin', admin)).toBe(200);
    expect(await status('/api/probe/staff', user)).toBe(403);
    expect(await status('/api/probe/staff', mod)).toBe(200);
    expect(await status('/api/probe/staff', admin)).toBe(200);
    const denied = await http().get('/api/probe/admin').set('Cookie', mod);
    expect(denied.body).toEqual({ error: 'forbidden', message: 'Admin only' });
  });

  it('a role change counts on the next request', async () => {
    const cookie = await loginAs(app, 'mod@example.com', 'moderator');
    expect((await http().get('/api/probe/staff').set('Cookie', cookie)).status).toBe(200);
    await prisma.user.update({ where: { email: 'mod@example.com' }, data: { role: 'user' } });
    expect((await http().get('/api/probe/staff').set('Cookie', cookie)).status).toBe(403);
  });

  it('every non-public route rejects requests without a session', async () => {
    const discovery = app.get(DiscoveryService);
    const scanner = app.get(MetadataScanner);
    const reflector = app.get(Reflector);
    const routes: { method: string; path: string }[] = [];
    for (const wrapper of discovery.getControllers()) {
      const { instance, metatype } = wrapper;
      if (!instance || !metatype) continue;
      const base = String(Reflect.getMetadata('path', metatype) ?? '');
      const classPublic = reflector.get<boolean>(IS_PUBLIC, metatype) === true;
      for (const name of scanner.getAllMethodNames(Object.getPrototypeOf(instance))) {
        const handler = instance[name as keyof typeof instance] as unknown as object;
        const path = Reflect.getMetadata('path', handler) as string | undefined;
        const method = Reflect.getMetadata('method', handler) as RequestMethod | undefined;
        if (path === undefined || method === undefined) continue;
        if (classPublic || reflector.get<boolean>(IS_PUBLIC, handler as never) === true) continue;
        const full = `/api/${[base, path].filter((p) => p && p !== '/').join('/')}`.replace(/\/+/g, '/').replace(/:([A-Za-z]+)/g, 'x');
        routes.push({ method: RequestMethod[method].toLowerCase(), path: full });
      }
    }
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) {
      const res = await (http() as unknown as Record<string, (p: string) => request.Test>)[r.method]!(r.path).set('Origin', ORIGIN);
      expect({ route: `${r.method} ${r.path}`, status: res.status }).toEqual({ route: `${r.method} ${r.path}`, status: 401 });
    }
  });
});
