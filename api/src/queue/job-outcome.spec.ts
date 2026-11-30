import { describe, expect, it } from 'vitest';
import { backoffMs, decideOutcome, DeferStepError, MAX_ATTEMPTS, PermanentStepError, RetryableStepError } from './job-outcome.js';

const NOW = new Date('2026-12-01T10:00:00Z');

describe('backoffMs', () => {
  it('doubles from 30 seconds', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([30_000, 60_000, 120_000, 240_000]);
  });
});

describe('decideOutcome', () => {
  it('retries plain and retryable errors with backoff while attempts remain', () => {
    expect(decideOutcome(new Error('boom'), 'SCRIPT', 1, NOW)).toEqual({ kind: 'retry', runAfter: new Date(NOW.getTime() + 30_000), error: 'Error: boom' });
    expect(decideOutcome(new RetryableStepError('factory_unavailable', 'down'), 'RENDER', 3, NOW)).toMatchObject({ kind: 'retry', runAfter: new Date(NOW.getTime() + 120_000) });
  });

  it('gives up after the 5th attempt with the error reason or <step>_failed', () => {
    expect(decideOutcome(new RetryableStepError('factory_unavailable', 'down'), 'RENDER', MAX_ATTEMPTS, NOW)).toMatchObject({ kind: 'dead', reason: 'factory_unavailable' });
    expect(decideOutcome(new Error('x'), 'UPLOAD', MAX_ATTEMPTS, NOW)).toMatchObject({ kind: 'dead', reason: 'upload_failed' });
  });

  it('permanent errors are dead at once; deferrals keep their time', () => {
    expect(decideOutcome(new PermanentStepError('script_invalid', 'bad'), 'SCRIPT', 1, NOW)).toEqual({ kind: 'dead', reason: 'script_invalid', error: 'PermanentStepError: bad' });
    const at = new Date('2026-12-02T08:00:00Z');
    expect(decideOutcome(new DeferStepError(at, 'quota'), 'UPLOAD', MAX_ATTEMPTS, NOW)).toMatchObject({ kind: 'defer', runAfter: at });
    expect(decideOutcome('weird', 'SCRIPT', 1, NOW)).toMatchObject({ kind: 'retry', error: 'unknown error' });
  });
});
