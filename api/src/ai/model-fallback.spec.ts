import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiProviderError, type AiUsage } from './ai.types.js';
import type { CatalogModel, ModelCatalogService } from './model-catalog.service.js';
import { fallbackModels, ModelFallback } from './model-fallback.js';

const usage = (inputTokens = 0): AiUsage => ({ inputTokens, outputTokens: 0 });
beforeEach(() => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

describe('fallbackModels', () => {
  it('OpenRouter: only the other free models, in the catalog order', () => {
    const catalog: CatalogModel[] = [{ id: 'a:free', free: true }, { id: 'paid/big', free: false }, { id: 'b:free', free: true }, { id: 'c:free', free: true }, { id: 'd:free', free: true }];
    expect(fallbackModels('openrouter', 'a:free', catalog)).toEqual(['b:free', 'c:free']);
    expect(fallbackModels('openrouter', 'gone:free', catalog)).toEqual(['a:free', 'b:free']);
  });

  it('other providers (free tiers): the closest id first', () => {
    const catalog: CatalogModel[] = [{ id: 'gemini-2.0-flash' }, { id: 'gemini-2.5-pro' }, { id: 'gemini-2.5-flash' }, { id: 'gemini-2.5-flash-lite' }];
    expect(fallbackModels('gemini', 'gemini-2.5-flash', catalog)).toEqual(['gemini-2.5-flash-lite', 'gemini-2.5-pro']);
  });
});

type CatalogFn = ModelCatalogService['catalog'];
function setup(models: CatalogModel[]) {
  const catalog = { catalog: vi.fn<CatalogFn>(async () => ({ provider: 'openrouter', default: 'x', models })) };
  return { catalog, fb: new ModelFallback(catalog) };
}
const live = () => new AbortController().signal;
type Call = (model: string) => Promise<{ output: string; usage: AiUsage }>;

describe('ModelFallback', () => {
  const free: CatalogModel[] = [{ id: 'a:free', free: true }, { id: 'b:free', free: true }, { id: 'c:free', free: true }, { id: 'd:free', free: true }];

  it('answers with the configured model without reading the catalog', async () => {
    const { fb, catalog } = setup(free);
    const res = await fb.run('openrouter', 'a:free', live(), async (model) => ({ output: model, usage: usage(10) }));
    expect(res).toEqual({ output: 'a:free', usage: usage(10) });
    expect(catalog.catalog).not.toHaveBeenCalled();
  });

  it('a rate-limited model goes to the next one, and the usage names the model that answered', async () => {
    const { fb } = setup(free);
    const tried: string[] = [];
    const res = await fb.run('openrouter', 'a:free', live(), async (model) => {
      tried.push(model);
      if (model !== 'c:free') throw new AiProviderError('ai_rate_limited', 'limit', usage(1));
      return { output: model, usage: usage(10) };
    });
    expect(tried).toEqual(['a:free', 'b:free', 'c:free']);
    expect(res.usage).toEqual({ inputTokens: 12, outputTokens: 0, model: 'c:free' });
  });

  it('when every model fails, the last error goes up with the summed usage, after at most two other models', async () => {
    const { fb } = setup(free);
    const tried: string[] = [];
    const err = await fb.run('openrouter', 'a:free', live(), async (model) => {
      tried.push(model);
      throw new AiProviderError(model === 'c:free' ? 'ai_unavailable' : 'ai_bad_output', 'x', usage(5));
    }).catch((e: unknown) => e);
    expect(tried).toEqual(['a:free', 'b:free', 'c:free']);
    expect(err).toBeInstanceOf(AiProviderError);
    expect((err as AiProviderError).code).toBe('ai_unavailable');
    expect((err as AiProviderError).usage.inputTokens).toBe(15);
  });

  it.each(['ai_key_invalid', 'ai_key_missing', 'ai_timeout'] as const)('%s does not change model', async (code) => {
    const { fb, catalog } = setup(free);
    const call = vi.fn<Call>(async () => {
      throw new AiProviderError(code, 'x');
    });
    await expect(fb.run('openrouter', 'a:free', live(), call)).rejects.toMatchObject({ code });
    expect(call).toHaveBeenCalledTimes(1);
    expect(catalog.catalog).not.toHaveBeenCalled();
  });

  it('out of time, or without a list, the first error goes up', async () => {
    const { fb } = setup(free);
    const call = vi.fn<Call>(async () => {
      throw new AiProviderError('ai_rate_limited', 'x');
    });
    await expect(fb.run('openrouter', 'a:free', AbortSignal.abort(), call)).rejects.toMatchObject({ code: 'ai_rate_limited' });
    expect(call).toHaveBeenCalledTimes(1);
    await expect(setup([]).fb.run('openrouter', 'a:free', live(), call)).rejects.toMatchObject({ code: 'ai_rate_limited' });
    const broken = new ModelFallback({ catalog: async () => Promise.reject(new Error('down')) });
    await expect(broken.run('openrouter', 'a:free', live(), call)).rejects.toMatchObject({ code: 'ai_rate_limited' });
  });

  it('an error that is not from the provider goes up as it is', async () => {
    const { fb } = setup(free);
    await expect(fb.run('openrouter', 'a:free', live(), async () => Promise.reject(new TypeError('bug')))).rejects.toBeInstanceOf(TypeError);
  });
});
