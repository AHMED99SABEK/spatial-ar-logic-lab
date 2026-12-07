/**
 * POST /api/tutor route — Member 4 (SDD 9.4, D024 distributed limits).
 *
 * Request handling:
 *  - POST only (405 carries an Allow: POST header); Content-Type must be
 *    application/json with valid parameters (lookalike media types like
 *    application/jsonp are rejected with 415).
 *  - Same-origin enforced for PRESENT Origin headers: exact scheme+host+port
 *    match against the request's own origin. Empty and malformed Origins are
 *    rejected. Absent Origin (curl, tests, health checks) is allowed —
 *    documented policy, NOT an authentication mechanism; CORS responses
 *    carry no ACAO header, so browsers block cross-origin reads anyway.
 *  - 8192-byte body cap counted from the ACTUAL stream, not from the
 *    client-supplied Content-Length, plus a bounded body-read time budget:
 *    a stalled, broken or lying stream can never delay the error response
 *    beyond the budget (W-04).
 *
 * Validation: structured validation of the frozen TutorRequest, or of the
 * Free Lab variant (D039, `lab: "free-lab"`), via the same shared validator
 * the client uses (src/services/tutorValidation.ts → validateAnyTutorRequest).
 *
 * Rate limiting (D024): AFTER validation and BEFORE the upstream attempt,
 * each request reserves atomically against the TUTOR_LIMITER Durable Object
 * (per-IP 5/min, global 20/min, global 200/day, plus a lifetime allowance
 * configured via TUTOR_LIFETIME_LIMIT — RL-02). Limit exceeded → 429;
 * limiter missing/failing/timing out/invalid or the lifetime configuration
 * missing/invalid → 503 (fail closed — no upstream call without verified
 * protection). Failed upstream attempts do not restore consumed allowance.
 * Raw IPs are never stored; the limiter receives only an HMAC-SHA256 of the
 * edge-set CF-Connecting-IP, keyed by the TUTOR_IP_HASH_SECRET env secret
 * (RL-01) — a missing or invalid secret fails closed with 503 BEFORE the
 * limiter reserve or any upstream call, so no request is attributed to an
 * unkeyed identity.
 *
 * Upstream: system prompt built server-side only; provider config from env
 * only; approved-host allowlist enforced; fails closed to 503 so the client
 * can serve a local explanation. The upstream call is bounded by
 * LLM_UPSTREAM_TIMEOUT_MS (6000 ms) AND by the REMAINING Worker budget
 * (TUTOR_WORKER_DEADLINE_MS 7000 ms minus elapsed body-read + limiter
 * time), and it propagates incoming request cancellation; the phases can
 * therefore never sum past the client's 8000 ms deadline, and the 1000 ms
 * margin between the Worker deadline and the client deadline covers
 * response delivery (W-01).
 *
 * Error hygiene: every failure maps to a short opaque code; upstream bodies,
 * headers, provider errors and secrets never reach the client. Operational
 * logging is minimal (route + status code only, never question content).
 */

import { isFreeLabTutorRequest, type TutorResponse } from "../src/types/tutor";
import { validateAnyTutorRequest } from "../src/services/tutorValidation";
import {
  buildFreeLabTutorMessages,
  buildTutorMessages,
  FREE_LAB_MAX_OUTPUT_TOKENS,
  chatCompletion,
  clampReply,
  providerConfigured,
  LLM_UPSTREAM_TIMEOUT_MS,
  type FetchLike,
  type LlmEnv,
} from "./llmProvider";
import type { DurableObjectNamespace } from "./cloudflare-runtime";
import {
  hashConnectionIp,
  isValidIpHashSecret,
  reserveWithDistributedLimiter,
  type IpHashEnv,
} from "./distributedLimiter";
import { raceStop, safeCancel } from "./race";
import { retryAfterSeconds } from "./tutorRateLimiter";

export const TUTOR_MAX_BODY_BYTES = 8192;

/**
 * Budget for reading the incoming request body (W-04). Stalled or broken
 * client streams settle within this time; see TUTOR_WORKER_DEADLINE_MS for
 * the full Worker budget arithmetic (W-01).
 */
export const TUTOR_BODY_READ_TIMEOUT_MS = 1000;

/**
 * Total Worker processing deadline (W-01): the browser TutorClient gives up
 * after TUTOR_REQUEST_TIMEOUT_MS (8000 ms, src/services/TutorClient.ts), so
 * the Worker must answer BEFORE that deadline. This constant keeps the
 * route's budget arithmetic in one place: body read + limiter reserve +
 * upstream call (plus response-serialization slack) all fit inside it,
 * leaving a deliberate margin so the response still reaches the client
 * before its deadline expires. It is a budget GUIDE, not a new timeout:
 * each phase keeps its own enforced ceiling (body read 1000 ms, limiter
 * 1500 ms, upstream LLM_UPSTREAM_TIMEOUT_MS) and the upstream phase
 * additionally runs with the REMAINING budget (see handleTutorRoute), so
 * the phases can never sum past the client deadline even in the worst
 * case.
 */
export const TUTOR_WORKER_DEADLINE_MS = 7000;

/**
 * Minimum upstream budget (W-01). When the elapsed pre-upstream phases
 * leave less than this in the Worker deadline, the upstream call is
 * skipped and the route fails closed — a provider call that could not
 * complete in the remaining time is pointless traffic. The value leaves
 * room for a short but real provider round-trip.
 */
export const TUTOR_MIN_UPSTREAM_BUDGET_MS = 1000;

/** Opaque client-safe error codes (never upstream details). */
export type TutorRouteErrorCode =
  | "tutor-method-not-allowed"
  | "tutor-unsupported-media-type"
  | "tutor-bad-origin"
  | "tutor-body-too-large"
  | "tutor-body-read-failed"
  | "tutor-invalid-body"
  | "tutor-rate-limited"
  | "tutor-unavailable";

interface RouteDeps {
  env: LlmEnv & IpHashEnv & { ASSETS?: unknown; TUTOR_LIMITER?: DurableObjectNamespace };
  /** Injected for tests; defaults to global fetch for upstream calls. */
  upstreamFetch?: FetchLike;
  /**
   * Distributed limiter binding (D024). When present, every provider-backed
   * request reserves against the authoritative Durable Object BEFORE the
   * upstream call; missing/failing/invalid limiter → 503 (fail closed). When
   * absent (legacy tests / pre-migration), no per-isolate fallback runs:
   * provider-backed public operation REQUIRES the distributed limiter.
   */
  limiterBinding?: DurableObjectNamespace;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
  /**
   * Injectable deadline clock (W-01): supplies the monotonic time (ms) used
   * to measure elapsed request time, which bounds the upstream phase by the
   * REMAINING budget so all phases together never exceed the client's
   * 8000 ms deadline. Defaults to Date.now. Tests inject a controllable
   * clock.
   */
  deadlineClock?: () => number;
  /**
   * Trusted client IP for limiter attribution (tests inject; production
   * reads the CF-Connecting-IP header set by Cloudflare's edge — never a
   * client-supplied X-Forwarded-For).
   */
  clientIp?: string | null;
  /**
   * Approved upstream hostnames (tests inject; production defaults to the
   * APPROVED_LLM_HOSTS constant — api.ilmu.ai, see worker/llmProvider.ts).
   */
  approvedHosts?: ReadonlySet<string>;
  /** Upstream timeout override for deterministic tests. */
  upstreamTimeoutMs?: number;
  /** Body-read timeout override for deterministic tests. */
  bodyReadTimeoutMs?: number;
}

export interface TutorRouteResult {
  response: Response;
}

/**
 * Upstream budget for the remaining request time (W-01): the configured
 * upstream ceiling (LLM_UPSTREAM_TIMEOUT_MS), minus the time already
 * consumed by the body-read and limiter phases, floored at zero — so the
 * sum of all phases stays within TUTOR_WORKER_DEADLINE_MS whatever the
 * earlier phases actually took. Exported for unit tests.
 */
export function computeUpstreamBudgetMs(elapsedMs: number): number {
  const remainingDeadline = TUTOR_WORKER_DEADLINE_MS - elapsedMs;
  if (remainingDeadline <= 0) return 0;
  return Math.min(LLM_UPSTREAM_TIMEOUT_MS, remainingDeadline);
}

function json(body: TutorResponse | { error: string }, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      // Restrictive CORS: no ACAO header → browsers may only read the
      // response from same-origin pages. Not authentication — see file header.
      Vary: "Origin",
      "Cache-Control": "no-store",
    },
  });
}

/** Handles a /api/tutor request. Returns null if it isn't a tutor request. */
export async function handleTutorRoute(
  request: Request,
  deps: RouteDeps
): Promise<Response | null> {
  const url = new URL(request.url);
  if (url.pathname !== "/api/tutor") return null;

  // W-01 deadline tracking: elapsed time since the request arrived, used
  // after the pre-upstream phases to bound the upstream call by the
  // REMAINING Worker budget (all phases must fit the client's 8000 ms
  // deadline). Date.now() is monotonic enough here: the budget carries a
  // full second of response margin, dwarfing any clock adjustment within a
  // single request's lifetime.
  const deadlineClock = deps.deadlineClock ?? Date.now;
  const startedAt = deadlineClock();
  const elapsedMs = () => deadlineClock() - startedAt;

  if (request.method !== "POST") {
    const response = json({ error: "tutor-method-not-allowed" }, 405);
    response.headers.set("Allow", "POST");
    return response;
  }
  if (!isAcceptableJsonContentType(request.headers.get("Content-Type"))) {
    return json({ error: "tutor-unsupported-media-type" }, 415);
  }
  if (!isSameOrigin(request, url)) {
    return json({ error: "tutor-bad-origin" }, 403);
  }

  const bodyRead = await readBodyWithLimit(
    request,
    TUTOR_MAX_BODY_BYTES,
    deps.bodyReadTimeoutMs ?? TUTOR_BODY_READ_TIMEOUT_MS
  );
  if (bodyRead === null) {
    return json({ error: "tutor-body-too-large" }, 413);
  }
  if (bodyRead.error) {
    // Stalled, broken or aborted client stream — controlled opaque failure,
    // never an unhandled exception and never an unbounded wait (W-04).
    return json({ error: "tutor-body-read-failed" }, 400);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyRead.text);
  } catch {
    return json({ error: "tutor-invalid-body" }, 400);
  }

  // D039: Guided Lab requests (no `lab` field) use the unchanged validator;
  // Free Lab requests (`lab: "free-lab"`) get strict nested validation.
  const validation = validateAnyTutorRequest(parsed);
  if (!validation.ok) {
    return json({ error: validation.error }, 400);
  }
  const tutorRequest = validation.value;

  // Fail closed when the provider is not confirmed/configured. The client
  // detects the 503 + code and serves a local explanation (SDD 9.5).
  if (!providerConfigured(deps.env)) {
    return json({ error: "tutor-unavailable" }, 503);
  }

  // D024 distributed rate limiting: reserve atomically against the
  // authoritative Durable Object BEFORE the upstream attempt. Placement is
  // deliberate — AFTER full request validation (invalid requests consume
  // no provider allowance) and BEFORE any provider traffic. Failed upstream
  // attempts do NOT restore the consumed allowance (by design). A MISSING
  // limiter binding fails closed too: provider-backed operation requires
  // verified protection (503, client falls back to a local explanation).
  const limiterBinding = deps.limiterBinding ?? deps.env.TUTOR_LIMITER;
  if (!limiterBinding) {
    return json({ error: "tutor-unavailable" }, 503);
  }
  // RL-01: the IP-hash HMAC key must be valid BEFORE any reserve or
  // upstream traffic. A missing/invalid secret fails closed (503) — no
  // request is ever attributed to an unkeyed or unstable identity.
  const ipHashSecret = deps.env.TUTOR_IP_HASH_SECRET;
  if (!isValidIpHashSecret(ipHashSecret)) {
    return json({ error: "tutor-unavailable" }, 503);
  }
  // RL-04: HMAC computation failures (crypto runtime errors) fail closed
  // with 503 — no limiter reserve (no allowance consumed) and no upstream
  // call, matching the missing/invalid-secret posture.
  let ipHash: string;
  try {
    ipHash = await hashConnectionIp(deps.clientIp ?? null, ipHashSecret);
  } catch {
    return json({ error: "tutor-unavailable" }, 503);
  }
  // G04: one clock reading shared by the limiter and Retry-After so the
  // advertised wait matches the window the limiter actually evaluated.
  const reserveNow = (deps.now ?? Date.now)();
  const outcome = await reserveWithDistributedLimiter(
    { limiterBinding, now: () => reserveNow },
    ipHash
  );
  if (!outcome.ok) {
    if (outcome.kind === "denied") {
      const response = json({ error: "tutor-rate-limited" }, 429);
      const decision = outcome.decision;
      const retryAfter = decision.allowed ? null : retryAfterSeconds(decision.reason, reserveNow);
      if (retryAfter !== null) response.headers.set("Retry-After", String(retryAfter));
      return response;
    }
    return json({ error: "tutor-unavailable" }, 503);
  }

  const freeLab = isFreeLabTutorRequest(tutorRequest);
  const { systemPrompt, userPrompt } = freeLab
    ? buildFreeLabTutorMessages(tutorRequest)
    : buildTutorMessages(tutorRequest);

  // W-01: bound the upstream phase by the REMAINING Worker budget so body
  // read + limiter reserve + upstream call can never exceed the client's
  // 8000 ms deadline. An explicit upstreamTimeoutMs test override wins
  // wholesale (tests exercise upstream timeout mechanics in isolation);
  // otherwise the phase runs with computeUpstreamBudgetMs(elapsed) and is
  // SKIPPED (fail closed, no provider traffic) when the remaining budget is
  // below TUTOR_MIN_UPSTREAM_BUDGET_MS — a provider call that cannot
  // complete in the remaining time is pointless traffic. The 1000 ms
  // response margin between TUTOR_WORKER_DEADLINE_MS (7000) and the
  // client's 8000 ms covers response serialization and delivery.
  const explicitUpstreamTimeout = deps.upstreamTimeoutMs;
  const upstreamBudgetMs =
    explicitUpstreamTimeout ?? computeUpstreamBudgetMs(elapsedMs());
  if (explicitUpstreamTimeout === undefined && upstreamBudgetMs < TUTOR_MIN_UPSTREAM_BUDGET_MS) {
    return json({ error: "tutor-unavailable" }, 503);
  }

  const result = await chatCompletion(
    deps.env,
    { systemPrompt, userPrompt, maxOutputTokens: freeLab ? FREE_LAB_MAX_OUTPUT_TOKENS : 300 },
    deps.upstreamFetch,
    upstreamBudgetMs,
    {
      ...(deps.approvedHosts ? { approvedHosts: deps.approvedHosts } : {}),
      // Propagate incoming request cancellation to the upstream call where
      // the runtime supports request.signal (W-02).
      requestSignal: request.signal,
    }
  );

  if (!result.ok) {
    // Opaque failure code; upstream details stay server-side.
    return json({ error: "tutor-unavailable" }, 503);
  }

  return json({ reply: clampReply(result.text), model: result.model }, 200);
}

/**
 * Strict media-type check (W-05): only `application/json` with valid
 * parameters (e.g. `application/json; charset=utf-8`) is accepted.
 * Lookalikes (application/jsonp, application/ld+json, text/json) and
 * malformed values are rejected. Header OWS around the value is stripped by
 * fetch Headers; CR/LF/NUL never reach here (rejected by Headers.append).
 */
function isAcceptableJsonContentType(contentType: string | null): boolean {
  if (contentType === null) return false;
  const parameters = contentType.indexOf(";");
  const mediaType = (parameters === -1 ? contentType : contentType.slice(0, parameters)).trim().toLowerCase();
  if (mediaType !== "application/json") return false;
  if (parameters === -1) return true;
  return isValidContentTypeParameters(contentType.slice(parameters + 1));
}

/**
 * Content-Type parameter grammar (RFC 9110 §5.1.1, RFC 8941 quoting):
 *   parameters   = *( OWS ";" OWS parameter )
 *   parameter    = token "=" ( token / quoted-string )
 *   quoted-string= DQUOTE *( qdtext / quoted-pair ) DQUOTE
 * A parameter name without a value, an empty value, an unbalanced quote, or
 * an unescaped quote inside a quoted value is malformed → rejected. Quoted
 * values may contain `;` and `=` (hence the character-level scan instead of
 * a naive split), and escaped characters are allowed per quoted-pair (`\`
 * followed by any char).
 */
/**
 * HTTP tchar (RFC 9110 §5.6.2 token characters): alphanumerics plus
 * `!#$%&'*+-.^_`|~`. Controls, SP, DEL, non-ASCII, and the separators
 * `"(),/:;<=>?@[\]{}` are NOT tchar — they are invalid in parameter names
 * and unquoted parameter values (R-05).
 */
const TCHAR_EXTRAS = new Set("!#$%&'*+-.^_`|~".split(""));

function isTchar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  if (code <= 32 || code >= 127) return false; // controls, SP, DEL, non-ASCII
  if ((code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
    return true; // 0-9 A-Z a-z
  }
  return TCHAR_EXTRAS.has(ch);
}

function isValidContentTypeParameters(parameters: string): boolean {
  let i = 0;
  const n = parameters.length;
  const skipOws = () => {
    while (i < n && (parameters[i] === " " || parameters[i] === "\t")) i++;
  };

  let first = true;
  for (;;) {
    skipOws();
    if (first) {
      // The caller consumed the media-type separator, so the first
      // parameter begins directly (empty piece → trailing `;` → reject).
      first = false;
      if (i >= n) return false;
    } else {
      if (i >= n) return false; // empty parameter piece (trailing `;` or `;;`)
      if (parameters[i] !== ";") return false; // garbage before separator
      i++; // consume ';'
      skipOws();
      if (i >= n) return false; // `;` with nothing after it
    }

    // Parameter name: non-empty tchar token (R-05: rejects `bad name`,
    // `"a"`, etc.). A quote or backslash starting it is malformed.
    if (i < n && (parameters[i] === '"' || parameters[i] === "\\")) return false;
    const nameStart = i;
    while (i < n && isTchar(parameters[i])) i++;
    if (i === nameStart) return false; // missing or invalid name
    // OWS is allowed between name and '=' (RFC 9110: parameter = token OWS
    // "=" OWS ( token / quoted-string )).
    skipOws();
    if (i < n && parameters[i] === ";") return false; // name without a value
    if (i >= n) return false; // '=' never appeared → name without value
    if (parameters[i] !== "=") return false; // not '=' (e.g. `a/b`) → reject
    i++; // consume '='
    skipOws();

    if (i >= n) return false; // missing value

    if (parameters[i] === '"') {
      // Quoted-string: may contain ';' and '='; a backslash escapes the
      // next character; an unescaped '"' or running off the end is malformed.
      i++;
      let closed = false;
      while (i < n) {
        const ch = parameters[i];
        if (ch === "\\") {
          if (i + 1 >= n) return false; // dangling escape
          i += 2; // consume escape pair
          continue;
        }
        if (ch === '"') {
          closed = true;
          i++;
          break;
        }
        i++;
      }
      if (!closed) return false; // unterminated quoted-string
    } else {
      // Unquoted value (R-05): non-empty tchar run — `utf 8` and `b=c`
      // fail here because SP, '=', ';', quotes and backslashes end it and
      // the after-value check rejects any non-separator remainder.
      const valueStart = i;
      while (i < n && isTchar(parameters[i])) i++;
      if (i === valueStart) return false; // empty or invalid value
      if (i < n && parameters[i] !== ";" && parameters[i] !== " " && parameters[i] !== "\t") {
        return false; // e.g. `a=b=c` or `charset=utf 8` (embedded non-token)
      }
    }

    // After a value: either end of string, OWS then end, or the next `;`.
    skipOws();
    if (i >= n) return true;
    if (parameters[i] !== ";") return false; // garbage after value (e.g. `a="b"c`)
    // Continue to the next parameter at loop top.
  }
}

/**
 * Origin check (W-06): a present Origin header must match the request's own
 * origin exactly — scheme, hostname AND port (the URL standard keeps port
 * 443 implicit for https and 80 for http, matching how Origin serializes;
 * an explicit default port therefore matches). Origin is by spec a bare
 * origin, so any credentials, path, query or fragment — including path
 * forms the URL parser normalizes away (e.g. `https://h/.` or
 * `https://h/..;/`) — is rejected, and raw backslashes (further path
 * traversal the parser normalizes away, e.g. `https://h\a\..`) are
 * rejected before normalization. Absent Origin (non-browser clients; some
 * browsers omit it on same-origin GET) passes — a documented policy, NOT
 * authentication. Empty and malformed Origins are rejected.
 */
function isSameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("Origin");
  if (origin === null) return true;
  if (origin === "") return false;
  // Raw backslashes are rejected BEFORE any URL normalization: the URL
  // parser folds "\" into path traversal, so `https://host\a\..` parses to
  // pathname "/" — a normalized-away path that must not bypass the checks.
  if (origin.includes("\\")) return false;
  // A spec-conformant Origin is scheme://host[:port] — the FIRST '/'
  // terminates it. Any additional content (path, query, credentials
  // separator, fragment) makes it non-bare and therefore rejected, even
  // forms the URL parser would normalize away.
  const originLength = origin.length;
  const schemeEnd = origin.indexOf("://");
  if (schemeEnd === -1) return false;
  const authorityStart = schemeEnd + 3;
  let authorityEnd = origin.indexOf("/", authorityStart);
  if (authorityEnd === -1) authorityEnd = originLength;
  // Credentials, query or fragment markers before the terminator disqualify.
  for (let i = authorityStart; i < authorityEnd; i++) {
    const code = origin.charCodeAt(i);
    if (code === 64 /* @ */ || code === 63 /* ? */ || code === 35 /* # */) {
      return false;
    }
  }
  // Trailing content beyond the authority (query/fragment after a path
  // prefix or directly) is rejected via the parsed URL checks below; the
  // scan above already caught in-authority markers.
  if (originLength > authorityEnd) {
    const rest = origin.slice(authorityEnd);
    if (rest.startsWith("/")) {
      // A path is only acceptable when it is EXACTLY the empty path ("//"
      // never occurs here; "https://h/" is the serialized form of no path).
      // `https://h/` parses with pathname "/" and is the ONLY tolerated form.
      if (rest !== "/") return false;
    } else {
      // Directly followed by ? or # (no path) — still not a bare origin.
      return false;
    }
  }
  try {
    const originUrl = new URL(origin);
    // Belt and braces: the parser must agree it is a bare origin.
    if (originUrl.username !== "" || originUrl.password !== "") return false;
    if (originUrl.pathname !== "/" || originUrl.search !== "" || originUrl.hash !== "") {
      return false;
    }
    if (originUrl.protocol === ":" || originUrl.hostname === "") return false;
    return originUrl.protocol === url.protocol && originUrl.host === url.host;
  } catch {
    return false;
  }
}

/**
 * Outcome of the bounded incoming-body read (W-04): null → over the byte
 * limit (413); { error: true } → stalled/broken/aborted stream (controlled
 * 400); otherwise the decoded text.
 */
interface BodyReadResult {
  text: string;
  error: boolean;
}

/**
 * Reads the incoming body while counting ACTUAL bytes from the stream
 * (Content-Length is advisory only: a missing, zero, or understated header
 * still results in a 413 once the true byte count exceeds the limit) AND
 * racing the read against a time budget, so a stream that never yields
 * (stalled client, signal-ignoring runtime, broken pipe) cannot delay the
 * error response indefinitely. Every path cleans up: the reader is cancelled
 * or fully drained, and the deadline timer is always cleared.
 */
async function readBodyWithLimit(
  request: Request,
  maxBytes: number,
  timeoutMs: number
): Promise<BodyReadResult | null> {
  const declared = Number(request.headers.get("Content-Length") ?? "NaN");
  if (Number.isFinite(declared) && declared > maxBytes) {
    // Cheap early rejection for honest clients; the stream count below is
    // still the authoritative enforcement for lying headers.
    safeCancel(request.body);
    return null;
  }

  if (!request.body) {
    // No body at all — a GET-like empty POST; treat as invalid JSON later.
    return { text: "", error: false };
  }

  // A locked or otherwise unavailable body reader (disturbed body,
  // double-read attempt, hostile runtime) is a controlled read failure,
  // never an escaping exception.
  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = request.body.getReader();
  } catch {
    return { text: "", error: true };
  }

  // R-07: an already-aborted request fails IMMEDIATELY — before the
  // deadline timer and before any read — instead of waiting out the
  // body-read budget on a stream the runtime may never terminate. Reader
  // cleanup still runs, and the post-race flag rechecks below remain for
  // aborts that land mid-read.
  if (request.signal.aborted) {
    safeCancel(reader);
    return { text: "", error: true };
  }

  let timedOut = false;
  let resolveStop!: () => void;
  const stop = new Promise<"stop">((resolve) => {
    resolveStop = () => resolve("stop");
  });
  const timer = setTimeout(() => {
    timedOut = true;
    resolveStop();
  }, timeoutMs);
  // Propagate incoming cancellation into the read race: when the client
  // goes away, the abort listener resolves the stop promise even if the
  // runtime's stream ignores it (W-02/W-04). Aborts that land mid-read are
  // caught here AND by the post-race flag rechecks below; an already-aborted
  // request never reaches this point (handled before the timer).
  const onAbort = () => resolveStop();
  request.signal.addEventListener("abort", onAbort, { once: true });

  const chunks: Uint8Array[] = [];
  let total = 0;
  let streamFailed = false;
  let tooLarge = false;
  try {
    const readAll = (async (): Promise<"done" | "error" | "oversized"> => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return "done";
          if (!value) continue;
          total += value.byteLength;
          if (total > maxBytes) return "oversized";
          chunks.push(value);
        }
      } catch {
        return "error";
      }
    })();
    const outcome = await raceStop(readAll, stop);
    // Recheck the timeout and cancellation flags BEFORE accepting any
    // result: the race can resolve "ok" in the same tick the deadline or
    // abort fires (microtask ordering — the stop chain resolves one tick
    // earlier than a settling read).
    if (timedOut || request.signal.aborted) {
      streamFailed = true;
    } else if (outcome.kind === "error") {
      // ReadLoop rejection: broken body stream or a reader that turned
      // unavailable mid-read.
      streamFailed = true;
    } else if (outcome.kind === "ok") {
      if (outcome.value === "oversized") tooLarge = true;
      else if (outcome.value === "error") streamFailed = true;
    } else {
      // "stop" with neither flag set is impossible (stop only resolves from
      // the deadline or abort), but fail safely rather than dereferencing.
      streamFailed = true;
    }
  } catch {
    // Locked or failed reader mid-read — controlled failure.
    streamFailed = true;
  } finally {
    clearTimeout(timer);
    request.signal.removeEventListener("abort", onAbort);
    // Reader cleanup on EVERY path. cancel() on a finished stream is a
    // harmless no-op; safeCancel never blocks or throws, so a hanging
    // cancel cannot delay the error response.
    safeCancel(reader);
  }

  if (tooLarge) return null;
  if (streamFailed) return { text: "", error: true };
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { text: new TextDecoder().decode(merged), error: false };
}
