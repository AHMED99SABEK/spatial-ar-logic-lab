import { describe, expect, it, vi } from "vitest";
import {
  createTutorClient,
  isLocalFallback,
  requestTutorExplanation,
  TUTOR_REQUEST_TIMEOUT_MS,
} from "./TutorClient";
import type { TutorRequest, TutorResponse } from "../types/tutor";
import { getLocalExplanation } from "../logic/LocalTutor";
import { type TutorRequest as MockedTutorRequest } from "../types/tutor";

/**
 * Controllable local-fallback library: delegates to the real implementation
 * unless `throwing` is set, letting one test exercise a failing fallback
 * library without affecting the rest of the file (ESM exports are
 * read-only, so the module must be mocked instead of monkey-patched).
 */
const localTutorState = vi.hoisted(() => ({ throwing: false }));
vi.mock("../logic/LocalTutor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../logic/LocalTutor")>();
  return {
    ...actual,
    getLocalExplanation: (request: MockedTutorRequest) => {
      if (localTutorState.throwing) {
        throw new Error("fallback library exploded");
      }
      return actual.getLocalExplanation(request);
    },
  };
});

const VALID: TutorRequest = {
  language: "en",
  intent: "explain-state",
  objectiveId: "run-tests",
  gate1: "AND",
  gate2: "XOR",
  inputA: 1,
  inputB: 1,
  andOutput: 1,
  finalOutput: 0,
};

const OTHER: TutorRequest = { ...VALID, intent: "step-help" };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validLiveResponse(): TutorResponse {
  return { reply: "Set A=1 and B=1 to start.", model: "test-model" };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Fetch mock that hangs until aborted (then rejects like a real fetch). */
function hangingFetch() {
  return vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(abortError()));
      })
  );
}

/** Fetch mock that rejects on the next tick. */
function failingFetch(reason: Error) {
  return vi.fn(() => Promise.reject(reason));
}

/** Build an AbortError like browsers produce from AbortController. */
function abortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}

describe("TutorClient — successful responses", () => {
  it("resolves a validated live response untouched", async () => {
    const live = validLiveResponse();
    const fetchFn = vi.fn(async () => jsonResponse(live));
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response).toEqual(live);
    expect(isLocalFallback(response)).toBe(false);
  });

  it("sends a canonical same-origin POST with JSON body", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(validLiveResponse()));
    const client = createTutorClient({ fetchFn });
    await client.ask(VALID);
    expect(fetchFn).toHaveBeenCalledOnce();
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/tutor");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body as string)).toEqual(VALID);
  });

  it("rejects an invalid request without any network call", async () => {
    const fetchFn = vi.fn();
    const client = createTutorClient({ fetchFn });
    const response = await client.ask({ ...VALID, intent: "nonsense" as never });
    expect(response).toEqual({ reply: "", error: "tutor-invalid-request" });
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("TutorClient — failure modes fall back locally", () => {
  it("network failure → local fallback reply with reason", async () => {
    const fetchFn = failingFetch(new TypeError("Failed to fetch"));
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response.reply).toBe(getLocalExplanation(VALID).reply);
    expect(response.error).toBe("tutor-fallback-network");
    expect(isLocalFallback(response)).toBe(true);
  });

  it("HTTP 503 → local fallback with HTTP reason", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ error: "tutor-unavailable" }, 503));
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-http-503");
    expect(response.reply).not.toBe("");
    expect(isLocalFallback(response)).toBe(true);
  });

  it("malformed response JSON → local fallback", async () => {
    const fetchFn = vi.fn(
      async () => new Response("not json", { status: 200, headers: { "Content-Type": "application/json" } })
    );
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-invalid-json");
    expect(response.reply).not.toBe("");
  });

  it("response body violating the contract → local fallback", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ model: "m" }));
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-invalid-response");
    expect(response.reply).not.toBe("");
  });

  it("timeout → local fallback, exactly one fetch attempt, no retry", async () => {
    const fetchFn = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(abortError()));
        })
    );
    const client = createTutorClient({ fetchFn, timeoutMs: 20 });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-timeout");
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it("the default timeout constant is exported for the contract", () => {
    expect(TUTOR_REQUEST_TIMEOUT_MS).toBe(8000);
  });
});

describe("TutorClient — intentional cancellation", () => {
  it("cancel() resolves with tutor-cancelled and NO fallback reply", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const pending = client.ask(VALID);
    client.cancel();
    const response = await pending;
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(isLocalFallback(response)).toBe(false);
  });

  it("a pre-aborted caller signal resolves with tutor-cancelled", async () => {
    const fetchFn = vi.fn();
    const client = createTutorClient({ fetchFn });
    const controller = new AbortController();
    controller.abort();
    const response = await client.ask(VALID, { signal: controller.signal });
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("aborting the caller signal mid-flight cancels without fallback", async () => {
    const fetchFn = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(abortError()));
        })
    );
    const client = createTutorClient({ fetchFn });
    const controller = new AbortController();
    const pending = client.ask(VALID, { signal: controller.signal });
    controller.abort();
    const response = await pending;
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
  });
});

describe("TutorClient — duplicate requests and stale protection", () => {
  it("identical payload in flight → same promise, exactly one fetch", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const first = client.ask(VALID);
    const second = client.ask(VALID);
    expect(second).toBe(first);
    client.cancel();
    await first;
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it("busy() reflects in-flight state", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    expect(client.isBusy()).toBe(false);
    const pending = client.ask(VALID);
    expect(client.isBusy()).toBe(true);
    client.cancel();
    await pending;
    expect(client.isBusy()).toBe(false);
  });

  it("new payload supersedes the old one (stale guard, no fallback overwrite)", async () => {
    const seenSignals: AbortSignal[] = [];
    const fetchFn = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          seenSignals.push(init.signal as AbortSignal);
          init.signal?.addEventListener("abort", () => reject(abortError()));
        })
    );
    const client = createTutorClient({ fetchFn });
    const old = client.ask(VALID);
    const fresh = client.ask(OTHER);
    // Old was aborted by supersession; fresh still hangs — cancel it to settle.
    client.cancel();
    const [oldResponse, freshResponse] = await Promise.all([old, fresh]);
    expect(oldResponse).toEqual({ reply: "", error: "tutor-superseded" });
    expect(freshResponse).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(seenSignals[0].aborted).toBe(true);
    // Fresh request was only aborted by the explicit cancel() AFTER it started.
    expect(seenSignals[1].aborted).toBe(true);
    // Exactly two fetches: no duplicate provider request.
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("a superseded request whose fetch resolves late returns the stale marker, not its reply", async () => {
    // Fresh (second) request resolves with a live reply; old one hangs until aborted.
    const liveReply = deferred<Response>();
    const fetchFn = vi.fn((_url: string, init: RequestInit) => {
      if (fetchFn.mock.calls.length === 1) {
        return new Promise<Response>((_res, reject) => {
          init.signal?.addEventListener("abort", () => reject(abortError()));
        });
      }
      return liveReply.promise;
    });
    const client = createTutorClient({ fetchFn });
    const oldPromise = client.ask(VALID);
    const freshPromise = client.ask(OTHER);

    // The fresh fetch resolves — the old one was already aborted (superseded).
    liveReply.resolve(jsonResponse(validLiveResponse()));
    const [oldResponse, freshResponse] = await Promise.all([oldPromise, freshPromise]);
    expect(oldResponse).toEqual({ reply: "", error: "tutor-superseded" });
    expect(freshResponse).toEqual(validLiveResponse());
  });

  it("cooldown: identical payload right after completion returns cached response", async () => {
    const live = validLiveResponse();
    const fetchFn = vi.fn(async () => jsonResponse(live));
    const client = createTutorClient({ fetchFn, cooldownMs: 60_000 });
    await client.ask(VALID);
    const second = await client.ask(VALID);
    expect(second).toEqual(live);
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it("cooldown expiry re-issues the request", async () => {
    vi.useFakeTimers();
    try {
      const live = validLiveResponse();
      const fetchFn = vi.fn(async () => jsonResponse(live));
      const client = createTutorClient({ fetchFn, cooldownMs: 50 });
      await client.ask(VALID);
      vi.advanceTimersByTime(51);
      await client.ask(VALID);
      expect(fetchFn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fallback responses are cached by cooldown too (one provider attempt only)", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ error: "tutor-unavailable" }, 503));
    const client = createTutorClient({ fetchFn, cooldownMs: 60_000 });
    const first = await client.ask(VALID);
    const second = await client.ask(VALID);
    expect(second).toEqual(first);
    expect(fetchFn).toHaveBeenCalledOnce();
  });
});

describe("TutorClient — preserved module-level API", () => {
  it("requestTutorExplanation works with timeout + fallback", async () => {
    const live = validLiveResponse();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => jsonResponse(live)) as typeof fetch;
    try {
      const response = await requestTutorExplanation(VALID);
      expect(response).toEqual(live);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

// --- Review A regression tests (C-01 … C-08, V-01) ---------------------------

/** Fetch mock whose Response body parsing hangs until the fetch signal aborts. */
function hangingJsonFetch() {
  return vi.fn(
    async (_url: string, init: RequestInit) =>
      ({
        ok: true,
        json: () =>
          new Promise<unknown>((_res, reject) => {
            (init.signal as AbortSignal)?.addEventListener("abort", () => reject(abortError()));
          }),
      }) as unknown as Response
  );
}

describe("Review A — C-01: cancellation during response.json()", () => {
  it("abort while the body parses yields tutor-cancelled, NOT a fallback", async () => {
    const fetchFn = hangingJsonFetch();
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    const pending = client.ask(VALID);
    // Let the fetch settle so the client is awaiting response.json().
    await Promise.resolve();
    await Promise.resolve();
    client.cancel();
    const response = await pending;
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(isLocalFallback(response)).toBe(false);
  });
});

describe("Review A — C-02: pre-aborted callers", () => {
  it("pre-aborted caller gets tutor-cancelled without a fetch", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(validLiveResponse()));
    const client = createTutorClient({ fetchFn });
    const controller = new AbortController();
    controller.abort();
    const response = await client.ask(VALID, { signal: controller.signal });
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("pre-aborted caller cannot join an in-flight deduplicated request", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const first = client.ask(VALID); // starts the shared operation
    const controller = new AbortController();
    controller.abort();
    const second = await client.ask(VALID, { signal: controller.signal });
    expect(second).toEqual({ reply: "", error: "tutor-cancelled" });
    // Shared operation still alive for the first caller.
    const raced = await Promise.race([
      first,
      new Promise<TutorResponse>((r) => setTimeout(() => r({ reply: "pending" }), 10)),
    ]);
    expect(raced).toEqual({ reply: "pending" });
    client.cancel();
    await first;
  });

  it("pre-aborted caller does not receive a cooldown-cached response", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(validLiveResponse()));
    const client = createTutorClient({ fetchFn, cooldownMs: 60_000 });
    await client.ask(VALID); // populates the cache
    const controller = new AbortController();
    controller.abort();
    const response = await client.ask(VALID, { signal: controller.signal });
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
  });

  it("pre-aborted caller cannot supersede an active request", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const active = client.ask(VALID);
    const controller = new AbortController();
    controller.abort();
    await client.ask(OTHER, { signal: controller.signal });
    // The active VALID request must NOT have been superseded/aborted.
    const raced = await Promise.race([
      active.then(() => "settled"),
      new Promise<string>((r) => setTimeout(() => r("still-pending"), 10)),
    ]);
    expect(raced).toBe("still-pending");
    client.cancel();
    await active;
  });
});

describe("Review A — C-03: supersession resolved before the cooldown cache", () => {
  it("cached A served while B pending: B's late reply must not overwrite the A cache", async () => {
    const bReply = deferred<Response>();
    const fetchFn = vi.fn((_url: string, init: RequestInit) => {
      if (fetchFn.mock.calls.length === 1) {
        return new Promise<Response>((_res, reject) => {
          (init.signal as AbortSignal).addEventListener("abort", () => reject(abortError()));
        });
      }
      return bReply.promise;
    });
    const client = createTutorClient({ fetchFn, cooldownMs: 60_000 });

    // 1. First A request is cancelled; the next one completes live.
    const firstA = client.ask(VALID);
    client.cancel();
    await firstA;
    fetchFn.mockImplementationOnce(async () => jsonResponse(validLiveResponse()));
    const cachedA = await client.ask(VALID);
    expect(cachedA).toEqual(validLiveResponse());

    // 2. Ask B (different payload) — in flight, hanging on bReply.
    const bPromise = client.ask(OTHER);

    // 3. Ask A again — served from the cooldown cache, but the pending B is
    // SUPERSEDED first (C-03 ordering): its late response can never be
    // delivered live or overwrite the cached A entry.
    const aAgain = await client.ask(VALID);
    expect(aAgain).toEqual(validLiveResponse());

    // 4. B's late reply resolves as superseded — empty, not delivered, and
    // the cache keeps serving A.
    bReply.resolve(jsonResponse({ reply: "OUTDATED B REPLY", model: "m" }));
    const bResponse = await bPromise;
    expect(bResponse).toEqual({ reply: "", error: "tutor-superseded" });

    // 5. A is still the cached response within cooldown.
    const aThird = await client.ask(VALID);
    expect(aThird).toEqual(validLiveResponse());
  });
});

describe("Review A — C-04: independent caller cancellation on deduped requests", () => {
  it("one caller cancelling does not cancel the shared operation for others", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const callerA = new AbortController();
    const callerB = new AbortController();
    const first = client.ask(VALID, { signal: callerA.signal });
    const second = client.ask(VALID, { signal: callerB.signal });

    callerA.abort(); // only caller A leaves
    const aResponse = await first;
    expect(aResponse).toEqual({ reply: "", error: "tutor-cancelled" });

    // Caller B still owns a live shared operation.
    const raced = await Promise.race([
      second.then(() => "settled"),
      new Promise<string>((r) => setTimeout(() => r("still-pending"), 10)),
    ]);
    expect(raced).toBe("still-pending");

    callerB.abort();
    const bResponse = await second;
    expect(bResponse).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(client.isBusy()).toBe(false);
  });

  it("shared operation aborts when the last signal caller cancels", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const caller = new AbortController();
    const pending = client.ask(VALID, { signal: caller.signal });
    caller.abort();
    const response = await pending;
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(client.isBusy()).toBe(false);
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it("a signal-less caller keeps the shared operation alive after signal callers cancel", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const caller = new AbortController();
    const signalled = client.ask(VALID, { signal: caller.signal });
    const silent = client.ask(VALID);
    caller.abort();
    const signalledResponse = await signalled;
    expect(signalledResponse).toEqual({ reply: "", error: "tutor-cancelled" });
    // Silent caller's request is still in flight.
    expect(client.isBusy()).toBe(true);
    client.cancel();
    await silent;
  });
});

describe("Review A — C-05: explicit deadline across fetch and parsing", () => {
  it("fetch that ignores AbortSignal still times out via the deadline race", async () => {
    const fetchFn = vi.fn(() => new Promise<Response>(() => { /* hangs forever */ }));
    const client = createTutorClient({ fetchFn, timeoutMs: 25 });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-timeout");
    expect(response.reply).not.toBe("");
    expect(client.isBusy()).toBe(false);
  });

  it("slow response.json() exceeding the deadline yields timeout fallback", async () => {
    const fetchFn = vi.fn(
      async () =>
        ({
          ok: true,
          json: () => new Promise<unknown>((resolve) => {
            setTimeout(() => resolve({ reply: "late", model: "m" }), 2000);
          }),
        }) as unknown as Response
    );
    const client = createTutorClient({ fetchFn, timeoutMs: 25 });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-timeout");
    expect(response.reply).not.toBe("");
  });

  it("rejections during fetch are classified without relying on exception types", async () => {
    const fetchFn = failingFetch(new Error("opaque network failure"));
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-network");
    expect(isLocalFallback(response)).toBe(true);
  });
});

describe("Review A — C-06: write-once retirement and settlement recheck", () => {
  it("late live response after supersession is replaced with the stale marker", async () => {
    const bReply = deferred<Response>();
    const fetchFn = vi.fn((_url: string, init: RequestInit) => {
      if (fetchFn.mock.calls.length === 1) {
        return new Promise<Response>((_res, reject) => {
          (init.signal as AbortSignal).addEventListener("abort", () => reject(abortError()));
        });
      }
      return bReply.promise;
    });
    const client = createTutorClient({ fetchFn });
    const old = client.ask(VALID);
    const fresh = client.ask(OTHER);
    bReply.resolve(jsonResponse(validLiveResponse()));
    const [oldResponse, freshResponse] = await Promise.all([old, fresh]);
    expect(oldResponse).toEqual({ reply: "", error: "tutor-superseded" });
    expect(freshResponse).toEqual(validLiveResponse());
  });

  it("cancel() is idempotent and preserves the first retirement reason", async () => {
    const fetchFn = hangingFetch();
    const client = createTutorClient({ fetchFn });
    const pending = client.ask(VALID);
    client.cancel();
    client.cancel();
    const response = await pending;
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
  });
});

describe("Review A — C-07: fetch security options", () => {
  it("requests carry mode: same-origin and redirect: error", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(validLiveResponse()));
    const client = createTutorClient({ fetchFn });
    await client.ask(VALID);
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.mode).toBe("same-origin");
    expect(init.redirect).toBe("error");
  });
});

describe("Review A — C-08: cleanup on unexpected rejection", () => {
  it("unexpected runner rejection still clears busy state and returns fallback", async () => {
    const fetchFn = vi.fn(() => Promise.reject("string rejection"));
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-network");
    expect(response.reply).not.toBe("");
    expect(client.isBusy()).toBe(false);
  });

  it("the client stays usable after an unexpected rejection", async () => {
    const fetchFn = vi.fn()
      .mockImplementationOnce(() => Promise.reject("boom"))
      .mockImplementationOnce(async () => jsonResponse(validLiveResponse()));
    const client = createTutorClient({ fetchFn });
    await client.ask(VALID);
    const second = await client.ask(OTHER);
    expect(second).toEqual(validLiveResponse());
  });
});

describe("Review A — V-01: remote responses carrying client-only markers", () => {
  it("a 200 response with a tutor-fallback-* error is not identified as a remote one", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({ reply: "malicious reply", error: "tutor-fallback-network" })
    );
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    // The remote marker was rejected; the client produced its own fallback.
    expect(response.error).toBe("tutor-fallback-invalid-response");
    expect(response.reply).toBe(getLocalExplanation(VALID).reply);
    expect(response.reply).not.toBe("malicious reply");
  });

  it("a 200 response with tutor-cancelled marker is rejected too", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({ reply: "x", error: "tutor-cancelled" })
    );
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-invalid-response");
  });

  it("a 200 response with a benign error string passes through", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse({ reply: "ok", error: "some-remote-note" })
    );
    const client = createTutorClient({ fetchFn });
    const response = await client.ask(VALID);
    expect(response).toEqual({ reply: "ok", error: "some-remote-note" });
    expect(isLocalFallback(response)).toBe(false);
  });
});

// --- Review A final corrections: regression tests ------------------------------

/**
 * Fetch mock that NEVER settles on its own and NEVER observes the abort
 * signal — the hardest case for retirement/timeout propagation.
 */
function signalIgnoringFetch() {
  return vi.fn(() => new Promise<Response>(() => { /* ignores everything */ }));
}

/**
 * Fetch mock whose Response.json() never settles and never observes the
 * abort signal. The fetch itself resolves immediately.
 */
function signalIgnoringJsonFetch() {
  return vi.fn(async () => {
    return { ok: true, json: () => new Promise<unknown>(() => { /* hangs */ }) } as unknown as Response;
  });
}

/**
 * Await until `predicate` is truthy (bounded), replacing sleep-based timing
 * assumptions with condition-based synchronization.
 */
async function until(predicate: () => boolean, what: string, maxMs = 500): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > maxMs) throw new Error(`timeout waiting for: ${what}`);
    await new Promise<void>((r) => setTimeout(r, 5));
  }
}

describe("Final — retirement races against signal-ignoring operations", () => {
  it("cancel() settles a signal-ignoring fetch promptly (not via timeout)", async () => {
    const fetchFn = signalIgnoringFetch();
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    const pending = client.ask(VALID);
    client.cancel();
    // Prompt settlement well before the 5s timeout proves the retirement
    // race worked, not the timer.
    const response = await Promise.race([
      pending,
      new Promise<TutorResponse>((r) => setTimeout(() => r({ reply: "TOO-SLOW" }), 500)),
    ]);
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
    expect(client.isBusy()).toBe(false);
  });

  it("superseding settles a signal-ignoring fetch promptly as tutor-superseded", async () => {
    const fetchFn = signalIgnoringFetch();
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    const old = client.ask(VALID);
    // Second ask (different payload) supersedes the first; it also hangs on
    // the same mock, so cancel it to settle the test cleanly.
    const fresh = client.ask(OTHER);
    const oldResponse = await Promise.race([
      old,
      new Promise<TutorResponse>((r) => setTimeout(() => r({ reply: "TOO-SLOW" }), 500)),
    ]);
    expect(oldResponse).toEqual({ reply: "", error: "tutor-superseded" });
    client.cancel();
    const freshResponse = await fresh;
    expect(freshResponse).toEqual({ reply: "", error: "tutor-cancelled" });
  });

  it("cancel() settles a signal-ignoring response.json() promptly", async () => {
    const fetchFn = signalIgnoringJsonFetch();
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    const pending = client.ask(VALID);
    // Explicitly wait until the client has called fetch (and let it settle),
    // so cancellation lands while response.json() is being awaited.
    await until(() => fetchFn.mock.calls.length === 1, "fetch call");
    await new Promise<void>((r) => setTimeout(r, 0));
    client.cancel();
    const response = await Promise.race([
      pending,
      new Promise<TutorResponse>((r) => setTimeout(() => r({ reply: "TOO-SLOW" }), 500)),
    ]);
    expect(response).toEqual({ reply: "", error: "tutor-cancelled" });
  });

  it("superseding settles a signal-ignoring response.json() as tutor-superseded", async () => {
    const fetchFn = signalIgnoringJsonFetch();
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    const old = client.ask(VALID);
    await until(() => fetchFn.mock.calls.length >= 1, "first fetch call");
    await new Promise<void>((r) => setTimeout(r, 0));
    // A different payload supersedes while the first is stuck in json().
    const fresh = client.ask(OTHER);
    const oldResponse = await Promise.race([
      old,
      new Promise<TutorResponse>((r) => setTimeout(() => r({ reply: "TOO-SLOW" }), 500)),
    ]);
    expect(oldResponse).toEqual({ reply: "", error: "tutor-superseded" });
    client.cancel();
    await fresh;
  });
});

describe("Final — timeout flag consulted before outcome classification", () => {
  it("json() rejecting AFTER the deadline is classified as timeout, not invalid-json", async () => {
    // json() rejects a tick AFTER the 25ms timeout fires (not via abort signal).
    const fetchFn = vi.fn(async () => {
      return {
        ok: true,
        json: () =>
          new Promise<unknown>((_res, reject) => {
            setTimeout(() => reject(new Error("late parse failure")), 60);
          }),
      } as unknown as Response;
    });
    const client = createTutorClient({ fetchFn, timeoutMs: 25 });
    const response = await client.ask(VALID);
    // The rejection arrived after the deadline → timeout classification.
    expect(response.error).toBe("tutor-fallback-timeout");
    expect(isLocalFallback(response)).toBe(true);
  });

  it("json() rejecting BEFORE any deadline/retirement is invalid-json", async () => {
    // A parse rejection that is genuinely neither timeout nor retirement.
    const fetchFn = vi.fn(async () => {
      return {
        ok: true,
        json: () => Promise.reject(new TypeError("broken body stream")),
      } as unknown as Response;
    });
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-invalid-json");
    expect(isLocalFallback(response)).toBe(true);
  });

  it("a successful fetch outcome winning just after the deadline is a timeout", async () => {
    // fetch resolves with a valid response AFTER the 25ms deadline fired.
    const fetchFn = vi.fn(() =>
      new Promise<Response>((resolve) => {
        setTimeout(() => resolve(jsonResponse(validLiveResponse())), 60);
      })
    );
    const client = createTutorClient({ fetchFn, timeoutMs: 25 });
    const response = await client.ask(VALID);
    expect(response.error).toBe("tutor-fallback-timeout");
    expect(response.reply).not.toBe(validLiveResponse().reply);
  });
});

describe("Final — per-caller views preserve the original retirement reason", () => {
  it("a caller aborting AFTER the entry was superseded receives tutor-superseded", async () => {
    // Signal-ignoring fetch: supersession settles the runner, but the first
    // caller's own view must still resolve with the ORIGINAL reason when
    // their signal aborts afterwards.
    const fetchFn = signalIgnoringFetch();
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    const caller = new AbortController();
    const first = client.ask(VALID, { signal: caller.signal });
    // Supersede via a different payload — settles the old runner.
    const fresh = client.ask(OTHER);
    const oldRunnerSettled = until(
      () => client.isBusy() === false || true,
      "runner settlement"
    );
    // Give the supersession a tick to mark the entry, THEN abort the caller.
    await oldRunnerSettled;
    await new Promise<void>((r) => setTimeout(r, 0));
    caller.abort();
    // Clean up the superseding request (same hanging mock).
    client.cancel();
    const [firstResponse, freshResponse] = await Promise.all([first, fresh]);
    // First caller gets the ORIGINAL reason (superseded), not cancelled.
    expect(firstResponse).toEqual({ reply: "", error: "tutor-superseded" });
    expect(freshResponse).toEqual({ reply: "", error: "tutor-cancelled" });
  });
});

describe("Final — fallback library failure and recovery", () => {
  it("a throwing getLocalExplanation yields controlled tutor-error, clears busy state, and the client recovers", async () => {
    const fetchFn = failingFetch(new TypeError("Failed to fetch"));
    const client = createTutorClient({ fetchFn, timeoutMs: 5000 });
    localTutorState.throwing = true;
    try {
      const response = await client.ask(VALID);
      // Controlled error, empty reply NOT marked as a local fallback.
      expect(response).toEqual({ reply: "", error: "tutor-error" });
      expect(isLocalFallback(response)).toBe(false);
      // Cleanup happened despite the throw.
      expect(client.isBusy()).toBe(false);
    } finally {
      localTutorState.throwing = false;
    }

    // Recovery: with the library working again, the SAME client serves a
    // real local fallback on the next failure.
    const response2 = await client.ask(VALID);
    expect(response2.reply).toBe(getLocalExplanation(VALID).reply);
    expect(response2.error).toBe("tutor-fallback-network");
    expect(isLocalFallback(response2)).toBe(true);
  });
});

