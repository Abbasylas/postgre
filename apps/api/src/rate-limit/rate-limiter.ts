import { Injectable } from "@nestjs/common";
import { getConfig } from "../config";

export type LimitClass = "read" | "write" | "heavy" | "auth";

export interface LimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the window resets. */
  retryAfterSec: number;
}

const WINDOW_MS = 60_000;
const MAX_KEYS = 50_000;

/**
 * Fixed-window counters held in process memory, keyed by client + class. Good for one API instance;
 * with several instances each enforces its own budget, so put a shared limiter (reverse proxy or Redis)
 * in front for a global cap. State is never persisted and holds no request content.
 */
@Injectable()
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private sweeper?: NodeJS.Timeout;

  limitFor(cls: LimitClass): number {
    const c = getConfig();
    return { read: c.RATE_LIMIT_READ_PER_MIN, write: c.RATE_LIMIT_WRITE_PER_MIN, heavy: c.RATE_LIMIT_HEAVY_PER_MIN, auth: c.RATE_LIMIT_AUTH_PER_MIN }[cls];
  }

  hit(client: string, cls: LimitClass, opts: { factor?: number; now?: number } = {}): LimitResult {
    const now = opts.now ?? Date.now();
    const limit = this.limitFor(cls) * (opts.factor ?? 1);
    if (!getConfig().RATE_LIMIT_ENABLED) return { allowed: true, limit, remaining: limit, retryAfterSec: 0 };
    this.ensureSweeper();
    const key = `${cls}:${client}`;
    let e = this.hits.get(key);
    if (!e || e.resetAt <= now) {
      // Bound memory under a flood of distinct clients: evict the oldest entry rather than grow without limit.
      if (this.hits.size >= MAX_KEYS) this.hits.delete(this.hits.keys().next().value as string);
      e = { count: 0, resetAt: now + WINDOW_MS };
      this.hits.set(key, e);
    }
    e.count += 1;
    const retryAfterSec = Math.max(1, Math.ceil((e.resetAt - now) / 1000));
    return { allowed: e.count <= limit, limit, remaining: Math.max(0, limit - e.count), retryAfterSec };
  }

  private ensureSweeper(): void {
    if (this.sweeper) return;
    this.sweeper = setInterval(() => {
      const now = Date.now();
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    }, WINDOW_MS);
    this.sweeper.unref(); // never keep the process alive
  }

  /** Test hook. */
  reset(): void {
    this.hits.clear();
  }
}
