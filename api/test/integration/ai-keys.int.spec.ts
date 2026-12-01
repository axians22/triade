import type { INestApplication } from '@nestjs/common';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AiService } from '../../src/ai/ai.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { SettingsService } from '../../src/settings/settings.service.js';
import { resetDatabase } from '../db/reset.js';
import { createTestApp, loginAs, ORIGIN } from '../helpers/app.js';

const GROQ_CHAT = 'https://api.groq.com/openai/v1/chat/completions';
const GEMINI_CHAT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const PEXELS_SEARCH = 'https://api.pexels.com/v1/search';
const PIXABAY_SEARCH = 'https://pixabay.com/api/';
const YOUTUBE_VIDEOS = 'https://www.googleapis.com/youtube/v3/videos';

const completion = (content: string) => ({
  id: 'c1', object: 'chat.completion', created: 1, model: 'm',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
  usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
});

// Fakes the providers' HTTP; the app's own requests (supertest on localhost) pass through.
const server = setupServer();

describe('AI providers and third-party keys (real database, faked provider HTTP)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string;
  let mod: string;
  const seen: { url: string; auth: string | null }[] = [];

  beforeAll(async () => {
    server.listen({ onUnhandledFrame: 'bypass' });
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    app.get(SettingsService).invalidate();
    seen.length = 0;
    admin = await loginAs(app, 'owner@example.com', 'admin');
    mod = await loginAs(app, 'mod@example.com', 'moderator');
  });
  afterEach(() => server.resetHandlers());
  afterAll(async () => {
    await app.close();
    server.close();
  });

  const api = () => request(app.getHttpServer());
  const putKey = (slot: string, key: string, cookie = admin) => api().put(`/api/admin/keys/${slot}`).set('Origin', ORIGIN).set('Cookie', cookie).send({ key });
  const testKey = (slot: string, cookie = admin) => api().post(`/api/admin/keys/${slot}/test`).set('Origin', ORIGIN).set('Cookie', cookie);
  const chat = (url: string, answer: () => Response) =>
    http.post(url, ({ request: r }) => {
      seen.push({ url, auth: r.headers.get('authorization') });
      return answer();
    });

  it('stores keys encrypted, answers only the masked form and lists every slot, pexels and pixabay included', async () => {
    const res = await putKey('groq', 'gsk_secret-groq-key-9876');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ slot: 'groq', kind: 'ai', configured: true, masked: '••••9876' });

    const row = await prisma.apiKey.findUniqueOrThrow({ where: { slot: 'groq' } });
    expect(Buffer.from(row.ciphertext).toString('utf8')).not.toContain('secret-groq');
    expect(row.last4).toBe('9876');

    await putKey('pexels', 'pexels-secret-key-1111');
    const list = await api().get('/api/admin/keys').set('Cookie', admin);
    expect(list.status).toBe(200);
    expect(list.body.map((k: { slot: string }) => k.slot)).toEqual(['gemini', 'groq', 'cerebras', 'openrouter', 'zai', 'nvidia', 'cloudflare', 'pexels', 'pixabay', 'youtube']);
    expect(list.body).toContainEqual({ slot: 'groq', kind: 'ai', configured: true, masked: '••••9876' });
    expect(list.body).toContainEqual({ slot: 'pexels', kind: 'stock', configured: true, masked: '••••1111' });
    expect(list.body).toContainEqual({ slot: 'pixabay', kind: 'stock', configured: false, masked: null });
    expect(list.body).toContainEqual({ slot: 'youtube', kind: 'data', configured: false, masked: null });
    expect(JSON.stringify(list.body)).not.toMatch(/secret/);
  });

  it('deletes a key', async () => {
    await putKey('gemini', 'gemini-secret-key-2222');
    expect((await api().delete('/api/admin/keys/gemini').set('Origin', ORIGIN).set('Cookie', admin)).status).toBe(204);
    expect(await prisma.apiKey.count()).toBe(0);
  });

  it('validates slots and keys, and refuses a Cloudflare key in another form', async () => {
    expect((await putKey('claude', 'sk-ant-secret-key-1234')).status).toBe(400);
    expect((await putKey('openai', 'sk-secret-key-12345678')).status).toBe(400);
    expect((await putKey('groq', 'short')).status).toBe(400);
    expect((await putKey('groq', 'has spaces inside it')).status).toBe(400);
    expect((await putKey('cloudflare', 'just-a-token-12345')).status).toBe(400);
    expect((await putKey('cloudflare', '0123456789abcdef0123456789abcdef:tok_abc-123')).status).toBe(200);
  });

  it('is admin only', async () => {
    expect((await api().get('/api/admin/keys').set('Cookie', mod)).status).toBe(403);
    expect((await putKey('groq', 'gsk_secret-groq-key-9876', mod)).status).toBe(403);
    expect((await testKey('groq', mod)).status).toBe(403);
    expect((await api().get('/api/admin/ai-models/groq').set('Cookie', mod)).status).toBe(403);
  });

  it('tests an AI key with one call to the configured model: ok, missing, rejected, wrong answer', async () => {
    expect((await testKey('groq')).body).toMatchObject({ slot: 'groq', ok: false, code: 'ai_key_missing' });
    await putKey('groq', 'gsk_secret-groq-key-9876');
    server.use(chat(GROQ_CHAT, () => HttpResponse.json(completion('{"ok":true,"sum":5}'))));
    const ok = await testKey('groq');
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ slot: 'groq', model: 'openai/gpt-oss-120b', ok: true });
    expect(typeof ok.body.ms).toBe('number');
    expect(seen).toEqual([{ url: GROQ_CHAT, auth: 'Bearer gsk_secret-groq-key-9876' }]);
    expect(JSON.stringify(ok.body)).not.toContain('secret');

    server.use(chat(GROQ_CHAT, () => HttpResponse.json({ error: { message: 'invalid key' } }, { status: 401 })));
    expect((await testKey('groq')).body).toMatchObject({ ok: false, code: 'ai_key_invalid' });
    server.use(chat(GROQ_CHAT, () => HttpResponse.json(completion('{"ok":true,"sum":6}'))));
    expect((await testKey('groq')).body).toMatchObject({ ok: false, code: 'ai_bad_output' });
    server.use(chat(GROQ_CHAT, () => HttpResponse.json(completion('I cannot answer in JSON'))));
    expect((await testKey('groq')).body).toMatchObject({ ok: false, code: 'ai_bad_output' });
  });

  it('tests the Pexels key with one search, the key in the Authorization header', async () => {
    await putKey('pexels', 'pexels-secret-key-1111');
    let auth: string | null = null;
    let query = '';
    server.use(http.get(PEXELS_SEARCH, ({ request: r }) => {
      auth = r.headers.get('authorization');
      query = new URL(r.url).search;
      return HttpResponse.json({ photos: [], total_results: 0 });
    }));
    expect((await testKey('pexels')).body).toMatchObject({ slot: 'pexels', ok: true });
    expect(auth).toBe('pexels-secret-key-1111');
    expect(query).toBe('?query=test&per_page=1');

    server.use(http.get(PEXELS_SEARCH, () => HttpResponse.json({ error: 'Unauthorized' }, { status: 401 })));
    expect((await testKey('pexels')).body).toMatchObject({ ok: false, code: 'key_invalid' });
    server.use(http.get(PEXELS_SEARCH, () => HttpResponse.json({}, { status: 429 })));
    expect((await testKey('pexels')).body).toMatchObject({ ok: false, code: 'rate_limited' });
    server.use(http.get(PEXELS_SEARCH, () => HttpResponse.error()));
    expect((await testKey('pexels')).body).toMatchObject({ ok: false, code: 'unavailable' });
  });

  it('tests the Pixabay key, and reports a missing one', async () => {
    expect((await testKey('pixabay')).body).toMatchObject({ slot: 'pixabay', ok: false, code: 'key_missing' });
    await putKey('pixabay', 'pixabay-secret-key-3333');
    server.use(http.get(PIXABAY_SEARCH, ({ request: r }) =>
      new URL(r.url).searchParams.get('key') === 'pixabay-secret-key-3333' ? HttpResponse.json({ hits: [] }) : new HttpResponse('[ERROR 400] Invalid or missing API key', { status: 400 })));
    expect((await testKey('pixabay')).body).toMatchObject({ ok: true });
    await putKey('pixabay', 'pixabay-other-key-4444');
    expect((await testKey('pixabay')).body).toMatchObject({ ok: false, code: 'key_invalid' });
  });

  it('tests the YouTube Data API key with one 1-unit videos.list: ok, rejected, out of quota', async () => {
    expect((await testKey('youtube')).body).toMatchObject({ slot: 'youtube', ok: false, code: 'key_missing' });
    await putKey('youtube', 'AIza-youtube-key-5555');
    let reason = 'keyInvalid';
    server.use(http.get(YOUTUBE_VIDEOS, ({ request: r }) => {
      const q = new URL(r.url).searchParams;
      if (q.get('chart') !== 'mostPopular' || q.get('maxResults') !== '1') return HttpResponse.json({}, { status: 500 });
      if (q.get('key') === 'AIza-youtube-key-5555') return HttpResponse.json({ items: [{ id: 'v1' }] });
      return HttpResponse.json({ error: { code: 403, errors: [{ reason }] } }, { status: reason === 'keyInvalid' ? 400 : 403 });
    }));
    expect((await testKey('youtube')).body).toMatchObject({ ok: true });
    await putKey('youtube', 'AIza-other-key-6666');
    expect((await testKey('youtube')).body).toMatchObject({ ok: false, code: 'key_invalid' });
    reason = 'quotaExceeded';
    expect((await testKey('youtube')).body).toMatchObject({ ok: false, code: 'rate_limited' });
    reason = 'accessNotConfigured';
    expect((await testKey('youtube')).body).toMatchObject({ ok: false, code: 'key_invalid' });
  });

  it('lists a provider models with the saved key', async () => {
    expect((await api().get('/api/admin/ai-models/groq').set('Cookie', admin)).body).toEqual({ provider: 'groq', default: 'openai/gpt-oss-120b', models: [] });
    await putKey('groq', 'gsk_secret-groq-key-9876');
    server.use(http.get('https://api.groq.com/openai/v1/models', () => HttpResponse.json({ data: [{ id: 'openai/gpt-oss-120b' }, { id: 'whisper-large-v3' }, { id: 'qwen/qwen3-32b' }] })));
    const res = await api().get('/api/admin/ai-models/groq').set('Cookie', admin);
    expect(res.body.models).toEqual([{ id: 'openai/gpt-oss-120b' }, { id: 'qwen/qwen3-32b' }]);
    expect((await api().get('/api/admin/ai-models/claude').set('Cookie', admin)).status).toBe(400);
  });

  it('generateJson walks the Settings order: Gemini at its limit, Groq answers', async () => {
    await putKey('gemini', 'gemini-secret-key-2222');
    await putKey('groq', 'gsk_secret-groq-key-9876');
    server.use(
      chat(GEMINI_CHAT, () => HttpResponse.json({ error: { message: 'quota' } }, { status: 429, headers: { 'retry-after-ms': '1' } })),
      // Gemini's other models (model fallback) are listed from its catalog: none here.
      http.get('https://generativelanguage.googleapis.com/v1beta/openai/models', () => HttpResponse.json({ data: [] })),
      chat(GROQ_CHAT, () => HttpResponse.json(completion('{"title":"The keepers who vanished"}'))),
    );
    const res = await app.get(AiService).generateJson(z.strictObject({ title: z.string() }), { instructions: 'Write a title.', input: '<theme>Flannan Isles</theme>', name: 'title' });
    expect(res).toMatchObject({ output: { title: 'The keepers who vanished' }, provider: 'groq', model: 'openai/gpt-oss-120b' });
    expect(seen.map((s) => s.url).filter((u) => u === GEMINI_CHAT).length).toBeGreaterThanOrEqual(1);
    expect(seen.at(-1)!.url).toBe(GROQ_CHAT);
  });

  it('generateJson without any key is ai_key_missing', async () => {
    await expect(app.get(AiService).generateJson(z.object({}), { instructions: 'x', input: 'y', name: 'n' })).rejects.toMatchObject({ code: 'ai_key_missing' });
  });
});
