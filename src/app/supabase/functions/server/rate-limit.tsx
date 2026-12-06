// In-memory failed-attempt limiter with exponential lockout.
// Edge isolates are ephemeral and not shared, so this is best-effort protection;
// GoTrue's own rate limits and the password hash cost are the second line.

export interface LimiterOptions {
  /** Failures tolerated before the first lockout. */
  freeAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /** Entries idle for this long are forgotten. */
  ttlMs: number;
  maxEntries: number;
  now?: () => number;
}

interface Entry {
  failures: number;
  lockedUntil: number;
  touched: number;
}

export interface LimitDecision {
  allowed: boolean;
  retryAfterSec: number;
}

export class AttemptLimiter {
  private readonly entries = new Map<string, Entry>();
  private readonly now: () => number;

  constructor(private readonly opts: LimiterOptions) {
    this.now = opts.now ?? Date.now;
  }

  check(key: string): LimitDecision {
    const entry = this.entries.get(key);
    const now = this.now();
    if (!entry || entry.lockedUntil <= now) return { allowed: true, retryAfterSec: 0 };
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }

  recordFailure(key: string): void {
    const now = this.now();
    this.evict(now);
    const entry = this.entries.get(key) ?? { failures: 0, lockedUntil: 0, touched: now };
    entry.failures += 1;
    entry.touched = now;
    const over = entry.failures - this.opts.freeAttempts;
    if (over > 0) {
      const delay = Math.min(this.opts.baseDelayMs * 2 ** (over - 1), this.opts.maxDelayMs);
      entry.lockedUntil = now + delay;
    }
    this.entries.set(key, entry);
  }

  recordSuccess(key: string): void {
    this.entries.delete(key);
  }

  get size(): number {
    return this.entries.size;
  }

  private evict(now: number): void {
    if (this.entries.size < this.opts.maxEntries) return;
    for (const [key, entry] of this.entries) {
      if (now - entry.touched > this.opts.ttlMs && entry.lockedUntil <= now) this.entries.delete(key);
    }
    // Still full: drop the oldest entries (Map preserves insertion order).
    while (this.entries.size >= this.opts.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}
