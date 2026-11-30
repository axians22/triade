/** The YouTube Data API quota resets at midnight Pacific time. */
export const QUOTA_TIME_ZONE = 'America/Los_Angeles';

const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: QUOTA_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function wallClock(at: Date): { y: number; m: number; d: number; h: number; min: number; s: number } {
  const parts = Object.fromEntries(fmt.formatToParts(at).map((p) => [p.type, p.value]));
  return { y: +parts.year!, m: +parts.month!, d: +parts.day!, h: +parts.hour!, min: +parts.minute!, s: +parts.second! };
}

/** The instant of 00:00 Pacific on the calendar day y-m-d (handles PST/PDT). */
function pacificMidnight(y: number, m: number, d: number): Date {
  // Start from 08:00 UTC (midnight PST) and correct by what the Pacific clock shows there.
  let guess = Date.UTC(y, m - 1, d, 8);
  for (let i = 0; i < 2; i++) {
    const w = wallClock(new Date(guess));
    const shown = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s);
    guess -= shown - Date.UTC(y, m - 1, d);
  }
  return new Date(guess);
}

/** 00:00 Pacific of the day `now` is in: the start of today's quota. */
export function pacificDayStart(now: Date): Date {
  const w = wallClock(now);
  return pacificMidnight(w.y, w.m, w.d);
}

/** The next 00:00 Pacific after `now`: when the quota resets. */
export function nextPacificMidnight(now: Date): Date {
  const w = wallClock(now);
  const tomorrow = new Date(Date.UTC(w.y, w.m - 1, w.d + 1));
  return pacificMidnight(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate());
}
