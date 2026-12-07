/**
 * L2 (D039) — the browser TutorClient with Free Lab requests. The network
 * is mocked: these tests prove the client's behaviour, not live ILMU access.
 */
import { describe, expect, it, vi } from "vitest";
import { createTutorClient, isLocalFallback } from "./TutorClient";
import { validateAnyTutorRequest, validateTutorRequest } from "./tutorValidation";
import type { FreeLabTutorRequest, TutorRequest } from "../types/tutor";
import { getFreeLabLocalExplanation } from "../freeLab/tutor/localTutor";

const REQ: FreeLabTutorRequest = {
  lab: "free-lab",
  language: "en",
  intent: "find-problems",
  circuit: {
    components: [
      { id: "c1", type: "SWITCH", label: "SW 1", value: 0 },
      { id: "c2", type: "NOT", label: "NOT 1" },
      { id: "c3", type: "LED", label: "LED 1" },
    ],
    connections: [{ from: "c2", to: "c3", port: "in1" }],
  },
};
const GUIDED: TutorRequest = {
  language: "ms",
  intent: "explain-state",
  objectiveId: "run-tests",
  gate1: "AND",
  gate2: "XOR",
  inputA: 0,
  inputB: 1,
  andOutput: 0,
  finalOutput: 1,
};

const ok = (reply: string) =>
  new Response(JSON.stringify({ reply, model: "ilmu-glm-5.3-flash" }), { status: 200, headers: { "Content-Type": "application/json" } });

describe("shared validator: both lab variants", () => {
  it("routes by the lab field and leaves Guided Lab validation unchanged", () => {
    expect(validateAnyTutorRequest(GUIDED)).toEqual(validateTutorRequest(GUIDED));
    expect(validateAnyTutorRequest(REQ).ok).toBe(true);
    expect(validateAnyTutorRequest({ ...GUIDED, lab: "free-lab" })).toMatchObject({ ok: false });
    expect(validateAnyTutorRequest({ ...GUIDED, extra: 1 })).toEqual({ ok: false, error: "unsupported-field" });
  });
});

describe("TutorClient with Free Lab requests", () => {
  it("sends only the structural snapshot to the same-origin endpoint and shows a live reply", async () => {
    const fetchFn = vi.fn(async () => ok("NOT 1 has no input wire."));
    const response = await createTutorClient({ fetchFn }).ask(REQ);
    expect(response).toEqual({ reply: "NOT 1 has no input wire.", model: "ilmu-glm-5.3-flash" });
    expect(isLocalFallback(response)).toBe(false);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/tutor");
    expect(init).toMatchObject({ method: "POST", mode: "same-origin", redirect: "error" });
    const body = JSON.parse(String(init.body));
    expect(Object.keys(body).sort()).toEqual(["circuit", "intent", "lab", "language"]);
    expect(String(init.body)).not.toMatch(/landmark|video|image|position|signal/i);
  });

  it.each([
    ["missing credentials (503)", async () => new Response(JSON.stringify({ error: "tutor-unavailable" }), { status: 503 }), "tutor-fallback-http-503"],
    ["rate limit exhausted (429)", async () => new Response(JSON.stringify({ error: "tutor-rate-limited" }), { status: 429 }), "tutor-fallback-http-429"],
    ["network error", async () => { throw new TypeError("offline"); }, "tutor-fallback-network"],
    ["provider garbage", async () => new Response("not json", { status: 200 }), "tutor-fallback-invalid-json"],
  ])("falls back to the circuit-aware local tutor on %s", async (_name, fetchImpl, reason) => {
    const response = await createTutorClient({ fetchFn: vi.fn(fetchImpl) as never }).ask(REQ);
    expect(response.error).toBe(reason);
    expect(isLocalFallback(response)).toBe(true);
    expect(response.reply).toBe(getFreeLabLocalExplanation(REQ).reply);
    expect(response.reply).toContain("NOT 1 input");
  });

  it("falls back on timeout", async () => {
    vi.useFakeTimers();
    try {
      const pending = createTutorClient({ fetchFn: () => new Promise<Response>(() => {}), timeoutMs: 50 }).ask(REQ);
      await vi.advanceTimersByTimeAsync(60);
      const response = await pending;
      expect(response.error).toBe("tutor-fallback-timeout");
      expect(response.reply).toContain("LED 1");
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses an invalid Free Lab request without any network call", async () => {
    const fetchFn = vi.fn(async () => ok("x"));
    const bad = { ...REQ, circuit: { ...REQ.circuit, connections: [{ from: "c3", to: "c2", port: "in1" }] } };
    expect(await createTutorClient({ fetchFn }).ask(bad as FreeLabTutorRequest)).toEqual({ reply: "", error: "tutor-invalid-request" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("cancels: leaving the lab drops the pending answer", async () => {
    const client = createTutorClient({ fetchFn: () => new Promise<Response>(() => {}) });
    const pending = client.ask(REQ);
    client.cancel();
    expect(await pending).toEqual({ reply: "", error: "tutor-cancelled" });
  });

  it("supersedes an older question about a different circuit", async () => {
    let release!: (r: Response) => void;
    const fetchFn = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockImplementationOnce(() => new Promise<Response>((r) => (release = r)))
      .mockImplementationOnce(async () => ok("second"));
    const client = createTutorClient({ fetchFn });
    const first = client.ask(REQ);
    const changed: FreeLabTutorRequest = {
      ...REQ,
      circuit: { ...REQ.circuit, connections: [...REQ.circuit.connections, { from: "c1", to: "c2", port: "in1" }] },
    };
    const second = client.ask(changed);
    release(ok("first"));
    expect(await first).toEqual({ reply: "", error: "tutor-superseded" });
    expect((await second).reply).toBe("second");
  });

  it("still serves Guided Lab requests with the Guided Lab fallback", async () => {
    const response = await createTutorClient({ fetchFn: vi.fn(async () => new Response("", { status: 503 })) }).ask(GUIDED);
    expect(response.error).toBe("tutor-fallback-http-503");
    expect(response.reply.length).toBeGreaterThan(0);
    expect(response.reply).not.toContain("NOT 1");
  });
});
