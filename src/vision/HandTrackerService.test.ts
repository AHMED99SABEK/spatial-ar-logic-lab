/**
 * HandTrackerService tests — G-1 status honesty (GUI_UX_REPORT), the
 * P0.03/P0.04 Batch 2 lifecycle hardening (Q013/Q014) and the review
 * corrections HT-C01..HT-C10.
 *
 * The full tracker requires a real camera + MediaPipe runtime; the
 * service-level behavior is tested with mocks that represent the REAL
 * APIs:
 *  - `FilesetResolver.forVisionTasks` / `HandLandmarker.createFromOptions`
 *    are vi.mocked with deferred controllables, so every initialization
 *    stage can be settled, failed, raced, cancelled and superseded
 *    exactly like the real promise-returning static factories. A deferred
 *    is registered at the moment the tracker calls the API (fileset
 *    registration is synchronous; detector registration happens after the
 *    fileset settles), so tests flush microtasks before settling stages.
 *  - The video mock implements the observable parts of HTMLVideoElement
 *    (srcObject, play, pause, readyState, dimensions, paused,
 *    currentTime) plus the requestVideoFrameCallback scheduling contract:
 *    a callback fires only when the test calls emitFrame(), and a pending
 *    callback can be cancelled via cancelVideoFrameCallback(handle).
 *    Advancing playback is explicit: emitFrame()/advanceFrame() move
 *    currentTime forward, modeling a newly composed frame.
 *  - requestAnimationFrame runs on a controllable clock.
 *  - setTimeout (watchdog) runs on fake timers (vi.useFakeTimers) so
 *    complete frame silence is testable without waiting (HT-C06); the
 *    microtask flush there is tickFlush (advanceTimersByTimeAsync(0)),
 *    not the real-timer setTimeout flush.
 *
 * Mocked tests prove lifecycle/state behavior only — hardware
 * verification is a separate device-test activity (docs/member3-device-tests.md).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTrackingStatus, HandTrackerService } from "./HandTrackerService";
import type { CameraService } from "../camera/CameraService";
import type { Landmark } from "./HandPostureMath";

// ---------------------------------------------------------------------------
// Deferred primitive + MediaPipe mock state (vi.hoisted so the vi.mock
// factory can share it)
// ---------------------------------------------------------------------------

const mp = vi.hoisted(() => {
  interface D<T> {
    settle(v: T): void;
    fail(e: unknown): void;
    settled: boolean;
    promise: Promise<T>;
  }
  function makeDeferred<T>(): D<T> {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const d = {
      settle(v: T) {
        if (d.settled) return;
        d.settled = true;
        resolve(v);
      },
      fail(e: unknown) {
        if (d.settled) return;
        d.settled = true;
        reject(e);
      },
      settled: false,
      promise,
    };
    return d;
  }
  return { makeDeferred, filesets: [] as unknown[], detectors: [] as unknown[] };
});

type FilesetMarker = { readonly __fileset: true };
const FILESET: FilesetMarker = { __fileset: true };

/** Minimal HandLandmarker double: detectForVideo + close, call-counted. */
interface MockLandmarker {
  detectForVideo: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

type FilesetDeferred = {
  settle(f: FilesetMarker): void;
  fail(e: unknown): void;
  promise: Promise<FilesetMarker>;
};
type DetectorDeferred = {
  settle(d: MockLandmarker): void;
  fail(e: unknown): void;
  promise: Promise<MockLandmarker>;
  delegate: string;
};

vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: {
    forVisionTasks: vi.fn(() => {
      const d = mp.makeDeferred<FilesetMarker>();
      mp.filesets.push(d);
      return d.promise;
    }),
  },
  HandLandmarker: {
    createFromOptions: vi.fn(
      (
        _fileset: FilesetMarker,
        options: { baseOptions: { delegate: string } },
      ) => {
        const d = mp.makeDeferred<MockLandmarker>();
        mp.detectors.push(
          Object.assign(d, { delegate: options.baseOptions.delegate }),
        );
        return d.promise;
      },
    ),
  },
}));

const settleFileset = (i: number) =>
  (mp.filesets[i] as FilesetDeferred).settle(FILESET);
const failFileset = (i: number, e: unknown) =>
  (mp.filesets[i] as FilesetDeferred).fail(e);
const settleDetector = (i: number, lm: MockLandmarker) =>
  (mp.detectors[i] as DetectorDeferred).settle(lm);
const failDetector = (i: number, e: unknown) =>
  (mp.detectors[i] as DetectorDeferred).fail(e);
const detectorDelegate = (i: number) => (mp.detectors[i] as DetectorDeferred).delegate;
const lastFileset = () => settleFileset(mp.filesets.length - 1);
const lastDetector = (lm: MockLandmarker) =>
  settleDetector(mp.detectors.length - 1, lm);

/** A well-formed 21-point MediaPipe landmark set. */
function validHand(): Landmark[] {
  return Array.from({ length: 21 }, (_, i) => ({
    x: 0.1 + i * 0.01,
    y: 0.2 + i * 0.01,
    z: 0,
  }));
}

function makeLandmarker(): MockLandmarker {
  return {
    detectForVideo: vi.fn(() => ({
      landmarks: [] as Landmark[][],
      handednesses: [] as { score: number; categoryName: string }[][],
    })),
    close: vi.fn(() => undefined),
  };
}

// ---------------------------------------------------------------------------
// Fake browser environment: video element + rAF clock
// ---------------------------------------------------------------------------

interface RvfcEntry {
  handle: number;
  callback: (now: number, metadata: { mediaTime: number; expectedDisplayTime: number }) => void;
  cancelled: boolean;
}

interface FakeVideo {
  srcObject: MediaStream | null;
  paused: boolean;
  readyState: number;
  videoWidth: number;
  videoHeight: number;
  /** Media position in SECONDS — the frame identity (HT-C04/C05). */
  currentTime: number;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  requestVideoFrameCallback: ReturnType<typeof vi.fn> | undefined;
  cancelVideoFrameCallback: ReturnType<typeof vi.fn>;
  rvfcQueue: RvfcEntry[];
  vfcCounter: number;
}

function makeVideo(opts?: { noRvfc?: boolean }): FakeVideo {
  const video: FakeVideo = {
    srcObject: null,
    paused: true,
    readyState: 0,
    videoWidth: 0,
    videoHeight: 0,
    currentTime: 0,
    play: vi.fn(async () => {
      video.paused = false;
      video.readyState = 2;
      video.videoWidth = 640;
      video.videoHeight = 480;
    }),
    pause: vi.fn(async () => {
      video.paused = true;
    }),
    requestVideoFrameCallback: vi.fn(
      (cb: (now: number, metadata: { mediaTime: number; expectedDisplayTime: number }) => void) => {
        video.vfcCounter += 1;
        video.rvfcQueue.push({
          handle: video.vfcCounter,
          callback: cb,
          cancelled: false,
        });
        return video.vfcCounter;
      },
    ),
    cancelVideoFrameCallback: vi.fn((handle: number) => {
      const i = video.rvfcQueue.findIndex((e) => e.handle === handle);
      if (i >= 0) {
        const [entry] = video.rvfcQueue.splice(i, 1);
        entry.cancelled = true;
      }
    }),
    rvfcQueue: [],
    vfcCounter: 0,
  };
  if (opts?.noRvfc) video.requestVideoFrameCallback = undefined;
  return video;
}

/**
 * Model one newly composed frame: currentTime advances, then the pending
 * rVFC callback fires with metadata (mediaTime mirrors currentTime in
 * seconds; expectedDisplayTime is the ms-scale present time — the service
 * must NOT mix them into the frame identity).
 */
function emitFrame(video: FakeVideo, mediaTime: number, now: number): void {
  video.currentTime = mediaTime;
  const entry = video.rvfcQueue.shift();
  if (!entry || entry.cancelled) return;
  entry.callback(now, { mediaTime, expectedDisplayTime: now });
}

/** Advance playback WITHOUT firing any rVFC callback (rAF path testing). */
function advanceFrame(video: FakeVideo, mediaTime: number): void {
  video.currentTime = mediaTime;
}

/** Mark the element as playing with valid dimensions and a live stream. */
function markPlaying(video: FakeVideo, stream: MediaStream): void {
  video.srcObject = stream;
  video.paused = false;
  video.readyState = 2;
  video.videoWidth = 640;
  video.videoHeight = 480;
}

function makeStream(trackState = "live"): MediaStream {
  const track = { readyState: trackState };
  return {
    getVideoTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream;
}

// Controllable rAF clock
const rafState = {
  queue: [] as Array<{ cb: (now: number) => void; id: number }>,
  nextId: 1,
};

function rafTick(now: number): void {
  const queue = rafState.queue.slice();
  rafState.queue = [];
  for (const entry of queue) entry.cb(now);
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

interface Harness {
  tracker: HandTrackerService;
  video: FakeVideo;
  stream: MediaStream;
  cameraStop: ReturnType<typeof vi.fn>;
  statuses: string[];
  frames: Array<unknown>;
  errors: Array<unknown>;
}

/**
 * minInferenceFps defaults to 100 (10ms interval) so the 40ms frame gaps
 * the tests use always clear the throttle; throttle-specific tests pass
 * their own fps.
 */
async function makeHarness(
  videoOpts?: { noRvfc?: boolean },
  minInferenceFps = 100,
): Promise<Harness> {
  const video = makeVideo(videoOpts);
  const stream = makeStream();
  const cameraStop = vi.fn(async () => undefined);
  const tracker = new HandTrackerService(
    { stop: cameraStop } as unknown as CameraService,
    {
      modelAssetPath: "/vision/hand_landmarker.task",
      wasmBasePath: "/vision/wasm",
      minInferenceFps,
    },
  );
  const statuses: string[] = [];
  const frames: Array<unknown> = [];
  const errors: Array<unknown> = [];
  tracker.setCallbacks({
    onStatus: (s) => statuses.push(s),
    onFrame: (f) => frames.push(f),
    onError: (e) => errors.push(e),
  });
  return { tracker, video, stream, cameraStop, statuses, frames, errors };
}

/** Real-timer microtask+macrotask flush. */
const flush = () => new Promise<void>((res) => setTimeout(res, 0));

/** Fake-timer flush: microtasks only, no timer advancement. */
const tickFlush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};

/**
 * start() + settle the LATEST pending fileset and GPU detector. start()
 * reaches FilesetResolver after its first awaits, so the fileset is
 * registered (and can be settled) after one microtask flush.
 */
async function finishGpuInit(
  h: Harness,
  landmarker: MockLandmarker = makeLandmarker(),
  flushFn: () => Promise<void> = flush,
): Promise<void> {
  const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
  await flushFn();
  lastFileset();
  await flushFn();
  lastDetector(landmarker);
  await p;
}

beforeEach(() => {
  mp.filesets.length = 0;
  mp.detectors.length = 0;
  rafState.queue = [];
  rafState.nextId = 1;
  vi.stubGlobal("requestAnimationFrame", (cb: (now: number) => void) => {
    const id = rafState.nextId++;
    rafState.queue.push({ cb, id });
    return id;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    rafState.queue = rafState.queue.filter((e) => e.id !== id);
  });
  // Real timers by default; watchdog tests switch to fake timers locally.
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Preserved G-1 pure status decision tests
// ---------------------------------------------------------------------------

describe("nextTrackingStatus (G-1: chip must not lie when the hand is lost)", () => {
  it("hand seen → tracking", () => {
    expect(nextTrackingStatus(true, 1000, 900)).toBe("tracking");
  });

  it("hand seen → tracking even if never seen before", () => {
    expect(nextTrackingStatus(true, 1000, null)).toBe("tracking");
  });

  it("hand absent within grace → keep previous status (null)", () => {
    // 300 ms since last hand — inside the 600 ms report threshold; the
    // freeze-frame contract (scene pause) completes before re-labeling.
    expect(nextTrackingStatus(false, 1000, 700)).toBeNull();
  });

  it("hand absent beyond threshold → searching", () => {
    // 601 ms since last hand — the chip must flip to "searching"
    // (UI: "Show your hand to the camera") instead of staying green.
    expect(nextTrackingStatus(false, 1301, 700)).toBe("searching");
  });

  it("hand absent, never seen → keep previous (no spurious searching before first hand)", () => {
    expect(nextTrackingStatus(false, 10_000, null)).toBeNull();
  });

  it("hand returns after loss → tracking again", () => {
    expect(nextTrackingStatus(true, 5000, 1000)).toBe("tracking");
  });

  it("boundary: exactly at threshold keeps previous (strictly greater flips)", () => {
    expect(nextTrackingStatus(false, 1300, 700)).toBeNull(); // exactly 600
    expect(nextTrackingStatus(false, 1300.001, 700)).toBe("searching");
  });
});

// ---------------------------------------------------------------------------
// HT-C01 — startup ownership
// ---------------------------------------------------------------------------

describe("HT-C01 startup ownership", () => {
  it("start() immediately followed by stopLoopOnly(): startup settles false, nothing runs", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    // No flush: stop in the SAME turn, before any await resolves.
    await h.tracker.stopLoopOnly();
    expect(await p).toBe(false); // settled promptly, not resurrected
    expect(h.tracker.isRunning()).toBe(false);
    // Native init was never started (the first await hadn't resolved);
    // any late settle is a no-op.
    if (mp.filesets.length > 0) settleFileset(0);
    await flush();
    expect(h.tracker.isRunning()).toBe(false);
    expect(mp.detectors).toHaveLength(0);
  });

  it("two equivalent starts in the same JavaScript turn deduplicate onto one startup", async () => {
    const h = await makeHarness();
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    // Same inputs in the same turn → the IDENTICAL promise (one ticket).
    expect(p1).toBe(p2);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p1).toBe(true);
    expect(await p2).toBe(true);
    expect(mp.filesets).toHaveLength(1);
    expect(h.tracker.isRunning()).toBe(true);
    expect(h.video.rvfcQueue).toHaveLength(1); // exactly one loop
  });

  it("two starts with DIFFERENT inputs in the same turn: the first is superseded", async () => {
    const h = await makeHarness();
    const stream2 = makeStream();
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, stream2);
    await flush();
    // Only the second (superseding) startup initializes MediaPipe.
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p1).toBe(false); // superseded — settled false promptly
    expect(await p2).toBe(true);
    expect(mp.filesets).toHaveLength(1);
    expect(h.video.srcObject).toBe(stream2);
    expect(h.video.rvfcQueue).toHaveLength(1);
  });

  it("equivalent startup deduplication: a pending start shares its ticket", async () => {
    const h = await makeHarness();
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush(); // startup pending at the initialization stage
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    expect(p2).toBe(p1); // dedup, not a second startup
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p1).toBe(true);
    expect(await p2).toBe(true);
    expect(mp.filesets).toHaveLength(1);
  });

  it("synchronous callback re-entry during the initializing emission cannot double-initialize", async () => {
    const h = await makeHarness();
    let reentered = false;
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "initializing" && !reentered) {
          reentered = true;
          // Synchronous re-entry INSIDE the status callback: must see the
          // registered initPromise claim and share it (no duplicate fileset).
          void h.tracker.initialize();
        }
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p).toBe(true);
    // Exactly ONE native initialization despite the re-entry.
    expect(mp.filesets).toHaveLength(1);
    expect(mp.detectors).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// HT-C02 — stale failures
// ---------------------------------------------------------------------------

describe("HT-C02 stale failures never affect a newer session", () => {
  it("late fileset rejection is consumed silently by the superseding session", async () => {
    const h = await makeHarness();
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush(); // p1's init in flight (fileset[0])
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, makeStream());
    await flush(); // p2's init (fileset[1])
    failFileset(0, new Error("late WASM 404")); // superseded generation
    settleFileset(1);
    await flush();
    // Only the superseding session reached createFromOptions: its GPU
    // detector is detectors[0].
    settleDetector(0, makeLandmarker());
    expect(await p1).toBe(false);
    expect(await p2).toBe(true);
    // The stale failure was NOT published to the current session.
    expect(h.errors).toHaveLength(0);
    expect(h.tracker.isRunning()).toBe(true);
  });

  it("late GPU rejection is consumed silently; the newer detector keeps serving", async () => {
    const h = await makeHarness();
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush(); // p1's GPU detector[0] pending
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, makeStream());
    await flush(); // p2's init (fileset[1])
    failDetector(0, new Error("late GPU failure")); // superseded generation
    settleFileset(1);
    await flush();
    const lm2 = makeLandmarker();
    settleDetector(1, lm2);
    expect(await p1).toBe(false);
    expect(await p2).toBe(true);
    expect(h.errors).toHaveLength(0);
    emitFrame(h.video, 0.1, 100);
    expect(lm2.detectForVideo).toHaveBeenCalledTimes(1);
  });

  it("late CPU rejection is consumed silently", async () => {
    const h = await makeHarness();
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    failDetector(0, new Error("GPU failed"));
    await flush(); // p1's CPU fallback detector[1] pending
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, makeStream());
    await flush(); // p2's init (fileset[1])
    failDetector(1, new Error("late CPU failure")); // superseded generation
    settleFileset(1);
    await flush();
    settleDetector(2, makeLandmarker());
    expect(await p1).toBe(false);
    expect(await p2).toBe(true);
    expect(h.errors).toHaveLength(1); // only the ORIGINAL GPU failure
  });

  it("late playback rejection is consumed silently by the newer session", async () => {
    const h = await makeHarness();
    // First start's play() will reject — after it has been superseded.
    h.video.play.mockImplementationOnce(
      () => new Promise<void>((_, rej) => setTimeout(() => rej(new Error("late play rejection")), 5)),
    );
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush(); // p1 awaiting play()
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, makeStream());
    await flush(); // p2 superseded p1 (video already playing: no play call)
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p2).toBe(true);
    await new Promise((r) => setTimeout(r, 10)); // late rejection lands
    expect(await p1).toBe(false);
    // The late rejection was NOT published to the current session.
    expect(h.errors).toHaveLength(0);
    expect(h.tracker.isRunning()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// HT-C03 — full shutdown race
// ---------------------------------------------------------------------------

describe("HT-C03 full shutdown race", () => {
  it("an obsolete stop() never stops a newer session's camera or claims its status", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1); // session A running (fileset[0], detector[0])

    // R2-01/R2-10: the newer session starts REENTRANTLY from the "lost"
    // notification that stop() emits — it registers its ticket while
    // stop() is still in flight, so the obsolete stop's camera/status
    // guards see the newer session and skip. Real browser pause()
    // semantics: synchronous, void — no artificial async pause.
    const stream2 = makeStream();
    let newerStart: Promise<boolean> | null = null;
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "lost" && newerStart === null) {
          newerStart = h.tracker.start(
            h.video as unknown as HTMLVideoElement,
            stream2,
          );
        }
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    const stopPromise = h.tracker.stop();
    await stopPromise; // the reentrant start already claimed ownership
    expect(newerStart).not.toBeNull();
    await flush();
    settleFileset(1);
    await flush();
    settleDetector(1, makeLandmarker());
    expect(await newerStart!).toBe(true);

    // The obsolete stop() skipped the camera shutdown (a live newer
    // session owns the tracker) and never published its terminal status
    // into the newer session.
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.tracker.isRunning()).toBe(true);
    expect(h.video.srcObject).toBe(stream2);
    expect(h.video.paused).toBe(false);
    expect(h.statuses[h.statuses.length - 1]).toBe("searching");
    // Session A's detector was closed exactly once by the stop's teardown.
    expect(lm1.close).toHaveBeenCalledTimes(1);
  });

  it("full stop still stops the camera and releases the video (transitional compatibility)", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    await h.tracker.stop();
    expect(h.cameraStop).toHaveBeenCalledTimes(1);
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(h.video.srcObject).toBeNull();
    expect(h.video.paused).toBe(true);
    expect(h.statuses[h.statuses.length - 1]).toBe("unavailable");
  });
});

// ---------------------------------------------------------------------------
// HT-C04 — frame timestamp units
// ---------------------------------------------------------------------------

describe("HT-C04 frame identity uses currentTime (one consistent unit)", () => {
  it("first mediaTime = 0 is a valid frame; later positive timestamps are new frames", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    // Frame 0 is VALID media time (not "no frame") and must be processed.
    emitFrame(h.video, 0, 100);
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
    emitFrame(h.video, 0.033, 140); // new frame (currentTime advanced)
    expect(lm.detectForVideo).toHaveBeenCalledTimes(2);
    emitFrame(h.video, 0.033, 180); // duplicate — skipped
    expect(lm.detectForVideo).toHaveBeenCalledTimes(2);
  });

  it("rVFC metadata (any unit) is never mixed into the frame identity", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    // First callback: currentTime 0 is the first frame → processed,
    // whatever the metadata claims.
    h.video.rvfcQueue.shift()!.callback(100, { mediaTime: 0, expectedDisplayTime: 5000 });
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
    // Second callback: currentTime UNCHANGED (no new composed frame) —
    // even wildly different metadata (seconds or ms) must not count as a
    // new frame.
    h.video.rvfcQueue.shift()!.callback(140, { mediaTime: 99.9, expectedDisplayTime: 99999 });
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
    // A real new frame (currentTime advanced) is processed.
    emitFrame(h.video, 0.033, 180);
    expect(lm.detectForVideo).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// HT-C05 — rAF duplicate prevention
// ---------------------------------------------------------------------------

describe("HT-C05 rAF duplicate prevention", () => {
  it("unchanged currentTime across repeated rAF ticks produces no duplicate inference", async () => {
    const h = await makeHarness({ noRvfc: true });
    const lm = makeLandmarker();
    // Valid hand on every detection so successful inference yields
    // gesture frames (invalid/empty results emit recognizer nulls).
    lm.detectForVideo.mockReturnValue({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    await finishGpuInit(h, lm);
    markPlaying(h.video, h.stream);
    advanceFrame(h.video, 0.1);
    rafTick(100); // frame 0.1 — processed
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
    rafTick(140); // same currentTime — duplicate
    rafTick(180); // same currentTime — duplicate
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
    advanceFrame(h.video, 0.14); // new frame
    rafTick(220);
    expect(lm.detectForVideo).toHaveBeenCalledTimes(2);
    // No gesture frames were emitted for the duplicates (recognizer null
    // emissions do not count as frames).
    expect(h.frames.filter(Boolean).length).toBe(2);
  });

  it("stale or stopped rAF callbacks cannot reschedule", async () => {
    const h = await makeHarness({ noRvfc: true });
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    markPlaying(h.video, h.stream);
    advanceFrame(h.video, 0.1);
    rafTick(100);
    await h.tracker.stopLoopOnly();
    const pendingCount = rafState.queue.length;
    // Deliver a stale tick after shutdown: it must not reschedule.
    rafTick(140);
    expect(rafState.queue).toHaveLength(pendingCount);
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1); // unchanged
  });

  it("rAF fallback: exactly one pending rAF callback per tracker, with throttle", async () => {
    const h = await makeHarness({ noRvfc: true }, 20);
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    markPlaying(h.video, h.stream);
    advanceFrame(h.video, 0.1);
    rafTick(100);
    advanceFrame(h.video, 0.14);
    rafTick(160);
    expect(rafState.queue).toHaveLength(1);
    expect(lm.detectForVideo).toHaveBeenCalledTimes(2);
    rafTick(170); // 10ms later: throttled
    expect(lm.detectForVideo).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// HT-C06 — complete frame-loss detection (watchdog)
// ---------------------------------------------------------------------------

describe("HT-C06 frame-loss watchdog", () => {
  it("complete callback silence removes a stale tracking status after the threshold", async () => {
    vi.useFakeTimers();
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await tickFlush();
    settleFileset(0);
    await tickFlush();
    settleDetector(0, lm);
    await p;
    // One hand-bearing frame → "tracking".
    emitFrame(h.video, 0.1, 100);
    expect(h.statuses).toContain("tracking");
    // COMPLETE silence: no rVFC callback, no currentTime advance. R2-07:
    // the loss is reported at the agreed threshold (one window measured
    // from the last detection on a consistent monotonic clock), NOT after
    // two watchdog windows.
    await vi.advanceTimersByTimeAsync(500);
    expect(h.statuses[h.statuses.length - 1]).toBe("tracking");
    await vi.advanceTimersByTimeAsync(120); // past the 600ms threshold
    expect(h.statuses[h.statuses.length - 1]).toBe("searching");
    // No synthetic interaction frame was ever emitted for the silence.
    expect(h.frames.filter(Boolean).length).toBe(1);
  });

  it("watchdog is cancelled on shutdown: no status churn after stop", async () => {
    vi.useFakeTimers();
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await tickFlush();
    settleFileset(0);
    await tickFlush();
    settleDetector(0, lm);
    await p;
    emitFrame(h.video, 0.1, 100);
    await h.tracker.stopLoopOnly();
    const statusesAfterStop = h.statuses.slice();
    await vi.advanceTimersByTimeAsync(5000); // the watchdog must NOT fire
    expect(h.statuses).toEqual(statusesAfterStop);
  });

  it("watchdog does not fire before the first detected hand (already searching)", async () => {
    vi.useFakeTimers();
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({ landmarks: [], handednesses: [] });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await tickFlush();
    settleFileset(0);
    await tickFlush();
    settleDetector(0, lm);
    await p;
    await vi.advanceTimersByTimeAsync(5000);
    // No spurious status emission: "searching" was already the state.
    expect(h.statuses).toEqual(["initializing", "searching"]);
  });
});

// ---------------------------------------------------------------------------
// P0.03 initialization ownership (preserved from Batch 2)
// ---------------------------------------------------------------------------

describe("P0.03 initialization ownership", () => {
  it("GPU success initializes once and starts the loop", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);

    expect(h.statuses).toContain("initializing");
    expect(h.statuses[h.statuses.length - 1]).toBe("searching");
    expect(h.tracker.isRunning()).toBe(true);
    expect(detectorDelegate(mp.detectors.length - 1)).toBe("GPU");
    expect(mp.filesets).toHaveLength(1);
    expect(mp.detectors).toHaveLength(1);
    // Video was attached and played BEFORE MediaPipe init (transitional
    // compatibility): srcObject set, play() called exactly once.
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.play).toHaveBeenCalledTimes(1);
  });

  it("GPU failure falls back to CPU success", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    failDetector(0, new Error("GPU delegate unavailable"));
    await flush();
    settleDetector(1, lm);
    expect(await p).toBe(true);
    expect(h.errors).toHaveLength(1); // the GPU error was reported
    expect(detectorDelegate(1)).toBe("CPU");
    expect(h.tracker.isRunning()).toBe(true);
  });

  it("total initialization failure (WASM/fileset) reports unavailable and keeps the video running", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    failFileset(0, new Error("WASM 404"));
    expect(await p).toBe(false);
    expect(h.statuses).toContain("unavailable");
    expect(h.tracker.isRunning()).toBe(false);
    // Video independence: the stream stays attached and playing.
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.paused).toBe(false);
    expect(h.video.pause).not.toHaveBeenCalled();
  });

  it("total initialization failure (GPU AND CPU fail) reports unavailable", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    failDetector(0, new Error("GPU failed"));
    await flush();
    failDetector(1, new Error("CPU failed"));
    expect(await p).toBe(false);
    expect(h.statuses).toContain("unavailable");
    expect(h.errors).toHaveLength(2);
    expect(h.video.srcObject).toBe(h.stream); // preview survived
  });

  it("concurrent initialize() calls are deduplicated into one fileset + one GPU attempt", async () => {
    const h = await makeHarness();
    const a = h.tracker.initialize();
    const b = h.tracker.initialize();
    expect(b).not.toBe(a); // different promise objects, shared native work
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await a).toBe(true);
    expect(await b).toBe(true);
    expect(mp.filesets).toHaveLength(1);
    expect(mp.detectors).toHaveLength(1);
  });

  it("stop during fileset resolution: both pending inits settle false, no detector is ever created", async () => {
    const h = await makeHarness();
    const direct = h.tracker.initialize(); // gen G0, fileset[0] pending
    await flush();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush(); // start superseded G0's init, fileset[1] pending
    await h.tracker.stopLoopOnly();
    settleFileset(0); // G0's late resolution
    settleFileset(1); // G1's late resolution
    await flush();
    expect(await direct).toBe(false);
    expect(await p).toBe(false);
    expect(mp.detectors).toHaveLength(0); // guard fired before createFromOptions
    expect(h.tracker.isRunning()).toBe(false);
  });

  it("stop during GPU attempt: CPU fallback is not started, late GPU detector is closed", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush(); // GPU detector[0] pending
    await h.tracker.stopLoopOnly();
    const lm = makeLandmarker();
    settleDetector(0, lm); // late GPU success — must be closed, not installed
    await flush();
    expect(await p).toBe(false);
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(mp.detectors).toHaveLength(1); // no CPU fallback was attempted
    expect(detectorDelegate(0)).toBe("GPU");
  });

  it("stop during CPU fallback: late CPU detector is closed and never installed", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    failDetector(0, new Error("GPU failed"));
    await flush(); // CPU fallback detector[1] pending
    await h.tracker.stopLoopOnly();
    const lm = makeLandmarker();
    settleDetector(1, lm);
    await flush();
    expect(await p).toBe(false);
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(h.tracker.isRunning()).toBe(false);
  });

  it("an obsolete init never replaces or closes the current detector", async () => {
    const h = await makeHarness();
    const direct = h.tracker.initialize(); // gen G0, fileset[0] (sync reg)
    settleFileset(0);
    await flush(); // G0's GPU detector[0] pending
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush(); // start (gen G1) registered fileset[1]
    settleFileset(1);
    await flush(); // G1's GPU detector[1] pending
    const lmNew = makeLandmarker();
    settleDetector(1, lmNew);
    expect(await p).toBe(true);
    // G0's detector arrives LATE: closed, never installed.
    const lmStale = makeLandmarker();
    settleDetector(0, lmStale);
    await flush();
    expect(await direct).toBe(false);
    expect(lmStale.close).toHaveBeenCalledTimes(1);
    expect(lmNew.close).not.toHaveBeenCalled(); // current detector untouched
    expect(h.tracker.isRunning()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// P0.04 video independence + HT-C07/HT-C08
// ---------------------------------------------------------------------------

describe("P0.04 video independence", () => {
  it("video is attached and played BEFORE MediaPipe initialization settles", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    // MediaPipe is still pending, but the video is already attached and
    // playing — a later init failure cannot leave the preview black.
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.play).toHaveBeenCalledTimes(1);
    expect(h.video.paused).toBe(false);
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p).toBe(true);
  });

  it("a working video is never re-attached or replayed on restart", async () => {
    const h = await makeHarness();
    markPlaying(h.video, h.stream);
    await finishGpuInit(h, makeLandmarker());
    expect(h.video.play).not.toHaveBeenCalled(); // already playing: no play()
    expect(h.video.srcObject).toBe(h.stream); // same stream: no re-assign
  });

  it("HT-C07: a genuine playback rejection fails the startup honestly — no detector, no searching", async () => {
    const h = await makeHarness();
    h.video.play.mockRejectedValueOnce(new Error("play() blocked"));
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    expect(await p).toBe(false);
    // No MediaPipe initialization was ever started.
    expect(mp.filesets).toHaveLength(0);
    // No "searching" was claimed; the failure was reported.
    expect(h.statuses).not.toContain("searching");
    expect(h.statuses[h.statuses.length - 1]).toBe("unavailable");
    expect(h.errors).toHaveLength(1);
    expect(h.tracker.isRunning()).toBe(false);
  });

  it("HT-C07: already working camera footage is preserved on playback failure", async () => {
    const h = await makeHarness();
    // Camera stream attached and producing frames, but the preview has
    // not started (paused) — playback then genuinely rejects.
    h.video.srcObject = h.stream;
    h.video.readyState = 2;
    h.video.videoWidth = 640;
    h.video.videoHeight = 480;
    h.video.paused = true;
    h.video.play.mockRejectedValueOnce(new Error("autoplay blocked"));
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    expect(await p).toBe(false);
    // The camera and the element's state stay untouched for the caller
    // (Q014: never stop working camera footage).
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.video.pause).not.toHaveBeenCalled();
    expect(h.video.srcObject).toBe(h.stream);
  });

  it("HT-C08: a cancelled startup does not wait for a pending play() to settle", async () => {
    const h = await makeHarness();
    const lateRejectPlay: { fn?: (e: unknown) => void } = {};
    h.video.play.mockImplementationOnce(
      () =>
        new Promise<void>((_, rej) => {
          lateRejectPlay.fn = rej;
        }),
    );
    const p1 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush(); // startup awaiting play()
    // Cancellation: the caller must settle false NOW, without waiting.
    await h.tracker.stopLoopOnly();
    expect(await p1).toBe(false); // settled before play resolves
    // The abandoned play() settles late; the late rejection is consumed
    // safely and never touches current state.
    lateRejectPlay.fn?.(new Error("late play rejection"));
    await flush();
    expect(h.tracker.isRunning()).toBe(false);
    expect(h.errors).toHaveLength(0); // stale rejection: silent
    // A NEW session can still start and play (the mock plays normally now).
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p2).toBe(true);
    expect(h.tracker.isRunning()).toBe(true);
  });

  it("HT-C08: a cancelled startup does not wait for native model loading", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0); // fileset resolved, GPU detector pending
    await flush();
    await h.tracker.stopLoopOnly();
    // The caller settles false WITHOUT the detector settling.
    expect(await p).toBe(false);
    // The native createFromOptions settles LATE: its detector is closed,
    // never installed, and the late success never resurrects anything.
    const lm = makeLandmarker();
    settleDetector(0, lm);
    await flush();
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(h.tracker.isRunning()).toBe(false);
  });

  it("a different stream replaces srcObject (facing switch)", async () => {
    const h = await makeHarness();
    await finishGpuInit(h, makeLandmarker());
    const stream2 = makeStream();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, stream2);
    await flush();
    settleFileset(1);
    await flush();
    settleDetector(1, makeLandmarker());
    expect(await p).toBe(true);
    expect(h.video.srcObject).toBe(stream2);
  });
});

// ---------------------------------------------------------------------------
// Inference scheduling (preserved, adapted to currentTime identity)
// ---------------------------------------------------------------------------

describe("inference scheduling", () => {
  it("runs exactly one inference loop: one pending rVFC callback at a time", async () => {
    const h = await makeHarness();
    await finishGpuInit(h, makeLandmarker());
    expect(h.tracker.isRunning()).toBe(true);
    expect(h.video.rvfcQueue).toHaveLength(1);
    emitFrame(h.video, 0.1, 100);
    expect(h.video.rvfcQueue).toHaveLength(1); // rescheduled exactly once
  });

  it("processes only new frames: repeated mediaTime is skipped", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100); // new frame → inference
    emitFrame(h.video, 0.1, 140); // duplicate → skipped
    emitFrame(h.video, 0.1, 180); // still duplicate → skipped
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
    emitFrame(h.video, 0.14, 220); // genuinely new frame
    expect(lm.detectForVideo).toHaveBeenCalledTimes(2);
  });

  it("passes strictly increasing timestamps to detectForVideo even when the clock stalls", async () => {
    const h = await makeHarness(undefined, Infinity);
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100);
    emitFrame(h.video, 0.14, 100); // clock stalled
    emitFrame(h.video, 0.18, 100); // clock stalled
    const ts = lm.detectForVideo.mock.calls.map((c) => c[1] as number);
    expect(ts).toHaveLength(3);
    for (let i = 1; i < ts.length; i++) {
      expect(ts[i]).toBeGreaterThan(ts[i - 1]);
    }
  });

  it("cancels a pending rVFC callback on shutdown", async () => {
    const h = await makeHarness();
    await finishGpuInit(h, makeLandmarker());
    expect(h.video.rvfcQueue).toHaveLength(1);
    await h.tracker.stopLoopOnly();
    expect(h.video.cancelVideoFrameCallback).toHaveBeenCalledWith(1);
    expect(h.video.rvfcQueue).toHaveLength(0);
  });

  it("stale rVFC callbacks after restart never infer, emit frames or reschedule", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1);
    emitFrame(h.video, 0.1, 100); // one processed frame, callback rescheduled
    const stale = h.video.rvfcQueue[0]; // pending callback from session A
    await h.tracker.stopLoopOnly(); // cancels it (queue emptied)
    // A NEW session starts with its own detector and callback.
    const lm2 = makeLandmarker();
    await finishGpuInit(h, lm2);
    const framesBefore = h.frames.length;
    // The stale callback is delivered late (with a new currentTime): it
    // must be rejected before inference, frame emission or rescheduling.
    h.video.currentTime = 0.2;
    stale.callback(120, { mediaTime: 0.2, expectedDisplayTime: 120 });
    expect(lm2.detectForVideo).not.toHaveBeenCalled();
    expect(h.frames.length).toBe(framesBefore);
    expect(h.video.rvfcQueue).toHaveLength(1); // only session B's callback
  });

  it("skips inference when video has invalid or unready dimensions or a dead stream", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    markPlaying(h.video, h.stream);

    h.video.videoWidth = 0; // invalid dimensions
    emitFrame(h.video, 0.1, 100);
    expect(lm.detectForVideo).not.toHaveBeenCalled();

    h.video.videoWidth = 640;
    h.video.readyState = 1; // metadata not loaded
    emitFrame(h.video, 0.14, 140);
    expect(lm.detectForVideo).not.toHaveBeenCalled();

    h.video.readyState = 2;
    h.video.paused = true; // paused element
    emitFrame(h.video, 0.18, 180);
    expect(lm.detectForVideo).not.toHaveBeenCalled();

    h.video.paused = false;
    h.video.srcObject = makeStream("ended"); // dead stream
    emitFrame(h.video, 0.22, 220);
    expect(lm.detectForVideo).not.toHaveBeenCalled();

    h.video.srcObject = h.stream; // everything healthy again
    emitFrame(h.video, 0.26, 260);
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
  });

  it("frame timestamps and throttle state reset on restart", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1);
    emitFrame(h.video, 0.5, 100); // mediaTime 0.5 processed
    await h.tracker.stopLoopOnly();

    // Restart: the same mediaTime must count as a NEW frame
    // (lastFrameTime was reset), and the throttle window restarted.
    const lm2 = makeLandmarker();
    await finishGpuInit(h, lm2);
    emitFrame(h.video, 0.5, 100);
    expect(lm2.detectForVideo).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Error handling + honest status (preserved)
// ---------------------------------------------------------------------------

describe("inference failure and degradation", () => {
  it("repeated inference errors stop the loop and degrade to camera-only/touch", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockImplementation(() => {
      throw new Error("inference crashed");
    });
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100);
    emitFrame(h.video, 0.14, 140);
    expect(h.tracker.isRunning()).toBe(true); // still retrying (2 < 3)
    emitFrame(h.video, 0.18, 180);
    expect(h.tracker.isRunning()).toBe(false); // degraded
    expect(lm.close).toHaveBeenCalledTimes(1); // detector released
    await flush(); // degradation's guarded terminal status settles
    expect(h.statuses[h.statuses.length - 1]).toBe("unavailable");
    // Camera + preview untouched (tracker-only degradation).
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.pause).not.toHaveBeenCalled();
    // No further inference even if a frame slips in.
    emitFrame(h.video, 0.22, 220);
    expect(lm.detectForVideo).toHaveBeenCalledTimes(3);
  });

  it("one clean inference resets the consecutive-error counter", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    let n = 0;
    lm.detectForVideo.mockImplementation(() => {
      n += 1;
      if (n === 2) throw new Error("one-off");
      return { landmarks: [], handednesses: [] };
    });
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100); // ok
    emitFrame(h.video, 0.14, 140); // error (1)
    emitFrame(h.video, 0.18, 180); // ok → counter reset
    emitFrame(h.video, 0.22, 220); // error (1 again)
    expect(h.tracker.isRunning()).toBe(true);
    expect(lm.close).not.toHaveBeenCalled();
  });

  it("reports hand detection and loss honestly through statuses", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    let present = true;
    lm.detectForVideo.mockImplementation(() => ({
      landmarks: present ? [validHand()] : [],
      handednesses: present ? [[{ score: 0.9, categoryName: "Right" }]] : [],
    }));
    await finishGpuInit(h, lm);

    h.statuses.length = 0;
    emitFrame(h.video, 0.1, 100); // hand seen
    expect(h.statuses).toContain("tracking");
    h.statuses.length = 0;

    present = false;
    emitFrame(h.video, 0.14, 140); // hand gone, inside grace
    emitFrame(h.video, 0.18, 180);
    expect(h.statuses).not.toContain("searching");

    emitFrame(h.video, 0.22, 900); // far beyond the 600ms report threshold
    expect(h.statuses).toContain("searching");
  });

  it("handedness classification score feeds the recognizer as confidence, landmarks as input", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.87, categoryName: "Right" }]],
    });
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100);
    expect(h.frames.filter(Boolean).length).toBeGreaterThan(0);
    const frame = h.frames[h.frames.length - 1] as { confidence: number };
    expect(frame.confidence).toBe(0.87);
  });
});

// ---------------------------------------------------------------------------
// HT-C09 — landmark validity
// ---------------------------------------------------------------------------

describe("HT-C09 landmark validity", () => {
  it("malformed landmark count (20) never produces tracking status or interaction frames", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    const twenty = validHand().slice(0, 20);
    lm.detectForVideo.mockReturnValue({
      landmarks: [twenty],
      handednesses: [[{ score: 0.99, categoryName: "Right" }]],
    });
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100);
    expect(h.statuses).not.toContain("tracking");
    expect(h.frames.filter(Boolean).length).toBe(0); // recognizer got null
    expect(lm.detectForVideo).toHaveBeenCalledTimes(1);
  });

  it("non-finite landmark coordinates are rejected", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    const bad = validHand();
    bad[8] = { x: NaN, y: 0.5, z: 0 };
    lm.detectForVideo.mockReturnValue({
      landmarks: [bad],
      handednesses: [[{ score: 0.99, categoryName: "Right" }]],
    });
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100);
    expect(h.statuses).not.toContain("tracking");
    expect(h.frames.filter(Boolean).length).toBe(0);
  });

  it("empty landmarks are rejected; a valid hand afterwards is still detected", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    let present = false;
    lm.detectForVideo.mockImplementation(() => ({
      landmarks: present ? [validHand()] : [],
      handednesses: present ? [[{ score: 0.9, categoryName: "Right" }]] : [],
    }));
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100); // empty → no tracking
    expect(h.statuses).not.toContain("tracking");
    present = true;
    emitFrame(h.video, 0.14, 140); // valid hand → tracking
    expect(h.statuses).toContain("tracking");
    expect(h.frames.filter(Boolean).length).toBeGreaterThan(0);
  });

  it("confidence is zeroed for invalid hands even with a high handedness score", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({
      landmarks: [[{ x: 0.5, y: 0.5 }]], // 1 landmark — malformed
      handednesses: [[{ score: 0.95, categoryName: "Right" }]],
    });
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100);
    // The recognizer received null (no hand): no frame, no tracking.
    expect(h.frames.filter(Boolean).length).toBe(0);
    expect(h.statuses).not.toContain("tracking");
  });
});

// ---------------------------------------------------------------------------
// HT-C10 — honest shutdown status
// ---------------------------------------------------------------------------

describe("HT-C10 honest tracker-only shutdown status", () => {
  it("tracker-only shutdown reports lost, keeps camera/preview untouched", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    await finishGpuInit(h, lm);
    emitFrame(h.video, 0.1, 100);
    expect(h.statuses).toContain("tracking");

    await h.tracker.stopLoopOnly();
    // Tracking no longer runs: honest terminal status using the frozen
    // type — "lost", NOT a claim of active tracking, and NOT "unavailable"
    // (the CAMERA is not unavailable).
    expect(h.statuses[h.statuses.length - 1]).toBe("lost");
    expect(h.tracker.isRunning()).toBe(false);
    expect(lm.close).toHaveBeenCalledTimes(1);
    // Camera + preview untouched.
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.paused).toBe(false);
    expect(h.video.pause).not.toHaveBeenCalled();
  });

  it("repeated tracker-only shutdown is quiet (no status churn)", async () => {
    const h = await makeHarness();
    await finishGpuInit(h, makeLandmarker());
    await h.tracker.stopLoopOnly();
    const statusesAfterFirst = h.statuses.slice();
    await h.tracker.stopLoopOnly();
    await h.tracker.stopLoopOnly();
    expect(h.statuses).toEqual(statusesAfterFirst);
  });

  it("full stop reports unavailable (terminal, camera stopped)", async () => {
    const h = await makeHarness();
    await finishGpuInit(h, makeLandmarker());
    await h.tracker.stop();
    expect(h.cameraStop).toHaveBeenCalledTimes(1);
    expect(h.statuses[h.statuses.length - 1]).toBe("unavailable");
  });

  it("repeated full stop: detector closed once, no status churn", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    await h.tracker.stop();
    const statusesAfterFirst = h.statuses.slice();
    await h.tracker.stop();
    await h.tracker.stop();
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(h.statuses).toEqual(statusesAfterFirst);
  });
});

// ---------------------------------------------------------------------------
// Tracker-only shutdown (preserved)
// ---------------------------------------------------------------------------

describe("tracker-only shutdown", () => {
  it("stops inference, closes the detector, and preserves the camera and preview", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    expect(h.tracker.isRunning()).toBe(true);

    await h.tracker.stopLoopOnly();
    expect(h.tracker.isRunning()).toBe(false);
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.paused).toBe(false);
    expect(h.video.pause).not.toHaveBeenCalled();
    expect(h.statuses[h.statuses.length - 1]).toBe("lost");
  });

  it("invalidates a pending startup: start() during init returns false, late detector is closed", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush(); // GPU detector[0] pending
    await h.tracker.stopLoopOnly();
    const lm = makeLandmarker();
    settleDetector(0, lm);
    await flush();
    expect(await p).toBe(false);
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(h.tracker.isRunning()).toBe(false);
  });

  it("a late detector from a pre-shutdown generation is closed; the newer detector survives", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1);
    await h.tracker.stopLoopOnly(); // closes lm1
    // Second session installs lm2.
    const lm2 = makeLandmarker();
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(1);
    await flush();
    settleDetector(1, lm2);
    expect(await p2).toBe(true);
    expect(lm1.close).toHaveBeenCalledTimes(1);
    expect(lm2.close).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// R2 corrections — reentrancy, settlement, preview ownership, watchdog
// ---------------------------------------------------------------------------

describe("R2-01/R2-10 reentrant start from the lost-status notification", () => {
  it("reentrant start from 'lost': both callers settle, both loops stay single", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1); // session A running

    // Session B starts reentrantly from the "lost" notification issued by
    // a superseding start() — the replacement ticket is registered BEFORE
    // the notification, so B cannot be overwritten (nor overwrite A's
    // settlement). Both callers must settle correctly.
    const streamB = makeStream();
    let innerStart: Promise<boolean> | null = null;
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "lost" && innerStart === null) {
          innerStart = h.tracker.start(
            h.video as unknown as HTMLVideoElement,
            streamB,
          );
        }
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    // The outer start supersedes session A → "lost" → inner start claims.
    const outer = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    // The OUTER start (still pending at its initialization stage) was
    // superseded by the INNER reentrant claim: the inner session owns the
    // loop; the outer caller settled false. Both settled — nobody pends.
    settleFileset(1); // inner's init
    await flush();
    settleDetector(1, makeLandmarker());
    const outerOk = await outer;
    const inner = innerStart!;
    const innerOk = await inner;
    // The final owner is exactly one of them, and whoever was superseded
    // received FALSE — no caller left pending forever, no double loop.
    expect(outerOk === true ? innerOk === false : innerOk === true).toBe(true);
    expect(h.tracker.isRunning()).toBe(true);
    expect(h.video.rvfcQueue).toHaveLength(1); // exactly one loop
    // The surviving session's stream is the one its start() claimed last
    // (the reentrant inner claim on streamB supersedes the outer's).
    const ownerStream = h.video.srcObject;
    expect([h.stream, streamB]).toContain(ownerStream);
    void ownerStream;
  });

  it("reentrant stop/start must not publish an obsolete unavailable into the new session", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    // A stop() whose terminal "unavailable" is issued; a reentrant start
    // from an EARLIER notification claims a new session before the
    // terminal emission — the obsolete "unavailable" must NOT land on the
    // new session's status sequence.
    const stream2 = makeStream();
    let newerStart: Promise<boolean> | null = null;
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "lost" && newerStart === null) {
          newerStart = h.tracker.start(
            h.video as unknown as HTMLVideoElement,
            stream2,
          );
        }
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    await h.tracker.stop();
    expect(newerStart).not.toBeNull();
    await flush();
    settleFileset(1);
    await flush();
    settleDetector(1, makeLandmarker());
    expect(await newerStart!).toBe(true);
    // Terminal statuses: session A ran → "lost" on stop; the reentrant
    // newer session initialized and reached "searching". The obsolete
    // stop's "unavailable" was suppressed — it never appears AFTER the
    // newer session's "initializing".
    expect(h.statuses).toEqual([
      "initializing",
      "searching",
      "lost",
      "initializing",
      "searching",
    ]);
    expect(h.tracker.isRunning()).toBe(true);
  });
});

describe("R2-02 successful startup settlement", () => {
  it("stop from the searching-status notification: startup must NOT return true", async () => {
    const h = await makeHarness();
    // The onStatus callback stops the tracker when "searching" is
    // published — the startup caller must receive FALSE (never true with
    // isRunning false).
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "searching") void h.tracker.stopLoopOnly();
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, makeLandmarker());
    expect(await p).toBe(false); // cancelled from the notification
    expect(h.tracker.isRunning()).toBe(false);
    // "searching" published → the callback stopped the tracker → the
    // cancelled startup settled false and the honest terminal status
    // ("unavailable" — tracking off, camera fine) closed the sequence.
    expect(h.statuses[h.statuses.length - 1]).not.toBe("searching");
    expect(h.statuses[h.statuses.length - 1]).not.toBe("initializing");
    expect(h.cameraStop).not.toHaveBeenCalled();
  });

  it("stop from the tracking-status notification: no stale interaction frame is emitted", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    // The onStatus callback stops the tracker the moment "tracking" is
    // published; the in-flight inference must not emit a stale frame.
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "tracking") void h.tracker.stopLoopOnly();
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, lm);
    await p;
    emitFrame(h.video, 0.1, 100); // hand detected → "tracking" → stop
    // The frame emission is suppressed: the status callback cancelled
    // tracking BEFORE the frame was emitted.
    expect(h.frames.filter(Boolean).length).toBe(0);
    expect(h.tracker.isRunning()).toBe(false);
    expect(h.statuses[h.statuses.length - 1]).toBe("lost");
  });
});

describe("R2-04 transitional video ownership", () => {
  it("stopLoopOnly followed by full stop: the CORRECT old preview is released", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    // Tracker-only stop: footage keeps running, preview preserved.
    await h.tracker.stopLoopOnly();
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.paused).toBe(false);
    expect(h.video.pause).not.toHaveBeenCalled();
    // Full stop afterwards: the (old) preview is released —
    // stopLoopOnly did not lose the reference.
    await h.tracker.stop();
    expect(h.video.pause).toHaveBeenCalledTimes(1); // real sync pause
    expect(h.video.srcObject).toBeNull();
    expect(h.cameraStop).toHaveBeenCalledTimes(1);
  });

  it("an obsolete full stop never touches a newer preview", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1); // session A on stream A
    // Obsolete stop captured video A; a NEWER session then claims the
    // element with stream B (reentrant from the lost notification).
    const stream2 = makeStream();
    let newerStart: Promise<boolean> | null = null;
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "lost" && newerStart === null) {
          newerStart = h.tracker.start(
            h.video as unknown as HTMLVideoElement,
            stream2,
          );
        }
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    await h.tracker.stop();
    await flush();
    settleFileset(1);
    await flush();
    settleDetector(1, makeLandmarker());
    expect(await newerStart!).toBe(true);
    // The newer session's preview (srcObject + playing) is untouched by
    // the obsolete stop.
    expect(h.video.srcObject).toBe(stream2);
    expect(h.video.paused).toBe(false);
    expect(h.video.pause).toHaveBeenCalledTimes(0);
  });
});

describe("R2-05 honest cancellation status", () => {
  it("stop during initialization: no permanent initializing status", async () => {
    const h = await makeHarness();
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush(); // GPU detector pending; status is "initializing"
    expect(h.statuses).toContain("initializing");
    await h.tracker.stopLoopOnly();
    expect(await p).toBe(false);
    await flush();
    // The final tracking status is NOT "initializing" — an honest
    // terminal value was published instead.
    const last = h.statuses[h.statuses.length - 1];
    expect(last).not.toBe("initializing");
    expect(["unavailable", "lost"]).toContain(last);
    // The CAMERA is not unavailable (tracker-only stop).
    expect(h.cameraStop).not.toHaveBeenCalled();
  });
});

describe("R2-03/R2-06 callback re-entry and scheduling", () => {
  it("cancellation from the GPU error callback: CPU fallback must NOT start", async () => {
    const h = await makeHarness();
    // The onError callback stops the tracker when the GPU failure is
    // reported — the CPU fallback must not be initiated afterwards.
    h.tracker.setCallbacks({
      onStatus: (s) => h.statuses.push(s),
      onFrame: (f) => h.frames.push(f),
      onError: () => {
        void h.tracker.stopLoopOnly();
      },
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    failDetector(0, new Error("GPU failed"));
    await flush();
    expect(await p).toBe(false);
    // No CPU fallback detector was ever requested.
    expect(mp.detectors).toHaveLength(1);
    expect(detectorDelegate(0)).toBe("GPU");
    expect(h.tracker.isRunning()).toBe(false);
  });

  it("three consecutive inference failures in rAF mode: zero pending callbacks after degradation", async () => {
    const h = await makeHarness({ noRvfc: true });
    const lm = makeLandmarker();
    lm.detectForVideo.mockImplementation(() => {
      throw new Error("inference crashed");
    });
    await finishGpuInit(h, lm);
    markPlaying(h.video, h.stream);
    // First two errors: retrying (loop still schedules). The tick
    // callback runs; the rAF handle is re-registered only while running.
    advanceFrame(h.video, 0.1);
    rafTick(100); // error 1
    advanceFrame(h.video, 0.14);
    rafTick(140); // error 2
    expect(h.tracker.isRunning()).toBe(true);
    expect(rafState.queue).toHaveLength(1); // still scheduling
    advanceFrame(h.video, 0.18);
    rafTick(180); // error 3 → degradation
    expect(h.tracker.isRunning()).toBe(false);
    // R2-06: after degradation there are ZERO pending inference callbacks.
    expect(rafState.queue).toHaveLength(0);
    // Camera and preview untouched (camera-only/touch degradation).
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.video.pause).not.toHaveBeenCalled();
  });

  it("direct invocation of a captured stale callback: no inference, emission or rescheduling", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1);
    advanceFrame(h.video, 0.1);
    emitFrame(h.video, 0.1, 100); // one processed frame; callback rescheduled
    const stale = h.video.rvfcQueue.shift()!; // capture session A's callback
    await h.tracker.stopLoopOnly();
    // A NEW session starts with its own detector and callback.
    const lm2 = makeLandmarker();
    await finishGpuInit(h, lm2);
    const framesBefore = h.frames.length;
    const queueBefore = h.video.rvfcQueue.length;
    // Direct invocation of the STALE callback (bypassing the element):
    // rejected before inference, frame emission or rescheduling.
    stale.callback(200, { mediaTime: 0.5, expectedDisplayTime: 200 });
    expect(lm2.detectForVideo).not.toHaveBeenCalled();
    expect(h.frames.length).toBe(framesBefore);
    expect(h.video.rvfcQueue).toHaveLength(queueBefore);
  });
});

// ---------------------------------------------------------------------------
// Final bounded corrections — watchdog timing, handle ownership, cleanup
// ---------------------------------------------------------------------------

describe("final correction 1 — watchdog disarms after loss, re-arms on detection", () => {
  it("no repeated 1 ms timer after the loss report: exactly one timer fires per window", async () => {
    vi.useFakeTimers();
    // Deterministic monotonic clock: performance.now() advances WITH the
    // fake timers, so the watchdog's stamp domain matches its timer
    // domain exactly (no real-time jitter between the two).
    vi.stubGlobal("performance", { now: vi.fn(() => Date.now()) });
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockReturnValue({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await tickFlush();
    settleFileset(0);
    await tickFlush();
    settleDetector(0, lm);
    await p;
    emitFrame(h.video, 0.1, 100);
    expect(h.statuses).toContain("tracking");
    // Complete silence past the threshold: the loss is reported once.
    await vi.advanceTimersByTimeAsync(650);
    expect(h.statuses[h.statuses.length - 1]).toBe("searching");
    // The watchdog DISARMED after the report: a long silence must not
    // produce ANY further status activity (no repeated 1 ms re-check
    // churn, no duplicate emissions).
    const statusesAfterLoss = h.statuses.slice();
    await vi.advanceTimersByTimeAsync(2000);
    expect(h.statuses).toEqual(statusesAfterLoss); // still "searching", once
    expect(vi.getTimerCount()).toBe(0); // fully disarmed
    vi.unstubAllGlobals();
  });

  it("a new valid hand detection after loss re-arms the watchdog", async () => {
    vi.useFakeTimers();
    // Deterministic monotonic clock (see the disarm test above).
    vi.stubGlobal("performance", { now: vi.fn(() => Date.now()) });
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockImplementation(() => ({
      landmarks: [validHand()],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    }));
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await tickFlush();
    settleFileset(0);
    await tickFlush();
    settleDetector(0, lm);
    await p;
    emitFrame(h.video, 0.1, 100); // hand seen
    await vi.advanceTimersByTimeAsync(650); // loss
    expect(h.statuses[h.statuses.length - 1]).toBe("searching");
    expect(vi.getTimerCount()).toBe(0); // disarmed
    // Hand returns: the watchdog re-arms (a live timer exists again) and
    // a subsequent silence reports the loss a second time at the
    // threshold — measured from the NEW detection.
    emitFrame(h.video, 0.14, 200);
    expect(vi.getTimerCount()).toBe(1); // re-armed by the new detection
    await vi.advanceTimersByTimeAsync(650);
    expect(h.statuses[h.statuses.length - 1]).toBe("searching");
    // Exactly two loss reports (one per detection→silence cycle), no
    // spurious churn between them.
    const searchingCount = h.statuses.filter((s) => s === "searching").length;
    expect(searchingCount).toBe(3); // initial "searching" + two loss reports
    vi.unstubAllGlobals();
  });
});

describe("final correction 2 — stale callback cannot erase a newer handle", () => {
  it("a stale rVFC callback does not clear the newer session's pending handle", async () => {
    const h = await makeHarness();
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1);
    emitFrame(h.video, 0.1, 100); // processed; callback rescheduled (handle 2)
    const stale = h.video.rvfcQueue.shift()!; // capture session A's callback
    await h.tracker.stopLoopOnly();
    // A NEW session starts: its callback is registered under a NEW handle.
    const lm2 = makeLandmarker();
    await finishGpuInit(h, lm2);
    expect(h.video.rvfcQueue).toHaveLength(1);
    const newerHandle = h.video.rvfcQueue[0].handle;
    // The stale callback fires LATE: it must NOT erase the newer pending
    // handle from the scheduler's ownership.
    h.video.currentTime = 0.2;
    stale.callback(150, { mediaTime: 0.2, expectedDisplayTime: 150 });
    // The newer session's callback is still pending and deliverable: the
    // element still holds exactly the newer registration.
    expect(h.video.rvfcQueue).toHaveLength(1);
    expect(h.video.rvfcQueue[0].handle).toBe(newerHandle);
    // And delivering it works normally (inference proceeds on session B).
    emitFrame(h.video, 0.3, 200);
    expect(lm2.detectForVideo).toHaveBeenCalledTimes(1);
  });

  it("a stale rAF callback does not clear the newer session's pending rAF handle", async () => {
    const h = await makeHarness({ noRvfc: true });
    const lm1 = makeLandmarker();
    await finishGpuInit(h, lm1);
    markPlaying(h.video, h.stream);
    advanceFrame(h.video, 0.1);
    // Session A's tick: we need its callback identity — deliver one tick
    // and capture the rescheduled entry.
    rafTick(100);
    const staleTick = rafState.queue[0];
    await h.tracker.stopLoopOnly(); // cancels session A's pending rAF
    // A NEW session starts and registers its own rAF callback.
    const lm2 = makeLandmarker();
    await finishGpuInit(h, lm2);
    expect(rafState.queue).toHaveLength(1);
    const newerId = rafState.queue[0].id;
    // The STALE tick fires late: it must not erase the newer handle.
    staleTick.cb(140);
    // The newer session's rAF callback is still pending with its own id.
    expect(rafState.queue).toHaveLength(1);
    expect(rafState.queue[0].id).toBe(newerId);
    // Delivering the newer callback proceeds normally.
    advanceFrame(h.video, 0.2);
    rafTick(180);
    expect(lm2.detectForVideo).toHaveBeenCalledTimes(1);
  });
});

describe("final correction 3 — unexpected startup failure releases everything", () => {
  it("an exception during startup closes the detector, cancels callbacks and watchdog, settles false, keeps camera", async () => {
    const h = await makeHarness();
    // Force an unexpected failure INSIDE runStartup after the detector is
    // installed: make reportStatus throw synchronously at "searching".
    const lm = makeLandmarker();
    const boom = new Error("unexpected status callback failure");
    h.tracker.setCallbacks({
      onStatus: (s) => {
        h.statuses.push(s);
        if (s === "searching") throw boom;
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, lm);
    // The startup failed: settled false, never rejected, never pends.
    expect(await p).toBe(false);
    // The unexpected failure was reported.
    expect(h.errors).toContain(boom);
    // Scoped cleanup ran: the detector is CLOSED, no pending inference
    // callbacks remain (rVFC queue empty via cancellation), and the
    // watchdog is disarmed (no pending timers beyond nothing).
    expect(lm.close).toHaveBeenCalledTimes(1);
    expect(h.tracker.isRunning()).toBe(false);
    expect(h.video.rvfcQueue).toHaveLength(0);
    // The CAMERA is untouched (it works independently).
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.video.pause).not.toHaveBeenCalled();
    expect(h.video.srcObject).toBe(h.stream); // preview preserved
  });

  it("degradation's terminal status is suppressed when a reentrant start claims ownership", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    lm.detectForVideo.mockImplementation(() => {
      throw new Error("inference crashed");
    });
    await finishGpuInit(h, lm);
    // A reentrant start() from the degradation "lost" notification claims
    // a new session; the degradation's own "unavailable" must NOT land on
    // the newer session's status sequence.
    const stream2 = makeStream();
    let newerStart: Promise<boolean> | null = null;
    const statuses: string[] = [];
    h.tracker.setCallbacks({
      onStatus: (s) => {
        statuses.push(s);
        h.statuses.push(s);
        if (s === "lost" && newerStart === null) {
          newerStart = h.tracker.start(
            h.video as unknown as HTMLVideoElement,
            stream2,
          );
        }
      },
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    markPlaying(h.video, h.stream);
    emitFrame(h.video, 0.1, 100); // error 1
    emitFrame(h.video, 0.14, 140); // error 2
    emitFrame(h.video, 0.18, 180); // error 3 → degradation + reentrant start
    expect(h.tracker.isRunning()).toBe(false); // old loop degraded
    await flush();
    settleFileset(1);
    await flush();
    settleDetector(1, makeLandmarker());
    expect(await newerStart!).toBe(true); // the newer session succeeded
    // The degradation's "unavailable" never appeared: the reentrant start
    // claimed ownership before the terminal emission.
    expect(statuses).not.toContain("unavailable");
    expect(h.tracker.isRunning()).toBe(true);
  });

  it("full stop clears the released preview ownership; a newer session's ownership survives", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    await finishGpuInit(h, lm);
    // Full stop: the preview is released (srcObject null, paused) and the
    // transitional ownership is cleared — a subsequent tracker-only stop
    // cannot resurrect the dead element.
    await h.tracker.stop();
    expect(h.video.srcObject).toBeNull();
    expect(h.video.pause).toHaveBeenCalledTimes(1);
    // A NEWER session claims the element again.
    const lm2 = makeLandmarker();
    h.tracker.setCallbacks({
      onStatus: (s) => h.statuses.push(s),
      onFrame: (f) => h.frames.push(f),
      onError: (e) => h.errors.push(e),
    });
    const p2 = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(1);
    await flush();
    settleDetector(1, lm2);
    expect(await p2).toBe(true);
    // Tracker-only stop: the NEWER preview keeps running (the cleared old
    // ownership does not interfere).
    await h.tracker.stopLoopOnly();
    expect(h.video.srcObject).toBe(h.stream);
    expect(h.video.paused).toBe(false);
    expect(h.video.pause).toHaveBeenCalledTimes(1); // only the earlier full stop
  });
});


// ---------------------------------------------------------------------------
// Batch 3 — G05/G06 tracker-recognizer coordination
// ---------------------------------------------------------------------------

describe("Batch 3 G05: watchdog silence cancels a stale held pinch", () => {
  it("complete frame silence during a held pinch emits the zero-confidence cancellation frame", async () => {
    vi.useFakeTimers();
    // Deterministic monotonic clock (see the final-correction-1 tests).
    vi.stubGlobal("performance", { now: vi.fn(() => Date.now()) });
    const h = await makeHarness();
    const lm = makeLandmarker();
    // Realistic hand: a valid 21-point pinch sequence from the fixtures.
    const hand: Landmark[] = Array.from({ length: 21 }, (_, i) => ({
      x: 0.4 + (i === 4 || i === 8 ? 0 : i * 0.002),
      y: 0.5,
      z: 0,
    }));
    // Make thumb tip and index tip coincide (a genuine pinch) at (0.4, 0.5).
    hand[4] = { x: 0.4, y: 0.5, z: 0 };
    hand[8] = { x: 0.4, y: 0.5, z: 0 };
    // Palm geometry needs spread: wrist (0) to middle MCP (9).
    hand[0] = { x: 0.4, y: 0.75, z: 0 };
    hand[9] = { x: 0.4, y: 0.6, z: 0 };
    lm.detectForVideo.mockReturnValue({
      landmarks: [hand],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await tickFlush();
    settleFileset(0);
    await tickFlush();
    settleDetector(0, lm);
    await p;
    // Confirm the pinch (3 confirmation frames) and hold it.
    for (let i = 0; i < 6; i++) emitFrame(h.video, 0.1 + i * 0.01, 100 + i * 50);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.frames.filter((f) => f && (f as { grabActive: boolean }).grabActive).length).toBeGreaterThan(0);
    // COMPLETE silence: no rVFC callback, no currentTime advance. The
    // watchdog fires at the loss threshold and the recognizer's held
    // gesture is invalidated with a zero-confidence CANCELLATION frame —
    // never a confident release.
    await vi.advanceTimersByTimeAsync(650);
    // The silence cancellation is the LAST emitted frame: zero
    // confidence, grab released by cancellation (not a confident release).
    const last = h.frames[h.frames.length - 1] as
      | { grabActive: boolean; confidence: number; normalizedPointer: { x: number } }
      | null;
    expect(last).not.toBeNull();
    expect(last!.grabActive).toBe(false);
    expect(last!.confidence).toBe(0);
    // The pointer is the last valid position, not a fabricated center.
    expect(last!.normalizedPointer.x).not.toBeCloseTo(0.5, 2);
    // No synthetic CONFIDENT release ever came from the timer: after the
    // hold began, the ONLY grabActive-false frame is the zero-confidence
    // cancellation (pre-confirmation frames do not count as releases).
    const firstHeld = h.frames.findIndex(
      (f) => f && (f as { grabActive: boolean }).grabActive === true,
    );
    const postHold = h.frames.slice(firstHeld + 1) as Array<{
      grabActive: boolean;
      confidence: number;
    }>;
    const nonCancels = postHold.filter(
      (f) => f.grabActive === false && f.confidence > 0,
    );
    expect(nonCancels.length).toBe(0);
    const cancels = postHold.filter(
      (f) => f.grabActive === false && f.confidence === 0,
    );
    expect(cancels.length).toBe(1);
    vi.unstubAllGlobals();
  });
});

describe("Batch 3 G06: usable-hand status agrees with the recognizer", () => {
  it("a geometrically invalid hand does not refresh tracking status or the watchdog", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    // 21 finite landmarks BUT degenerate palm geometry (middle MCP on the
    // wrist): the recognizer rejects it — no frame, no status refresh.
    const degenerate: Landmark[] = Array.from({ length: 21 }, () => ({
      x: 0.3,
      y: 0.6,
      z: 0,
    }));
    degenerate[0] = { x: 0.4, y: 0.7, z: 0 };
    degenerate[9] = { x: 0.4, y: 0.7, z: 0 }; // palm scale unusable
    degenerate[4] = { x: 0.4, y: 0.5, z: 0 };
    degenerate[8] = { x: 0.4, y: 0.5, z: 0 };
    lm.detectForVideo.mockReturnValue({
      landmarks: [degenerate],
      handednesses: [[{ score: 0.95, categoryName: "Right" }]],
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, lm);
    await p;
    h.statuses.length = 0;
    emitFrame(h.video, 0.1, 100);
    emitFrame(h.video, 0.15, 150);
    emitFrame(h.video, 0.2, 200);
    // The rejected hand never produced "tracking" status.
    expect(h.statuses).not.toContain("tracking");
    // And no interaction frames were emitted for it.
    expect(h.frames.filter(Boolean).length).toBe(0);
  });

  it("an accepted pinch produces grabActive frames and tracking status", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    const hand: Landmark[] = Array.from({ length: 21 }, () => ({
      x: 0.4,
      y: 0.5,
      z: 0,
    }));
    hand[4] = { x: 0.4, y: 0.5, z: 0 };
    hand[8] = { x: 0.4, y: 0.5, z: 0 };
    hand[0] = { x: 0.4, y: 0.75, z: 0 };
    hand[9] = { x: 0.4, y: 0.6, z: 0 };
    lm.detectForVideo.mockReturnValue({
      landmarks: [hand],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, lm);
    await p;
    h.statuses.length = 0;
    for (let i = 0; i < 6; i++) emitFrame(h.video, 0.1 + i * 0.01, 100 + i * 50);
    expect(h.statuses).toContain("tracking");
    const held = h.frames.find(
      (f) => f && (f as { grabActive: boolean }).grabActive === true,
    );
    expect(held).toBeDefined();
  });
});

describe("Batch 3 G07: reset on shutdown clears recognizer gesture state", () => {
  it("stopLoopOnly resets a held pinch; a stale callback cannot emit frames afterwards", async () => {
    const h = await makeHarness();
    const lm = makeLandmarker();
    const hand: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.4, y: 0.5, z: 0 }));
    hand[0] = { x: 0.4, y: 0.75, z: 0 };
    hand[9] = { x: 0.4, y: 0.6, z: 0 };
    lm.detectForVideo.mockReturnValue({
      landmarks: [hand],
      handednesses: [[{ score: 0.9, categoryName: "Right" }]],
    });
    const p = h.tracker.start(h.video as unknown as HTMLVideoElement, h.stream);
    await flush();
    settleFileset(0);
    await flush();
    settleDetector(0, lm);
    await p;
    for (let i = 0; i < 6; i++) emitFrame(h.video, 0.1 + i * 0.01, 100 + i * 50);
    const heldBefore = h.frames.some(
      (f) => f && (f as { grabActive: boolean }).grabActive === true,
    );
    expect(heldBefore).toBe(true);
    const stale = h.video.rvfcQueue.shift();
    // Tracking shutdown: the recognizer's gesture state is reset with the
    // loop (teardownSync calls recognizer.reset()).
    await h.tracker.stopLoopOnly();
    expect(h.tracker.getRecognizer().snapshot().grabActive).toBe(false);
    // A stale rVFC callback delivered after shutdown emits nothing.
    const framesBefore = h.frames.length;
    stale?.callback(1000, { mediaTime: 1.5, expectedDisplayTime: 1000 });
    expect(h.frames.length).toBe(framesBefore);
    // Camera and preview untouched.
    expect(h.cameraStop).not.toHaveBeenCalled();
    expect(h.video.srcObject).toBe(h.stream);
  });
});
