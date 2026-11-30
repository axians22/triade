import { Injectable, Logger } from '@nestjs/common';
import { addUsage, AiProviderError, type AiUsage, emptyUsage } from './ai.types.js';
import { type CatalogModel, ModelCatalogService } from './model-catalog.service.js';
import type { AiProviderId } from './provider-ids.js';

/** How many other models of the same provider one call may try after the configured one fails. */
export const MAX_FALLBACK_MODELS = 2;

/**
 * Failures another model of the same provider may not share: its limit, an outage or a missing model, an unusable
 * answer. A rejected key and a timeout (the attempt's time is over) do not change model.
 */
const MODEL_FAILURES: ReadonlySet<string> = new Set(['ai_rate_limited', 'ai_unavailable', 'ai_bad_output']);

function sharedPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * The other models of a provider to try when `configured` fails, best first. OpenRouter also sells paid models:
 * there, only the ones its catalog marks free enter, in the catalog's ranking. The other providers are free tiers
 * as a whole: the id closest to the configured one first.
 */
export function fallbackModels(provider: AiProviderId, configured: string, catalog: readonly CatalogModel[]): string[] {
  const others = catalog.filter((m) => m.id !== configured);
  const ordered = provider === 'openrouter'
    ? others.filter((m) => m.free === true)
    : others.toSorted((a, b) => sharedPrefix(b.id, configured) - sharedPrefix(a.id, configured) || a.id.localeCompare(b.id));
  return ordered.slice(0, MAX_FALLBACK_MODELS).map((m) => m.id);
}

/** Resolves with `p`, or with null as soon as `signal` aborts (the wait is over, whatever `p` does later). */
function orAbort<T>(p: Promise<T>, signal: AbortSignal): Promise<T | null> {
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const onAbort = () => resolve(null);
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/**
 * Runs one AI call on the configured model and, when that model fails for a reason of its own, on the other models of
 * the same provider (see fallbackModels), inside the call's own time. When every model fails, the last error goes up
 * and the provider chain moves to the next provider.
 */
@Injectable()
export class ModelFallback {
  private readonly logger = new Logger(ModelFallback.name);

  constructor(private readonly catalog: Pick<ModelCatalogService, 'catalog'>) {}

  async run<T extends { usage: AiUsage }>(provider: AiProviderId, configured: string, signal: AbortSignal, call: (model: string) => Promise<T>): Promise<T> {
    let first: AiProviderError;
    try {
      return await call(configured);
    } catch (err) {
      if (!(err instanceof AiProviderError) || !MODEL_FAILURES.has(err.code) || signal.aborted) throw err;
      first = err;
    }
    const others = await orAbort(this.others(provider, configured), signal);
    if (!others || others.length === 0) throw first;

    const spent = addUsage(emptyUsage(), first.usage);
    let last = first;
    let from = configured;
    for (const model of others) {
      if (signal.aborted) break;
      this.logger.warn(`${provider}/${from} failed (${last.code}): trying ${model}`);
      try {
        const res = await call(model);
        return { ...res, usage: { ...addUsage(spent, res.usage), model } };
      } catch (err) {
        if (!(err instanceof AiProviderError)) throw err;
        addUsage(spent, err.usage);
        last = err;
        from = model;
        if (!MODEL_FAILURES.has(err.code)) break;
      }
    }
    throw new AiProviderError(last.code, last.message, spent);
  }

  /** Never fails: no list means no fallback. */
  private async others(provider: AiProviderId, configured: string): Promise<string[]> {
    try {
      return fallbackModels(provider, configured, (await this.catalog.catalog(provider)).models);
    } catch (err) {
      this.logger.warn(`Fallback models of ${provider} could not be listed (${err instanceof Error ? err.name : 'error'})`);
      return [];
    }
  }
}
