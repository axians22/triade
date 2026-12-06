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
  let channelId: string;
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
    channelId = await newChannel('Calm');
  });
  afterEach(() => server.resetHandlers());
  afterAll(async () => {
    await app.close();
    server.close();
  });

  const newChannel = async (name: string, language = 'en') => (await prisma.channel.create({ data: { name, language, durationMinMinutes: 1, durationMaxMinutes: 1 } })).id;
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
  const startConnect = (id = channelId) => consent(`/api/channels/${id}/connect`);
  const connectPath = () => `/api/channels/${channelId}/connect`;
  const row = () => prisma.channel.findUniqueOrThrow({ where: { id: channelId } });
  const accounts = () => prisma.channel.count({ where: { youtubeChannelId: { not: null } } });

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
    const res = await post(connectPath(), {});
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

  it('connect -> callback stores the account in the channel with encrypted tokens and a 7-day expiry', async () => {
    const state = await startConnect();
    grant('code-1', { id: 'UC_calm', title: 'Calma' });
    const res = await callback({ code: 'code-1', state, scope: 'x' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`http://127.0.0.1:5180/channels/${channelId}/settings?result=connected`);
    expect(google.tokenRequests[0]!.get('redirect_uri')).toBe('http://127.0.0.1:5180/api/channels/oauth/callback');

    const stored = await row();
    expect(stored).toMatchObject({ name: 'Calm', youtubeChannelId: 'UC_calm', youtubeTitle: 'Calma', language: 'en', tokenState: 'connected', active: true });
    expect(stored.expiresAt!.getTime() - stored.connectedAt!.getTime()).toBe(7 * DAY);
    expect(Buffer.from(stored.refreshCiphertext!).toString('utf8')).not.toContain('refresh-code-1');
    expect(Buffer.from(stored.accessCiphertext!).toString('utf8')).not.toContain('access-code-1');
    expect(await app.get(ChannelsService).tokens(channelId)).toMatchObject({ refreshToken: 'refresh-code-1', accessToken: 'access-code-1' });

    const list = await api().get('/api/channels');
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ total: 1, items: [{ id: channelId, name: 'Calm', youtubeTitle: 'Calma', tokenState: 'connected', active: true, dailyUploadCap: null }] });
    expect(JSON.stringify(list.body)).not.toMatch(/refresh-|access-|Ciphertext/);
  });

  it('a second consent finished for a connected channel with another account is refused at the callback', async () => {
    const s1 = await startConnect();
    const s2 = await startConnect();
    grant('code-1', { id: 'UC_a', title: 'A' });
    grant('code-2', { id: 'UC_b', title: 'B' });
    expect(await loc({ code: 'code-1', state: s1 })).toMatch(/result=connected$/);
    expect(await loc({ code: 'code-2', state: s2 })).toMatch(/result=error&reason=channel_mismatch$/);
    expect(await row()).toMatchObject({ youtubeChannelId: 'UC_a' });
  });

  it('after a disconnect another account may take its place, keeping the identity', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect() });
    await prisma.channel.update({ where: { id: channelId }, data: { voiceName: 'en-US-AriaNeural' } });
    await api().delete(`/api/channels/${channelId}/youtube`).set('Origin', ORIGIN).expect(204);
    grant('code-2', { id: 'UC_b', title: 'B' });
    expect(await loc({ code: 'code-2', state: await startConnect() })).toMatch(/result=connected$/);
    expect(await row()).toMatchObject({ youtubeChannelId: 'UC_b', youtubeTitle: 'B', voiceName: 'en-US-AriaNeural', active: true });
  });

  it('the same YouTube account cannot serve two channels', async () => {
    const other = await newChannel('Other', 'es');
    const s1 = await startConnect();
    const s2 = await startConnect(other);
    grant('code-1', { id: 'UC_a', title: 'A' });
    grant('code-2', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: s1 });
    expect(await loc({ code: 'code-2', state: s2 })).toMatch(/reason=channel_taken$/);
  });

  it('says not_found when the channel was deleted while Google was open', async () => {
    const state = await startConnect();
    await api().delete(`/api/channels/${channelId}`).set('Origin', ORIGIN).expect(204);
    grant('code-1', { id: 'UC_a', title: 'A' });
    expect(await loc({ code: 'code-1', state })).toMatch(/\/channels\?result=error&reason=not_found$/);
    expect(await prisma.channel.count()).toBe(0);
  });

  it('rejects a forged, expired or missing state without calling Google', async () => {
    const state = await startConnect();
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
    expect(await accounts()).toBe(0);
  });

  it('only the browser that started the connection can finish it', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    const mine = await startConsent(app, connectPath(), {});
    const theirs = await startConsent(app, connectPath(), {});
    const refused = `http://127.0.0.1:5180/channels/${channelId}/settings?result=error&reason=other_browser`;
    // No cookie, the cookie of another flow, and the hash that travels in the state presented as the cookie.
    const leaked = JSON.parse(Buffer.from(mine.state.split('.')[0]!, 'base64url').toString()).browser as string;
    for (const cookie of [null, theirs.cookie, `triade_oauth=${leaked}`, 'triade_oauth=']) {
      expect((await callback({ code: 'code-1', state: mine.state }, cookie)).headers.location).toBe(refused);
    }
    expect(google.tokenRequests).toHaveLength(0);
    expect(await accounts()).toBe(0);
    expect((await callback({ code: 'code-1', state: mine.state }, mine.cookie)).headers.location).toMatch(/result=connected$/);
  });

  it('the cookie is HttpOnly, SameSite=Lax, for the callback only, and the callback drops it', async () => {
    const res = await post(connectPath(), {});
    const [cookie] = res.headers['set-cookie'] as unknown as string[];
    expect(cookie).toMatch(/^triade_oauth=[\w-]{32}; Max-Age=600; Path=\/api\/channels\/oauth; Expires=[^;]+; HttpOnly; SameSite=Lax$/);
    const back = await callback({ error: 'access_denied', state: new URL(res.body.url).searchParams.get('state')! }, cookie!.split(';')[0]!);
    expect((back.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^triade_oauth=; Path=\/api\/channels\/oauth; Expires=Thu, 01 Jan 1970/);
  });

  it('a connection starts only from the address Google sends the browser back to', async () => {
    const res = await api().post(connectPath()).set('Origin', 'http://localhost:5180').send({});
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'wrong_address', message: 'Open the panel at http://127.0.0.1:5180 to connect YouTube' });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('has no sign-in, but refuses other hosts, and writes from any other origin', async () => {
    expect((await api().get('/api/channels')).status).toBe(200);
    expect((await api().get('/api/channels').set('Host', 'rebind.example')).status).toBe(403);
    expect((await api().get('/api/auth/me')).status).toBe(404);
    for (const origin of [undefined, 'https://evil.example']) {
      const req = api().post(connectPath()).send({});
      const res = await (origin ? req.set('Origin', origin) : req);
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('origin_not_allowed');
    }
  });

  it('reports denied consent, a refused code, a missing refresh token and an account without a channel', async () => {
    expect(await loc({ error: 'access_denied', state: await startConnect() })).toMatch(/reason=denied$/);
    expect(await loc({ code: 'unknown', state: await startConnect() })).toMatch(/reason=google_error$/);
    grant('no-refresh', { id: 'UC_a', title: 'A' }, undefined);
    google.codes.set('no-refresh', { accessToken: 'access-no-refresh' });
    expect(await loc({ code: 'no-refresh', state: await startConnect() })).toMatch(/reason=no_refresh_token$/);
    grant('no-channel', null);
    expect(await loc({ code: 'no-channel', state: await startConnect() })).toMatch(/reason=no_channel$/);
    expect(await accounts()).toBe(0);
  });

  it('connecting a connected channel renews its tokens and 7 days, and refuses another account', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect() });
    await prisma.channel.update({ where: { id: channelId }, data: { connectedAt: new Date(Date.now() - 6 * DAY), expiresAt: new Date(Date.now() + DAY), tokenState: 'error', lastError: 'boom' } });

    grant('code-x', { id: 'UC_other', title: 'Other' });
    expect(await loc({ code: 'code-x', state: await startConnect() })).toMatch(/reason=channel_mismatch$/);

    grant('code-2', { id: 'UC_a', title: 'A renamed' });
    expect(await loc({ code: 'code-2', state: await startConnect() })).toMatch(/result=connected$/);
    const renewed = await row();
    expect(renewed).toMatchObject({ youtubeTitle: 'A renamed', tokenState: 'connected', lastError: null });
    expect(renewed.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 6 * DAY);
    expect((await app.get(ChannelsService).tokens(channelId))!.refreshToken).toBe('refresh-code-2');
  });

  it('computes expiring and expired, the hourly refresh stores them and the attention list shows them', async () => {
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect() });
    await newChannel('Not connected');
    const connectedAt = (await row()).connectedAt!.getTime();
    const service = app.get(ChannelsService);
    const attention = async (days: number) => (await service.list(1, 50, true, new Date(connectedAt + days * DAY))).items.map((c) => [c.id, c.tokenState]);
    expect(await attention(1)).toEqual([]);
    expect(await service.refreshTokenStates(new Date(connectedAt + DAY))).toBe(0);
    expect(await attention(5.5)).toEqual([[channelId, 'expiring']]);
    expect(await service.refreshTokenStates(new Date(connectedAt + 5.5 * DAY))).toBe(1);
    expect((await row()).tokenState).toBe('expiring');
    expect(await service.refreshTokenStates(new Date(connectedAt + 7 * DAY))).toBe(1);
    expect((await row()).tokenState).toBe('expired');
    expect(await attention(8)).toEqual([[channelId, 'expired']]);
    expect((await api().get('/api/channels?attention=true')).body.total).toBe(1);
  });

  it('sets a daily upload cap and disconnects; the channel can then be connected again', async () => {
    await api().delete(`/api/channels/${channelId}/youtube`).set('Origin', ORIGIN).expect(409);
    grant('code-1', { id: 'UC_a', title: 'A' });
    await callback({ code: 'code-1', state: await startConnect() });
    const patched = await api().patch(`/api/channels/${channelId}`).set('Origin', ORIGIN).send({ dailyUploadCap: 2 });
    expect(patched.body.dailyUploadCap).toBe(2);
    expect((await api().patch(`/api/channels/${channelId}`).set('Origin', ORIGIN).send({ dailyUploadCap: 0 })).status).toBe(400);

    await api().delete(`/api/channels/${channelId}`).set('Origin', ORIGIN).expect(409);
    expect((await api().delete(`/api/channels/${channelId}/youtube`).set('Origin', ORIGIN)).status).toBe(204);
    expect(await row()).toMatchObject({ active: false, refreshCiphertext: null, accessCiphertext: null });
    expect(await app.get(ChannelsService).tokens(channelId)).toBeNull();
    expect((await api().get('/api/channels?attention=true')).body.total).toBe(0);

    grant('code-2', { id: 'UC_a', title: 'A' });
    expect(await loc({ code: 'code-2', state: await startConnect() })).toMatch(/result=connected$/);
    expect(await row()).toMatchObject({ youtubeChannelId: 'UC_a', active: true });
  });

  it('validates the id and answers 404 for an unknown channel', async () => {
    expect((await post('/api/channels/not-a-uuid/connect', {})).status).toBe(400);
    expect((await post('/api/channels/00000000-0000-4000-8000-000000000000/connect', {})).status).toBe(404);
  });
});
