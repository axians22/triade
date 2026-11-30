import type { z } from 'zod';
import type { AiProviderId } from './provider-ids.js';

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
  /** The model that answered, when it is not the one asked for (a fallback model of the same provider). */
  model?: string;
}

export const emptyUsage = (): AiUsage => ({ inputTokens: 0, outputTokens: 0 });

/** Adds `b` into `a` (in place) and returns `a`. */
export function addUsage(a: AiUsage, b: AiUsage): AiUsage {
  a.inputTokens += b.inputTokens;
  a.outputTokens += b.outputTokens;
  return a;
}

/** Usage from an OpenAI-compatible chat completion. */
export function chatUsage(u: { prompt_tokens?: number; completion_tokens?: number } | null | undefined): AiUsage {
  return { inputTokens: u?.prompt_tokens ?? 0, outputTokens: u?.completion_tokens ?? 0 };
}

export interface JsonRequest<S extends z.ZodType> {
  /** System instructions. Never put user-supplied text here (plan section 4): it goes in `input`. */
  instructions: string;
  /** The data the model works on (theme, notes, north), delimited by the caller. */
  input: string;
  schema: S;
  /** Name of the task, for logs. */
  name: string;
  model: string;
  signal: AbortSignal;
  timeoutMs: number;
  /** Cap on the answer's tokens; providers use their own default when absent. */
  maxOutputTokens?: number;
}

export interface JsonResult<S extends z.ZodType> {
  output: z.output<S>;
  usage: AiUsage;
}

/** An AI backend that answers with JSON validated against a zod schema (ADR 0004: `LlmProvider`). */
export interface LlmProvider {
  readonly id: AiProviderId;
  completeJson<S extends z.ZodType>(req: JsonRequest<S>): Promise<JsonResult<S>>;
}

export type AiFailureCode = 'ai_key_missing' | 'ai_key_invalid' | 'ai_rate_limited' | 'ai_bad_output' | 'ai_unavailable' | 'ai_timeout';

/** A provider failure with a stable code (the same strings as the API error codes). */
export class AiProviderError extends Error {
  constructor(
    readonly code: AiFailureCode,
    message: string,
    readonly usage: AiUsage = emptyUsage(),
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}
