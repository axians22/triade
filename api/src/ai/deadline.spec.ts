import { describe, expect, it } from 'vitest';
import { attemptTimeout, MIN_ATTEMPT_MS } from './deadline.js';

describe('attemptTimeout', () => {
  it('caps the per-call timeout by the time left and gives up below the minimum', () => {
    expect(attemptTimeout(100_000, 30_000, 0)).toBe(30_000);
    expect(attemptTimeout(100_000, 30_000, 80_000)).toBe(20_000);
    expect(attemptTimeout(100_000, 30_000, 100_000 - MIN_ATTEMPT_MS)).toBe(MIN_ATTEMPT_MS);
    expect(attemptTimeout(100_000, 30_000, 100_000 - MIN_ATTEMPT_MS + 1)).toBeNull();
  });
});
