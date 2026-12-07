/**
 * TutorClient — Member 4. Frontend half of the AI tutor (SDD 9.3/9.5).
 *
 * Behavior (Review-A hardened, incl. final corrections):
 *  - Validates the request locally before any network call.
 *  - Canonical same-origin POST /api/tutor with `mode: "same-origin"` and
 *    `redirect: "error"`. Sends ONLY the structured lesson context of the
 *    frozen TutorRequest — never camera frames, landmarks, storage
 *    contents, credentials or personal data.
 *  - One attempt, no retry loops (avoids duplicate provider requests).
 *  - The fetch AND response parsing are raced against BOTH the timeout
 *    deadline and intentional retirement (cancellation/supersession), so
 *    retired requests settle promptly even when a fetch or JSON parse
 *    implementation ignores AbortSignal.
 *  - The explicit `timedOut` flag is consulted before classifying parse
 *    failures or accepting successful outcomes: anything landing after the
 *    deadline is a timeout, never an invalid-JSON or live response.
 *  - Cancellation via .cancel() or an AbortSignal. Already-aborted callers
 *    are rejected BEFORE deduplication, cache lookup and supersession: they
 *    receive no response and cannot disturb active requests.
 *  - Duplicate prevention: an identical payload while a request is in flight
 *    reuses the ONE network operation. Callers with an AbortSignal get an
 *    independent cancellation view; the shared operation is aborted only
 *    when every caller has cancelled, or when it is superseded. A caller
 *    aborting an already-retired entry receives the ORIGINAL retirement
 *    reason (e.g. tutor-superseded), never a misleading tutor-cancelled.
 *  - Supersession is resolved BEFORE the cooldown cache: a pending older
 *    request can never settle after — and overwrite — a cached newer
 *    response.
 *  - Retirement is write-once and rechecked after every await and at final
 *    settlement: a response landing after retirement is never delivered,
 *    cached, or turned into a fallback.
 *  - Cooldown: the same payload repeated within TUTOR_COOLDOWN_MS of the
 *    last completed response returns the cached response.
 *  - Any failure (network, timeout, HTTP error, invalid body, or a remote
 *    response carrying this client's error markers) falls back to the
 *    deterministic local explanation library (src/logic/LocalTutor.ts) so
 *    the lesson stays usable offline. If the local library itself throws,
 *    the client returns a controlled { reply: "", error: "tutor-error" }
 *    — an empty reply is never falsely marked as a successful fallback —
 *    and active state is still cleaned up (never permanently busy).
 *
 * UI handoff (Member 1) — distinguishing local vs live responses:
 *  - Use isLocalFallback(response): true when the reply came from the local
 *    library (show the "AI unavailable" indicator). Live responses carry the
 *    provider model in `model` and no `error`.
 *  - Render `response.reply` as PLAIN TEXT only (never HTML/markdown).
 *  - Show a loading state while the returned promise is pending; disable the
 *    Send button while a request is in flight (client also self-protects).
 *  - Cancel via the returned instance's .cancel() (e.g. screen unmount) or
 *    by passing an AbortSignal to ask().
 *  - { reply: "", error: "tutor-cancelled" | "tutor-superseded" } means
 *    intentional abandonment: ignore silently, show nothing.
 *  - { reply: "", error: "tutor-error" } means the local fallback library
 *    itself failed: show nothing or a generic "tutor unavailable" note.
 */

import { isFreeLabTutorRequest, type AnyTutorRequest, type TutorResponse } from "../types/tutor";
import { getLocalExplanation } from "../logic/LocalTutor";
import { getFreeLabLocalExplanation } from "../freeLab/tutor/localTutor";
import {
  validateAnyTutorRequest,
  validateTutorResponse,
} from "./tutorValidation";

export const TUTOR_REQUEST_TIMEOUT_MS = 8000;
export const TUTOR_COOLDOWN_MS = 3000;

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface TutorClientOptions {
  /** Injection point for tests; defaults to global fetch. */
  fetchFn?: FetchLike;
  timeoutMs?: number;
  cooldownMs?: number;
}

export interface AskOptions {
  /** Caller-driven cancellation (e.g. component unmount). */
  signal?: AbortSignal;
}

export interface TutorClientInstance {
  /** Guided Lab TutorRequest or (D039) the Free Lab variant. */
  ask(request: AnyTutorRequest, options?: AskOptions): Promise<TutorResponse>;
  /** Aborts the in-flight request, if any. Idempotent. */
  cancel(): void;
  /** True while a request is in flight. */
  isBusy(): boolean;
}

/** True when the reply came from the local fallback library, not live AI. */
export function isLocalFallback(response: TutorResponse): boolean {
  return response.error?.startsWith("tutor-fallback-") ?? false;
}

/**
 * Error codes owned exclusively by this client. A remote/Worker response
 * carrying one of these markers must never be mistaken for a locally
 * generated one (isLocalFallback, silent-ignore semantics).
 */
function isClientOnlyErrorMarker(error: string | undefined): boolean {
  if (error === undefined) return false;
  return (
    error.startsWith("tutor-fallback-") ||
    error === "tutor-cancelled" ||
    error === "tutor-superseded" ||
    error === "tutor-invalid-request" ||
    error === "tutor-error"
  );
}

interface InFlight {
  payloadKey: string;
  controller: AbortController;
  promise: Promise<TutorResponse>;
  /** Write-once: set when this request stops being wanted, recording why. */
  retired: "superseded" | "cancelled" | null;
  /** Callers that can independently cancel their view. */
  signalCallers: Set<AbortSignal>;
  /** Callers without a signal; they keep the shared request alive. */
  silentCallers: number;
  /** Watchers to notify on retirement (registered by runRequest). */
  onRetire: Set<() => void>;
}

function retiredError(entry: InFlight): string {
  return entry.retired === "superseded" ? "tutor-superseded" : "tutor-cancelled";
}

/**
 * Local fallback with the failure reason recorded in `error`. If the local
 * library itself throws, a controlled error is returned — the empty reply is
 * deliberately NOT marked with a tutor-fallback-* code, so it can never be
 * mistaken for a successful local explanation. Never throws.
 */
function safeFallbackResponse(request: AnyTutorRequest, reason: string): TutorResponse {
  try {
    // D039: each lab has its own deterministic, circuit-aware local library.
    const local = isFreeLabTutorRequest(request) ? getFreeLabLocalExplanation(request) : getLocalExplanation(request);
    return { ...local, error: reason };
  } catch {
    return { reply: "", error: "tutor-error" };
  }
}

type StopOutcome<T> = { kind: "ok"; value: T } | { kind: "error" } | { kind: "stop" };

/**
 * Race an operation against the stop signal (timeout deadline OR retirement).
 * Rejections are absorbed here — classification happens via the retirement
 * and timedOut flags, never by inspecting exception types.
 */
function withStop<T>(operation: Promise<T>, stop: Promise<"stop">): Promise<StopOutcome<T>> {
  return Promise.race([
    operation.then(
      (value): StopOutcome<T> => ({ kind: "ok", value }),
      (): StopOutcome<T> => ({ kind: "error" })
    ),
    stop.then((): StopOutcome<T> => ({ kind: "stop" })),
  ]);
}

export function createTutorClient(options: TutorClientOptions = {}): TutorClientInstance {
  const fetchFn: FetchLike = options.fetchFn ?? ((input, init) => fetch(input, init));
  const timeoutMs = options.timeoutMs ?? TUTOR_REQUEST_TIMEOUT_MS;
  const cooldownMs = options.cooldownMs ?? TUTOR_COOLDOWN_MS;

  let inFlight: InFlight | null = null;
  let lastCompleted: { payloadKey: string; response: TutorResponse; at: number } | null = null;

  function ask(request: AnyTutorRequest, askOptions: AskOptions = {}): Promise<TutorResponse> {
    const validation = validateAnyTutorRequest(request);
    if (!validation.ok) {
      // Programming error: no safe local explanation exists for an invalid
      // request. Report it without any network call.
      return Promise.resolve({ reply: "", error: "tutor-invalid-request" });
    }
    const normalized = validation.value;
    const payloadKey = JSON.stringify(normalized);
    const signal = askOptions.signal;

    // Already-aborted callers are rejected before deduplication, cache lookup
    // and supersession — they must not receive a response (live or cached)
    // nor retire an active request.
    if (signal?.aborted) {
      return Promise.resolve({ reply: "", error: "tutor-cancelled" });
    }

    // Duplicate prevention: identical payload in flight → share the one
    // network operation (registerCaller gives each caller its own view).
    if (inFlight && inFlight.payloadKey === payloadKey) {
      return registerCaller(inFlight, signal);
    }

    // Resolve supersession BEFORE the cooldown cache. A pending older
    // request must be retired first, so its late response can never be
    // delivered live or overwrite the cache entry being served.
    if (inFlight) {
      retireEntry(inFlight, "superseded");
      inFlight = null;
    }

    // Cooldown: identical payload recently completed → cached response.
    if (
      lastCompleted &&
      lastCompleted.payloadKey === payloadKey &&
      Date.now() - lastCompleted.at < cooldownMs
    ) {
      return Promise.resolve(lastCompleted.response);
    }

    const entry: InFlight = {
      payloadKey,
      controller: new AbortController(),
      promise: null as unknown as Promise<TutorResponse>,
      retired: null,
      signalCallers: new Set(),
      silentCallers: 0,
      onRetire: new Set(),
    };

    const settle = (response: TutorResponse): TutorResponse => {
      if (inFlight === entry) inFlight = null;
      // Recheck retirement at final settlement and preserve the original
      // reason — a response landing after retirement is never delivered
      // or cached.
      if (entry.retired !== null) return { reply: "", error: retiredError(entry) };
      if (response.reply !== "") {
        lastCompleted = { payloadKey, response, at: Date.now() };
      }
      return response;
    };

    // Both settlement paths clear active state; an unexpected rejection
    // still yields a safe response (never a hung client), and a throwing
    // fallback library cannot prevent settle() — and thus cleanup — from
    // running, because safeFallbackResponse never throws.
    entry.promise = runRequest(normalized, entry, fetchFn, timeoutMs).then(
      settle,
      () => settle(safeFallbackResponse(normalized, "tutor-fallback-network"))
    );
    inFlight = entry;
    return registerCaller(entry, signal);
  }

  function cancel(): void {
    if (!inFlight) return;
    retireEntry(inFlight, "cancelled");
    inFlight = null;
  }

  /** Write-once retirement + notify watchers + abort of the network operation. */
  function retireEntry(entry: InFlight, reason: "superseded" | "cancelled"): void {
    if (entry.retired === null) {
      entry.retired = reason;
      for (const notify of entry.onRetire) notify();
    }
    entry.controller.abort();
  }

  /**
   * Per-caller view of a shared (deduplicated) request. A caller with an
   * AbortSignal gets independent cancellation: their abort resolves only
   * THEIR promise with tutor-cancelled (or the entry's ORIGINAL retirement
   * reason if it was already retired). The shared operation is aborted once
   * no interested caller remains (all signal callers cancelled and no
   * signal-less callers), or when the entry is superseded/explicitly
   * cancelled. Callers without a signal share the raw promise and keep the
   * operation alive.
   */
  function registerCaller(
    entry: InFlight,
    signal: AbortSignal | undefined
  ): Promise<TutorResponse> {
    if (!signal) {
      entry.silentCallers += 1;
      return entry.promise;
    }
    return new Promise<TutorResponse>((resolve) => {
      entry.signalCallers.add(signal);
      let finished = false;

      const detach = () => {
        signal.removeEventListener("abort", onAbort);
        entry.signalCallers.delete(signal);
      };
      const finish = (response: TutorResponse) => {
        if (finished) return;
        finished = true;
        detach();
        resolve(response);
      };
      const onAbort = () => {
        entry.signalCallers.delete(signal);
        if (
          entry.retired === null &&
          entry.signalCallers.size === 0 &&
          entry.silentCallers === 0
        ) {
          // Last interested caller gone: stop the shared operation.
          retireEntry(entry, "cancelled");
          if (inFlight === entry) inFlight = null;
        }
        // Preserve the original retirement reason over this caller's own
        // cancellation (e.g. superseded stays tutor-superseded).
        finish(
          entry.retired !== null
            ? { reply: "", error: retiredError(entry) }
            : { reply: "", error: "tutor-cancelled" }
        );
      };
      signal.addEventListener("abort", onAbort, { once: true });
      // Defensive rejection handler: entry.promise never rejects (its own
      // chain settles via safeFallbackResponse), but a handler here also
      // prevents floating unhandled rejections.
      entry.promise.then(
        (response) => finish(response),
        () => finish({ reply: "", error: "tutor-error" })
      );
    });
  }

  return { ask, cancel, isBusy: () => inFlight !== null };
}

async function runRequest(
  request: AnyTutorRequest,
  entry: InFlight,
  fetchFn: FetchLike,
  timeoutMs: number
): Promise<TutorResponse> {
  // One explicit deadline covering fetch AND response parsing. The timer
  // sets the flag before aborting, so classification never depends on
  // exception types, and requests settle on time even if the fetch
  // implementation ignores AbortSignal.
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<"stop">((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      entry.controller.abort();
      resolve("stop");
    }, timeoutMs);
  });

  // Intentional retirement (cancel/supersede) also stops the races, so
  // signal-ignoring fetch or JSON implementations cannot keep a retired
  // request pending until the timeout.
  const retiredSignal = new Promise<"stop">((resolve) => {
    if (entry.retired !== null) resolve("stop");
    else entry.onRetire.add(() => resolve("stop"));
  });
  const stop = Promise.race([deadline, retiredSignal]);

  try {
    // Same-origin only, redirects become network errors — enforce the
    // intended network boundary instead of trusting the endpoint to behave.
    const fetchOutcome = await withStop(
      fetchFn("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: entry.controller.signal,
        mode: "same-origin",
        redirect: "error",
      }),
      stop
    );
    if (entry.retired !== null) return { reply: "", error: retiredError(entry) };
    // Consult the timeout flag before classifying ANY outcome: a fetch that
    // won the race just as the deadline fired is still a timeout.
    if (timedOut) return safeFallbackResponse(request, "tutor-fallback-timeout");
    if (fetchOutcome.kind !== "ok") {
      // "error" is a network failure; "stop" with neither retirement nor
      // timedOut is impossible (stop only resolves from those two sources),
      // but fail safely rather than dereferencing it.
      return safeFallbackResponse(request, "tutor-fallback-network");
    }

    const response = fetchOutcome.value;
    if (!response.ok) {
      return safeFallbackResponse(request, `tutor-fallback-http-${response.status}`);
    }

    // A rejection or late arrival during response.json() must recheck
    // retirement first (intentional cancellation never becomes a fallback)
    // and the timeout flag before classifying parse failures.
    const parseOutcome = await withStop(response.json(), stop);
    if (entry.retired !== null) return { reply: "", error: retiredError(entry) };
    if (timedOut) return safeFallbackResponse(request, "tutor-fallback-timeout");
    if (parseOutcome.kind !== "ok") {
      return safeFallbackResponse(request, "tutor-fallback-invalid-json");
    }

    const validation = validateTutorResponse(parseOutcome.value);
    if (!validation.ok) {
      return safeFallbackResponse(request, "tutor-fallback-invalid-response");
    }
    // A remote response must not carry this client's error markers — it
    // would be misidentified as a locally generated fallback.
    if (isClientOnlyErrorMarker(validation.value.error)) {
      return safeFallbackResponse(request, "tutor-fallback-invalid-response");
    }
    return validation.value;
  } finally {
    // Deadline timer cleared on every settlement path.
    clearTimeout(timer);
  }
}

// --- Module-level default instance -------------------------------------------

const defaultClient = createTutorClient();

/**
 * Preserved public interface (contract with the Day-1 stub). Single-attempt
 * request with timeout and local fallback. For cancellation/dedupe control,
 * use createTutorClient() directly.
 */
export async function requestTutorExplanation(
  request: AnyTutorRequest
): Promise<TutorResponse> {
  return defaultClient.ask(request);
}

/** Cancels the default instance's in-flight request, if any. */
export function cancelTutorRequest(): void {
  defaultClient.cancel();
}
