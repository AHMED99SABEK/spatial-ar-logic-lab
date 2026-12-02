/**
 * POST /api/tutor route — Member 4 (SDD 9.4).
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
 * Validation: structured validation of the frozen TutorRequest via the same
 * shared validator the client uses (src/services/tutorValidation.ts).
 *
 * Upstream: system prompt built server-side only; provider config from env
 * only; approved-host allowlist enforced; fails closed to 503 so the client
 * can serve a local explanation. The upstream call is bounded by
 * LLM_UPSTREAM_TIMEOUT_MS (6000 ms) and propagates incoming request
 * cancellation; together with the 1000 ms body-read budget the total Worker
 * budget stays below the client's 8000 ms deadline (W-01).
 *
 * Error hygiene: every failure maps to a short opaque code; upstream bodies,
 * headers, provider errors and secrets never reach the client. Operational
 * logging is minimal (route + status code only, never question content).
 */

import type { TutorResponse } from "../src/types/tutor";
import { validateTutorRequest } from "../src/services/tutorValidation";
import {
  buildTutorMessages,
  chatCompletion,
  clampReply,
  providerConfigured,
  type FetchLike,
  type LlmEnv,
} from "./llmProvider";
import { consumeRateLimit, type RateLimitState } from "./rateLimit";
import { raceStop, safeCancel } from "./race";

export const TUTOR_MAX_BODY_BYTES = 8192;

/**
 * Budget for reading the incoming request body (W-04). Stalled or broken
 * client streams settle within this time; see LLM_UPSTREAM_TIMEOUT_MS for
 * the full Worker budget arithmetic (W-01).
 */
export const TUTOR_BODY_READ_TIMEOUT_MS = 1000;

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
  env: LlmEnv & { ASSETS?: unknown };
  /** Injected for tests; defaults to global fetch for upstream calls. */
  upstreamFetch?: FetchLike;
  /** Shared limiter state owned by the worker entry (per isolate). */
  rateLimitState?: RateLimitState;
  /** Injectable clock for deterministic tests. */
  now?: () => number;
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

  const limiter = deps.rateLimitState;
  if (limiter) {
    const decision = consumeRateLimit(limiter, undefined, deps.now?.() ?? Date.now());
    if (!decision.allowed) {
      return json({ error: "tutor-rate-limited" }, 429);
    }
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

  const validation = validateTutorRequest(parsed);
  if (!validation.ok) {
    return json({ error: validation.error }, 400);
  }
  const tutorRequest = validation.value;

  // Fail closed when the provider is not confirmed/configured. The client
  // detects the 503 + code and serves a local explanation (SDD 9.5).
  if (!providerConfigured(deps.env)) {
    return json({ error: "tutor-unavailable" }, 503);
  }

  const { systemPrompt, userPrompt } = buildTutorMessages(tutorRequest);
  const result = await chatCompletion(
    deps.env,
    { systemPrompt, userPrompt, maxOutputTokens: 300 },
    deps.upstreamFetch,
    deps.upstreamTimeoutMs,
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
