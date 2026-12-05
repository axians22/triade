import type { INestApplication } from '@nestjs/common';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ChannelsService } from '../../src/channels/channels.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { resetDatabase } from '../db/reset.js';
import { fakeGoogleState, googleHandlers, type FakeGoogleState } from '../fakes/google.js';
import { createTestApp, ORIGIN, setGoogleClient, startConsent } from '../helpers/app.js';

const server = setupServer();
const DAY = 86_400_000;

describe('YouTube channel connection (real database, faked Google)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let nicheId: string;
  let google: FakeGoogleState;

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    await setGoogleClient(app);
    google = fakeGoogleState();
    server.use(...googleHandlers(google));
    nicheId = (await prisma.niche.create({ data: { name: 'Calm', slug: 'calm' } })).id;
  });
  afterEach(() => server.resetHandlers());
  afterAll(async () => {
    await app.close();
    server.close();
  });

  const api = () => request(app.getHttpServer());
  const post = (path: string, body: unknown) => api().post(path).set('Origin', ORIGIN).send(body as object);

  /** The cookie of the browser that got each state. */
  const browsers = new Map<string, string>();
  const consent = async (path: string, body: object = {}) => {
    const started = await startConsent(app, path, body);
    browsers.set(started.state, started.cookie);
    return started.state;
  };

  /** Starts a connection and returns the state from the consent URL. */
  const startConnect = (body: { nicheId: string; language: string }) => consent('/api/channels/connect', body);

  /** Google's redirect back to the callback: a top-level GET, with the cookie of that browser and no Origin. */
  const callback = (params: Record<string, string>, cookie: string | null = browsers.get(params.state ?? '') ?? null) => {
    const req = api().get('/api/channels/oauth/callback').query(params);
    return cookie ? req.set('Cookie', cookie) : req;
  };
  const loc = async (params: Record<string, string>) => (await callback(params)).headers.location;

  function grant(code: string, channel: { id: string; title: string } | null, refreshToken: string | undefined = `refresh-${code}`) {
    google.codes.set(code, { accessToken: `access-${code}`, refreshToken });
    google.channels.set(`access-${code}`, channel);
  }

  it('builds a consent URL with only the upload and readonly scopes, offline access and the fixed redirect', async () => {
    const res = await post('/api/channels/connect', { nicheId, language: 'en' });
    expect(res.status).toBe(200);
    const url = new URL(res.body.url);
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('scope')!.split(' ').toSorted()).toEqual([
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/youtube.upload',
    ]);
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('client_id')).toBe('test-client-id.apps.googleusercontent.com');
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5180/api/channels/oauth/callback');
    expect(url.searchParams.get('state')).toMatch(/^[\w-]+\.[\w-]+$/);
  });

  it('connect -> callback stores the channel with encrypted tokens and a 7-day expiry', async () => {
    const state = await startConnect({ nicheId, language: 'pt-br' });
    grant('code-1', { id: 'UC_calm_pt', title: 'Calma' });
    const res = await callback({ code: 'code-1', state, scope: 'x' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`http://127.0.0.1:5180/channels/${nicheId}/settings?result=connected`);
    expect(google.tokenRequests[0]!.get('redirect_uri')).toBe('http://127.0.0.1:5180/api/channels/oauth/callback');

    const row = await prisma.youtubeChannel.findFirstOrThrow();
    expect(row).toMatchObject({ youtubeChannelId: 'UC_calm_pt', title: 'Calma', nicheId, language: 'pt-BR', tokenState: 'connected', active: true });
    expect(row.expiresAt!.getTime() - row.connectedAt!.getTime()).toBe(7 * DAY);
    expect(Buffer.from(row.refreshCiphertext!).toString('utf8')).not.toContain('refresh-code-1');
    expect(Buffer.from(row.accessCiphertext!).toString('utf8')).not.toContain('access-code-1');
    const tokens = await app.get(ChannelsService).tokens(row.id);
    expect(tokens).toMatchObject({ refreshToken: 'refresh-code-1', accessToken: 'access-code-1' });

    const list = await api().get('/api/channels');
    expect(list.status).toBe(200);
    expect(list.body).toEqual([expect.objectContaining({ id: row.id, title: 'Calma', nicheName: 'Calm', language: 'pt-BR', tokenState: 'connected', active: true, dailyUploadCap: null })]);
    expect(JSON.stringify(list.body)).not.toMatch(/refresh-|access-|Ciphertext/);
  });

  it('names a connected channel after the niche, and gives it one YouTube account', async () => {
    grant('code-1', { id: 'UC_calm_pt', title: 'Calma' });
    const back = await loc({ code: 'code-1', state: await startConnect({ nicheId, language: 'pt-BR' }) });
    expect(back).toBe(`http://127.0.0.1:5180/channels/${nicheId}/settings?result=connected`);
    expect((await api().get('/api/channels')).body[0]).toMatchObject({ name: 'Calm', title: 'Calma' });
    expect((await post('/api/channels/connect', { nicheId, language: 'es' })).status).toBe(409);
  });

  it('one active YouTube account per channel, whatever the language: 409 channel_exists', async () => {
    const state = await startConnect({ nicheId, language: 'en' });
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state });
    const again = await post('/api/channels/connect', { nicheId, language: 'en' });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('channel_exists');
    expect((await post('/api/channels/connect', { nicheId, language: 'es' })).status).toBe(409);
  });

  it('a second consent finished for the same channel, even in another language, is refused at the callback', async () => {
    const s1 = await startConnect({ nicheId, language: 'en' });
    const s2 = await startConnect({ nicheId, language: 'es' });
    grant('code-1', { id: 'UC_a', title: 'A' });
    grant('code-2', { id: 'UC_b', title: 'B' });
    expect((await callback({ code: 'code-1', state: s1 })).headers.location).toMatch(/result=connected$/);
    expect((await callback({ code: 'code-2', state: s2 })).headers.location).toMatch(/result=error&reason=channel_exists$/);
    expect(await prisma.youtubeChannel.count()).toBe(1);
  });

  it('connecting again after a disconnect keeps the same row and videos, even in another language', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect({ nicheId, language: 'en' }) });
    const [row] = await prisma.youtubeChannel.findMany();
    await prisma.youtubeChannel.update({ where: { id: row!.id }, data: { voiceName: 'en-US-AriaNeural' } });
    await prisma.youtubeChannel.update({ where: { id: row!.id }, data: { active: false } });
    grant('code-2', { id: 'UC_b', title: 'B' });
    expect((await callback({ code: 'code-2', state: await startConnect({ nicheId, language: 'es' }) })).headers.location).toMatch(/result=connected$/);
    expect(await prisma.youtubeChannel.findMany()).toEqual([expect.objectContaining({ id: row!.id, youtubeChannelId: 'UC_b', language: 'es', voiceName: null, active: true })]);
  });

  it('a disconnected account cannot be reconnected while the channel has another one', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect({ nicheId, language: 'en' }) });
    const [row] = await prisma.youtubeChannel.findMany();
    // A second row, as channels connected before ADR 0025 could have.
    await prisma.youtubeChannel.create({ data: { id: '99999999-9999-4999-8999-999999999999', youtubeChannelId: 'UC_old', title: 'Old', nicheId, language: 'es', active: false, connectedAt: new Date(), expiresAt: new Date() } });
    const state = await consent('/api/channels/99999999-9999-4999-8999-999999999999/reconnect');
    grant('code-2', { id: 'UC_old', title: 'Old' });
    expect((await callback({ code: 'code-2', state })).headers.location).toMatch(/reason=channel_exists$/);
    expect(await prisma.youtubeChannel.count({ where: { active: true } })).toBe(1);
    expect(row!.active).toBe(true);
  });

  it('the same YouTube channel cannot serve two niches or languages', async () => {
    const other = (await prisma.niche.create({ data: { name: 'Other', slug: 'other' } })).id;
    const s1 = await startConnect({ nicheId, language: 'en' });
    const s2 = await startConnect({ nicheId: other, language: 'es' });
    grant('code-1', { id: 'UC_a', title: 'A' });
    grant('code-2', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: s1 });
    expect((await callback({ code: 'code-2', state: s2 })).headers.location).toMatch(/reason=channel_taken$/);
  });

  it('rejects a forged, expired or missing state without calling Google', async () => {
    const state = await startConnect({ nicheId, language: 'en' });
    grant('code-1', { id: 'UC_a', title: 'A' });
    // A character in the middle of the signature: the last ones of base64url carry spare bits, and changing only
    // those can decode to the same signature.
    const at = state.length - 10;
    const tampered = `${state.slice(0, at)}${state[at] === 'x' ? 'y' : 'x'}${state.slice(at + 1)}`;
    for (const params of [{ code: 'code-1', state: tampered }, { code: 'code-1' }, { code: 'code-1', state: 'garbage' }] as Record<string, string>[]) {
      const res = await callback(params);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('http://127.0.0.1:5180/channels?result=error&reason=invalid_state');
    }
    expect(google.tokenRequests).toHaveLength(0);
    expect(await prisma.youtubeChannel.count()).toBe(0);
  });

  it('only the browser that started the connection can finish it', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    const mine = await startConsent(app, '/api/channels/connect', { nicheId, language: 'en' });
    const theirs = await startConsent(app, '/api/channels/connect', { nicheId, language: 'en' });
    const refused = `http://127.0.0.1:5180/channels/${nicheId}/settings?result=error&reason=other_browser`;
    // No cookie, the cookie of another flow, and the hash that travels in the state presented as the cookie.
    const leaked = JSON.parse(Buffer.from(mine.state.split('.')[0]!, 'base64url').toString()).browser as string;
    for (const cookie of [null, theirs.cookie, `triade_oauth=${leaked}`, 'triade_oauth=']) {
      expect((await callback({ code: 'code-1', state: mine.state }, cookie)).headers.location).toBe(refused);
    }
    expect(google.tokenRequests).toHaveLength(0);
    expect(await prisma.youtubeChannel.count()).toBe(0);
    expect((await callback({ code: 'code-1', state: mine.state }, mine.cookie)).headers.location).toMatch(/result=connected$/);
  });

  it('the cookie is HttpOnly, SameSite=Lax, for the callback only, and the callback drops it', async () => {
    const res = await post('/api/channels/connect', { nicheId, language: 'en' });
    const [cookie] = res.headers['set-cookie'] as unknown as string[];
    expect(cookie).toMatch(/^triade_oauth=[\w-]{32}; Max-Age=600; Path=\/api\/channels\/oauth; Expires=[^;]+; HttpOnly; SameSite=Lax$/);
    const back = await callback({ error: 'access_denied', state: new URL(res.body.url).searchParams.get('state')! }, cookie!.split(';')[0]!);
    expect((back.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^triade_oauth=; Path=\/api\/channels\/oauth; Expires=Thu, 01 Jan 1970/);
  });

  it('a connection starts only from the address Google sends the browser back to', async () => {
    const res = await api().post('/api/channels/connect').set('Origin', 'http://localhost:5180').send({ nicheId, language: 'en' });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'wrong_address', message: 'Open the panel at http://127.0.0.1:5180 to connect YouTube' });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('has no sign-in, but refuses other hosts, and writes from any other origin', async () => {
    expect((await api().get('/api/channels')).status).toBe(200);
    expect((await api().get('/api/channels').set('Host', 'rebind.example')).status).toBe(403);
    expect((await api().get('/api/auth/me')).status).toBe(404);
    for (const origin of [undefined, 'https://evil.example']) {
      const req = api().post('/api/channels/connect').send({ nicheId, language: 'en' });
      const res = await (origin ? req.set('Origin', origin) : req);
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('origin_not_allowed');
    }
  });

  it('reports denied consent, a refused code, a missing refresh token and an account without a channel', async () => {
    expect(await loc({ error: 'access_denied', state: await startConnect({ nicheId, language: 'en' }) })).toMatch(/reason=denied$/);
    expect(await loc({ code: 'unknown', state: await startConnect({ nicheId, language: 'en' }) })).toMatch(/reason=google_error$/);
    grant('no-refresh', { id: 'UC_a', title: 'A' }, undefined);
    google.codes.set('no-refresh', { accessToken: 'access-no-refresh' });
    expect(await loc({ code: 'no-refresh', state: await startConnect({ nicheId, language: 'en' }) })).toMatch(/reason=no_refresh_token$/);
    grant('no-channel', null);
    expect(await loc({ code: 'no-channel', state: await startConnect({ nicheId, language: 'en' }) })).toMatch(/reason=no_channel$/);
    expect(await prisma.youtubeChannel.count()).toBe(0);
  });

  it('reconnect renews the tokens and the 7 days of the same channel, and refuses another channel', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect({ nicheId, language: 'en' }) });
    const row = await prisma.youtubeChannel.findFirstOrThrow();
    await prisma.youtubeChannel.update({ where: { id: row.id }, data: { connectedAt: new Date(Date.now() - 6 * DAY), expiresAt: new Date(Date.now() + DAY), tokenState: 'error', lastError: 'boom' } });

    const other = await consent(`/api/channels/${row.id}/reconnect`);
    grant('code-x', { id: 'UC_other', title: 'Other' });
    expect((await callback({ code: 'code-x', state: other })).headers.location).toMatch(/reason=channel_mismatch$/);

    const again = await consent(`/api/channels/${row.id}/reconnect`);
    grant('code-2', { id: 'UC_a', title: 'A renamed' });
    expect((await callback({ code: 'code-2', state: again })).headers.location).toMatch(/result=connected$/);
    const renewed = await prisma.youtubeChannel.findUniqueOrThrow({ where: { id: row.id } });
    expect(renewed).toMatchObject({ title: 'A renamed', tokenState: 'connected', lastError: null });
    expect(renewed.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
    expect((await app.get(ChannelsService).tokens(row.id))!.refreshToken).toBe('refresh-code-2');
  });

  it('computes expiring and expired, and the hourly refresh stores them', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect({ nicheId, language: 'en' }) });
    const row = await prisma.youtubeChannel.findFirstOrThrow();
    const service = app.get(ChannelsService);
    expect(await service.refreshTokenStates(new Date(row.connectedAt!.getTime() + DAY))).toBe(0);
    expect(await service.refreshTokenStates(new Date(row.connectedAt!.getTime() + 5.5 * DAY))).toBe(1);
    expect((await prisma.youtubeChannel.findFirstOrThrow()).tokenState).toBe('expiring');
    expect(await service.refreshTokenStates(new Date(row.connectedAt!.getTime() + 7 * DAY))).toBe(1);
    expect((await prisma.youtubeChannel.findFirstOrThrow()).tokenState).toBe('expired');
    expect((await service.list(new Date(row.connectedAt!.getTime() + 8 * DAY)))[0]!.tokenState).toBe('expired');
  });

  it('admin sets a daily upload cap and disconnects; the niche+language can then be connected again', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect({ nicheId, language: 'en' }) });
    const row = await prisma.youtubeChannel.findFirstOrThrow();
    const patched = await api().patch(`/api/channels/${row.id}`).set('Origin', ORIGIN).send({ dailyUploadCap: 2 });
    expect(patched.body.dailyUploadCap).toBe(2);
    expect((await api().patch(`/api/channels/${row.id}`).set('Origin', ORIGIN).send({ dailyUploadCap: 0 })).status).toBe(400);

    expect((await api().delete(`/api/channels/${row.id}`).set('Origin', ORIGIN)).status).toBe(204);
    const off = await prisma.youtubeChannel.findFirstOrThrow();
    expect(off).toMatchObject({ active: false, refreshCiphertext: null, accessCiphertext: null });
    expect(await app.get(ChannelsService).tokens(row.id)).toBeNull();

    grant('code-2', { id: 'UC_b', title: 'B' });
    expect((await callback({ code: 'code-2', state: await startConnect({ nicheId, language: 'en' }) })).headers.location).toMatch(/result=connected$/);
    expect(await prisma.youtubeChannel.findFirstOrThrow()).toMatchObject({ id: row.id, youtubeChannelId: 'UC_b', active: true });
  });

  it('a niche with a channel cannot be deleted (409 niche_in_use)', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect({ nicheId, language: 'en' }) });
    const res = await api().delete(`/api/niches/${nicheId}`).set('Origin', ORIGIN);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('niche_in_use');
  });

  it('validates the request and answers 404 for an unknown niche', async () => {
    expect((await post('/api/channels/connect', { nicheId, language: 'english' })).status).toBe(400);
    expect((await post('/api/channels/connect', { nicheId: '00000000-0000-4000-8000-000000000000', language: 'en' })).status).toBe(404);
  });
});
