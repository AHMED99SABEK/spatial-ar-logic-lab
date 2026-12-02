/**
 * Per-isolate rate limiting for the tutor route — Member 4.
 *
 * HONEST LIMITATION (recorded in the batch report and Q004):
 * this is a fixed-window counter in ONE Worker isolate's memory. Cloudflare
 * Workers run many isolates per zone with no shared in-memory state, so this
 * is NOT a reliable distributed rate limiter — it caps the blast radius from
 * any single isolate (cheap abuse friction, no config needed) but does not
 * bound total request rate. A real bound needs a durable counter (Durable
 * Objects or a KV/DO binding) which requires an integration-lead config
 * change (wrangler binding) — proposed in the mailbox, not implemented here
 * because adding bindings is outside Member 4's file ownership.
 */

const WINDOW_MS = 60_000;

export interface RateLimitConfig {
  /** Requests allowed per window. */
  limit: number;
  /** Fixed-window duration in ms. */
  windowMs?: number;
}

export interface RateLimitState {
  windowStart: number;
  count: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
}

export const TUTOR_RATE_LIMIT: RateLimitConfig = { limit: 20 };

/**
 * Records one request attempt and decides whether it is allowed.
 * Mutates and returns the same state object (single-isolate usage).
 */
export function consumeRateLimit(
  state: RateLimitState,
  config: RateLimitConfig = TUTOR_RATE_LIMIT,
  now: number = Date.now()
): RateLimitDecision {
  const windowMs = config.windowMs ?? WINDOW_MS;
  if (now - state.windowStart >= windowMs) {
    state.windowStart = now;
    state.count = 0;
  }
  if (state.count >= config.limit) {
    return { allowed: false, remaining: 0 };
  }
  state.count += 1;
  return { allowed: true, remaining: config.limit - state.count };
}

export function createRateLimitState(now: number = Date.now()): RateLimitState {
  return { windowStart: now, count: 0 };
}
