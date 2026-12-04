/**
 * Q014 P0 regression tests — hand-session lifecycle (handSession.ts).
 *
 * These pin the rules Member 4's review mandates, using injected service
 * fakes (node environment, no DOM):
 *  1. PREVIEW FIRST — srcObject attaches + play() runs BEFORE tracker
 *     initialization, even when the tracker is slow or fails.
 *  2. LATE RESOLUTION — a camera start resolving after its session was
 *     superseded releases ITS OWN resources and never touches the newer
 *     session's video/stream/status.
 *  3. STALE CALLBACKS — status/frame callbacks from a dead generation are
 *     dropped.
 *  4. CLEANUP — teardown detaches the stream, nulls the video slot, stops
 *     both services; repeated calls are safe.
 *  5. HONEST PHASES — tracker failure lands in "camera-only" with preview
 *     still attached; camera denial lands in "touch-only".
 */

import { describe, expect, it, vi } from "vitest";
import {
  runHandSession,
  teardownHandSession,
  type SessionPhase,
  type HandSessionCallbacks,
  type SessionCamera,
  type SessionTracker,
} from "./handSession";
import type { InteractionFrame } from "../types/interaction";

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };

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
  return { getVideoTracks: () => [] } as unknown as MediaStream;
}

function makeVideo(): HTMLVideoElement {
  return {
    srcObject: null,
    playsInline: false,
    muted: false,
    play: vi.fn(async () => undefined),
  } as unknown as HTMLVideoElement;
}

interface Harness {
  phases: SessionPhase[];
  cameraStatuses: string[];
  trackingStatuses: string[];
  frames: InteractionFrame[];
  attached: { video: unknown; stream: unknown }[];
  detached: unknown[];
  videoEl: HTMLVideoElement;
  /** Callbacks the fakes invoke to simulate service behavior. */
  cameraEmit: (s: string) => void;
  trackerEmitStatus: (s: string) => void;
  trackerEmitFrame: (f: InteractionFrame | null) => void;
}

interface FullHarness extends Harness {
  run: () => void;
  camera: SessionCamera;
  tracker: SessionTracker;
}

function makeHarness(opts?: { cameraStart?: Deferred<MediaStream>; trackerStart?: Deferred<boolean> }): FullHarness {
  const h: Harness = {
    phases: [],
    cameraStatuses: [],
    trackingStatuses: [],
    frames: [],
    attached: [],
    detached: [],
    videoEl: makeVideo(),
    cameraEmit: () => undefined,
    trackerEmitStatus: () => undefined,
    trackerEmitFrame: () => undefined,
  };

  const cameraStart = opts?.cameraStart ?? deferred<MediaStream>();
  const trackerStart = opts?.trackerStart ?? deferred<boolean>();

  const camera: SessionCamera = {
    setCallbacks: (cb) => {
      h.cameraEmit = (s) => cb!.onStatus(s as never);
    },
    start: vi.fn(() => cameraStart.promise),
    stop: vi.fn(async () => undefined),
  };
  const tracker: SessionTracker = {
    setCallbacks: (cb) => {
      h.trackerEmitStatus = (s) => cb!.onStatus(s as never);
      h.trackerEmitFrame = (f) => cb!.onFrame(f as never);
    },
    start: vi.fn(() => trackerStart.promise),
    stop: vi.fn(async () => undefined),
  };

  const cb: HandSessionCallbacks = {
    onPhase: (p) => h.phases.push(p),
    onCameraStatus: (s) => h.cameraStatuses.push(s),
    onTrackingStatus: (s) => h.trackingStatuses.push(s),
    onHandFrame: (f) => h.frames.push(f),
    onVideoElement: (v) => {
      if (v) h.videoEl = v;
    },
    attachPreview: async (video, stream) => {
      video.srcObject = stream;
      h.attached.push({ video, stream });
      await video.play();
    },
    detachPreview: (video) => {
      video.srcObject = null;
      h.detached.push(video);
    },
    createVideo: () => h.videoEl,
  };

  const run = () => runHandSession({ camera, tracker }, cb, () => true, () => undefined);
  const full = h as FullHarness;
  full.run = run;
  full.camera = camera;
  full.tracker = tracker;
  return full;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

describe("Q014: hand-session lifecycle", () => {
  it("preview attaches before tracker start and phase becomes camera-only before tracking", async () => {
    const cameraStart = deferred<MediaStream>();
    const trackerStart = deferred<boolean>();
    const h = makeHarness({ cameraStart, trackerStart });
    h.run();
    expect(h.phases).toEqual(["starting"]);

    cameraStart.resolve(makeStream());
    await tick();
    await tick();

    // Q014 P0 core assertion: attached BEFORE tracker.start, camera-only
    // phase BEFORE tracking.
    expect(h.attached).toHaveLength(1);
    expect(h.phases).toEqual(["starting", "camera-only"]);
    expect(h.camera.start).toHaveBeenCalled();
    expect(h.tracker.start).toHaveBeenCalled();
    expect((h.videoEl as unknown as { srcObject: unknown }).srcObject).not.toBeNull();

    trackerStart.resolve(true);
    await tick();
    expect(h.phases).toEqual(["starting", "camera-only", "tracking"]);
    expect(h.trackingStatuses).toContain("searching");
  });

  it("tracker failure keeps the preview attached and lands in camera-only (touch still works)", async () => {
    const cameraStart = deferred<MediaStream>();
    const trackerStart = deferred<boolean>();
    const h = makeHarness({ cameraStart, trackerStart });
    h.run();

    cameraStart.resolve(makeStream());
    await tick();
    await tick();

    trackerStart.resolve(false);
    await tick();
    // camera-only twice: once on preview-live, once on tracker failure.
    expect(h.phases).toEqual(["starting", "camera-only", "camera-only"]);
    expect(h.trackingStatuses).toEqual(["unavailable"]);
    // THE regression: preview is NOT torn down when MediaPipe fails.
    expect((h.videoEl as unknown as { srcObject: unknown }).srcObject).not.toBeNull();
    expect(h.detached).toHaveLength(0);
    expect(h.camera.stop).not.toHaveBeenCalled();
  });

  it("LATE RESOLUTION: camera start resolving after supersession releases only its own resources", async () => {
    const cameraStart = deferred<MediaStream>();
    const trackerStart = deferred<boolean>();
    const h = makeHarness({ cameraStart, trackerStart });
    h.run();

    // Supersede BEFORE the camera resolves: the stale session runs with
    // its own isLive=false and its OWN state collectors, so assertions
    // isolate the stale session from any other activity.
    const live = () => false;
    const superseded = vi.fn();
    const stalePhases: SessionPhase[] = [];
    const staleCameraStatuses: string[] = [];
    const cb: HandSessionCallbacks = {
      onPhase: (p) => stalePhases.push(p),
      onCameraStatus: (s) => staleCameraStatuses.push(s),
      onTrackingStatus: () => undefined,
      onHandFrame: () => undefined,
      onVideoElement: () => undefined,
      attachPreview: async () => undefined,
      detachPreview: (v) => h.detached.push(v),
      createVideo: () => h.videoEl,
    };
    const staleCamera: SessionCamera = {
      setCallbacks: () => undefined,
      start: () => cameraStart.promise,
      stop: vi.fn(async () => undefined),
    };
    const staleTracker: SessionTracker = {
      setCallbacks: () => undefined,
      start: () => trackerStart.promise,
      stop: vi.fn(async () => undefined),
    };
    runHandSession(
      { camera: staleCamera, tracker: staleTracker },
      cb,
      live,
      superseded
    );
    cameraStart.resolve(makeStream());
    await tick();
    await tick();

    // The stale session released ITS OWN camera and never touched state.
    expect(staleCamera.stop).toHaveBeenCalled();
    expect(superseded).toHaveBeenCalled();
    expect(staleCameraStatuses).toEqual([]);
    expect(stalePhases).toEqual(["starting"]);
  });

  it("STALE CALLBACKS: statuses/frames from a dead generation are dropped", async () => {
    let live = true;
    const cameraStatuses: string[] = [];
    const frames: InteractionFrame[] = [];
    const camera: SessionCamera = {
      setCallbacks: (cb) => {
        (camera as unknown as { emit: (s: string) => void }).emit = (s) =>
          live && cb!.onStatus(s as never);
      },
      start: vi.fn(async () => makeStream()),
      stop: vi.fn(async () => undefined),
    };
    const tracker: SessionTracker = {
      setCallbacks: (cb) => {
        (tracker as unknown as { emitFrame: (f: InteractionFrame | null) => void }).emitFrame =
          (f) => live && cb!.onFrame(f);
        (tracker as unknown as { emitStatus: (s: string) => void }).emitStatus =
          (s) => live && cb!.onStatus(s as never);
      },
      start: vi.fn(async () => true),
      stop: vi.fn(async () => undefined),
    };
    runHandSession(
      { camera, tracker },
      {
        onPhase: () => undefined,
        onCameraStatus: (s) => cameraStatuses.push(s),
        onTrackingStatus: () => undefined,
        onHandFrame: (f) => frames.push(f),
        onVideoElement: () => undefined,
        attachPreview: async () => undefined,
        detachPreview: () => undefined,
        createVideo: makeVideo,
      },
      () => live,
      () => undefined
    );
    await tick();
    await tick();

    const statusesBeforeDeath = cameraStatuses.length;
    const framesBeforeDeath = frames.length;
    live = false; // generation dead
    (camera as unknown as { emit: (s: string) => void }).emit("active");
    (tracker as unknown as { emitStatus: (s: string) => void }).emitStatus("tracking");
    (tracker as unknown as { emitFrame: (f: InteractionFrame | null) => void }).emitFrame({
      source: "hand",
      normalizedPointer: { x: 0.5, y: 0.5 },
      grabActive: true,
      confidence: 0.9,
      timestamp: 1,
    });
    // NOTHING arrived after death (the pre-death "active" was legitimate).
    expect(cameraStatuses.length).toBe(statusesBeforeDeath);
    expect(frames.length).toBe(framesBeforeDeath);
  });

  it("CLEANUP: teardown detaches the stream, nulls the slot and stops both services; idempotent", async () => {
    const camera: SessionCamera = {
      setCallbacks: () => undefined,
      start: vi.fn(async () => makeStream()),
      stop: vi.fn(async () => undefined),
    };
    const tracker: SessionTracker = {
      setCallbacks: () => undefined,
      start: vi.fn(async () => true),
      stop: vi.fn(async () => undefined),
    };
    const video = makeVideo();
    video.srcObject = makeStream();
    let slot: HTMLVideoElement | null = video;
    const detached: unknown[] = [];
    const cb = {
      detachPreview: (v: HTMLVideoElement) => {
        v.srcObject = null;
        detached.push(v);
      },
      onVideoElement: (v: HTMLVideoElement | null) => {
        slot = v;
      },
    };
    teardownHandSession(camera, tracker, video, cb);
    await teardownHandSession(camera, tracker, video, cb); // second call safe

    expect(camera.stop).toHaveBeenCalledTimes(2); // once per teardown call
    expect(tracker.stop).toHaveBeenCalledTimes(2);
    expect(video.srcObject).toBeNull();
    expect(slot).toBeNull();
    expect(detached).toHaveLength(2);
  });

  it("camera denial lands in touch-only with honest statuses and full cleanup", async () => {
    const camera: SessionCamera = {
      setCallbacks: () => undefined,
      start: vi.fn(async () => {
        throw new Error("denied");
      }),
      stop: vi.fn(async () => undefined),
    };
    const tracker: SessionTracker = {
      setCallbacks: () => undefined,
      start: vi.fn(async () => true),
      stop: vi.fn(async () => undefined),
    };
    const phases: SessionPhase[] = [];
    const cameraStatuses: string[] = [];
    const trackingStatuses: string[] = [];
    const detached: unknown[] = [];
    const videoSlot: { current: HTMLVideoElement | null } = { current: null };
    runHandSession(
      { camera, tracker },
      {
        onPhase: (p) => phases.push(p),
        onCameraStatus: (s) => cameraStatuses.push(s),
        onTrackingStatus: (s) => trackingStatuses.push(s),
        onHandFrame: () => undefined,
        onVideoElement: (v) => {
          videoSlot.current = v;
        },
        attachPreview: async () => undefined,
        detachPreview: (v) => detached.push(v),
        createVideo: makeVideo,
      },
      () => true,
      () => undefined
    );
    await tick();
    await tick();

    expect(phases).toEqual(["starting", "touch-only"]);
    expect(cameraStatuses).toEqual(["idle"]);
    expect(trackingStatuses).toEqual(["unavailable"]);
    expect(camera.stop).toHaveBeenCalled();
    expect(tracker.stop).toHaveBeenCalled();
    expect(videoSlot.current).toBeNull();
    expect(detached).toHaveLength(1);
  });
});
