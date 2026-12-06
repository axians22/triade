import { describe, expect, it } from 'vitest';
import { defaultLength } from './channel-text.js';

describe('default length of a channel', () => {
  it('is one minute for Shorts and the long range of Settings otherwise', () => {
    const range = { longMinMinutes: 8, longMaxMinutes: 25 };
    expect(defaultLength({ videoFormat: 'short', ...range })).toEqual({ durationMinMinutes: 1, durationMaxMinutes: 1 });
    expect(defaultLength({ videoFormat: 'long', ...range })).toEqual({ durationMinMinutes: 8, durationMaxMinutes: 25 });
  });
});
