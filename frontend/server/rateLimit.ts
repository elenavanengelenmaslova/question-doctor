/**
 * Fixed-window counters kept in memory. Best effort only: each server instance counts on its own
 * and the counts reset when an instance is recycled. API Gateway throttling and the backend's
 * kill switches remain the hard limits; this keeps one browser from burning the demo budget.
 */
export class WindowCounter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records one hit for the key; returns false when the key is over its limit for this window. */
  tryHit(key: string): boolean {
    const t = this.now();
    const current = this.windows.get(key);
    if (!current || t - current.start >= this.windowMs) {
      this.windows.set(key, { start: t, count: 1 });
      this.prune(t);
      return true;
    }
    if (current.count >= this.limit) return false;
    current.count += 1;
    return true;
  }

  private prune(t: number): void {
    if (this.windows.size < 5000) return;
    for (const [key, w] of this.windows) if (t - w.start >= this.windowMs) this.windows.delete(key);
  }
}
