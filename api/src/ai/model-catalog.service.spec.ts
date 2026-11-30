import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelCatalogService, paramsB } from './model-catalog.service.js';

beforeEach(() => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

function service(key: string | null, body: unknown, status = 200) {
  const svc = new ModelCatalogService({ resolve: async () => key });
  const calls: { url: string; headers: Record<string, string> }[] = [];
  svc.fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string> });
    return new Response(JSON.stringify(body), { status });
  }) as never;
  return { svc, calls };
}

describe('ModelCatalogService', () => {
  it('without a key returns only the default, without calling the provider', async () => {
    const { svc, calls } = service(null, {});
    expect(await svc.catalog('gemini')).toEqual({ provider: 'gemini', default: 'gemini-2.5-flash', models: [] });
    expect((await svc.catalog('zai')).default).toBe('glm-4.7-flash');
    expect(calls).toEqual([]);
  });

  it('strips the Gemini "models/" prefix and drops non-chat models', async () => {
    const { svc, calls } = service('k', { data: [{ id: 'models/gemini-2.5-flash' }, { id: 'models/gemini-3.8-flash-tts' }, { id: 'models/text-embedding-004' }, { id: 'models/gemini-2.5-flash' }] });
    expect((await svc.catalog('gemini')).models).toEqual([{ id: 'gemini-2.5-flash' }]);
    expect(calls[0]).toMatchObject({ url: 'https://generativelanguage.googleapis.com/v1beta/openai/models', headers: { Authorization: 'Bearer k' } });
  });

  it('reads Z.ai from its own endpoint', async () => {
    const { svc, calls } = service('k', { data: [{ id: 'glm-4.7-flash' }, { id: 'glm-4.7' }] });
    expect((await svc.catalog('zai')).models).toEqual([{ id: 'glm-4.7' }, { id: 'glm-4.7-flash' }]);
    expect(calls[0]!.url).toBe('https://api.z.ai/api/paas/v4/models');
  });

  it('ranks OpenRouter models: free first, then JSON mode, size and context', async () => {
    const free = { prompt: '0', completion: '0' };
    const { svc } = service('k', { data: [
      { id: 'anthropic/claude-x', pricing: { prompt: '0.000003', completion: '0.000015' }, supported_parameters: ['response_format'] },
      { id: 'liquid/lfm-2.5-2.6b:free', pricing: free, supported_parameters: ['response_format'], context_length: 65536 },
      { id: 'big/no-json-405b:free', pricing: free, supported_parameters: ['temperature'], context_length: 131072 },
      { id: 'google/gemma-4-31b-it:free', pricing: free, supported_parameters: ['response_format'], context_length: 262144 },
      { id: 'qwen/qwen3-235b-a22b:free', pricing: free, supported_parameters: ['structured_outputs'], context_length: 1_000_000 },
    ] });
    expect((await svc.catalog('openrouter')).models).toEqual([
      { id: 'qwen/qwen3-235b-a22b:free', free: true, info: '235B · JSON mode · 1M context' },
      { id: 'google/gemma-4-31b-it:free', free: true, info: '31B · JSON mode · 262k context' },
      { id: 'liquid/lfm-2.5-2.6b:free', free: true, info: '2.6B · JSON mode · 66k context' },
      { id: 'big/no-json-405b:free', free: true, info: '405B · 131k context' },
      { id: 'anthropic/claude-x', free: false, info: 'JSON mode' },
    ]);
  });

  it('reads the parameter count from the model id', () => {
    expect(paramsB('google/gemma-4-31b-it:free')).toBe(31);
    expect(paramsB('qwen/qwen3-235b-a22b')).toBe(235);
    expect(paramsB('liquid/lfm-2.5-2.6b')).toBe(2.6);
    expect(paramsB('openai/gpt-oss-120b')).toBe(120);
    expect(paramsB('glm-4.7-flash')).toBe(0);
  });

  it('lists Cloudflare text models from the account in the key, keeping the "@" ids', async () => {
    const account = '0123456789abcdef0123456789abcdef';
    const { svc, calls } = service(`${account}:tok_abc-123`, { success: true, result: [{ name: '@cf/qwen/qwen3.8-27b' }, { name: '@cf/baai/bge-embed-m3' }, { id: 'no-name' }] });
    expect((await svc.catalog('cloudflare')).models).toEqual([{ id: '@cf/qwen/qwen3.8-27b' }]);
    expect(calls[0]).toEqual({
      url: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/models/search?task=Text%20Generation&per_page=200`,
      headers: { Authorization: 'Bearer tok_abc-123' },
    });
  });

  it('a Cloudflare key in another form lists nothing and calls nothing', async () => {
    const { svc, calls } = service('just-a-token-12345', { result: [{ name: '@cf/qwen/qwen3.8-27b' }] });
    expect((await svc.catalog('cloudflare')).models).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('caches the list and never fails when the provider does', async () => {
    const ok = service('k', { data: [{ id: 'gpt-oss-120b' }] });
    await ok.svc.catalog('cerebras');
    await ok.svc.catalog('cerebras');
    expect(ok.calls).toHaveLength(1);
    const bad = service('k', { error: 'nope' }, 401);
    expect((await bad.svc.catalog('groq')).models).toEqual([]);
  });
});
