import { describe, expect, it } from 'vitest';
import { nextPacificMidnight, pacificDayStart } from './pacific-time.js';

describe('Pacific midnight', () => {
  it.each([
    ['winter (PST, UTC-8)', '2026-12-01T10:00:00Z', '2026-12-01T08:00:00.000Z', '2026-12-02T08:00:00.000Z'],
    ['summer (PDT, UTC-7)', '2026-07-15T23:30:00Z', '2026-07-15T07:00:00.000Z', '2026-07-16T07:00:00.000Z'],
    ['late evening Pacific is still the previous UTC day', '2026-12-02T07:59:59Z', '2026-12-01T08:00:00.000Z', '2026-12-02T08:00:00.000Z'],
    ['exactly at midnight', '2026-12-02T08:00:00Z', '2026-12-02T08:00:00.000Z', '2026-12-03T08:00:00.000Z'],
    ['the day DST starts', '2026-03-08T12:00:00Z', '2026-03-08T08:00:00.000Z', '2026-03-09T07:00:00.000Z'],
    ['the day DST ends', '2026-11-01T12:00:00Z', '2026-11-01T07:00:00.000Z', '2026-11-02T08:00:00.000Z'],
  ])('%s', (_label, now, start, next) => {
    expect(pacificDayStart(new Date(now)).toISOString()).toBe(start);
    expect(nextPacificMidnight(new Date(now)).toISOString()).toBe(next);
  });
});
