import { Logger } from '@nestjs/common';
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { parseCloudflareKey } from '../keys/key-slots.js';
import { COMPAT_PROVIDERS, extractJson, OpenAiCompatProvider } from './openai-compat.provider.js';
import { AI_PROVIDERS, type AiProviderId } from './provider-ids.js';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
beforeEach(() => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const keyFor = (id: AiProviderId) => (id === 'cloudflare' ? `${ACCOUNT}:tok_abc-1234` : 'key-1234');
/** The chat endpoint each provider really calls (msw fakes it). */
const chatUrl = (id: AiProviderId) =>
  `${COMPAT_PROVIDERS[id].baseURL.replace('{account_id}', ACCOUNT).replace(/\/+$/, '')}/chat/completions`;

function make(id: AiProviderId, key: string | null = keyFor(id), asked: string[] = []) {
  return new OpenAiCompatProvider({ resolve: async (slot) => (asked.push(slot), key) }, COMPAT_PROVIDERS[id]);
}

const completion = (content: string) => ({
  id: 'c1', object: 'chat.completion', created: 1, model: 'm',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }],
  usage: { prompt_tokens: 500, completion_tokens: 30, total_tokens: 530 },
});

const schema = z.strictObject({ title: z.string().max(100), ok: z.boolean() });
const req = (extra: Record<string, unknown> = {}) => ({
  instructions: 'Write a title.', input: '<theme>lighthouse</theme>', schema, name: 'test', model: 'some/model:free',
  signal: new AbortController().signal, timeoutMs: 5000, ...extra,
});

describe.each(AI_PROVIDERS)('%s provider', (id) => {
  it('sends the schema in the instructions, reads its own key slot and validates the answer', async () => {
    let body: Record<string, unknown> = {};
    let auth = '';
    server.use(http.post(chatUrl(id), async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      auth = request.headers.get('authorization') ?? '';
      return HttpResponse.json(completion('{"title":"The vanished keepers","ok":true}'));
    }));
    const asked: string[] = [];
    const res = await make(id, keyFor(id), asked).completeJson(req());
    expect(res).toEqual({ output: { title: 'The vanished keepers', ok: true }, usage: { inputTokens: 500, outputTokens: 30 } });
    expect(asked).toEqual([id]);
    expect(auth).toBe(id === 'cloudflare' ? 'Bearer tok_abc-1234' : 'Bearer key-1234');
    expect(body.model).toBe('some/model:free');
    const messages = body.messages as { role: string; content: string }[];
    expect(messages[0]!.content).toContain('JSON Schema');
    expect(messages[0]!.content).not.toContain('lighthouse');
    expect(messages[1]).toEqual({ role: 'user', content: '<theme>lighthouse</theme>' });
    expect(body.response_format).toEqual(COMPAT_PROVIDERS[id].jsonMode ? { type: 'json_object' } : undefined);
  });

  it('maps invalid JSON, a wrong shape, a rejected key, 429, 5xx and a missing key', async () => {
    server.use(http.post(chatUrl(id), () => HttpResponse.json(completion('not json at all'))));
    await expect(make(id).completeJson(req())).rejects.toMatchObject({ code: 'ai_bad_output', usage: { inputTokens: 500 } });
    server.use(http.post(chatUrl(id), () => HttpResponse.json(completion('{"title":42}'))));
    await expect(make(id).completeJson(req())).rejects.toMatchObject({ code: 'ai_bad_output' });
    server.use(http.post(chatUrl(id), () => HttpResponse.json({ error: { message: 'bad key' } }, { status: 401 })));
    await expect(make(id).completeJson(req())).rejects.toMatchObject({ code: 'ai_key_invalid' });
    server.use(http.post(chatUrl(id), () => HttpResponse.json({ error: { message: 'forbidden' } }, { status: 403 })));
    await expect(make(id).completeJson(req())).rejects.toMatchObject({ code: 'ai_key_invalid' });
    server.use(http.post(chatUrl(id), () => HttpResponse.json({ error: { message: 'slow down' } }, { status: 429, headers: { 'retry-after-ms': '1' } })));
    await expect(make(id).completeJson(req())).rejects.toMatchObject({ code: 'ai_rate_limited' });
    server.use(http.post(chatUrl(id), () => HttpResponse.json({ error: { message: 'boom' } }, { status: 500, headers: { 'retry-after-ms': '1' } })));
    await expect(make(id).completeJson(req())).rejects.toMatchObject({ code: 'ai_unavailable' });
    await expect(make(id, null).completeJson(req())).rejects.toMatchObject({ code: 'ai_key_missing' });
  });
});

describe('completeJson', () => {
  it('a provider that takes too long is ai_timeout', async () => {
    server.use(http.post(chatUrl('groq'), async () => {
      await delay(500);
      return HttpResponse.json(completion('{"title":"x","ok":true}'));
    }));
    await expect(make('groq').completeJson(req({ timeoutMs: 50 }))).rejects.toMatchObject({ code: 'ai_timeout' });
  });

  it('an aborted call is ai_timeout too', async () => {
    server.use(http.post(chatUrl('groq'), async () => {
      await delay(500);
      return HttpResponse.json(completion('{"title":"x","ok":true}'));
    }));
    await expect(make('groq').completeJson(req({ signal: AbortSignal.timeout(30) }))).rejects.toMatchObject({ code: 'ai_timeout' });
  });

  it('accepts JSON in a code fence or after a sentence, and passes the output cap with room for reasoning', async () => {
    let body: Record<string, unknown> = {};
    server.use(http.post(chatUrl('openrouter'), async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(completion('Sure! Here it is:\n```json\n{"title":"x","ok":false}\n```'));
    }));
    const res = await make('openrouter').completeJson(req({ maxOutputTokens: 300 }));
    expect(res.output).toEqual({ title: 'x', ok: false });
    expect(body.max_tokens).toBe(900);
  });

  it.each([
    ['groq', 'openai/gpt-oss-120b', 'low'],
    ['groq', 'qwen/qwen3-32b', undefined],
    ['cerebras', 'gpt-oss-120b', 'low'],
    ['gemini', 'gemini-2.5-flash', 'none'],
    ['gemini', 'gemini-2.5-pro', 'low'],
    ['nvidia', 'openai/gpt-oss-20b', undefined],
    ['cloudflare', '@cf/qwen/qwen3.8-27b', 'low'],
  ] as const)('%s with %s asks for reasoning_effort %s', async (id, model, effort) => {
    let body: Record<string, unknown> = {};
    server.use(http.post(chatUrl(id), async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(completion('{"title":"x","ok":true}'));
    }));
    await make(id).completeJson(req({ model }));
    expect(body.reasoning_effort).toBe(effort);
  });

  it('turns GLM thinking off on Z.ai', async () => {
    let body: Record<string, unknown> = {};
    server.use(http.post(chatUrl('zai'), async ({ request }) => {
      body = (await request.json()) as Record<string, unknown>;
      return HttpResponse.json(completion('{"title":"x","ok":true}'));
    }));
    await make('zai').completeJson(req({ model: 'glm-4.7-flash' }));
    expect(body.thinking).toEqual({ type: 'disabled' });
  });
});

describe('cloudflare key', () => {
  it('splits the key: account id and token, and nothing else', () => {
    expect(parseCloudflareKey(`${ACCOUNT.toUpperCase()}:tok_abc-123`)).toEqual({ accountId: ACCOUNT, token: 'tok_abc-123' });
    expect(parseCloudflareKey(` ${ACCOUNT} : tok_abc-123 `)).toEqual({ accountId: ACCOUNT, token: 'tok_abc-123' });
    expect(parseCloudflareKey(`${ACCOUNT}:tok:abc-123`)?.token).toBe('tok:abc-123');
  });

  it.each([
    ['no account id', 'tok_abc-12345678'],
    ['no token', `${ACCOUNT}:`],
    ['a token too short', `${ACCOUNT}:short`],
    ['a token with spaces', `${ACCOUNT}:tok abc 12345`],
    ['an account id of 31 characters', `${ACCOUNT.slice(1)}:tok_abc-123`],
    ['a path instead of an account id', '../../zones:tok_abc-123'],
    ['nothing', ''],
  ])('refuses a key with %s', (_what, bad) => {
    expect(parseCloudflareKey(bad)).toBeNull();
  });

  it('a key in another form is ai_key_invalid without calling anything', async () => {
    await expect(make('cloudflare', 'just-a-token-12345').completeJson(req())).rejects.toMatchObject({ code: 'ai_key_invalid' });
  });
});

describe('extractJson', () => {
  it('parses plain, fenced and embedded objects, and rejects text without one', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(extractJson('The answer is {"a":3}.')).toEqual({ a: 3 });
    expect(() => extractJson('no json here')).toThrow(SyntaxError);
  });
});
