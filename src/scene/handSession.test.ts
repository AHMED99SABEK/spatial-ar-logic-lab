/**
 * Q014 P0 regression tests — hand-session lifecycle (handSession.ts).
 * Round 2: playback-readiness gate, non-swallowed play() failures,
 * generation-scoped cleanup, split camera/gesture modes.
 *
 * Fakes implement HTMLMediaElement-like readiness state so the preview
 * gate is exercised deterministically.
 */

import { describe, expect, it, vi } from "vitest";
import {
  runHandSession,
  teardownHandSession,
  type SessionPhase,
  type HandSessionCallbacks,
  type SessionCamera,
  type SessionMode,
  type SessionTracker,
} from "./handSession";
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

function makeStream(): MediaStream {
  return { getVideoTracks: () => [] } as unknown as MediaStream;
}

/**
 * Video fake with controllable readiness. play() simulates the browser
 * transitioning to playing-with-dimensions (fires the listeners the
 * readiness wait registers).
 */
function makeVideo(opts?: { playRejects?: boolean }) {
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
    play: vi.fn(async () => {
      if (opts?.playRejects) throw new DOMException("autoplay blocked", "NotAllowedError");
      const raw = video as unknown as {
        paused: boolean;
        readyState: number;
        videoWidth: number;
        videoHeight: number;
      };
      raw.paused = false;
      raw.readyState = 2; // HAVE_CURRENT_DATA
      raw.videoWidth = 1280;
      raw.videoHeight = 720;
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

interface Harness {
  phases: SessionPhase[];
  cameraStatuses: string[];
  trackingStatuses: string[];
  frames: InteractionFrame[];
  attached: { video: unknown; stream: unknown }[];
  detached: unknown[];
  videoEl: HTMLVideoElement;
  cameraEmit: (s: string) => void;
  trackerEmitStatus: (s: string) => void;
  trackerEmitFrame: (f: InteractionFrame | null) => void;
}

interface FullHarness extends Harness {
  run: () => void;
  camera: SessionCamera;
  tracker: SessionTracker;
}

function makeHarness(
  opts?: {
    cameraStart?: Deferred<MediaStream>;
    trackerStart?: Deferred<boolean>;
    mode?: SessionMode;
    video?: ReturnType<typeof makeVideo>;
    readinessTimeoutMs?: number;
  }
): FullHarness {
  const h: Harness = {
    phases: [],
    cameraStatuses: [],
    trackingStatuses: [],
    frames: [],
    attached: [],
    detached: [],
    videoEl: (opts?.video ?? makeVideo()) as HTMLVideoElement,
    cameraEmit: () => undefined,
    trackerEmitStatus: () => undefined,
    trackerEmitFrame: () => undefined,
  };

  const cameraStart = opts?.cameraStart ?? deferred<MediaStream>();
  const trackerStart = opts?.trackerStart ?? deferred<boolean>();
  const mode: SessionMode = opts?.mode ?? "gesture";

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
      await video.play(); // NOT swallowed — mirrors the real bridge
    },
    detachPreview: (video) => {
      video.srcObject = null;
      h.detached.push(video);
    },
    createVideo: () => h.videoEl,
  };

  const run = () =>
    runHandSession({ camera, tracker }, mode, cb, () => true, opts?.readinessTimeoutMs);
  const full = h as FullHarness;
  full.run = run;
  full.camera = camera;
  full.tracker = tracker;
  return full;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

describe("Q014 round 2: hand-session lifecycle", () => {
  it("preview attaches and plays BEFORE tracker start; readiness gate precedes camera-only", async () => {
    const cameraStart = deferred<MediaStream>();
    const trackerStart = deferred<boolean>();
    const h = makeHarness({ cameraStart, trackerStart });
    h.run();
    expect(h.phases).toEqual(["starting"]);

    cameraStart.resolve(makeStream());
    await tick();
    await tick();

    expect(h.attached).toHaveLength(1);
    expect(h.phases).toEqual(["starting", "camera-only"]);
    expect(h.tracker.start).toHaveBeenCalled();
    expect((h.videoEl as unknown as { srcObject: unknown }).srcObject).not.toBeNull();

    trackerStart.resolve(true);
    await tick();
    expect(h.phases).toEqual(["starting", "camera-only", "tracking"]);
    expect(h.trackingStatuses).toContain("searching");
  });

  it("MODES: camera-only intent never starts the tracker; tracking status honest", async () => {
    const cameraStart = deferred<MediaStream>();
    const h = makeHarness({ cameraStart, mode: "camera" });
    h.run();
    cameraStart.resolve(makeStream());
    await tick();
    await tick();

    expect(h.phases).toEqual(["starting", "camera-only"]);
    expect(h.tracker.start).not.toHaveBeenCalled();
    expect(h.trackingStatuses).toEqual(["unavailable"]); // honest idle
    expect((h.videoEl as unknown as { srcObject: unknown }).srcObject).not.toBeNull();
  });

  it("MODES: tracker failure keeps the preview attached and lands in camera-only", async () => {
    const cameraStart = deferred<MediaStream>();
    const trackerStart = deferred<boolean>();
    const h = makeHarness({ cameraStart, trackerStart, mode: "gesture" });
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

  it("PLAYBACK GATE: play() rejection is NOT swallowed — touch-only + full cleanup", async () => {
    const video = makeVideo({ playRejects: true });
    const cameraStart = deferred<MediaStream>();
    const h = makeHarness({ cameraStart, video, readinessTimeoutMs: 10 });
    h.run();

    cameraStart.resolve(makeStream());
    await tick();
    await new Promise<void>((r) => setTimeout(r, 30)); // past the tiny gate

    expect(h.phases).toEqual(["starting", "touch-only"]);
    expect(h.cameraStatuses).toEqual(["unavailable"]);
    expect(h.trackingStatuses).toEqual(["unavailable"]);
    // This session owned the failure: its resources are released.
    expect(h.camera.stop).toHaveBeenCalled();
    expect(h.detached).toHaveLength(1);
  });

  it("PLAYBACK GATE: dimensions stuck at 0 report unavailable (no false 'active')", async () => {
    // Video whose play() resolves but never gains dimensions (zombie feed).
    const video = makeVideo();
    (video.play as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      const raw = video as unknown as { paused: boolean; readyState: number };
      raw.paused = false;
      raw.readyState = 2;
      // videoWidth/videoHeight stay 0 — the dead-preview symptom itself.
    });
    const cameraStart = deferred<MediaStream>();
    const h = makeHarness({ cameraStart, video, readinessTimeoutMs: 10 });
    h.run();
    cameraStart.resolve(makeStream());
    await tick();
    // The gate polls every 50 ms and the deadline is 10 ms — wait past it.
    await new Promise<void>((r) => setTimeout(r, 80));

    expect(h.phases).toEqual(["starting", "touch-only"]);
    expect(h.cameraStatuses).toEqual(["unavailable"]);
  });

  it("LATE RESOLUTION: camera start resolving after supersession releases only its own resources", async () => {
    const cameraStart = deferred<MediaStream>();
    const trackerStart = deferred<boolean>();
    const h = makeHarness({ cameraStart, trackerStart });
    h.run();

    const stalePhases: SessionPhase[] = [];
    const staleCameraStatuses: string[] = [];
    const staleVideo = makeVideo();
    const cb: HandSessionCallbacks = {
      onPhase: (p) => stalePhases.push(p),
      onCameraStatus: (s) => staleCameraStatuses.push(s),
      onTrackingStatus: () => undefined,
      onHandFrame: () => undefined,
      onVideoElement: () => undefined,
      attachPreview: async () => undefined,
      detachPreview: (v) => h.detached.push(v),
      createVideo: () => staleVideo as HTMLVideoElement,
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
    runHandSession({ camera: staleCamera, tracker: staleTracker }, "gesture", cb, () => false);
    cameraStart.resolve(makeStream());
    await tick();
    await tick();

    // The stale session released ITS OWN camera and never touched state.
    expect(staleCamera.stop).toHaveBeenCalled();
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
      "gesture",
      {
        onPhase: () => undefined,
        onCameraStatus: (s) => cameraStatuses.push(s),
        onTrackingStatus: () => undefined,
        onHandFrame: (f) => frames.push(f),
        onVideoElement: () => undefined,
        attachPreview: async () => undefined,
        detachPreview: () => undefined,
        createVideo: makeVideo as unknown as () => HTMLVideoElement,
      },
      () => live
    );
    await tick();
    await tick();

    const before = { statuses: cameraStatuses.length, frames: frames.length };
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
    expect(cameraStatuses.length).toBe(before.statuses);
    expect(frames.length).toBe(before.frames);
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
    await teardownHandSession(camera, tracker, video, cb);

    expect(camera.stop).toHaveBeenCalledTimes(2);
    expect(tracker.stop).toHaveBeenCalledTimes(2);
    expect(video.srcObject).toBeNull();
    expect(slot).toBeNull();
    expect(detached).toHaveLength(2);
  });

  it("camera denial lands in touch-only and PRESERVES the service status (not overwritten)", async () => {
    const camera: SessionCamera = {
      setCallbacks: (cb) => {
        (camera as unknown as { emit: (s: string) => void }).emit = (s) =>
          cb!.onStatus(s as never);
      },
      start: vi.fn(async () => {
        // Service reports its own status first (denied), then throws.
        (camera as unknown as { emit: (s: string) => void }).emit("denied");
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
      "gesture",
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
        createVideo: makeVideo as unknown as () => HTMLVideoElement,
      },
      () => true
    );
    await tick();
    await tick();

    expect(phases).toEqual(["starting", "touch-only"]);
    // The service's own "denied" status is preserved — not overwritten.
    expect(cameraStatuses).toEqual(["denied"]);
    expect(trackingStatuses).toEqual(["unavailable"]);
    expect(camera.stop).toHaveBeenCalled();
    expect(tracker.stop).toHaveBeenCalled();
    expect(videoSlot.current).toBeNull();
    expect(detached).toHaveLength(1);
  });
});
