import type { VideoStep } from '../generated/prisma/enums.js';

/** Attempts per job before it is dead (ADR 0008). */
export const MAX_ATTEMPTS = 5;
export const BACKOFF_BASE_MS = 30_000;

/** Wait before the next attempt: 30 s after the 1st failed attempt, then 60 s, 120 s, 240 s. */
export function backoffMs(attempt: number): number {
  return BACKOFF_BASE_MS * 2 ** Math.max(0, attempt - 1);
}

/** A failure that no retry can fix (invalid script, token refused): the video fails at once with `reason`. */
export class PermanentStepError extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'PermanentStepError';
  }
}

/** A failure worth retrying with backoff; `reason` is the video's failure reason once attempts run out. */
export class RetryableStepError extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
    this.name = 'RetryableStepError';
  }
}

/** Not a failure: run again at `runAfter` (e.g. the YouTube quota resets at midnight Pacific). Uses no attempt. */
export class DeferStepError extends Error {
  constructor(
    readonly runAfter: Date,
    message: string,
  ) {
    super(message);
    this.name = 'DeferStepError';
  }
}

export type JobOutcome =
  | { kind: 'retry'; runAfter: Date; error: string }
  | { kind: 'defer'; runAfter: Date; error: string }
  | { kind: 'dead'; reason: string; error: string };

/** What to do with a job whose attempt number `attempt` (1-based) threw `err`. */
export function decideOutcome(err: unknown, step: VideoStep, attempt: number, now: Date): JobOutcome {
  const error = errorText(err);
  if (err instanceof DeferStepError) return { kind: 'defer', runAfter: err.runAfter, error };
  if (err instanceof PermanentStepError) return { kind: 'dead', reason: err.reason, error };
  if (attempt >= MAX_ATTEMPTS) {
    return { kind: 'dead', reason: err instanceof RetryableStepError ? err.reason : `${step.toLowerCase()}_failed`, error };
  }
  return { kind: 'retry', runAfter: new Date(now.getTime() + backoffMs(attempt)), error };
}

/** A short, log-safe description (message only; never a request body or a token). */
export function errorText(err: unknown): string {
  return (err instanceof Error ? `${err.name}: ${err.message}` : 'unknown error').slice(0, 1000);
}
