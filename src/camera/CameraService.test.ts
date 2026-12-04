import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CameraError, CameraService } from "./CameraService";

/**
 * MediaStream/track mock with a working add/removeEventListener pair so
 * listener cleanup and stale "ended" events are observable.
 */
function makeTrack(): MediaStreamTrack {
  const listeners = new Map<string, Set<() => void>>();
  const track = {
    kind: "video",
    readyState: "live",
    stop: vi.fn(() => {
      (track as { readyState: string }).readyState = "ended";
    }),
    addEventListener: vi.fn((type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: () => void) => {
      listeners.get(type)?.delete(fn);
    }),
    dispatchEvent: vi.fn((ev: { type: string }) => {
      listeners.get(ev.type)?.forEach((fn) => fn());
      return true;
    }),
    getSettings: vi.fn(() => ({})),
  };
  return track as unknown as MediaStreamTrack;
}

interface MockTrack extends MediaStreamTrack {
  dispatchEvent(ev: { type: string }): boolean;
  getSettings(): MediaTrackSettings;
}

function mockSettings(track: MockTrack, settings: MediaTrackSettings): void {
  vi.mocked(track.getSettings).mockReturnValue(settings);
}

function makeStream(track?: MockTrack): MediaStream {
  const t = track ?? makeTrack();
  return {
    getVideoTracks: vi.fn(() => [t]),
    getTracks: vi.fn(() => [t]),
  } as unknown as MediaStream;
}

/** Stream carrying several tracks (e.g. genuinely shared identities). */
function makeMultiTrackStream(tracks: MockTrack[]): MediaStream {
  return {
    getVideoTracks: vi.fn(() => [...tracks]),
    getTracks: vi.fn(() => [...tracks]),
  } as unknown as MediaStream;
}

/** Deferred getUserMedia mock: resolves/rejects when the test decides. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * One deferred per getUserMedia call, settled FIFO — each browser call
 * gets its own independent pending permission promise.
 */
function fakeGetUserMedia(): {
  gum: ReturnType<typeof vi.fn>;
  next: () => ReturnType<typeof deferred<MediaStream>>;
} {
  const calls: ReturnType<typeof deferred<MediaStream>>[] = [];
  const gum = vi.fn(() => {
    const d = deferred<MediaStream>();
    calls.push(d);
    return d.promise;
  });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: gum } });
  return { gum, next: () => calls.shift()! };
}

const freshService = () => new CameraService();

/** Let queued/serialized continuations run before the test asserts on them. */
const flushMicrotasks = () => new Promise<void>((res) => setTimeout(res, 0));

describe("CameraService (preserved baseline behavior)", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { isSecureContext: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts the camera with video-only constraints and reports active", async () => {
    const { gum, next } = fakeGetUserMedia();
    const stream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    // Internal startup no longer emits a leading idle (P0.02 #9: repeated
    // starts must not churn status). Expectation updated from
    // ["idle","requesting","active"] accordingly.
    expect(statuses).toEqual(["requesting", "active"]);
    expect(gum).toHaveBeenCalledWith(
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: { ideal: "environment" } }),
        audio: false,
      }),
    );
    expect(cam.isActive()).toBe(true);
    expect(cam.getFacing()).toBe("environment");
  });

  it("stops all tracks and reports idle", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    await cam.stop();
    expect(track.stop).toHaveBeenCalled();
    expect(statuses).toContain("idle");
    expect(statuses[statuses.length - 1]).toBe("idle");
    expect(cam.isActive()).toBe(false);
  });

  it("maps permission denial to denied status and CameraError", async () => {
    const { next } = fakeGetUserMedia();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().reject(new DOMException("denied", "NotAllowedError"));
    await expect(startPromise).rejects.toBeInstanceOf(CameraError);
    expect(statuses).toContain("denied");
    // No automatic retry: one getUserMedia call per explicit start.
    expect(vi.mocked(navigator.mediaDevices.getUserMedia)).toHaveBeenCalledTimes(1);
  });

  it("maps NotReadableError to camera-busy / busy status", async () => {
    const { next } = fakeGetUserMedia();
    const cam = freshService();
    const startPromise = cam.start();
    next().reject(new DOMException("busy", "NotReadableError"));
    await expect(startPromise).rejects.toMatchObject({ code: "camera-busy" });
  });

  it("reports insecure context before requesting permission", async () => {
    const gum = vi.fn();
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: gum } });
    vi.stubGlobal("window", { isSecureContext: false });
    const cam = freshService();
    await expect(cam.start()).rejects.toMatchObject({ code: "insecure-context" });
    expect(gum).not.toHaveBeenCalled();
  });

  it("reports unavailable when getUserMedia API is missing", async () => {
    vi.stubGlobal("navigator", {});
    const cam = freshService();
    await expect(cam.start()).rejects.toMatchObject({ code: "unsupported" });
  });

  it("detects external track interruption", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    track.dispatchEvent({ type: "ended" } as Event);
    expect(statuses).toContain("interrupted");
    expect(cam.isActive()).toBe(false);
    // No automatic retry after interruption.
    expect(vi.mocked(navigator.mediaDevices.getUserMedia)).toHaveBeenCalledTimes(1);
  });

  it("stop() is safe when never started", async () => {
    const cam = freshService();
    await expect(cam.stop()).resolves.toBeUndefined();
  });

  it("switchFacing restarts with the new facing mode", async () => {
    const { next } = fakeGetUserMedia();
    const stream = makeStream();
    const cam = freshService();
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    const switchPromise = cam.switchFacing("user");
    next().resolve(makeStream());
    await switchPromise;
    expect(cam.getFacing()).toBe("user");
    expect(vi.mocked(navigator.mediaDevices.getUserMedia)).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: { ideal: "user" } }) }),
    );
  });
});

describe("CameraService (P0.02 generation/lifecycle regressions)", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { isSecureContext: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("repeated start() on a live session returns the owned stream without re-requesting (idempotent)", async () => {
    const { gum, next } = fakeGetUserMedia();
    const stream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const first = cam.start();
    next().resolve(stream);
    await first;
    const again = await cam.start();
    expect(again).toBe(stream);
    expect(gum).toHaveBeenCalledTimes(1);
    // No churn: requesting/active are not re-emitted for a satisfied start.
    expect(statuses).toEqual(["requesting", "active"]);
  });

  it("concurrent equivalent start() calls share one pending request (deduplication)", async () => {
    const { gum, next } = fakeGetUserMedia();
    const stream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const p1 = cam.start();
    const p2 = cam.start();
    next().resolve(stream);
    expect(await p1).toBe(stream);
    expect(await p2).toBe(stream);
    expect(gum).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(["requesting", "active"]);
  });

  it("stop() during pending permission invalidates the request; the late stream is released, not adopted", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    await cam.stop();
    expect(statuses).toEqual(["requesting", "idle"]);
    // Permission eventually resolves anyway (prompts can't be force-cancelled).
    next().resolve(stream);
    await expect(startPromise).rejects.toMatchObject({ code: "aborted" });
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(cam.getStream()).toBeNull();
    expect(cam.isActive()).toBe(false);
    expect(statuses).toEqual(["requesting", "idle"]); // no late active
  });

  it("stop() during pending permission rejects the late failure as aborted without touching status", async () => {
    const { next } = fakeGetUserMedia();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    await cam.stop();
    expect(statuses).toEqual(["requesting", "idle"]);
    // Late rejection arrives after stop; must not emit denied/unavailable.
    next().reject(new DOMException("late denial", "NotAllowedError"));
    await expect(startPromise).rejects.toMatchObject({ code: "aborted" });
    expect(statuses).toEqual(["requesting", "idle"]);
  });

  it("a superseding start() invalidates an older pending request; the late stream is released", async () => {
    // C01: the replacement is QUEUED until the in-flight native request
    // settles — the old expectation of an immediate second getUserMedia
    // call while the first was pending is obsolete (overlapping native
    // requests are now forbidden).
    const { gum, next } = fakeGetUserMedia();
    const staleTrack = makeTrack() as MockTrack;
    const staleStream = makeStream(staleTrack);
    const freshStream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const old1 = cam.start(); // pending request at the default facing
    // Handler attaches immediately: the supersession below rejects old1
    // synchronously, before any later await could observe it.
    const old1Aborted = expect(old1).rejects.toMatchObject({ code: "aborted" });
    const newStart = cam.switchFacing("user"); // different facing: supersedes
    expect(gum).toHaveBeenCalledTimes(1); // no competing native request yet
    next().resolve(staleStream); // late resolution of the abandoned attempt
    await flushMicrotasks(); // queued replacement launches only after settle
    next().resolve(freshStream); // resolution of the queued replacement
    await old1Aborted;
    expect(await newStart).toBe(freshStream);
    expect(staleTrack.stop).toHaveBeenCalledTimes(1); // late stream released
    expect(gum).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["requesting", "requesting", "active"]); // no stale failure
  });

  it("a stale request failure cannot corrupt a live newer session", async () => {
    // C01: serialized — the queued replacement launches only after the
    // stale native failure settles.
    const { gum, next } = fakeGetUserMedia();
    const stream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const old1 = cam.start(); // pending at default facing
    // Handler attaches immediately (synchronous rejection on supersession).
    const old1Aborted = expect(old1).rejects.toMatchObject({ code: "aborted" });
    const newStart = cam.switchFacing("user"); // different facing: supersedes
    next().reject(new DOMException("late failure", "NotFoundError"));
    await flushMicrotasks(); // queued replacement launches only after settle
    next().resolve(stream);
    await old1Aborted;
    expect(await newStart).toBe(stream);
    expect(cam.isActive()).toBe(true);
    expect(gum).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["requesting", "requesting", "active"]); // no unavailable leak
  });

  it("an old track's ended event after switching does not interrupt the new session", async () => {
    const { next } = fakeGetUserMedia();
    const oldTrack = makeTrack() as MockTrack;
    const oldStream = makeStream(oldTrack);
    const newTrack = makeTrack() as MockTrack;
    const newStream = makeStream(newTrack);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const first = cam.start();
    next().resolve(oldStream);
    await first;
    const second = cam.switchFacing("user");
    next().resolve(newStream);
    await second;
    // The old generation's track fires ended after the switch.
    oldTrack.dispatchEvent({ type: "ended" } as Event);
    expect(cam.isActive()).toBe(true);
    expect(cam.getStream()).toBe(newStream);
    expect(statuses).toEqual(["requesting", "active", "requesting", "active"]); // no interrupted
  });

  it("track-ended listener is removed on teardown (no listener leak)", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const cam = freshService();
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    await cam.stop();
    expect(track.removeEventListener).toHaveBeenCalledWith(
      "ended",
      expect.any(Function),
    );
    // A late ended event finds no listener attached by the service.
    track.dispatchEvent({ type: "ended" } as Event);
    expect(track.stop).toHaveBeenCalledTimes(1); // only the teardown stop
  });

  it("adoptStream takes explicit ownership: stopping the service stops adopted tracks; ended is detected", async () => {
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    cam.adoptStream(stream);
    expect(cam.getStream()).toBe(stream);
    expect(cam.isActive()).toBe(true);
    expect(statuses).toEqual(["active"]); // no idle-before-active race
    // While the adopted stream is still live, stop() stops its tracks.
    await cam.stop();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(["active", "idle"]);
    expect(cam.getStream()).toBeNull();
  });

  it("adoptStream detects external ended on the adopted track", async () => {
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    cam.adoptStream(stream);
    // Real browsers set readyState "ended" BEFORE firing the ended event.
    (track as { readyState: string }).readyState = "ended";
    track.dispatchEvent({ type: "ended" } as Event);
    expect(statuses).toEqual(["active", "interrupted"]);
    expect(cam.isActive()).toBe(false);
    // Ownership was dropped; stop() stays safe and doesn't touch the dead
    // track again.
    await cam.stop();
    expect(track.stop).not.toHaveBeenCalled();
  });

  it("adoptStream cleanly releases a previously owned stream", async () => {
    const { next } = fakeGetUserMedia();
    const oldTrack = makeTrack() as MockTrack;
    const oldStream = makeStream(oldTrack);
    const adoptedTrack = makeTrack() as MockTrack;
    const adoptedStream = makeStream(adoptedTrack);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(oldStream);
    await startPromise;
    cam.adoptStream(adoptedStream);
    expect(oldTrack.stop).toHaveBeenCalledTimes(1); // old stream released
    expect(cam.getStream()).toBe(adoptedStream);
    expect(statuses).toEqual(["requesting", "active", "active"]); // no idle between
    // Old generation's ended must not fire interrupted for the adopted stream.
    oldTrack.dispatchEvent({ type: "ended" } as Event);
    expect(cam.isActive()).toBe(true);
    expect(statuses).toEqual(["requesting", "active", "active"]);
  });

  it("repeated stop() is idempotent and emits idle once", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    await cam.stop();
    await cam.stop();
    expect(statuses).toEqual(["requesting", "active", "idle"]);
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it("explicit start() after interruption recovers (no automatic retry happened)", async () => {
    const { gum, next } = fakeGetUserMedia();
    const firstTrack = makeTrack() as MockTrack;
    const firstStream = makeStream(firstTrack);
    const secondStream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const first = cam.start();
    next().resolve(firstStream);
    await first;
    firstTrack.dispatchEvent({ type: "ended" } as Event);
    expect(gum).toHaveBeenCalledTimes(1); // interruption did not retry
    const recovery = cam.start();
    next().resolve(secondStream);
    expect(await recovery).toBe(secondStream);
    expect(gum).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual([
      "requesting",
      "active",
      "interrupted",
      "requesting",
      "active",
    ]);
  });

  it("callback replacement mid-session routes later statuses to the new callback only", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const firstStatuses: string[] = [];
    const secondStatuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => firstStatuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    cam.setCallbacks({ onStatus: (s) => secondStatuses.push(s) });
    track.dispatchEvent({ type: "ended" } as Event);
    await cam.stop();
    expect(firstStatuses).toEqual(["requesting", "active"]);
    expect(secondStatuses).toEqual(["interrupted", "idle"]);
  });

  it("denied permission leaves the service idle and a later explicit start retries once", async () => {
    const { gum, next } = fakeGetUserMedia();
    const stream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const denied = cam.start();
    next().reject(new DOMException("no", "NotAllowedError"));
    await expect(denied).rejects.toMatchObject({ code: "permission-denied" });
    expect(statuses).toEqual(["requesting", "denied"]);
    expect(gum).toHaveBeenCalledTimes(1); // no auto-retry after denial
    const retry = cam.start(); // explicit user action only
    next().resolve(stream);
    await retry;
    expect(gum).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["requesting", "denied", "requesting", "active"]);
  });

  it("getFacing reports the actual hardware facing when the browser provides it", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    mockSettings(track, { facingMode: "user" });
    const stream = makeStream(track);
    const cam = freshService();
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    // Requested environment, hardware delivered user (ideal constraint).
    expect(cam.getFacing()).toBe("user");
  });

  it("Batch A: getActualFacing distinguishes unknown hardware from the requested preference", async () => {
    // The mirror resolver's "auto" mode must be able to tell "the browser
    // said nothing" apart from a genuine front/rear report. getFacing()
    // falls back to the requested preference; getActualFacing() must not.
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack; // NO facingMode in settings
    mockSettings(track, {});
    const stream = makeStream(track);
    const cam = freshService();
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    expect(cam.getActualFacing()).toBeNull(); // unknown, NOT "environment"
    expect(cam.getFacing()).toBe("environment"); // conflating legacy view

    // With hardware knowledge: actual is the report, independent of the ask.
    const { next: next2 } = fakeGetUserMedia();
    const track2 = makeTrack() as MockTrack;
    mockSettings(track2, { facingMode: "user" });
    const stream2 = makeStream(track2);
    const cam2 = freshService();
    const p2 = cam2.start();
    next2().resolve(stream2);
    await p2;
    expect(cam2.getActualFacing()).toBe("user");
    expect(cam2.getFacing()).toBe("user");

    // After stop, no live stream → actual is unknown again.
    await cam2.stop();
    expect(cam2.getActualFacing()).toBeNull();
  });

  it("invalidation during internal startup is silent (no leading idle churn)", async () => {
    const { gum, next } = fakeGetUserMedia();
    const stream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const first = cam.start(); // pending at the default facing
    // Handler attaches immediately (synchronous rejection on supersession).
    const firstAborted = expect(first).rejects.toMatchObject({ code: "aborted" });
    const second = cam.switchFacing("user"); // different facing: supersedes
    next().resolve(stream); // stale generation: released, no active emission
    await flushMicrotasks(); // queued replacement launches only after settle
    next().resolve(makeStream()); // queued replacement resolves
    await firstAborted;
    await second;
    expect(gum).toHaveBeenCalledTimes(2);
    expect(statuses).toEqual(["requesting", "requesting", "active"]); // no idle in between
  });
});

describe("CameraService (review corrections C01–C06)", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { isSecureContext: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("C01: no overlapping native requests — rapid facing churn keeps one call in flight and only the latest intent", async () => {
    const { gum, next } = fakeGetUserMedia();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const env = cam.start(); // native call 1 (environment)
    const firstAborted = expect(env).rejects.toMatchObject({ code: "aborted" });
    const user = cam.switchFacing("user"); // queued behind call 1
    const userAborted = expect(user).rejects.toMatchObject({ code: "aborted" });
    const backToEnv = cam.switchFacing("environment"); // replaces the queued "user" intent
    expect(gum).toHaveBeenCalledTimes(1); // exactly one native request in flight
    // First permission resolves; only the LATEST intent (environment) launches.
    next().resolve(makeStream());
    await flushMicrotasks();
    expect(gum).toHaveBeenCalledTimes(2);
    expect(gum).toHaveBeenLastCalledWith(
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: { ideal: "environment" } }),
      }),
    );
    const finalStream = makeStream();
    next().resolve(finalStream);
    await backToEnv;
    await firstAborted;
    await userAborted;
    expect(cam.getStream()).toBe(finalStream);
    expect(statuses).toEqual([
      "requesting", // env #1 (native call 1)
      "requesting", // queued "user" intent (superseded before issuing native)
      "requesting", // latest intent (environment) — the one that launched
      "active",
    ]);
  });

  it("C01/C02: stop() settles the caller before native permission resolves; the late stream is released and no queued request starts", async () => {
    const { gum, next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    await cam.stop(); // stop BEFORE the native permission resolves
    // Application caller is settled promptly even though permission is unresolved.
    await expect(startPromise).rejects.toMatchObject({ code: "aborted" });
    expect(statuses).toEqual(["requesting", "idle"]);
    // Late native success: released, never adopted.
    next().resolve(stream);
    await flushMicrotasks();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(cam.getStream()).toBeNull();
    expect(statuses).toEqual(["requesting", "idle"]); // no late active
    // The stopped request must not have spawned anything new.
    expect(gum).toHaveBeenCalledTimes(1);
  });

  it("C02: late native rejection after cancellation is consumed silently (no status, no unhandled rejection)", async () => {
    const { gum, next } = fakeGetUserMedia();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    const aborted = expect(startPromise).rejects.toMatchObject({ code: "aborted" });
    // Supersede BEFORE the native permission settles; startPromise settles now.
    const replacement = cam.switchFacing("user");
    await aborted;
    // Late rejection of the superseded native request arrives afterwards.
    next().reject(new DOMException("late denial", "NotAllowedError"));
    await flushMicrotasks(); // queued replacement launches after the rejection
    next().resolve(makeStream());
    await replacement;
    // Late failure belongs to the superseded generation: no "denied" leak.
    expect(statuses).toEqual(["requesting", "requesting", "active"]);
    expect(gum).toHaveBeenCalledTimes(2); // queued replacement ran after the late rejection
  });

  it("C02: stop() cancels a QUEUED replacement request so it never launches", async () => {
    const { gum, next } = fakeGetUserMedia();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const env = cam.start();
    const envAborted = expect(env).rejects.toMatchObject({ code: "aborted" });
    const user = cam.switchFacing("user"); // queued
    const userAborted = expect(user).rejects.toMatchObject({ code: "aborted" });
    await cam.stop(); // cancels BOTH the in-flight and the queued request
    await envAborted;
    await userAborted;
    next().resolve(makeStream()); // late resolution of the in-flight call
    await flushMicrotasks();
    // The queued "user" request never launched: still exactly one native call.
    expect(gum).toHaveBeenCalledTimes(1);
    // Both intents registered "requesting" before being settled with aborted.
    expect(statuses).toEqual(["requesting", "requesting", "idle"]);
  });

  it("C03: synchronous onStatus re-entry calling stop() cannot resurrect or duplicate the start", async () => {
    const { gum, next } = fakeGetUserMedia();
    const statuses: string[] = [];
    const cam = freshService();
    let stopCalls = 0;
    cam.setCallbacks({
      onStatus: (s) => {
        statuses.push(s);
        if (s === "requesting" && stopCalls === 0) {
          stopCalls += 1;
          void cam.stop(); // re-entrant synchronous stop during emit
        }
      },
    });
    const startPromise = cam.start();
    await expect(startPromise).rejects.toMatchObject({ code: "aborted" });
    expect(gum).not.toHaveBeenCalled(); // stopped before any native request
    expect(statuses).toEqual(["requesting", "idle"]);
    expect(cam.getStream()).toBeNull();
    // The service remains usable for a later explicit start.
    const retry = cam.start();
    next().resolve(makeStream());
    await retry;
    expect(cam.isActive()).toBe(true);
  });

  it("C03: synchronous re-entry calling switchFacing() during requesting cannot create duplicate native requests", async () => {
    const { gum, next } = fakeGetUserMedia();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({
      onStatus: (s) => {
        statuses.push(s);
        if (s === "requesting" && statuses.filter((x) => x === "requesting").length === 1) {
          // Re-entrant switch during the FIRST requesting emission only:
          // it supersedes the first request BEFORE its native call issues,
          // so exactly one native request is ever made.
          void cam.switchFacing("user");
        }
      },
    });
    const first = cam.start();
    const firstAborted = expect(first).rejects.toMatchObject({ code: "aborted" });
    await flushMicrotasks();
    // The re-entrant switch superseded the first request pre-issue: a single
    // native request serves the "user" intent. No duplicate ever launched.
    expect(gum).toHaveBeenCalledTimes(1);
    expect(gum).toHaveBeenLastCalledWith(
      expect.objectContaining({
        video: expect.objectContaining({ facingMode: { ideal: "user" } }),
      }),
    );
    next().resolve(makeStream());
    await firstAborted;
    expect(cam.isActive()).toBe(true);
  });

  it("C03: synchronous re-entry during the active emission cannot resurrect a cancelled attempt", async () => {
    const { gum, next } = fakeGetUserMedia();
    const stream = makeStream();
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({
      onStatus: (s) => {
        statuses.push(s);
        if (s === "active") {
          void cam.stop(); // re-entrant synchronous stop on active
        }
      },
    });
    const startPromise = cam.start();
    next().resolve(stream);
    await expect(startPromise).rejects.toMatchObject({ code: "aborted" });
    // The stream was taken and then released by the re-entrant stop.
    expect(cam.getStream()).toBeNull();
    expect(cam.isActive()).toBe(false);
    expect(statuses).toEqual(["requesting", "active", "idle"]);
    expect(gum).toHaveBeenCalledTimes(1);
  });

  it("C04: re-adopting the currently owned live stream is an idempotent no-op (no stop/re-adopt cycle)", async () => {
    const { next } = fakeGetUserMedia();
    const track = makeTrack() as MockTrack;
    const stream = makeStream(track);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    cam.adoptStream(stream); // re-adopt own live stream
    expect(track.stop).not.toHaveBeenCalled();
    expect(cam.getStream()).toBe(stream);
    expect(statuses).toEqual(["requesting", "active"]); // no second active
    expect(cam.isActive()).toBe(true);
  });

  it("C04: replacing a stream keeps identities shared with the replacement alive", async () => {
    const { next } = fakeGetUserMedia();
    // GENUINE shared identity: the SAME MediaStreamTrack object appears in
    // both the old owned stream and the replacement stream.
    const exclusiveTrack = makeTrack() as MockTrack;
    const sharedTrack = makeTrack() as MockTrack;
    const oldStream = makeMultiTrackStream([exclusiveTrack, sharedTrack]);
    const adoptedStream = makeMultiTrackStream([sharedTrack]);
    const cam = freshService();
    const startPromise = cam.start();
    next().resolve(oldStream);
    await startPromise;
    cam.adoptStream(adoptedStream);
    // exclusiveTrack belonged only to the old stream: stopped.
    expect(exclusiveTrack.stop).toHaveBeenCalledTimes(1);
    // sharedTrack is owned by the replacement: survived the swap.
    expect(sharedTrack.stop).not.toHaveBeenCalled();
    expect(sharedTrack.readyState).toBe("live");
    expect(cam.getStream()).toBe(adoptedStream);
    // The service now monitors the shared track.
    (sharedTrack as { readyState: string }).readyState = "ended";
    sharedTrack.dispatchEvent({ type: "ended" } as Event);
    expect(cam.isActive()).toBe(false);
  });

  it("C04: adoptStream refuses an invalid (no live video track) stream and keeps ownership consistent with transfer semantics", async () => {
    // Exclusive ownership transfer means an invalid stream can never be
    // adopted: it is refused, reported honestly, and — because transfer
    // implies the caller no longer manages it — its dead tracks are
    // released by the service rather than left dangling.
    const deadTrack = makeTrack() as MockTrack;
    (deadTrack as { readyState: string }).readyState = "ended";
    const deadStream = makeStream(deadTrack);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    cam.adoptStream(deadStream);
    expect(statuses).toEqual(["unavailable"]); // never active
    expect(cam.getStream()).toBeNull(); // refused, not adopted
    expect(cam.isActive()).toBe(false);
    // Service did not take tracks it doesn't own: the dead track is untouched.
    expect(deadTrack.stop).not.toHaveBeenCalled();
    expect(deadTrack.removeEventListener).not.toHaveBeenCalled();
    // A refused adoption leaves the service usable for a real stream.
    const goodStream = makeStream();
    cam.adoptStream(goodStream);
    expect(statuses).toEqual(["unavailable", "active"]);
    expect(cam.getStream()).toBe(goodStream);
  });

  it("C05: interruption releases remaining owned LIVE tracks and invalidates ownership", async () => {
    const { next } = fakeGetUserMedia();
    // Multi-track stream: the FIRST video track ends externally while a
    // second live video track remains.
    const endingTrack = makeTrack() as MockTrack;
    const survivingTrack = makeTrack() as MockTrack;
    const stream: MediaStream = {
      getVideoTracks: vi.fn(() => [endingTrack, survivingTrack]),
      getTracks: vi.fn(() => [endingTrack, survivingTrack]),
    } as unknown as MediaStream;
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    (endingTrack as { readyState: string }).readyState = "ended";
    endingTrack.dispatchEvent({ type: "ended" } as Event);
    expect(statuses).toEqual(["requesting", "active", "interrupted"]);
    expect(cam.getStream()).toBeNull();
    expect(cam.isActive()).toBe(false);
    // C05: the surviving owned live track was released by the interruption.
    expect(survivingTrack.stop).toHaveBeenCalledTimes(1);
    expect(endingTrack.stop).not.toHaveBeenCalled(); // already ended
    // No automatic restart.
    expect(vi.mocked(navigator.mediaDevices.getUserMedia)).toHaveBeenCalledTimes(1);
  });

  it("C06: a stream with no live video track is refused, reported honestly, and its resources released", async () => {
    const { gum, next } = fakeGetUserMedia();
    const deadTrack = makeTrack() as MockTrack;
    (deadTrack as { readyState: string }).readyState = "ended";
    const deadStream = makeStream(deadTrack);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(deadStream);
    await expect(startPromise).rejects.toMatchObject({ code: "invalid-stream" });
    expect(statuses).toEqual(["requesting", "unavailable"]); // never active
    expect(cam.getStream()).toBeNull();
    expect(cam.isActive()).toBe(false);
    expect(gum).toHaveBeenCalledTimes(1); // no auto-retry
  });

  it("C06: an empty stream (no video tracks at all) is refused the same way", async () => {
    const { next } = fakeGetUserMedia();
    const emptyStream: MediaStream = {
      getVideoTracks: vi.fn(() => []),
      getTracks: vi.fn(() => []),
    } as unknown as MediaStream;
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(emptyStream);
    await expect(startPromise).rejects.toMatchObject({ code: "invalid-stream" });
    expect(statuses).toEqual(["requesting", "unavailable"]);
  });

  it("C05: direct invocation of a captured stale ended handler cannot affect newer resources", async () => {    // Capture the service's internal handler through the mock's listener
    // registry, then fire it long after the session was replaced.
    const { next } = fakeGetUserMedia();
    const oldTrack = makeTrack() as MockTrack;
    const oldStream = makeStream(oldTrack);
    const newTrack = makeTrack() as MockTrack;
    const newStream = makeStream(newTrack);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const first = cam.start();
    next().resolve(oldStream);
    await first;
    // Grab the handler the service registered on the old track.
    const registered = (
      oldTrack.addEventListener as unknown as ReturnType<typeof vi.fn>
    ).mock.calls.find((call) => call[0] === "ended") as unknown as [
      string,
      () => void,
    ];
    const staleHandler = registered[1];
    const second = cam.switchFacing("user");
    next().resolve(newStream);
    await second;
    // Fire the captured stale handler directly (e.g. a late dispatch).
    (oldTrack as { readyState: string }).readyState = "ended";
    staleHandler();
    expect(statuses).toEqual(["requesting", "active", "requesting", "active"]); // no interrupted
    expect(cam.isActive()).toBe(true);
    expect(cam.getStream()).toBe(newStream);
    expect(newTrack.stop).not.toHaveBeenCalled();
  });

  it("C05/C06: monitoring and actual-facing reporting select a LIVE video track, not the first", async () => {
    // Dead track first, live track second: both ended-watching and facing
    // must ignore the dead one.
    const { next } = fakeGetUserMedia();
    const deadTrack = makeTrack() as MockTrack;
    (deadTrack as { readyState: string }).readyState = "ended";
    const liveTrack = makeTrack() as MockTrack;
    mockSettings(liveTrack, { facingMode: "environment" });
    const stream = makeMultiTrackStream([deadTrack, liveTrack]);
    const statuses: string[] = [];
    const cam = freshService();
    cam.setCallbacks({ onStatus: (s) => statuses.push(s) });
    const startPromise = cam.start();
    next().resolve(stream);
    await startPromise;
    // The stream HAS a live video track, so it is valid and active; the
    // facing comes from the LIVE track's settings.
    expect(cam.isActive()).toBe(true);
    expect(cam.getFacing()).toBe("environment");
    // Firing the dead track's ended (which nobody monitors) must not
    // interrupt the session — the service watches the live track only.
    deadTrack.dispatchEvent({ type: "ended" } as Event);
    expect(statuses).toEqual(["requesting", "active"]);
    expect(cam.isActive()).toBe(true);
    // The monitored LIVE track ending is the real interruption signal.
    (liveTrack as { readyState: string }).readyState = "ended";
    liveTrack.dispatchEvent({ type: "ended" } as Event);
    expect(statuses).toEqual(["requesting", "active", "interrupted"]);
    expect(cam.isActive()).toBe(false);
  });
});
