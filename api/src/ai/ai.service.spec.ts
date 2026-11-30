import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { DEFAULT_SETTINGS } from '../settings/settings.defaults.js';
import { AiService, providerOrder } from './ai.service.js';
import { AiProviderError, type JsonRequest } from './ai.types.js';
import type { AiProviderId } from './provider-ids.js';

beforeEach(() => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

type Behaviour = (req: JsonRequest<z.ZodType>) => Promise<{ output: unknown; usage: { inputTokens: number; outputTokens: number } }>;

function service(behaviour: Partial<Record<AiProviderId, Behaviour>>, settings: Partial<typeof DEFAULT_SETTINGS> = {}) {
  const calls: { id: AiProviderId; model: string; timeoutMs: number }[] = [];
  const svc = new AiService({ resolve: async () => null } as never, { run: () => Promise.reject(new Error('unused')) } as never, {
    get: async () => ({ ...DEFAULT_SETTINGS, ...settings }),
  } as never);
  svc.provider = (id: AiProviderId) => ({
    id,
    completeJson: async (req) => {
      calls.push({ id, model: req.model, timeoutMs: req.timeoutMs });
      const b = behaviour[id];
      if (!b) throw new AiProviderError('ai_key_missing', 'no key');
      return (await b(req)) as never;
    },
  });
  return { svc, calls };
}

const schema = z.strictObject({ title: z.string() });
const prompt = { instructions: 'Write a title.', input: '<theme>x</theme>', name: 'test' };
const ok = (title: string): Behaviour => async () => ({ output: { title }, usage: { inputTokens: 10, outputTokens: 5 } });
const fail = (code: AiProviderError['code']): Behaviour => async () => Promise.reject(new AiProviderError(code, 'x'));

describe('providerOrder', () => {
  it('keeps known ids once, in order', () => {
    expect(providerOrder(['groq', 'claude', 'gemini', 'groq'])).toEqual(['groq', 'gemini']);
  });
});

describe('AiService.generateJson', () => {
  it('answers with the first provider in the Settings order, with its configured model', async () => {
    const { svc, calls } = service({ gemini: ok('from gemini'), groq: ok('from groq') });
    const res = await svc.generateJson(schema, prompt);
    expect(res).toEqual({ output: { title: 'from gemini' }, provider: 'gemini', model: 'gemini-2.5-flash', usage: { inputTokens: 10, outputTokens: 5 } });
    expect(calls).toEqual([{ id: 'gemini', model: 'gemini-2.5-flash', timeoutMs: 90_000 }]);
  });

  it.each(['ai_rate_limited', 'ai_timeout', 'ai_key_invalid', 'ai_bad_output', 'ai_unavailable'] as const)('%s moves to the next provider', async (code) => {
    const { svc, calls } = service({ gemini: fail(code), groq: ok('from groq') });
    const res = await svc.generateJson(schema, prompt);
    expect(res.provider).toBe('groq');
    expect(calls.map((c) => c.id)).toEqual(['gemini', 'groq']);
  });

  it('skips providers without a key', async () => {
    const { svc, calls } = service({ openrouter: ok('from openrouter') });
    expect((await svc.generateJson(schema, prompt)).provider).toBe('openrouter');
    expect(calls.map((c) => c.id)).toEqual(['gemini', 'groq', 'cerebras', 'openrouter']);
  });

  it('follows a changed order', async () => {
    const { svc, calls } = service({ gemini: ok('g'), zai: ok('z') }, { aiProviderOrder: ['zai', 'gemini'] });
    expect((await svc.generateJson(schema, prompt)).provider).toBe('zai');
    expect(calls[0]).toMatchObject({ id: 'zai', model: 'glm-4.7-flash' });
  });

  it('no key anywhere is ai_key_missing', async () => {
    await expect(service({}).svc.generateJson(schema, prompt)).rejects.toMatchObject({ code: 'ai_key_missing', status: 503 });
  });

  it('every provider at its limit is ai_rate_limited; mixed failures are ai_unavailable', async () => {
    await expect(service({ gemini: fail('ai_rate_limited'), groq: fail('ai_rate_limited') }).svc.generateJson(schema, prompt)).rejects.toMatchObject({ code: 'ai_rate_limited' });
    await expect(service({ gemini: fail('ai_bad_output'), groq: fail('ai_timeout') }).svc.generateJson(schema, prompt)).rejects.toMatchObject({ code: 'ai_unavailable' });
    await expect(service({ gemini: fail('ai_bad_output') }).svc.generateJson(schema, prompt)).rejects.toMatchObject({ code: 'ai_bad_output' });
  });

  it('stops when the chain deadline is too close for another attempt', async () => {
    const { svc, calls } = service({ gemini: fail('ai_timeout'), groq: ok('late') });
    await expect(svc.generateJson(schema, prompt, { deadlineMs: 1000 })).rejects.toMatchObject({ code: 'ai_timeout' });
    expect(calls).toEqual([]);
  });
});
