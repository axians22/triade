import { Logger } from '@nestjs/common';
import OpenAI, { APIConnectionTimeoutError, APIUserAbortError, AuthenticationError, PermissionDeniedError, RateLimitError } from 'openai';
import type { z } from 'zod';
import { ApiKeysService } from '../keys/api-keys.service.js';
import { parseCloudflareKey } from '../keys/key-slots.js';
import { AiProviderError, chatUsage, type JsonRequest, type JsonResult, type LlmProvider } from './ai.types.js';
import { jsonSchemaOf } from './json-schema.js';
import type { AiProviderId } from './provider-ids.js';

/** Extra room in max_tokens for models that reason before the JSON (gpt-oss, Gemini 2.5, Qwen3...). */
export const REASONING_ROOM = 3;

export interface CompatConfig {
  id: AiProviderId;
  /** Name for logs and error messages. */
  name: string;
  baseURL: string;
  /** `json_object` where the API documents it; otherwise the schema in the instructions is all there is. */
  jsonMode: boolean;
  /** Extra request fields (e.g. a lower reasoning effort). */
  extra?: Record<string, unknown>;
  /** Request fields every call to this model needs. They replace the same keys of `extra`. */
  modelExtra?: (model: string) => Record<string, unknown> | undefined;
  /**
   * The saved key is "<account id>:<API token>" and the account id fills `{account_id}` in `baseURL` (Cloudflare:
   * its endpoint is per account, and one key field is all the admin page has).
   */
  accountInKey?: boolean;
}

/** Gemini 2.5 Flash can turn thinking off with "none" (aistudio.google.com/docs/openai, checked by scalex 2026-11-03). */
const geminiFlashNone = (model: string) => (/^(models\/)?gemini-2\.5-flash/.test(model) ? { reasoning_effort: 'none' } : undefined);
/** gpt-oss on Groq and Cerebras: the lowest documented effort is "low". */
const gptOssLow = (model: string) => (model.includes('gpt-oss') ? { reasoning_effort: 'low' } : undefined);
/** Qwen 3.8 on Cloudflare reasons at "xhigh" unless told otherwise: "low" keeps the daily free allowance. */
const cloudflareQwenLow = (model: string) => (model.includes('qwen3.8') ? { reasoning_effort: 'low' } : undefined);

/** Each free service's OpenAI-compatible endpoint (checked by scalex on 2026-11-02 and 2026-11-17). */
export const COMPAT_PROVIDERS: Record<AiProviderId, CompatConfig> = {
  gemini: { id: 'gemini', name: 'Gemini', baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/', jsonMode: true, extra: { reasoning_effort: 'low' }, modelExtra: geminiFlashNone },
  groq: { id: 'groq', name: 'Groq', baseURL: 'https://api.groq.com/openai/v1', jsonMode: true, modelExtra: gptOssLow },
  cerebras: { id: 'cerebras', name: 'Cerebras', baseURL: 'https://api.cerebras.ai/v1', jsonMode: true, modelExtra: gptOssLow },
  openrouter: { id: 'openrouter', name: 'OpenRouter', baseURL: 'https://openrouter.ai/api/v1', jsonMode: true },
  // GLM-4.7 thinks by default (1,000+ hidden tokens for a short JSON): off (docs.z.ai/guides/capabilities/thinking-mode).
  zai: { id: 'zai', name: 'Z.ai', baseURL: 'https://api.z.ai/api/paas/v4', jsonMode: true, extra: { thinking: { type: 'disabled' } } },
  // JSON mode is not documented for the hosted NIM catalogue nor for Qwen 3.8 on Workers AI.
  nvidia: { id: 'nvidia', name: 'NVIDIA NIM', baseURL: 'https://integrate.api.nvidia.com/v1', jsonMode: false },
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    baseURL: 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1',
    jsonMode: false,
    accountInKey: true,
    modelExtra: cloudflareQwenLow,
  },
};

/** The first JSON object in a model's text (some models wrap it in a code fence or a sentence). */
export function extractJson(text: string): unknown {
  const unfenced = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '');
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start < 0 || end <= start) throw new SyntaxError('no JSON object');
    return JSON.parse(unfenced.slice(start, end + 1));
  }
}

/**
 * A free provider through its OpenAI-compatible chat API. The schema goes in the instructions and the answer is
 * validated with zod; errors map to stable codes (429, timeout, rejected key, invalid JSON).
 */
export class OpenAiCompatProvider implements LlmProvider {
  readonly id: AiProviderId;
  private readonly logger = new Logger(OpenAiCompatProvider.name);
  /** Overridable in tests. */
  baseURL: string;

  constructor(
    private readonly keys: Pick<ApiKeysService, 'resolve'>,
    private readonly config: CompatConfig,
  ) {
    this.id = config.id;
    this.baseURL = config.baseURL;
  }

  async completeJson<S extends z.ZodType>(req: JsonRequest<S>): Promise<JsonResult<S>> {
    const { name } = this.config;
    const saved = await this.keys.resolve(this.id);
    if (!saved) throw new AiProviderError('ai_key_missing', `No API key configured for ${name}`);
    let key = saved;
    let baseURL = this.baseURL;
    if (this.config.accountInKey) {
      const parts = parseCloudflareKey(saved);
      if (!parts) throw new AiProviderError('ai_key_invalid', `The ${name} key must be "<account id>:<API token>"`);
      key = parts.token;
      baseURL = baseURL.replace('{account_id}', parts.accountId);
    }
    const client = new OpenAI({ apiKey: key, baseURL, timeout: req.timeoutMs, maxRetries: 1 });
    let res: OpenAI.Chat.Completions.ChatCompletion;
    try {
      res = await client.chat.completions.create(
        {
          model: req.model,
          messages: [
            { role: 'system', content: `${req.instructions}\n\nAnswer ONLY with a JSON object matching this JSON Schema:\n${JSON.stringify(jsonSchemaOf(req.schema))}` },
            { role: 'user', content: req.input },
          ],
          ...(this.config.jsonMode ? { response_format: { type: 'json_object' } } : {}),
          // Many of these models reason before answering and the reasoning counts toward max_tokens.
          ...(req.maxOutputTokens ? { max_tokens: req.maxOutputTokens * REASONING_ROOM } : {}),
          temperature: 0,
          ...this.config.extra,
          ...this.config.modelExtra?.(req.model),
        } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
        { signal: req.signal },
      );
    } catch (err) {
      if (err instanceof AuthenticationError || err instanceof PermissionDeniedError) throw new AiProviderError('ai_key_invalid', `The ${name} API key was rejected`);
      if (err instanceof RateLimitError) throw new AiProviderError('ai_rate_limited', `${name} rate limit reached`);
      if (err instanceof APIConnectionTimeoutError || err instanceof APIUserAbortError) throw new AiProviderError('ai_timeout', `${name} took too long`);
      this.logger.warn(`${name} call failed (${err instanceof Error ? err.name : 'error'})`);
      throw new AiProviderError('ai_unavailable', `${name} is unavailable`);
    }
    const usage = chatUsage(res.usage);
    try {
      const parsed = req.schema.safeParse(extractJson(res.choices[0]?.message?.content ?? ''));
      if (parsed.success) return { output: parsed.data, usage };
    } catch {
      // fall through
    }
    throw new AiProviderError('ai_bad_output', `${name} returned an invalid answer`, usage);
  }
}
