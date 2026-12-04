/**
 * Hand-session orchestration — Member 2 (Q014 P0 repair).
 *
 * Extracted from HandInputBridge so the lifecycle rules are unit-testable
 * in the node environment with injected service fakes (the bridge supplies
 * the real CameraService/HandTrackerService constructors).
 *
 * The rules Q014 mandates, all enforced here:
 *  1. PREVIEW FIRST: after camera.start() resolves, the stream is attached
 *     to the video element and play() is attempted BEFORE tracker
 *     initialization — a slow/failing MediaPipe can never blank the feed.
 *  2. GENERATION GUARDS: every async continuation re-checks `isLive()`;
 *     a superseded session releases only the resources IT created and
 *     touches no shared state.
 *  3. HONEST PHASES: starting → camera-only (preview live, tracker
 *     unavailable) → tracking. Failures land in touch-only with statuses
 *     that match reality.
 *  4. SELF-CLEANUP: teardown detaches srcObject, releases services, and
 *     nulls the video ref slot; safe to call repeatedly.
 */

import type { InteractionFrame } from "../types/interaction";
import type { CameraStatus, TrackingStatus } from "../types/app";

export type SessionPhase =
  | "idle"
  | "starting"
  | "camera-only"
  | "tracking"
  | "touch-only";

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
  /** Attach stream + attempt playback (Q014: BEFORE tracker init). */
  attachPreview(video: HTMLVideoElement, stream: MediaStream): Promise<void>;
  /** Detach stream (srcObject = null). */
  detachPreview(video: HTMLVideoElement): void;
  createVideo(): HTMLVideoElement;
}

/**
 * Full teardown of a session's resources. Idempotent; only touches the
 * services/element handed in, so a stale session cannot stop a newer one.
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

/**
 * Run one camera+tracking session under `isLive` generation control.
 * Fire-and-forget: all completions re-check isLive() before acting, and a
 * superseded session tears down only its own resources via onSuperseded.
 */
export function runHandSession(
  services: { camera: SessionCamera; tracker: SessionTracker },
  cb: HandSessionCallbacks,
  isLive: () => boolean,
  onSuperseded: () => void
): void {
  void (async () => {
    cb.onPhase("starting");

    const video = cb.createVideo();
    cb.onVideoElement(video);

    // Guarded statuses: a service outliving its generation reports through
    // isLive() and is ignored by the host.
    services.camera.setCallbacks({
      onStatus: (status) => {
        if (isLive()) cb.onCameraStatus(status);
      },
    });
    services.tracker.setCallbacks({
      onStatus: (status) => {
        if (isLive()) cb.onTrackingStatus(status);
      },
      onFrame: (frame) => {
        if (!isLive() || frame === null) return;
        cb.onHandFrame(frame);
      },
    });

    try {
      const stream = await services.camera.start();
      if (!isLive()) {
        // Superseded while awaiting permission: release what WE created.
        teardownHandSession(services.camera, null, video, cb);
        onSuperseded();
        return;
      }
      cb.onCameraStatus("active");

      // Q014 P0: attach + play BEFORE MediaPipe — the preview never waits
      // on (or dies with) tracker initialization.
      await cb.attachPreview(video, stream);
      if (!isLive()) {
        teardownHandSession(services.camera, services.tracker, video, cb);
        onSuperseded();
        return;
      }
      cb.onPhase("camera-only");

      const ok = await services.tracker.start(video, stream);
      if (!isLive()) return;
      if (!ok) {
        cb.onTrackingStatus("unavailable");
        cb.onPhase("camera-only");
        return;
      }
      cb.onTrackingStatus("searching");
      cb.onPhase("tracking");
    } catch {
      // Camera denied/unavailable/insecure: this session owns the failure.
      if (!isLive()) return;
      teardownHandSession(services.camera, services.tracker, video, cb);
      cb.onCameraStatus("idle");
      cb.onTrackingStatus("unavailable");
      cb.onPhase("touch-only");
    }
  })();
}
