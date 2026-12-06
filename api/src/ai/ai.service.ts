import { Injectable, Logger } from '@nestjs/common';
import type { z } from 'zod';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { failureCode, noAiAnswer, noAiKey } from './ai-errors.js';
import type { AiUsage, LlmProvider } from './ai.types.js';
import { attemptTimeout } from './deadline.js';
import { ModelFallback } from './model-fallback.js';
import { COMPAT_PROVIDERS, OpenAiCompatProvider } from './openai-compat.provider.js';
import { AI_PROVIDERS, type AiProviderId, modelOf } from './provider-ids.js';

export interface JsonPrompt {
  /** System instructions: fixed text written by us, never user input. */
  instructions: string;
  /** User-supplied data (topic, channel text), already delimited (e.g. inside <topic> tags). */
  input: string;
  /** Task name, for logs. */
  name: string;
  maxOutputTokens?: number;
}

export interface GenerateOptions {
  /** The whole chain's time; defaults to one aiTimeoutSeconds per provider in the order. */
  deadlineMs?: number;
}

export interface GeneratedJson<T> {
  output: T;
  provider: AiProviderId;
  model: string;
  usage: AiUsage;
}

/** The providers to try, in the admin's order: only known ids, each once. */
export function providerOrder(order: readonly string[]): AiProviderId[] {
  const known = order.filter((p): p is AiProviderId => (AI_PROVIDERS as readonly string[]).includes(p));
  return [...new Set(known)];
}

/**
 * The free AIs behind one call (ADR 0004: `LlmProvider`). `generateJson` walks the Settings order: providers without
 * a key are skipped, and a failure (429, timeout, rejected key, invalid JSON) moves to the next provider.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly byId: Record<AiProviderId, LlmProvider>;
  private readonly withFallback: Record<AiProviderId, LlmProvider>;

  constructor(
    keys: ApiKeysService,
    fallback: ModelFallback,
    private readonly settings: SettingsService,
  ) {
    this.byId = Object.fromEntries(AI_PROVIDERS.map((id): [AiProviderId, LlmProvider] => [id, new OpenAiCompatProvider(keys, COMPAT_PROVIDERS[id])])) as Record<AiProviderId, LlmProvider>;
    this.withFallback = Object.fromEntries(
      AI_PROVIDERS.map((id) => {
        const p = this.byId[id];
        const wrapped: LlmProvider = { id, completeJson: (req) => fallback.run(id, req.model, req.signal, (model) => p.completeJson({ ...req, model })) };
        return [id, wrapped];
      }),
    ) as Record<AiProviderId, LlmProvider>;
  }

  /**
   * The provider. Its answers try the provider's other models when the given one fails (ModelFallback);
   * `modelFallback: false` gives the one model asked for and nothing else (the admin's key test).
   */
  provider(id: AiProviderId, opts: { modelFallback?: boolean } = {}): LlmProvider {
    return opts.modelFallback === false ? this.byId[id] : this.withFallback[id];
  }

  /** A JSON answer validated by `schema`, from the first provider in the Settings order that gives a valid one. */
  async generateJson<S extends z.ZodType>(schema: S, prompt: JsonPrompt, opts: GenerateOptions = {}): Promise<GeneratedJson<z.output<S>>> {
    const s = await this.settings.get();
    const order = providerOrder(s.aiProviderOrder);
    const perCallMs = s.aiTimeoutSeconds * 1000;
    const deadline = Date.now() + (opts.deadlineMs ?? perCallMs * Math.max(order.length, 1));
    const failures: string[] = [];
    for (const id of order) {
      const timeoutMs = attemptTimeout(deadline, perCallMs);
      if (timeoutMs === null) {
        failures.push('ai_timeout');
        break;
      }
      const model = modelOf(s, id);
      try {
        const res = await this.provider(id).completeJson({ ...prompt, schema, model, signal: AbortSignal.timeout(timeoutMs), timeoutMs });
        return { output: res.output, provider: id, model: res.usage.model ?? model, usage: res.usage };
      } catch (err) {
        const code = failureCode(err);
        // No key: this provider is simply not set up; it is not a failure of the call.
        if (code === 'ai_key_missing') continue;
        this.logger.warn(`${prompt.name} via ${id} failed (${code}); trying the next provider`);
        failures.push(code);
      }
    }
    if (failures.length === 0) throw noAiKey();
    throw noAiAnswer(failures);
  }
}
