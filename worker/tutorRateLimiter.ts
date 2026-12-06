/**
 * TutorRateLimiter — Member 4. SQLite-backed Cloudflare Durable Object for
 * persistent, globally coordinated provider-backed tutor rate limiting
 * (SDD §9.4/§19.8, D013 upgrade, D024).
 *
 * Design:
 *  - ONE authoritative instance (the Worker always uses idFromName("global")),
 *    so all isolates share the same counters — a strict cross-location quota,
 *    unlike the per-isolate limiter this replaces.
 *  - SQLite storage (new_sqlite_classes migration in wrangler.jsonc) survives
 *    Durable Object restarts and Cloudflare-evicted instances: counters,
 *    including the LIFETIME allowance, are durable.
 *  - All four limits are enforced ATOMICALLY in a single SQL transaction —
 *    a request either increments per-IP, global-per-minute, global-daily and
 *    lifetime together, or nothing at all. Concurrent callers are serialized
 *    by the Durable Objects input gate, so the global allowance can never be
 *    exceeded.
 *  - LIFETIME_LIMIT is configured through the TUTOR_LIFETIME_LIMIT
 *    environment variable (RL-02): a positive safe integer, parsed ONCE in
 *    the constructor. Missing or invalid configuration fails closed — the
 *    object answers 500 to every /check and the route maps that to 503
 *    BEFORE any upstream provider call. The counters table (scope, bucket,
 *    count) and all existing rows are unchanged: a redeploy with a new
 *    lifetime value preserves the persisted count and only changes the
 *    ceiling it is compared against.
 *  - Client identification: the Worker passes a keyed SHA-256 hash of the
 *    trusted CF-Connecting-IP header (set by Cloudflare's edge, not
 *    forwardable by clients on orange-cloud routes). Raw IP addresses are
 *    never stored.
 *  - Bounded retention: expired per-minute and per-day rows are pruned on a
 *  - periodic basis (every PRUNE_INTERVAL_MS at most) so the table cannot
 *    grow without bound. Lifetime counters are a single row, never pruned.
 *
 * SECURITY POSTURE (documented for the owner — see the final report):
 *  - Request COUNT limits are NOT a monetary spending guarantee: a single
 *    request can still cost variable tokens, provider pricing can change,
 *    and a compromised key bypasses this Worker entirely. Before public
 *    production activation, the owner must verify provider-side controls:
 *    (a) ILMU account-level token/credit caps and hard monthly spending
 *    limits on the PAYG balance; (b) per-key token ceilings if ILMU offers
 *    them; (c) alerting on balance drawdown. This limiter bounds REQUEST
 *    COUNTS only.
 */

import type { DurableObjectSqlStorage, DurableObjectState } from "./cloudflare-runtime";

/** Fixed-window size for per-IP and global per-minute limits. */
const WINDOW_MS = 60_000;

/** Per-IP limit (requests per window). */
export const PER_IP_LIMIT = 5;
/** Global concurrent limit (requests per window, all IPs combined). */
export const GLOBAL_PER_MINUTE_LIMIT = 20;
/** Global daily limit (requests per UTC day). */
export const GLOBAL_DAILY_LIMIT = 200;

/**
 * Env carrying the lifetime limit configuration (RL-02). A wrangler var or
 * secret — never a VITE_* client variable.
 */
export interface LifetimeLimitEnv {
  /**
   * Positive safe integer string. EXAMPLE for controlled testing: "100"
   * (burns 100 requests, then the endpoint denies with 429 "lifetime" without
   * spending real credits). Not a production default — size the real value
   * to the deployment's PAYG budget (D015).
   */
  TUTOR_LIFETIME_LIMIT?: string;
}

/**
 * Parses TUTOR_LIFETIME_LIMIT (RL-02). Accepts ONLY a positive safe
 * integer (decimal digits, no sign, no whitespace, no exponent, value in
 * (0, Number.MAX_SAFE_INTEGER]). Returns null for anything else —
 * including a missing variable — so callers fail closed.
 */
export function parseLifetimeLimit(value: string | undefined): number | null {
  if (typeof value !== "string") return null;
  if (!/^[0-9]+$/.test(value)) return null;
  if (value.length > 1 && value.startsWith("0")) return null; // no leading zeros
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

/** UTC-day bucket key (e.g. "2026-12-03"). */
function dayKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Truncated minute-window bucket key (epoch ms floored to the minute). */
function minuteKey(now: number): number {
  return Math.floor(now / WINDOW_MS) * WINDOW_MS;
}

/** Prune interval: expired-minute/-day rows are deleted at most this often. */
const PRUNE_INTERVAL_MS = 60_000;
/** Rows older than this are prunable (minute and day buckets both). */
const RETENTION_MS = 48 * 60 * 60 * 1000;

export interface LimiterRequest {
  /** Keyed hash of the client IP (never a raw IP). */
  ipHash: string;
  /** Request time (epoch ms). The Worker supplies Date.now(). */
  now: number;
}

export type LimiterDecision =
  | { allowed: true; remaining: { minute: number; daily: number; lifetime: number } }
  | { allowed: false; reason: "per-ip" | "global-minute" | "global-daily" | "lifetime" };

/**
 * G04: accurate Retry-After (seconds) for a denied decision, derived from
 * the SAME window arithmetic the limiter uses:
 *  - per-ip / global-minute → until the next epoch-aligned minute window;
 *  - global-daily → until the next UTC midnight (dayKey is a UTC date);
 *  - lifetime → null: the allowance never resets, so no retry time exists.
 * Always ≥ 1 when a reset exists.
 */
export function retryAfterSeconds(
  reason: "per-ip" | "global-minute" | "global-daily" | "lifetime",
  now: number
): number | null {
  if (reason === "lifetime") return null;
  if (reason === "global-daily") {
    const d = new Date(now);
    const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
    return Math.max(1, Math.ceil((nextMidnight - now) / 1000));
  }
  const nextWindow = minuteKey(now) + WINDOW_MS;
  return Math.max(1, Math.ceil((nextWindow - now) / 1000));
}

/** Response envelope: always a 200 JSON with the decision, never an error. */
export function limiterResponseJson(decision: LimiterDecision): string {
  return JSON.stringify(decision);
}

/**
 * A valid remaining count: a finite, non-negative safe integer. Rejects
 * negatives, fractions, NaN/±Infinity and unsafe integers (> 2^53-1),
 * which JSON can smuggle through a plain typeof check.
 */
function isRemainingCount(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

/**
 * Parses and validates a limiter response body. Invalid results are
 * rejected (the Worker fails closed on null) — never trusted blindly.
 *
 * Allowed decisions must carry remaining counts that are non-negative
 * safe integers: negative, fractional, non-finite (NaN/±Infinity) or
 * unsafe-integer values indicate a corrupted or hostile limiter body and
 * are rejected so the route fails closed instead of acting on garbage.
 */
export function parseLimiterDecision(body: unknown): LimiterDecision | null {
  if (typeof body !== "object" || body === null) return null;
  const d = body as Record<string, unknown>;
  if (d.allowed === true) {
    const r = d.remaining;
    if (typeof r !== "object" || r === null) return null;
    const { minute, daily, lifetime } = r as Record<string, unknown>;
    if (
      !isRemainingCount(minute) ||
      !isRemainingCount(daily) ||
      !isRemainingCount(lifetime)
    ) {
      return null;
    }
    return { allowed: true, remaining: { minute, daily, lifetime } };
  }
  if (d.allowed === false) {
    if (
      d.reason === "per-ip" ||
      d.reason === "global-minute" ||
      d.reason === "global-daily" ||
      d.reason === "lifetime"
    ) {
      return { allowed: false, reason: d.reason };
    }
    return null;
  }
  return null;
}

export class TutorRateLimiter {
  private state: DurableObjectState;
  /**
   * Lifetime ceiling parsed from TUTOR_LIFETIME_LIMIT (RL-02). Null when
   * the configuration is missing or invalid — every /check then fails
   * closed with 500, which the route maps to 503 before any upstream call.
   */
  private lifetimeLimit: number | null;

  constructor(state: DurableObjectState, env?: LifetimeLimitEnv) {
    this.state = state;
    this.lifetimeLimit = parseLifetimeLimit(env?.TUTOR_LIFETIME_LIMIT);
    void this.state.blockConcurrencyWhile(async () => {
      this.state.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS counters (
           scope TEXT NOT NULL,
           bucket TEXT NOT NULL,
           count INTEGER NOT NULL DEFAULT 0,
           PRIMARY KEY (scope, bucket)
         )`
      );
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/check" || request.method !== "POST") {
      return new Response("not found", { status: 404 });
    }
    // RL-02 fail-closed: without a valid lifetime configuration no request
    // is ever allowed (500 → route 503 → client local explanation). The
    // body is opaque; no configuration detail leaks to the caller.
    if (this.lifetimeLimit === null) {
      return new Response("limiter misconfigured", { status: 500 });
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return new Response("bad request", { status: 400 });
    }
    const req = body as Partial<LimiterRequest> | null;
    if (
      typeof req?.ipHash !== "string" ||
      req.ipHash.length === 0 ||
      req.ipHash.length > 128 ||
      typeof req.now !== "number" ||
      !Number.isFinite(req.now) ||
      req.now < 0
    ) {
      return new Response("bad request", { status: 400 });
    }

    const decision = this.check(req.ipHash, req.now, this.lifetimeLimit);
    return new Response(limiterResponseJson(decision), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  /**
   * Atomically reserves one request against all four limits. The DO input
   * gate makes the object single-threaded (no other request interleaves
   * between these statements), so the check-then-increment sequence is
   * atomic with respect to concurrent callers.
   *
   * NOTE on exec(): workerd's DO SQLite allows parameters only on the LAST
   * statement of a multi-statement script — so each parameterized
   * statement here runs as its own exec() call.
   */
  private check(
    ipHash: string,
    now: number,
    lifetimeLimit: number
  ): LimiterDecision {
    const minute = minuteKey(now);
    const day = dayKey(now);
    // Per-IP rows are keyed "minute:ipHash" so they expire with the window
    // and time-based pruning can remove them.
    const ipBucket = `${minute}:${ipHash}`;
    const minuteBucket = `global:${minute}`;
    const dayBucket = `global:${day}`;
    const sql = this.state.storage.sql;

    // Four separate lookups (exec takes parameters only on single
    // statements); each misses → 0.
    const ipCount = readCount(sql, "ip", ipBucket);
    const minuteCount = readCount(sql, "minute", minuteBucket);
    const dayCount = readCount(sql, "day", dayBucket);
    const lifetimeCount = readCount(sql, "lifetime", "total");

    // Check all limits BEFORE any increment (atomic reserve or nothing).
    if (ipCount >= PER_IP_LIMIT) return { allowed: false, reason: "per-ip" };
    if (minuteCount >= GLOBAL_PER_MINUTE_LIMIT) return { allowed: false, reason: "global-minute" };
    if (dayCount >= GLOBAL_DAILY_LIMIT) return { allowed: false, reason: "global-daily" };
    if (lifetimeCount >= lifetimeLimit) return { allowed: false, reason: "lifetime" };

    // Reserve: upsert all four counters. The input gate serializes the
    // whole check() call, so the increments cannot interleave with another
    // request's reads.
    sql.exec(
      `INSERT INTO counters (scope, bucket, count) VALUES ('ip', ?, 1)
         ON CONFLICT(scope, bucket) DO UPDATE SET count = count + 1`,
      ipBucket
    );
    sql.exec(
      `INSERT INTO counters (scope, bucket, count) VALUES ('minute', ?, 1)
         ON CONFLICT(scope, bucket) DO UPDATE SET count = count + 1`,
      minuteBucket
    );
    sql.exec(
      `INSERT INTO counters (scope, bucket, count) VALUES ('day', ?, 1)
         ON CONFLICT(scope, bucket) DO UPDATE SET count = count + 1`,
      dayBucket
    );
    sql.exec(
      `INSERT INTO counters (scope, bucket, count) VALUES ('lifetime', 'total', 1)
         ON CONFLICT(scope, bucket) DO UPDATE SET count = count + 1`
    );

    this.maybePrune(now);

    return {
      allowed: true,
      remaining: {
        minute: GLOBAL_PER_MINUTE_LIMIT - (minuteCount + 1),
        daily: GLOBAL_DAILY_LIMIT - (dayCount + 1),
        lifetime: lifetimeLimit - (lifetimeCount + 1),
      },
    };
  }

  /**
   * Bounded retention: delete expired bucket rows at most once per
   * PRUNE_INTERVAL_MS. Per-IP and per-minute rows expire after one window;
   * per-day rows after RETENTION_MS. A failed prune never fails the request
   * (best-effort).
   */
  private maybePrune(now: number): void {
    try {
      const sql = this.state.storage.sql;
      const last = sql
        .exec(`SELECT count FROM counters WHERE scope = 'meta' AND bucket = 'last-prune'`)
        .toArray();
      const lastPrune = (last[0] as { count?: number } | undefined)?.count ?? 0;
      if (lastPrune !== 0 && now - lastPrune < PRUNE_INTERVAL_MS) return;
      const cutoffMinute = String(minuteKey(now) - RETENTION_MS);
      const cutoffDay = dayKey(now - RETENTION_MS);
      sql.exec(
        `INSERT INTO counters (scope, bucket, count) VALUES ('meta', 'last-prune', ?)
           ON CONFLICT(scope, bucket) DO UPDATE SET count = excluded.count`,
        String(now)
      );
      // No-parameter deletes can share one script (params only attach to
      // the last statement, so each parameterized filter runs separately).
      sql.exec(
        `DELETE FROM counters WHERE scope = 'minute' AND bucket < 'global:' || ?`,
        cutoffMinute
      );
      sql.exec(
        `DELETE FROM counters WHERE scope = 'day' AND bucket < 'global:' || ?`,
        cutoffDay
      );
      sql.exec(
        `DELETE FROM counters WHERE scope = 'ip' AND bucket < ?`,
        cutoffMinute
      );
    } catch {
      // Pruning is maintenance, never a request failure.
    }
  }
}

/** Read one counter row's count (missing → 0). */
function readCount(
  sql: DurableObjectSqlStorage,
  scope: string,
  bucket: string
): number {
  const rows = sql
    .exec(`SELECT count FROM counters WHERE scope = ? AND bucket = ?`, scope, bucket)
    .toArray();
  const row = rows[0] as { count?: number } | undefined;
  return row?.count ?? 0;
}
