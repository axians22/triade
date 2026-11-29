import { describe, expect, it } from 'vitest';
import { AttemptLimiter } from './attempt-limiter.js';

describe('AttemptLimiter', () => {
  it('allows up to the limit per window and key, then refuses until the window slides', () => {
    let now = 0;
    const limiter = new AttemptLimiter(5, 60_000, () => now);
    for (let i = 0; i < 5; i++) expect(limiter.hit(['a'])).toBe(true);
    expect(limiter.hit(['a'])).toBe(false);
    expect(limiter.hit(['b'])).toBe(true);
    now = 60_001;
    expect(limiter.hit(['a'])).toBe(true);
  });

  it('refuses when any of the keys is over the limit (session or IP)', () => {
    const limiter = new AttemptLimiter(2, 60_000, () => 0);
    expect(limiter.hit(['session:1', 'ip:x'])).toBe(true);
    expect(limiter.hit(['session:2', 'ip:x'])).toBe(true);
    expect(limiter.hit(['session:3', 'ip:x'])).toBe(false);
    expect(limiter.hit(['session:3', 'ip:y'])).toBe(true);
  });

  it('a refused attempt does not extend the wait', () => {
    let now = 0;
    const limiter = new AttemptLimiter(1, 1000, () => now);
    expect(limiter.hit(['k'])).toBe(true);
    now = 500;
    expect(limiter.hit(['k'])).toBe(false);
    now = 1001;
    expect(limiter.hit(['k'])).toBe(true);
  });
});
