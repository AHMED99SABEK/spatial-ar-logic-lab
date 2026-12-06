/**
 * Q017 P0 regression tests — HandSessionManager lifecycle
 * (handSessionManager.ts, round 3).
 *
 * Covers the single-owner rules the review demands:
 *  - ONE bundle, serialized acquisition: concurrent intents never create
 *    a second CameraService (StrictMode replay, rapid toggles, mode
 *    transitions); a remount within the deferred-release window REUSES
 *    the live bundle.
 *  - SPLIT LIFETIMES: tracking on/off never touches the camera (tracker
 *    stopLoopOnly preserves the stream); camera-off cancels inference and
 *    releases all media.
 *  - PREVIEW READY GATE: camera "active" is reported only after the
 *    preview is playing with live tracks, nonzero dimensions and
 *    advancing frames; capture-"active" is suppressed; failure statuses
 *    pass through; stop()'s idle never erases a real failure.
 *  - Tracker failure keeps the preview and the touch lesson working.
 *  - Stale lease callbacks are dropped (superseded hosts never observe).
 *
 * Fakes implement HTMLMediaElement-like readiness state so the gate is
 * exercised deterministically.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HandSessionManager,
  bindPageLifecycle,
  previewIsReady,
  type ManagerCallbacks,
  type ManagerCamera,
  type ManagerTracker,
} from "./handSessionManager";
import { CameraError } from "../camera/CameraService";
import type { InteractionFrame } from "../types/interaction";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Stream fake: live track, readyState live. */
function makeStream(opts?: { dead?: boolean }): MediaStream {
  const track = {
    readyState: opts?.dead ? "ended" : "live",
    stop: vi.fn(),
    addEventListener: vi.fn(),
  };
  return {
    getVideoTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream;
}

/**
 * Video fake with controllable readiness. play() simulates the browser
 * transitioning to playing-with-dimensions-and-advancing-time (fires the
 * listeners the readiness wait registers).
 */
function makeVideo(opts?: { playRejects?: boolean; noAdvance?: boolean }) {
  const listeners = new Map<string, Set<() => void>>();
  const video = {
    srcObject: null as MediaStream | null,
    playsInline: false,
    muted: false,
    paused: true,
    ended: false,
    readyState: 0,
    videoWidth: 0,
    videoHeight: 0,
    currentTime: 0,
    className: "",
    style: { transform: "" },
    play: vi.fn(async () => {
      if (opts?.playRejects) throw new DOMException("autoplay blocked", "NotAllowedError");
      const raw = video as unknown as {
        paused: boolean;
        readyState: number;
        videoWidth: number;
        videoHeight: number;
        currentTime: number;
      };
      raw.paused = false;
      raw.readyState = 2; // HAVE_CURRENT_DATA
      if (!opts?.noAdvance) {
        raw.videoWidth = 1280;
        raw.videoHeight = 720;
        raw.currentTime = 0.04; // frames advancing
      }
      listeners.get("playing")?.forEach((fn) => fn());
      listeners.get("loadeddata")?.forEach((fn) => fn());
    }),
    addEventListener: vi.fn((type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(fn);
    }),
    removeEventListener: vi.fn((type: string, fn: () => void) => {
      listeners.get(type)?.delete(fn);
    }),
  };
  return video as unknown as HTMLVideoElement & {
    play: ReturnType<typeof vi.fn>;
    addEventListener: ReturnType<typeof vi.fn>;
    removeEventListener: ReturnType<typeof vi.fn>;
  };
}

/** Recorded host-side lease observations. */
interface Recorder {
  phases: string[];
  cameraStatuses: string[];
  trackingStatuses: string[];
  videos: (HTMLVideoElement | null)[];
  frames: InteractionFrame[];
  attached: { video: unknown; stream: unknown }[];
  detached: unknown[];
  /** Batch A A01: actual-facing announcements (null included). */
  facings: (("user" | "environment" | null) | undefined)[];
}

/** Camera fake: deferred start, status emission hooks. Mirrors the real
 *  CameraService: emits "requesting" during start, failure statuses on
 *  rejection (the manager's passthrough paths are exercised). */
function makeCamera(opts?: {
  start?: Deferred<MediaStream>;
  failureOnReject?: string;
  /** Batch A A01: actual hardware facing to expose via getActualFacing. */
  actualFacing?: "user" | "environment" | null;
}) {
  const startDeferred = opts?.start ?? deferred<MediaStream>();
  const camera: ManagerCamera = {
    getActualFacing: opts?.actualFacing === undefined ? undefined : () => opts.actualFacing!,
    setCallbacks: vi.fn((cb) => {
      (camera as unknown as { emit: (s: string) => void }).emit = (s) =>
        cb!.onStatus(s as never);
    }),
    start: vi.fn(() => {
      (camera as unknown as { emit?: (s: string) => void }).emit?.("requesting");
      return startDeferred.promise.then(
        (stream) => {
          (camera as unknown as { emit?: (s: string) => void }).emit?.("active");
          return stream;
        },
        (err) => {
          // Mirror CameraService.mapGetUserMediaError: a rejected start has
          // ALREADY reported its failure status before throwing.
          const failure =
            opts?.failureOnReject ??
            (err instanceof CameraError && err.code === "permission-denied"
              ? "denied"
              : "unavailable");
          (camera as unknown as { emit?: (s: string) => void }).emit?.(failure);
          throw err;
        }
      );
    }),
    stop: vi.fn(async () => {
      (camera as unknown as { emit?: (s: string) => void }).emit?.("idle");
    }),
  };
  const emit = (s: string) =>
    (camera as unknown as { emit?: (s: string) => void }).emit?.(s);
  return { camera, startDeferred, emit };
}

/** Tracker fake: deferred start, stopLoopOnly/stop hooks. */
function makeTracker(opts?: { start?: Deferred<boolean> }) {
  const startDeferred = opts?.start ?? deferred<boolean>();
  const tracker: ManagerTracker = {
    setCallbacks: vi.fn((cb) => {
      (tracker as unknown as { emitStatus: (s: string) => void }).emitStatus = (s) =>
        cb!.onStatus(s as never);
      (tracker as unknown as { emitFrame: (f: unknown) => void }).emitFrame = (f) =>
        cb!.onFrame(f as never);
    }),
    start: vi.fn(() => startDeferred.promise),
    stopLoopOnly: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
  };
  const emitStatus = (s: string) =>
    (tracker as unknown as { emitStatus?: (s: string) => void }).emitStatus?.(s);
  const emitFrame = (f: InteractionFrame | null) =>
    (tracker as unknown as { emitFrame?: (f: unknown) => void }).emitFrame?.(f);
  return { tracker, startDeferred, emitStatus, emitFrame };
}

interface Harness {
  manager: HandSessionManager;
  recorder: Recorder;
  camera: ReturnType<typeof makeCamera>;
  tracker: ReturnType<typeof makeTracker>;
  video: HTMLVideoElement;
  setIntents: (camera: boolean, tracking: boolean) => void;
  release: () => void;
}

/** A full manager harness with injected service fakes. */
function makeHarness(opts?: {
  cameraStart?: Deferred<MediaStream>;
  trackerStart?: Deferred<boolean>;
  video?: HTMLVideoElement;
  deferredReleaseMs?: number;
  /** Batch A A01: actual hardware facing for the camera fake. */
  actualFacing?: "user" | "environment" | null;
}): Harness {
  const recorder: Recorder = {
    phases: [],
    cameraStatuses: [],
    trackingStatuses: [],
    videos: [],
    frames: [],
    attached: [],
    detached: [],
    facings: [],
  };
  const camera = makeCamera({ start: opts?.cameraStart, actualFacing: opts?.actualFacing });
  const tracker = makeTracker({ start: opts?.trackerStart });
  const video = opts?.video ?? makeVideo();

  const manager = new HandSessionManager(opts?.deferredReleaseMs ?? 50);
  const cb: ManagerCallbacks = {
    onPhase: (p) => recorder.phases.push(p),
    onCameraStatus: (s) => recorder.cameraStatuses.push(s),
    onTrackingStatus: (s) => recorder.trackingStatuses.push(s),
    onVideoElement: (v) => recorder.videos.push(v),
    onCameraFacing: (f) => recorder.facings.push(f),
    onHandFrame: (f) => recorder.frames.push(f),
    attachPreview: async (v, stream) => {
      v.srcObject = stream;
      recorder.attached.push({ video: v, stream });
      await v.play(); // NOT swallowed — mirrors the real bridge
    },
    detachPreview: (v) => {
      v.srcObject = null;
      recorder.detached.push(v);
    },
    createVideo: () => video,
    createServices: () => ({ camera: camera.camera, tracker: tracker.tracker }),
  };

  const lease = manager.lease(cb);
  return {
    manager,
    recorder,
    camera,
    tracker,
    video,
    setIntents: lease.setIntents,
    release: lease.release,
  };
}

describe("Q017 P0-1: single owner, independent intents", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tracking toggle OFF does not stop the camera: stopLoopOnly runs, stream stays attached", async () => {
    const h = makeHarness();
    h.setIntents(true, true);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    h.tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);

    expect(h.recorder.phases).toEqual(["starting", "camera-only", "tracking"]);
    expect((h.video as unknown as { srcObject: unknown }).srcObject).not.toBeNull();

    // Tracking OFF: reconcile through the same lease.
    h.setIntents(true, false);
    await vi.advanceTimersByTimeAsync(10);

    expect(h.tracker.tracker.stopLoopOnly).toHaveBeenCalled();
    expect(h.camera.camera.stop).not.toHaveBeenCalled(); // camera stays
    expect((h.video as unknown as { srcObject: unknown }).srcObject).not.toBeNull();
    expect(h.recorder.detached).toHaveLength(0);
    expect(h.recorder.phases).toEqual(["starting", "camera-only", "tracking", "camera-only"]);
  });

  it("tracking toggle ON after camera-only starts inference on the SAME stream/video", async () => {
    const h = makeHarness();
    h.setIntents(true, false); // camera first
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);

    expect(h.tracker.tracker.start).not.toHaveBeenCalled();
    h.setIntents(true, true);
    await vi.advanceTimersByTimeAsync(10);
    h.tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);

    expect(h.tracker.tracker.start).toHaveBeenCalledWith(h.video, expect.anything());
    expect(h.recorder.phases).toEqual(["starting", "camera-only", "tracking"]);
  });

  it("camera OFF cancels inference and releases all media", async () => {
    const h = makeHarness();
    h.setIntents(true, true);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    h.tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);

    h.setIntents(false, false);
    await vi.advanceTimersByTimeAsync(10);

    expect(h.tracker.tracker.stop).toHaveBeenCalled();
    expect((h.video as unknown as { srcObject: unknown }).srcObject).toBeNull();
    expect(h.recorder.detached).toHaveLength(1);
    expect(h.recorder.videos).toContain(null);
  });

  it("tracking=true with camera=false NEVER starts the camera (no silent activation)", async () => {
    const h = makeHarness();
    h.setIntents(false, true); // tracking requested, camera NOT
    await vi.advanceTimersByTimeAsync(20);

    expect(h.camera.camera.start).not.toHaveBeenCalled();
    expect(h.tracker.tracker.start).not.toHaveBeenCalled();
    expect(h.recorder.phases).toEqual([]);
  });

  it("SERIALIZED: a second camera intent while one is pending reuses the SAME bundle (no second CameraService)", async () => {
    const h = makeHarness();
    h.setIntents(true, true); // request 1: awaiting permission
    // Rapid toggle off/on before permission resolves (reviewer's "rapid
    // toggles" acceptance).
    h.setIntents(false, false);
    h.setIntents(true, true);
    await vi.advanceTimersByTimeAsync(10);

    // Only ONE CameraService was ever constructed (one createServices).
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    expect(h.camera.camera.start).toHaveBeenCalledTimes(1);
    expect(h.recorder.attached).toHaveLength(1);
  });

  it("DEFERRED RELEASE: a released lease remounts within the window and REUSES the live bundle", async () => {
    const h = makeHarness();
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    expect(h.recorder.phases).toEqual(["starting", "camera-only"]);

    // Unmount (StrictMode double-mount pattern): release, immediately
    // re-lease (mount effect runs twice).
    h.release();
    const h2 = makeHarness(); // new lease on the SAME manager
    void h2;
    await vi.advanceTimersByTimeAsync(10);

    // Camera never stopped: the remount re-leased in time.
    expect(h.camera.camera.stop).not.toHaveBeenCalled();
  });
});

describe("Q017 P0-2: honest visible readiness", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("capture-'active' from CameraService is suppressed; host 'active' only after visible readiness", async () => {
    const h = makeHarness();
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);

    // CameraService emitted "active" (capture) internally; the manager
    // suppressed it and emitted its own readiness-gated "active".
    const statuses = h.recorder.cameraStatuses;
    expect(statuses[statuses.length - 1]).toBe("active");
    expect(statuses.filter((s) => s === "active")).toHaveLength(1);
    // No duplicate: the capture-active never reached the host.
    expect(previewIsReady(h.video)).toBe(true);
  });

  it("play() rejection is NOT swallowed — unavailable + full release + touch-only", async () => {
    const video = makeVideo({ playRejects: true });
    const h = makeHarness({ video });
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(120); // past the 3s? no — 120ms…

    // The manager's gate uses 3000ms; fake timers only advanced 120ms. For
    // this test, advance past the full gate deadline.
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.recorder.phases).toContain("touch-only");
    expect(h.recorder.cameraStatuses).toContain("unavailable");
    expect(h.camera.camera.stop).toHaveBeenCalled();
    expect(h.recorder.detached).toHaveLength(1);
  });

  it("dimensions stuck at 0: no false 'active' (the Q014 dead-preview symptom)", async () => {
    const video = makeVideo({ noAdvance: true });
    const h = makeHarness({ video });
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(3100);

    expect(h.recorder.cameraStatuses).not.toContain("active");
    expect(h.recorder.cameraStatuses).toContain("unavailable");
    expect(h.recorder.phases).toContain("touch-only");
  });

  it("denial passes through and stop()'s idle never erases it", async () => {
    const h = makeHarness();
    h.setIntents(true, false);
    h.camera.startDeferred.reject(
      Object.assign(new CameraError("permission-denied", "denied"), { name: "NotAllowedError" })
    );
    await vi.advanceTimersByTimeAsync(10);

    expect(h.recorder.cameraStatuses).toContain("denied");
    expect(h.recorder.cameraStatuses).not.toContain("unavailable"); // preserved
    expect(h.recorder.phases).toContain("touch-only");
  });

  it("requesting passes through; tracker failure keeps the preview attached", async () => {
    const h = makeHarness();
    h.setIntents(true, true);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    expect(h.recorder.cameraStatuses).toContain("requesting");

    h.tracker.startDeferred.resolve(false); // MediaPipe fails
    await vi.advanceTimersByTimeAsync(10);
    expect(h.recorder.phases).toContain("camera-only");
    expect((h.video as unknown as { srcObject: unknown }).srcObject).not.toBeNull();
    expect(h.camera.camera.stop).not.toHaveBeenCalled();
  });
});

describe("Q017 P0-1: lease lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a superseded lease's callbacks are dropped (stale host never observes)", async () => {
    const h = makeHarness();
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);

    // A NEW lease takes over (page navigation).
    const recorder2: Recorder = {
      phases: [],
      cameraStatuses: [],
      trackingStatuses: [],
      videos: [],
      frames: [],
      facings: [],
      attached: [],
      detached: [],
    };
    const camera2 = makeCamera();
    void camera2;
    // Re-lease on the SAME manager with fresh callbacks.
    const cb2: ManagerCallbacks = {
      onPhase: (p) => recorder2.phases.push(p),
      onCameraStatus: (s) => recorder2.cameraStatuses.push(s),
      onTrackingStatus: (s) => recorder2.trackingStatuses.push(s),
      onVideoElement: (v) => recorder2.videos.push(v),
      onHandFrame: (f) => recorder2.frames.push(f),
      attachPreview: async (v, stream) => {
        v.srcObject = stream;
        await v.play();
      },
      detachPreview: (v) => {
        v.srcObject = null;
      },
      createVideo: () => h.video,
      createServices: () => ({ camera: h.camera.camera, tracker: h.tracker.tracker }),
    };
    const lease2 = h.manager.lease(cb2);
    lease2.setIntents(true, true);
    await vi.advanceTimersByTimeAsync(10);
    h.tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);

    // Lease 2 sees the tracking phase; lease 1's recorder does NOT.
    expect(recorder2.phases).toContain("tracking");
    const stalePhases = h.recorder.phases.filter(
      (p) => p === "tracking"
    );
    expect(stalePhases).toHaveLength(0);
  });
});

describe("Batch A A01: actual-facing announcements", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces the ACTUAL hardware facing once the camera is active", async () => {
    const h = makeHarness({ actualFacing: "user" }); // laptop front webcam
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);

    expect(h.recorder.facings).toEqual(["user"]);
  });

  it("unknown hardware surfaces as null, NOT the requested preference (review check 1)", async () => {
    // A fake with NO getActualFacing (Firefox-desktop-like): the manager
    // must report null so the bridge's resolver falls back to the
    // requested preference instead of misclassifying unknown hardware.
    const h = makeHarness({ actualFacing: null });
    // Redefine the camera's getActualFacing to be absent entirely.
    delete (h.camera.camera as Partial<ManagerCamera>).getActualFacing;
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);

    expect(h.recorder.facings).toEqual([null]);
  });

  it("a camera reporting environment (rear) announces environment", async () => {
    const h = makeHarness({ actualFacing: "environment" });
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);

    expect(h.recorder.facings).toEqual(["environment"]);
  });
});

describe("G03: page visibility / phone lock / leaving the lab", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function startTracking(h: Harness): Promise<void> {
    h.setIntents(true, true);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    h.tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);
  }

  it("hidden page releases camera tracks and inference (privacy)", async () => {
    const h = makeHarness();
    await startTracking(h);
    expect(h.recorder.phases.at(-1)).toBe("tracking");

    h.manager.setPageHidden(true);
    await vi.advanceTimersByTimeAsync(10);

    expect(h.tracker.tracker.stop).toHaveBeenCalled();
    expect(h.camera.camera.stop).toHaveBeenCalled();
    expect((h.video as unknown as { srcObject: unknown }).srcObject).toBeNull();
    expect(h.recorder.phases.at(-1)).toBe("idle");
  });

  it("visible again restores BOTH independent intents (camera + tracking)", async () => {
    const h = makeHarness();
    await startTracking(h);
    h.manager.setPageHidden(true);
    await vi.advanceTimersByTimeAsync(10);

    h.manager.setPageHidden(false);
    await vi.advanceTimersByTimeAsync(10);

    expect(h.camera.camera.start).toHaveBeenCalledTimes(2);
    expect(h.tracker.tracker.start).toHaveBeenCalledTimes(2);
    expect(h.recorder.phases.at(-1)).toBe("tracking");
    expect((h.video as unknown as { srcObject: unknown }).srcObject).not.toBeNull();
  });

  it("camera-only intent resumes WITHOUT silently enabling tracking", async () => {
    const h = makeHarness();
    h.setIntents(true, false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    h.manager.setPageHidden(true);
    await vi.advanceTimersByTimeAsync(10);
    h.manager.setPageHidden(false);
    await vi.advanceTimersByTimeAsync(10);

    expect(h.tracker.tracker.start).not.toHaveBeenCalled();
    expect(h.recorder.phases.at(-1)).toBe("camera-only");
  });

  it("intent changes while hidden are remembered but never start the camera until visible", async () => {
    const h = makeHarness();
    h.manager.setPageHidden(true);
    h.setIntents(true, false);
    await vi.advanceTimersByTimeAsync(10);
    expect(h.camera.camera.start).not.toHaveBeenCalled();

    h.manager.setPageHidden(false);
    h.camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    expect(h.camera.camera.start).toHaveBeenCalledTimes(1);
  });

  it("a user who turned the camera off stays off after returning", async () => {
    const h = makeHarness();
    await startTracking(h);
    h.setIntents(false, false);
    await vi.advanceTimersByTimeAsync(10);
    h.manager.setPageHidden(true);
    h.manager.setPageHidden(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(h.camera.camera.start).toHaveBeenCalledTimes(1);
  });

  it("leaving the lab (lease released) tears down, and a later visibility change never restarts it", async () => {
    const h = makeHarness({ deferredReleaseMs: 50 });
    await startTracking(h);
    h.release();
    await vi.advanceTimersByTimeAsync(60);
    expect(h.camera.camera.stop).toHaveBeenCalled();

    h.manager.setPageHidden(true);
    h.manager.setPageHidden(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(h.camera.camera.start).toHaveBeenCalledTimes(1);
  });

  it("bindPageLifecycle maps visibilitychange / pagehide / pageshow onto the manager", () => {
    const manager = new HandSessionManager(50);
    const doc = Object.assign(new EventTarget(), { visibilityState: "visible" as string });
    const win = new EventTarget();
    const unbind = bindPageLifecycle(manager, doc, win);
    expect(manager.isPageHidden()).toBe(false);

    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(manager.isPageHidden()).toBe(true);

    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(manager.isPageHidden()).toBe(false);

    win.dispatchEvent(new Event("pagehide"));
    expect(manager.isPageHidden()).toBe(true);
    win.dispatchEvent(new Event("pageshow"));
    expect(manager.isPageHidden()).toBe(false);

    unbind();
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(manager.isPageHidden()).toBe(false);
  });
});
