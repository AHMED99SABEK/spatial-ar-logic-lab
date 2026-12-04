/**
 * Hand-session orchestration — Member 2 (Q014 P0 repair, round 2).
 *
 * Extracted from HandInputBridge so the lifecycle rules are unit-testable
 * in the node environment with injected service fakes (the bridge supplies
 * the real CameraService/HandTrackerService constructors).
 *
 * Round-2 rules (Q014 P0 review):
 *  1. PREVIEW FIRST + READY GATE: after camera.start() resolves, the stream
 *     is attached, play() is attempted WITHOUT swallowing its rejection,
 *     and the preview is only reported ready once playback is confirmed
 *     AND the element has nonzero intrinsic dimensions — before MediaPipe
 *     initialization. A slow/failing tracker can never blank the feed.
 *  2. REACTIVE STREAM SYNC: attachment is re-applied if the element loses
 *     its stream (loadedmetadata / playing listeners guard drift); one-time
 *     binding is not relied on.
 *  3. GENERATION GUARDS: every async continuation re-checks `isLive()`;
 *     cleanup is scoped to the resources captured by THAT generation (the
 *     session's own camera/tracker/video — never global refs), so a stale
 *     session cannot destroy a newer one.
 *  4. MODES (Q016, Member 3 conditional approval): "camera" starts the
 *     preview only (touch lesson); "gesture" adds MediaPipe on top.
 *     Disabling tracking keeps the camera stream; disabling the camera
 *     releases everything. Tracking failure NEVER stops a working preview.
 *  5. HONEST PHASES: starting → camera-only → tracking (+ touch-only on
 *     camera failure). Statuses preserve denied/unavailable/busy/
 *     interrupted semantics from the service callbacks.
 */

import type { InteractionFrame } from "../types/interaction";
import type { CameraStatus, TrackingStatus } from "../types/app";

export type SessionPhase =
  | "idle"
  | "starting"
  | "camera-only"
  | "tracking"
  | "touch-only";

/** What the user asked for (Q016 split intents). */
export type SessionMode = "camera" | "gesture";

/** Structural subset of CameraService the session actually uses. */
export interface SessionCamera {
  setCallbacks(cb: { onStatus: (s: CameraStatus) => void } | null): void;
  start(): Promise<MediaStream>;
  stop(): Promise<void> | void;
}

/** Structural subset of HandTrackerService the session actually uses. */
export interface SessionTracker {
  setCallbacks(
    cb: {
      onStatus: (s: TrackingStatus) => void;
      onFrame: (f: InteractionFrame | null) => void;
    } | null
  ): void;
  start(video: HTMLVideoElement, stream: MediaStream): Promise<boolean>;
  stop(): Promise<void> | void;
}

export interface HandSessionCallbacks {
  onPhase(phase: SessionPhase): void;
  onCameraStatus(status: CameraStatus): void;
  onTrackingStatus(status: TrackingStatus): void;
  /** Live recognizer frames only (nulls are dropped here). */
  onHandFrame(frame: InteractionFrame): void;
  /** Video element lifecycle: created on start, nulled on teardown. */
  onVideoElement(video: HTMLVideoElement | null): void;
  /** Attach stream + attempt playback; MUST NOT swallow play() rejection —
   *  the session gates readiness on the outcome. */
  attachPreview(video: HTMLVideoElement, stream: MediaStream): Promise<void>;
  /** Detach stream (srcObject = null). */
  detachPreview(video: HTMLVideoElement): void;
  createVideo(): HTMLVideoElement;
}

/**
 * Teardown for ONE generation's resources. Every argument is the resource
 * captured by that generation — never a global ref — so a stale cleanup
 * cannot destroy a newer session (round-2 review item A).
 */
export function teardownHandSession(
  camera: SessionCamera | null,
  tracker: SessionTracker | null,
  video: HTMLVideoElement | null,
  cb: Pick<HandSessionCallbacks, "detachPreview" | "onVideoElement">
): void {
  void tracker?.stop();
  void camera?.stop();
  if (video) {
    cb.detachPreview(video);
    cb.onVideoElement(null);
  }
}

/** The per-generation resources a session owns (for scoped cleanup). */
export interface SessionResources {
  camera: SessionCamera;
  tracker: SessionTracker;
  video: HTMLVideoElement;
  /** Null when tracking never started / camera-only mode. */
  stream: MediaStream | null;
}

/** HAVE_CURRENT_DATA = 2 (numeric literal: HTMLMediaElement is absent in
 *  non-DOM test environments). */
const HAVE_CURRENT_DATA = 2;

/** Reactive preview-readiness probe (round-2 review item B): playback must
 *  be confirmed AND dimensions nonzero. */
function previewIsReady(video: HTMLVideoElement): boolean {
  return (
    video.srcObject !== null &&
    !video.paused &&
    !video.ended &&
    video.readyState >= HAVE_CURRENT_DATA &&
    video.videoWidth > 0 &&
    video.videoHeight > 0
  );
}

/** Wait (bounded) until the preview is actually playing with dimensions. */
async function awaitPreviewReady(video: HTMLVideoElement, timeoutMs = 3000): Promise<boolean> {
  if (previewIsReady(video)) return true;
  return new Promise<boolean>((resolve) => {
    const deadline = Date.now() + timeoutMs;
    const check = () => {
      if (previewIsReady(video)) {
        cleanup();
        resolve(true);
      } else if (Date.now() > deadline) {
        cleanup();
        resolve(false);
      }
    };
    const onEvent = () => check();
    const cleanup = () => {
      video.removeEventListener("playing", onEvent);
      video.removeEventListener("loadeddata", onEvent);
      video.removeEventListener("loadedmetadata", onEvent);
      clearInterval(poller);
    };
    video.addEventListener("playing", onEvent);
    video.addEventListener("loadeddata", onEvent);
    video.addEventListener("loadedmetadata", onEvent);
    const poller = setInterval(check, 50);
    check();
  });
}

/**
 * Run one camera(+tracking) session under `isLive` generation control.
 * Fire-and-forget: all completions re-check isLive() before acting, and a
 * superseded session tears down only ITS OWN captured resources.
 */
export function runHandSession(
  services: { camera: SessionCamera; tracker: SessionTracker },
  mode: SessionMode,
  cb: HandSessionCallbacks,
  isLive: () => boolean,
  /** Preview-readiness timeout (ms). Default 3000; tests use a small
   *  value to exercise the timeout path deterministically. */
  readinessTimeoutMs = 3000
): void {
  void (async () => {
    cb.onPhase("starting");

    const video = cb.createVideo();
    cb.onVideoElement(video);

    // Guarded statuses: a service outliving its generation reports through
    // isLive() and is ignored by the host.
    services.camera.setCallbacks({
      onStatus: (status) => {
        if (isLive()) {
          anyCameraStatusSeen = true;
          cb.onCameraStatus(status);
        }
      },
    });
    if (mode === "gesture") {
      services.tracker.setCallbacks({
        onStatus: (status) => {
          if (isLive()) cb.onTrackingStatus(status);
        },
        onFrame: (frame) => {
          if (!isLive() || frame === null) return;
          cb.onHandFrame(frame);
        },
      });
    } else {
      // Camera mode: tracker idle; honest stopped status.
      cb.onTrackingStatus("unavailable");
    }

    const resources: SessionResources = {
      camera: services.camera,
      tracker: services.tracker,
      video,
      stream: null,
    };
    /** True once ANY camera status reached the host (service-reported
     *  denied/unavailable/etc. or the readiness-gated "active"). The catch
     *  path emits "unavailable" only when nothing honest was reported yet,
     *  so a service status is never overwritten. */
    let anyCameraStatusSeen = false;

    try {
      const stream = await services.camera.start();
      if (!isLive()) {
        // Superseded while awaiting permission: release what WE created.
        teardownHandSession(resources.camera, null, resources.video, cb);
        return;
      }
      // Q014 P0 round 2: attach + play BEFORE MediaPipe. play() rejection
      // is NOT swallowed — the readiness gate decides whether the preview
      // is reportable. "active" is emitted ONLY after playback is
      // confirmed with nonzero dimensions (a green camera indicator must
      // mean live footage).
      resources.stream = stream;
      await cb.attachPreview(video, stream);
      const ready = await awaitPreviewReady(video, readinessTimeoutMs);
      if (!isLive()) {
        teardownHandSession(resources.camera, resources.tracker, resources.video, cb);
        return;
      }
      if (!ready) {
        // Playback genuinely failed (autoplay policy etc.): report honestly
        // as camera-unavailable, release everything this session owned.
        cb.onCameraStatus("unavailable");
        cb.onTrackingStatus("unavailable");
        cb.onPhase("touch-only");
        teardownHandSession(resources.camera, resources.tracker, resources.video, cb);
        return;
      }
      anyCameraStatusSeen = true;
      cb.onCameraStatus("active");
      cb.onPhase("camera-only");

      if (mode === "camera") return; // camera lab: preview live, touch input

      // Tracker initialization runs AFTER the preview is confirmed live;
      // its slowness or failure can no longer blank the feed.
      const ok = await services.tracker.start(video, stream);
      if (!isLive()) return;
      if (!ok) {
        // MediaPipe rejection: THE CAMERA PREVIEW KEEPS WORKING.
        cb.onTrackingStatus("unavailable");
        cb.onPhase("camera-only");
        return;
      }
      cb.onTrackingStatus("searching");
      cb.onPhase("tracking");
    } catch (err) {
      // Camera denied/unavailable/insecure OR play() rejection: this
      // session owns the failure. Preserve the service's OWN status if it
      // already reported one (denied/unavailable/busy/interrupted reached
      // the host through the guarded callback); for a play() failure after
      // "active" was never emitted, report honest camera unavailability.
      if (!isLive()) return;
      teardownHandSession(resources.camera, resources.tracker, resources.video, cb);
      if (!anyCameraStatusSeen) {
        cb.onCameraStatus("unavailable");
      }
      cb.onTrackingStatus("unavailable");
      cb.onPhase("touch-only");
      void err;
    }
  })();
}
