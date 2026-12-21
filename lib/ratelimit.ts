import type { SupabaseClient } from "@supabase/supabase-js";

export class RateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super("Too many requests. Please wait a moment.");
    this.name = "RateLimitError";
  }
}

export type RateLimiter = { hit(key: string, limit: number, windowSeconds: number): Promise<void> };

/** Postgres-backed fixed window (hit_rate_limit rpc). */
export class SupabaseRateLimiter implements RateLimiter {
  constructor(
    private readonly admin: SupabaseClient,
    /** Owner routes fail open if the limiter itself is broken; demo routes fail closed. */
    private readonly failOpen: boolean,
    private readonly onError?: (msg: string) => void,
  ) {}

  async hit(key: string, limit: number, windowSeconds: number) {
    const { data, error } = await this.admin.rpc("hit_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      this.onError?.(error.message);
      if (this.failOpen) return;
      throw new RateLimitError(windowSeconds);
    }
    if (data === false) throw new RateLimitError(windowSeconds);
  }
}

export class MemoryRateLimiter implements RateLimiter {
  private hits = new Map<string, number>();
  async hit(key: string, limit: number, windowSeconds: number) {
    const w = Math.floor(Date.now() / 1000 / windowSeconds);
    const k = `${key}:${w}`;
    const n = (this.hits.get(k) ?? 0) + 1;
    this.hits.set(k, n);
    if (n > limit) throw new RateLimitError(windowSeconds);
  }
}

/** Per-owner limits by route (generous: they stop runaway loops, not the owner). */
export const OWNER_LIMITS = {
  ingest: { limit: 20, windowSeconds: 3600 },
  generate: { limit: 30, windowSeconds: 3600 },
  turn: { limit: 60, windowSeconds: 300 },
  finish: { limit: 20, windowSeconds: 3600 },
} as const;
