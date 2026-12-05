/**
 * Batch D02/D04 regression tests — HandSessionManager camera continuity
 * and tracker-failure fallback, exercised through the same fakes as
 * handSessionManager.test.ts (screen transitions modeled as lease
 * release + immediate re-lease, exactly what the deferred-release window
 * exists for).
 *
 * D02: navigating setup → tutorial → workspace must NOT reacquire the
 * camera — a release followed by a re-lease with the same intents within
 * the deferred-release window REUSES the live bundle (same CameraService,
 * same video element, same stream; no second getUserMedia).
 *
 * D04: tracker initialization failure must preserve the camera-only
 * fallback (preview stays attached, phase camera-only, lesson playable
 * with touch); camera-off during an in-flight acquisition must release
 * safely without stale callbacks.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HandSessionManager,
  type ManagerCallbacks,
} from "./handSessionManager";
import type { InteractionFrame } from "../types/interaction";
import { CameraError } from "../camera/CameraService";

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

function makeStream(): MediaStream {
  const track = { readyState: "live", stop: vi.fn(), addEventListener: vi.fn() };
  return {
    getVideoTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream;
}

function makeVideo() {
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
      const raw = video as unknown as {
        paused: boolean;
        readyState: number;
        videoWidth: number;
        videoHeight: number;
        currentTime: number;
      };
      raw.paused = false;
      raw.readyState = 2;
      raw.videoWidth = 1280;
      raw.videoHeight = 720;
      raw.currentTime = 0.04;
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
  };
}

function makeCamera(startDeferred?: Deferred<MediaStream>) {
  const d = startDeferred ?? deferred<MediaStream>();
  const camera = {
    getActualFacing: () => "environment" as const,
    setCallbacks: vi.fn((cb) => {
      (camera as unknown as { emit: (s: string) => void }).emit = (s) =>
        cb!.onStatus(s as never);
    }),
    start: vi.fn(() => {
      (camera as unknown as { emit?: (s: string) => void }).emit?.("requesting");
      return d.promise.then((stream) => {
        (camera as unknown as { emit?: (s: string) => void }).emit?.("active");
        return stream;
      });
    }),
    stop: vi.fn(async () => undefined),
  };
  return { camera, startDeferred: d };
}

function makeTracker(startDeferred?: Deferred<boolean>) {
  const d = startDeferred ?? deferred<boolean>();
  const tracker = {
    setCallbacks: vi.fn((cb) => {
      (tracker as unknown as { emitStatus: (s: string) => void }).emitStatus = (s) =>
        cb!.onStatus(s as never);
      (tracker as unknown as { emitFrame: (f: unknown) => void }).emitFrame = (f) =>
        cb!.onFrame(f as never);
    }),
    start: vi.fn(() => d.promise),
    stopLoopOnly: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
  };
  return { tracker, startDeferred: d };
}

interface Recorder {
  phases: string[];
  cameraStatuses: string[];
  trackingStatuses: string[];
  videos: (HTMLVideoElement | null)[];
  attached: { video: unknown; stream: unknown }[];
  detached: unknown[];
}

/** Lease the manager with a fresh recorder (a "view" mounting). */
function mount(
  manager: HandSessionManager,
  camera: ReturnType<typeof makeCamera>,
  tracker: ReturnType<typeof makeTracker>,
  video: HTMLVideoElement
) {
  const recorder: Recorder = {
    phases: [],
    cameraStatuses: [],
    trackingStatuses: [],
    videos: [],
    attached: [],
    detached: [],
  };
  const cb: ManagerCallbacks = {
    onPhase: (p) => recorder.phases.push(p),
    onCameraStatus: (s) => recorder.cameraStatuses.push(s),
    onTrackingStatus: (s) => recorder.trackingStatuses.push(s),
    onVideoElement: (v) => recorder.videos.push(v),
    onHandFrame: (f: InteractionFrame) => void f,
    attachPreview: async (v, stream) => {
      v.srcObject = stream;
      recorder.attached.push({ video: v, stream });
      await v.play();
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
    recorder,
    setIntents: lease.setIntents,
    release: lease.release,
  };
}

describe("D02 — camera continuity across screen transitions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("release + re-lease within the deferred window REUSES the live bundle (no reacquisition)", async () => {
    const camera = makeCamera();
    const tracker = makeTracker();
    const video = makeVideo();
    const manager = new HandSessionManager(50);
    const setup = mount(manager, camera, tracker, video);

    setup.setIntents(true, true);
    await camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    await tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(camera.camera.start).toHaveBeenCalledTimes(1);
    expect(setup.recorder.phases[setup.recorder.phases.length - 1]).toBe("tracking");

    // "Navigate": the setup view releases; the tutorial view re-leases
    // with the SAME intents before the deferred window expires.
    setup.release();
    const tutorial = mount(manager, camera, tracker, video);
    tutorial.setIntents(true, true);
    await vi.advanceTimersByTimeAsync(20);

    // The bundle was reused: still ONE camera acquisition and ONE video.
    expect(camera.camera.start).toHaveBeenCalledTimes(1);
    expect(tutorial.recorder.attached).toHaveLength(0); // no re-attach
    expect(tutorial.recorder.videos[tutorial.recorder.videos.length - 1]).toBe(video);
    expect(
      tutorial.recorder.phases[tutorial.recorder.phases.length - 1]
    ).toBe("tracking");
    // The deferred teardown never ran (the lease arrived in time).
    expect(camera.camera.stop).not.toHaveBeenCalled();
    expect(tracker.tracker.stop).not.toHaveBeenCalled();
  });

  it("a genuinely abandoned bundle is fully released after the window", async () => {
    const camera = makeCamera();
    const tracker = makeTracker();
    const video = makeVideo();
    const manager = new HandSessionManager(50);
    const setup = mount(manager, camera, tracker, video);

    setup.setIntents(true, true);
    await camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    await tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);
    setup.release();

    // Nobody re-leases: the deferred release tears everything down.
    await vi.advanceTimersByTimeAsync(80);
    expect(camera.camera.stop).toHaveBeenCalledTimes(1);
    expect(tracker.tracker.stop).toHaveBeenCalledTimes(1);
    expect(video.srcObject).toBeNull();
  });

  it("navigation away during camera initialization releases safely (no stale callbacks)", async () => {
    const camera = makeCamera(); // start pending
    const tracker = makeTracker();
    const video = makeVideo();
    const manager = new HandSessionManager(50);
    const view = mount(manager, camera, tracker, video);

    view.setIntents(true, true);
    await vi.advanceTimersByTimeAsync(10);
    expect(camera.camera.start).toHaveBeenCalledTimes(1);

    // Navigate away while acquisition is still pending.
    view.release();
    await vi.advanceTimersByTimeAsync(80);

    // The late stream resolution must not resurrect the session.
    await camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(20);
    // Released exactly once; the stale 'active' never reached a host
    // (no live lease was present after release).
    expect(camera.camera.stop).toHaveBeenCalledTimes(1);
    expect(view.recorder.attached).toHaveLength(0);
    expect(video.srcObject).toBeNull();
  });
});

describe("D04 — tracker failure preserves camera-only fallback", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tracker start failure keeps the preview attached and phase camera-only", async () => {
    const camera = makeCamera();
    const tracker = makeTracker();
    const video = makeVideo();
    const manager = new HandSessionManager(50);
    const view = mount(manager, camera, tracker, video);

    view.setIntents(true, true);
    await camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    // Tracker initialization FAILS (MediaPipe unavailable).
    await tracker.startDeferred.resolve(false);
    await vi.advanceTimersByTimeAsync(10);

    expect(
      view.recorder.phases[view.recorder.phases.length - 1]
    ).toBe("camera-only");
    // The camera preview is untouched — camera-only fallback works.
    expect(video.srcObject).not.toBeNull();
    expect(camera.camera.stop).not.toHaveBeenCalled();
    expect(view.recorder.detached).toHaveLength(0);
  });

  it("tracking off after failure keeps the camera; camera off releases everything", async () => {
    const camera = makeCamera();
    const tracker = makeTracker();
    const video = makeVideo();
    const manager = new HandSessionManager(50);
    const view = mount(manager, camera, tracker, video);

    view.setIntents(true, true);
    await camera.startDeferred.resolve(makeStream());
    await vi.advanceTimersByTimeAsync(10);
    await tracker.startDeferred.resolve(true);
    await vi.advanceTimersByTimeAsync(10);

    // Tracking off → camera stays (D01 mode 2).
    view.setIntents(true, false);
    await vi.advanceTimersByTimeAsync(10);
    expect(tracker.tracker.stopLoopOnly).toHaveBeenCalled();
    expect(camera.camera.stop).not.toHaveBeenCalled();
    expect(video.srcObject).not.toBeNull();

    // Camera off → full release (D01 mode 1).
    view.setIntents(false, false);
    await vi.advanceTimersByTimeAsync(10);
    expect(camera.camera.stop).toHaveBeenCalledTimes(1);
    expect(tracker.tracker.stop).toHaveBeenCalled();
    expect(video.srcObject).toBeNull();
  });
});

describe("D04 — camera denial keeps intents honest", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("denied camera: phase touch-only, honest status, no infinite loading", async () => {
    const camera = makeCamera();
    const tracker = makeTracker();
    const video = makeVideo();
    const manager = new HandSessionManager(50);
    const view = mount(manager, camera, tracker, video);

    view.setIntents(true, true);
    // Permission denied: CameraService emits "denied" BEFORE throwing.
    (camera.camera as unknown as { emit?: (s: string) => void }).emit?.("denied");
    await camera.startDeferred.reject(
      new CameraError("permission-denied", "Camera permission was denied.")
    );
    await vi.advanceTimersByTimeAsync(20);

    expect(
      view.recorder.cameraStatuses[view.recorder.cameraStatuses.length - 1]
    ).toBe("denied");
    expect(
      view.recorder.phases[view.recorder.phases.length - 1]
    ).toBe("touch-only");
    // The touch fallback exists and no retry loop is running.
    expect(camera.camera.start).toHaveBeenCalledTimes(1);
  });
});
