import { HttpStatus } from '@nestjs/common';
import { AppException, ErrorCode } from '../common/errors/error-codes.js';
import { AiProviderError } from './ai.types.js';

/** The provider error code of a failed call, or the error class for anything else (for logs and decisions). */
export function failureCode(err: unknown): string {
  return err instanceof AiProviderError ? err.code : err instanceof Error ? err.name : 'error';
}

const timeout = { code: ErrorCode.AI_TIMEOUT, message: 'The AI took too long to answer.', status: HttpStatus.GATEWAY_TIMEOUT };
/** Provider failure codes (and error names) that tell one cause, and the error each becomes when every attempt had it. */
const SAME_CAUSE: Record<string, { code: ErrorCode; message: string; status: number }> = {
  ai_timeout: timeout,
  TimeoutError: timeout,
  ai_rate_limited: { code: ErrorCode.AI_RATE_LIMITED, message: 'Every AI provider is at its request limit.', status: HttpStatus.SERVICE_UNAVAILABLE },
  ai_bad_output: { code: ErrorCode.AI_BAD_OUTPUT, message: 'The AI answered something unusable.', status: HttpStatus.BAD_GATEWAY },
};

/**
 * The error for "no provider answered". When every attempt failed because its key was rejected, retrying cannot
 * help, so the admin hears that the AI is misconfigured (ai_key_invalid, 503) instead of "try again".
 */
export function noAiAnswer(failures: readonly string[]): AppException {
  if (failures.length > 0 && failures.every((c) => c === 'ai_key_invalid')) {
    return new AppException(ErrorCode.AI_KEY_INVALID, 'The AI key was rejected. Check it in Settings.', HttpStatus.SERVICE_UNAVAILABLE);
  }
  // Every attempt failed the same way: say that cause.
  const causes = new Set(failures.map((c) => SAME_CAUSE[c] ?? null));
  const only = causes.size === 1 ? [...causes][0] : null;
  if (only) return new AppException(only.code, only.message, only.status);
  return new AppException(ErrorCode.AI_UNAVAILABLE, 'The AI did not answer. Try again.', HttpStatus.BAD_GATEWAY);
}

/** No provider in the order has a key: nothing was tried. */
export function noAiKey(): AppException {
  return new AppException(ErrorCode.AI_KEY_MISSING, 'No AI provider has a key. Add one in Settings.', HttpStatus.SERVICE_UNAVAILABLE);
}
