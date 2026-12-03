/**
 * Distributed limiter access for the tutor route — Member 4 (D022).
 *
 * The Worker routes every provider-backed request through ONE authoritative
 * TutorRateLimiter Durable Object instance (idFromName("global")), so all
 * isolates share the same durable SQLite counters.
 *
 * Fail-closed contract (tutorRoute):
 *  - Missing binding, a binding whose resolution throws, unreachable DO,
 *    timeout (the single LIMITER_TIMEOUT_MS deadline covers BOTH
 *    stub.fetch() and response.json() — RL-03), non-200, or an invalid
 *    decision body → "unavailable" → the route answers 503 (the client
 *    serves a local explanation). The upstream provider is NEVER called
 *    when protection cannot be verified.
 *  - "denied" → the route answers 429.
 *
 * Client identification: HMAC-SHA256 of the CF-Connecting-IP header, keyed
 * by the TUTOR_IP_HASH_SECRET server-side environment secret (RL-01: this
 * replaces the earlier per-isolate random salt, which made per-IP counters
 * effectively per-isolate — the same client IP hashed differently in each
 * isolate). The secret is shared by all isolates of the deployment, so a
 * given IP maps to ONE stable limiter identity everywhere. CF-Connecting-IP
 * is set by Cloudflare's edge and (on orange-cloud routes) cannot be
 * spoofed by client-supplied headers; arbitrary client-supplied
 * identifiers (X-Forwarded-For, Origin, cookies) are never used. Raw IP
 * addresses are never stored or logged — only the HMAC digest (the keyed
 * construction is defense-in-depth against rainbow-style reversal of the
 * digest alone). A missing or invalid secret fails closed BEFORE any
 * limiter reserve or upstream call (see isValidIpHashSecret).
 *
 * Limit semantics preserved from the route's perspective: the DO reserves
 * atomically BEFORE the upstream attempt, and failed upstream attempts do
 * NOT restore consumed allowance (deliberate: a failed call may still have
 * consumed provider-side resources or quota).
 */

import type { DurableObjectNamespace } from "./cloudflare-runtime";
import {
  parseLimiterDecision,
  type LimiterDecision,
} from "./tutorRateLimiter";

/** Timeout for the limiter DO round-trip. Fail-closed on expiry. */
export const LIMITER_TIMEOUT_MS = 1500;

/** The single authoritative limiter instance name (D022 requirement 2). */
const LIMITER_INSTANCE_NAME = "global";

export type LimiterOutcome =
  | { ok: true; decision: LimiterDecision }
  /** 429 path — a limit was exceeded. */
  | { ok: false; kind: "denied"; decision: LimiterDecision }
  /** 503 path — protection unavailable (fail closed). */
  | { ok: false; kind: "unavailable" };

export interface LimiterDeps {
  /** The Durable Object binding from env (missing → fail closed). */
  limiterBinding?: DurableObjectNamespace;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
  /** Injectable fetch for the DO stub (defaults to the stub's own fetch). */
}

/**
 * Env carrying the IP-hash HMAC key (RL-01). The secret lives in Worker
 * env / wrangler secrets — never in client code or VITE_* variables.
 */
export interface IpHashEnv {
  /** Server-side HMAC key for client-IP hashing. */
  TUTOR_IP_HASH_SECRET?: string;
}

/**
 * Minimum secret length (bytes of UTF-8 text) for a usable HMAC key.
 * Shorter values are treated as invalid → fail closed.
 */
export const IP_HASH_SECRET_MIN_LENGTH = 16;

/**
 * Validates the TUTOR_IP_HASH_SECRET (RL-01): a non-empty string of at
 * least IP_HASH_SECRET_MIN_LENGTH characters with no leading/trailing
 * whitespace (an accidentally quoted or padded secret must fail closed
 * rather than silently changing every client's limiter identity).
 */
export function isValidIpHashSecret(
  secret: string | undefined
): secret is string {
  if (typeof secret !== "string") return false;
  if (secret.length < IP_HASH_SECRET_MIN_LENGTH) return false;
  return secret === secret.trim();
}

/**
 * HMAC-SHA256 of the trusted connection IP, keyed by the deployment-wide
 * TUTOR_IP_HASH_SECRET (RL-01: stable across isolates, instances and
 * restarts, unlike the per-process random salt this replaces). The secret
 * must already be validated by the caller (isValidIpHashSecret) — this
 * function performs no validation and has no failure branch of its own;
 * a runtime crypto failure (key import or signing) propagates as a
 * rejected promise for the route to catch and fail closed (RL-04). When
 * no Cloudflare connection metadata is present (e.g. local dev without
 * the edge), ip is null and the literal "unknown" is hashed: the route
 * treats it as one shared unknown client, keeping global limits enforced
 * even without per-IP attribution.
 */
export async function hashConnectionIp(
  ip: string | null,
  secret: string
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip ?? "unknown"));
  const bytes = new Uint8Array(signature);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/**
 * Reserve one request against the distributed limiter. Fail-closed: any
 * binding/setup exception, unreachable DO, timeout, non-200 or an invalid
 * decision body returns { kind: "unavailable" }.
 *
 * RL-03: the single LIMITER_TIMEOUT_MS deadline bounds the WHOLE
 * round-trip — stub.fetch() AND response.json() alike — so a response
 * body stream that never yields (stalled DO) settles as "unavailable"
 * within the deadline instead of hanging the request. Binding resolution
 * (idFromName/get) and payload construction run INSIDE the try/catch: a
 * binding that throws instead of returning a stub is a controlled
 * failure, never an unhandled exception.
 */
export async function reserveWithDistributedLimiter(
  deps: LimiterDeps,
  ipHash: string
): Promise<LimiterOutcome> {
  const binding = deps.limiterBinding;
  if (!binding) return { ok: false, kind: "unavailable" };

  let timedOut = false;
  let resolveStop!: () => void;
  const stop = new Promise<"stop">((resolve) => {
    resolveStop = () => resolve("stop");
  });
  const timer = setTimeout(() => {
    timedOut = true;
    resolveStop();
  }, LIMITER_TIMEOUT_MS);

  try {
    // Setup that can throw (binding resolution, stub creation): inside
    // the try so a hostile/broken binding fails closed (RL-03).
    const now = deps.now?.() ?? Date.now();
    const stub = binding.get(binding.idFromName(LIMITER_INSTANCE_NAME));
    const payload = JSON.stringify({ ipHash, now });

    // The whole DO conversation — fetch plus response-body parsing — is
    // raced against the deadline, not just the fetch (RL-03).
    const call = (async (): Promise<Response> => {
      const response = await stub.fetch("https://limiter/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
      });
      return response;
    })();

    const raced = await Promise.race([
      call.then(
        (response): { kind: "response"; response: Response } => ({
          kind: "response",
          response,
        }),
        (): { kind: "error" } => ({ kind: "error" })
      ),
      stop.then((): { kind: "stop" } => ({ kind: "stop" })),
    ]);
    if (timedOut) return { ok: false, kind: "unavailable" };
    if (raced.kind !== "response") return { ok: false, kind: "unavailable" };

    const response = raced.response;
    if (response.status !== 200) return { ok: false, kind: "unavailable" };

    // response.json() races the SAME deadline: a stalled or broken body
    // stream cannot outlive the budget (RL-03).
    const parsed = await Promise.race([
      response
        .json()
        .then(
          (body): { kind: "body"; body: unknown } => ({ kind: "body", body }),
          (): { kind: "error" } => ({ kind: "error" })
        ),
      stop.then((): { kind: "stop" } => ({ kind: "stop" })),
    ]);
    if (timedOut) return { ok: false, kind: "unavailable" };
    if (parsed.kind !== "body") return { ok: false, kind: "unavailable" };

    const decision = parseLimiterDecision(parsed.body);
    if (decision === null) return { ok: false, kind: "unavailable" };

    return decision.allowed
      ? { ok: true, decision }
      : { ok: false, kind: "denied", decision };
  } catch {
    return { ok: false, kind: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}
