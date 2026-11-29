/**
 * In-memory sliding-window limiter: at most `limit` attempts per `windowMs` for each key. One API process
 * (ADR 0012), so memory is enough; a restart resets the counts.
 */
export class AttemptLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Records an attempt for every key; false (and nothing recorded) when any key is already at the limit. */
  hit(keys: readonly string[]): boolean {
    const now = this.now();
    const recent = keys.map((key) => {
      const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
      this.hits.set(key, list);
      return list;
    });
    if (recent.some((list) => list.length >= this.limit)) return false;
    for (const list of recent) list.push(now);
    this.sweep(now);
    return true;
  }

  /** Drops keys with no recent attempt so the map does not grow forever. */
  private sweep(now: number): void {
    if (this.hits.size < 1000) return;
    for (const [key, list] of this.hits) {
      if (list.every((t) => now - t >= this.windowMs)) this.hits.delete(key);
    }
  }
}
