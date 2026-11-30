/**
 * Fallback chains share a deadline: each attempt's timeout is capped by the time left, and with too little left the
 * remaining providers are skipped. Seven providers tried one after another could otherwise run for many minutes.
 * The chain length is the caller's choice (generateJson defaults to one timeout per provider).
 */
export const MIN_ATTEMPT_MS = 5_000;
/** The timeout for the next attempt, or null when less than MIN_ATTEMPT_MS is left before the deadline. */
export function attemptTimeout(deadline: number, perCallMs: number, now: number = Date.now()): number | null {
  const left = deadline - now;
  return left < MIN_ATTEMPT_MS ? null : Math.min(perCallMs, left);
}
