/**
 * HandSessionManager — Member 2 (Q017 P0, round 3).
 *
 * THE single owner of the camera/tracker/video bundle for the whole app
 * (Q017 §P0-1: "single owner, independent intents, no status-driven
 * startup"). Bridges LEASE the manager; the lease routes callbacks to the
 * component's current generation.
 *
 * Rules implemented here (Q017 §P0-1/P0-2 + Q013 items 1/2):
 *  - ONE CameraService, one <video>, one live stream, ever. Tracking
 *    starts/stops via HandTrackerService.start()/stopLoopOnly() on the SAME
 *    camera (Member 3's Q013 answer: stopLoopOnly cancels inference and
 *    preserves the camera/video). Camera-off cancels inference AND releases
 *    all media.
 *  - ACQUISITION SERIALIZATION: while an acquire/teardown is in flight,
 *    new intents are queued and reconciled after it settles — a second
 *    CameraService is never constructed concurrently (StrictMode replay,
 *    pending permission, navigation, mode transitions).
 *  - DEFERRED RELEASE: a lease release schedules full teardown after a
 *    short window; a remounting host re-leases within it and REUSES the
 *    live bundle (StrictMode, page-to-page navigation keep the camera
 *    warm). Only a genuinely abandoned bundle is torn down.
 *  - PREVIEW READY GATE: CameraService's capture-"active" is internal.
 *    The host's camera status becomes "active" only after the preview is
 *    attached, play() resolved (rejection surfaced, never swallowed),
 *    tracks are live, dimensions are nonzero and frames are advancing
 *    (currentTime > 0). denied/busy/unavailable/interrupted pass through;
 *    "requesting" passes through while honest.
 *  - stop()'s "idle" callback never erases a real failure status.
 *  - CameraError "aborted" (Member 3 Q013 item 1) is intentional
 *    cancellation, not denial/unavailability.
 *  - Tracker failure/stop leaves the live preview and touch lesson working.
 */

import { CameraService, CameraError } from "../camera/CameraService";
import { HandTrackerService } from "../vision/HandTrackerService";
import type { CameraStatus, TrackingStatus } from "../types/app";
import type { InteractionFrame } from "../types/interaction";

export type SessionPhase =
  | "idle"
  | "starting"
  | "camera-only"
  | "tracking"
  | "touch-only";

/** Camera statuses that are terminal failures for an acquisition. */
const CAMERA_FAILURE_STATUSES: ReadonlySet<CameraStatus> = new Set([
  "denied",
  "unavailable",
  "busy",
  "interrupted",
]);

  /** Structural subset of CameraService the manager uses (test-injectable). */
  export interface ManagerCamera {
    setCallbacks(cb: { onStatus: (s: CameraStatus) => void } | null): void;
    start(): Promise<MediaStream>;
    stop(): Promise<void> | void;
    /** Batch A A01: actual hardware facing of the owned live stream (null
     *  when unknown / no live stream). Structural, not instanceof-based.
     *  getActualFacing never falls back to a requested preference. */
    getActualFacing?(): "user" | "environment" | null;
  }

/** Structural subset of HandTrackerService the manager uses. */
export interface ManagerTracker {
  setCallbacks(
    cb: {
      onStatus: (s: TrackingStatus) => void;
      onFrame: (f: InteractionFrame | null) => void;
    } | null
  ): void;
  start(video: HTMLVideoElement, stream: MediaStream): Promise<boolean>;
  /** Cancels inference, keeps the camera/video (Q013 item 3). */
  stopLoopOnly(): Promise<void> | void;
  /** Full stop: inference + camera tracks + landmarker release. */
  stop(): Promise<void> | void;
}

export interface ManagerCallbacks {
  onPhase(phase: SessionPhase): void;
  onCameraStatus(status: CameraStatus): void;
  onTrackingStatus(status: TrackingStatus): void;
  onVideoElement(video: HTMLVideoElement | null): void;
  onHandFrame(frame: InteractionFrame): void;
  /** Batch A A01: the ACTUAL hardware facing of the live camera, reported
   *  whenever it becomes known or changes (camera start/replacement).
   *  Hosts combine it with the mirror override to build the one
   *  authoritative mirror configuration. */
  onCameraFacing?(facing: "user" | "environment" | null): void;
  /** Attach stream + attempt playback; MUST NOT swallow play() rejection —
   *  the manager gates readiness on the outcome. */
  attachPreview(video: HTMLVideoElement, stream: MediaStream): Promise<void>;
  /** Detach the stream (srcObject = null). */
  detachPreview(video: HTMLVideoElement): void;
  createVideo(): HTMLVideoElement;
  /** Tests inject structural fakes; production defaults to the real pair. */
  createServices?(): { camera: ManagerCamera; tracker: ManagerTracker };
}

/** HAVE_CURRENT_DATA = 2 (numeric literal: HTMLMediaElement is absent in
 *  non-DOM test environments). */
const HAVE_CURRENT_DATA = 2;

/** Visible-preview readiness (Q017 §P0-2): playing, live tracks, nonzero
 *  dimensions, and frames actually advancing. */
export function previewIsReady(video: HTMLVideoElement): boolean {
  if (video.srcObject === null) return false;
  if (video.paused || video.ended) return false;
  if (video.readyState < HAVE_CURRENT_DATA) return false;
  if (video.videoWidth <= 0 || video.videoHeight <= 0) return false;
  if (video.currentTime <= 0) return false;
  const stream = video.srcObject as MediaStream | undefined;
  if (!stream || typeof stream.getVideoTracks !== "function") return false;
  const tracks = stream.getVideoTracks();
  if (tracks.length === 0) return false;
  return tracks.every((t) => t.readyState === "live");
}

export interface PreviewWaitHandle {
  /** Cancels the wait (generation turnover / teardown). */
  cancel(): void;
  promise: Promise<boolean>;
}

/** Bounded reactive wait for visible readiness; cancellable. */
export function waitPreviewReady(
  video: HTMLVideoElement,
  timeoutMs = 3000
): PreviewWaitHandle {
  let settle: (ok: boolean) => void = () => undefined;
  const promise = new Promise<boolean>((resolve) => {
    let settled = false;
    let cancelled = false;
    let poller: ReturnType<typeof setInterval> | null = null;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (poller !== null) {
        clearInterval(poller);
        poller = null;
      }
      video.removeEventListener("playing", check);
      video.removeEventListener("loadeddata", check);
      video.removeEventListener("loadedmetadata", check);
      resolve(ok);
    };
    const check = () => {
      if (cancelled) {
        finish(false);
        return;
      }
      if (previewIsReady(video)) {
        finish(true);
        return;
      }
      if (Date.now() > deadline) finish(false);
    };
    const deadline = Date.now() + timeoutMs;
    video.addEventListener("playing", check);
    video.addEventListener("loadeddata", check);
    video.addEventListener("loadedmetadata", check);
    poller = setInterval(check, 50);
    check();
    settle = finish;
  });
  return {
    promise,
    cancel: () => {
      // Settle immediately(false) and stop listening — a dead session's
      // wait must never resolve into live state (Q017 P0-1).
      settle(false);
    },
  };
}

/** Production service pair (one tracker per camera — same instance). */
function createDefaultServices(): { camera: ManagerCamera; tracker: ManagerTracker } {
  const camera = new CameraService();
  const tracker = new HandTrackerService(camera, {
    modelAssetPath: "/vision/hand_landmarker.task",
    wasmBasePath: "/vision/wasm",
  });
  return { camera, tracker };
}

/**
 * One instance per app (see `handSessionManager` at the bottom). Bridges
 * lease it; intents flow through `lease.setIntents` / `lease.release`.
 */
export class HandSessionManager {
  private camera: ManagerCamera | null = null;
  private tracker: ManagerTracker | null = null;
  private video: HTMLVideoElement | null = null;
  private cb: ManagerCallbacks | null = null;

  /** Bumped on every full release: invalidates in-flight continuations. */
  private generation = 0;
  /** Bumped per lease: only the newest lease's handle is live. */
  private leaseGeneration = 0;
  private inFlight = false;
  private pendingIntent: { camera: boolean; tracking: boolean } | null = null;
  private cameraReady = false;
  private trackerRunning = false;
  private phase: SessionPhase = "idle";
  private lastCameraStatus: CameraStatus = "idle";
  private lastTrackingStatus: TrackingStatus = "unavailable";
  private deferredReleaseTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly deferredReleaseMs: number;
  /** G03: the user's last requested intents (independent of suspension). */
  private userIntent: { camera: boolean; tracking: boolean } = { camera: false, tracking: false };
  /** G03: page hidden (tab switched, phone locked, page frozen/hidden). */
  private pageHidden = false;

  constructor(deferredReleaseMs = 250) {
    this.deferredReleaseMs = deferredReleaseMs;
  }

  getPhase(): SessionPhase {
    return this.phase;
  }

  /**
   * Lease the manager: routes callbacks to THIS lease and reconciles
   * intents. Replays the current bundle state (video element, statuses,
   * phase) so a newly mounted host sees reality immediately. The previous
   * lease is invalidated (it is unmounting or superseded).
   */
  lease(cb: ManagerCallbacks): {
    setIntents(camera: boolean, tracking: boolean): void;
    release(): void;
  } {
    if (this.deferredReleaseTimer !== null) {
      clearTimeout(this.deferredReleaseTimer);
      this.deferredReleaseTimer = null;
    }
    this.leaseGeneration++;
    const myLease = this.leaseGeneration;
    const isLiveLease = () => this.leaseGeneration === myLease;
    const live = () => isLiveLease() && this.cb !== null;

    const guardedCb: ManagerCallbacks = {
      onPhase: (p) => live() && cb.onPhase(p),
      onCameraStatus: (s) => live() && cb.onCameraStatus(s),
      onTrackingStatus: (s) => live() && cb.onTrackingStatus(s),
      onVideoElement: (v) => live() && cb.onVideoElement(v),
      onHandFrame: (f) => live() && cb.onHandFrame(f),
      onCameraFacing: (f) => live() && cb.onCameraFacing?.(f),
      attachPreview: (v, s) => cb.attachPreview(v, s),
      detachPreview: (v) => cb.detachPreview(v),
      createVideo: () => cb.createVideo(),
      createServices: cb.createServices,
    };

    this.cb = guardedCb;

    // Replay current state so the new host renders reality immediately.
    cb.onVideoElement(this.video);
    cb.onCameraStatus(this.cameraReady ? "active" : this.lastCameraStatus);
    cb.onTrackingStatus(this.trackerRunning ? this.lastTrackingStatus : "unavailable");
    if (this.phase !== "idle" || this.cameraReady) cb.onPhase(this.phase);

    return {
      setIntents: (camera, tracking) => {
        if (!isLiveLease()) return;
        this.userIntent = { camera, tracking };
        this.reconcile(this.effectiveIntent());
      },
      release: () => {
        if (!isLiveLease()) return;
        this.cb = null;
        this.userIntent = { camera: false, tracking: false };
        this.leaseGeneration++;
        this.scheduleDeferredRelease();
      },
    };
  }

  /** Full teardown if no new lease arrives within the window. */
  private scheduleDeferredRelease(): void {
    if (this.deferredReleaseTimer !== null) return;
    this.deferredReleaseTimer = setTimeout(() => {
      this.deferredReleaseTimer = null;
      if (this.cb !== null) return; // a new lease took over
      this.releaseBundleNow();
    }, this.deferredReleaseMs);
  }

  /**
   * G03 (privacy): while the page is hidden — tab in the background, phone
   * locked, page being frozen/unloaded — the camera and inference are
   * RELEASED (tracks stopped, so the camera indicator turns off), but the
   * user's intents are remembered. When the page becomes visible again the
   * same intents are re-applied through the normal serialized start path
   * (one owner, one bundle). Lesson progress lives in the store and is
   * untouched; hosts cancel in-flight hand interaction on the session
   * change exactly as for a user-initiated camera stop.
   */
  setPageHidden(hidden: boolean): void {
    if (hidden === this.pageHidden) return;
    this.pageHidden = hidden;
    // No host → nothing to suspend or resume (never start a camera that
    // no lease asked for; a released lease already tears down).
    if (this.cb === null) return;
    this.reconcile(this.effectiveIntent());
  }

  isPageHidden(): boolean {
    return this.pageHidden;
  }

  private effectiveIntent(): { camera: boolean; tracking: boolean } {
    return this.pageHidden ? { camera: false, tracking: false } : this.userIntent;
  }

  private reconcile(intent: { camera: boolean; tracking: boolean }): void {
    this.pendingIntent = intent;
    if (this.inFlight) return;
    void this.applyIntents();
  }

  private async applyIntents(): Promise<void> {
    while (this.pendingIntent !== null) {
      const intent = this.pendingIntent;
      this.pendingIntent = null;
      this.inFlight = true;
      try {
        if (intent.camera && !this.cameraReady) {
          await this.startCamera();
        } else if (!intent.camera && this.cameraReady) {
          await this.stopCameraAndTracking();
        }
        // Tracking intent is reconciled AFTER the camera settles —
        // tracking is never allowed to silently turn the camera on
        // (Q017 §P0-1: "do not silently turn camera on when tracking is
        // requested").
        const post = this.pendingIntent ?? intent;
        if (!post.camera) {
          if (this.trackerRunning) await this.stopTracking();
          continue;
        }
        if (!this.cameraReady) continue; // camera failed to start
        if (post.tracking && !this.trackerRunning) {
          await this.startTracking();
        } else if (!post.tracking && this.trackerRunning) {
          await this.stopTracking();
        }
      } finally {
        this.inFlight = false;
      }
    }
  }

  private async startCamera(): Promise<void> {
    const generation = ++this.generation;
    const isLive = () => this.generation === generation && this.cb !== null;

    this.setPhase("starting");
    this.cameraReady = false;
    this.trackerRunning = false;
    this.lastCameraStatus = "idle";
    this.lastTrackingStatus = "unavailable";
    let anyStatusSeen = false;

    const services = this.cb?.createServices?.() ?? createDefaultServices();
    const { camera, tracker } = services;
    this.camera = camera;
    this.tracker = tracker;

    // Route the bundle's service callbacks to the CURRENT lease (the lease
    // guard inside cb already drops superseded hosts) and keep them scoped
    // to this bundle's identity.
    const bundleCamera = camera;
    const bundleTracker = tracker;
    camera.setCallbacks({
      onStatus: (status) => {
        if (this.camera !== bundleCamera) return; // stale bundle
        if (status === "active") return; // capture-active is INTERNAL (P0-2)
        if (status === "idle") {
          // stop()'s idle must never erase a real failure status (P0-2).
          if (CAMERA_FAILURE_STATUSES.has(this.lastCameraStatus)) return;
          this.lastCameraStatus = "idle";
          if (this.cb) this.cb.onCameraStatus("idle");
          return;
        }
        if (status === "requesting") {
          if (this.cb) this.cb.onCameraStatus("requesting");
          return;
        }
        anyStatusSeen = true;
        this.lastCameraStatus = status;
        if (this.cb) this.cb.onCameraStatus(status);
      },
    });
    tracker.setCallbacks({
      onStatus: (s) => {
        if (this.tracker !== bundleTracker) return;
        this.lastTrackingStatus = s;
        if (this.cb) this.cb.onTrackingStatus(s);
      },
      onFrame: (f) => {
        if (f !== null && this.tracker === bundleTracker && this.cb) {
          this.cb.onHandFrame(f);
        }
      },
    });

    const video = this.cb?.createVideo() ?? document.createElement("video");
    video.playsInline = true;
    video.muted = true;
    this.video = video;
    this.cb?.onVideoElement(video);

    try {
      const stream = await camera.start();
      if (!isLive()) {
        // Superseded while awaiting permission: release what WE created.
        await this.releaseBundle(generation);
        return;
      }
      await this.cb?.attachPreview(video, stream);
      if (!isLive()) {
        await this.releaseBundle(generation);
        return;
      }
      const wait = waitPreviewReady(video, 3000);
      const ready = await wait.promise;
      if (!isLive()) {
        await this.releaseBundle(generation);
        return;
      }
      if (!ready) {
        // Playback genuinely failed (autoplay policy etc.): honest
        // unavailable, full release, lesson continues touch-only.
        await this.releaseBundle(generation);
        if (!anyStatusSeen) {
          this.lastCameraStatus = "unavailable";
          this.cb?.onCameraStatus("unavailable");
        }
        this.cb?.onTrackingStatus("unavailable");
        this.setPhase("touch-only");
        return;
      }
      this.cameraReady = true;
      anyStatusSeen = true;
      this.lastCameraStatus = "active";
      this.cb?.onCameraStatus("active");
      // Batch A A01: publish the ACTUAL hardware facing now that the live
      // stream is playing (the track settings are readable). Fakes without
      // getActualFacing report null — hosts treat that as "unknown" and
      // the resolver falls back to the requested preference.
      this.cb?.onCameraFacing?.(this.readFacing(camera) ?? null);
      this.setPhase("camera-only");
    } catch (err) {
      if (!isLive()) {
        await this.releaseBundle(generation);
        return;
      }
      // Q013 item 1: "aborted" is intentional cancellation (a superseded
      // caller), not a camera failure — report idle, stay quiet.
      const aborted = err instanceof CameraError && err.code === "aborted";
      await this.releaseBundle(generation);
      if (aborted) {
        this.lastCameraStatus = "idle";
        this.cb?.onCameraStatus("idle");
        this.cb?.onTrackingStatus("unavailable");
        this.setPhase("idle");
        return;
      }
      if (!anyStatusSeen) {
        // No service status reached the host (thrown before a mapped
        // status): honest unavailable.
        this.lastCameraStatus = "unavailable";
        this.cb?.onCameraStatus("unavailable");
      }
      this.cb?.onTrackingStatus("unavailable");
      this.setPhase("touch-only");
    }
  }

  /** Actual facing reader tolerant of structural fakes (A01). Returns the
   *  ACTUAL hardware facing only — null when the browser provides none or
   *  no live stream is owned. Prefers getActualFacing() (which never falls
   *  back to a requested preference); a fake exposing only the conflating
   *  getFacing() (which conflates unknown with the requested preference)
   *  cannot prove hardware knowledge, so it is NOT trusted as an
   *  actual-facing source. The resolver's "auto" mode then falls back
   *  to the requested preference or the manual override. */
  private readFacing(camera: ManagerCamera): "user" | "environment" | null {
    try {
      const actual = (
        camera as { getActualFacing?: () => "user" | "environment" | null }
      ).getActualFacing?.();
      if (actual === "user" || actual === "environment") return actual;
      return null;
    } catch {
      return null;
    }
  }

  /** Start inference on the live camera (preview untouched). */
  private async startTracking(): Promise<void> {
    const tracker = this.tracker;
    const video = this.video;
    if (!tracker || !video) return;
    const ok = await tracker.start(video, video.srcObject as MediaStream);
    if (this.tracker !== tracker) return; // superseded
    if (ok) {
      this.trackerRunning = true;
      this.setPhase("tracking");
      // The tracker emits "searching" itself on start.
    } else {
      // MediaPipe failure: THE CAMERA PREVIEW KEEPS WORKING (touch-only
      // degradation applies to gesture input only).
      this.trackerRunning = false;
      this.setPhase("camera-only");
    }
  }

  /** Stop inference; camera/video/stream stay live (Q013 item 3). */
  private async stopTracking(): Promise<void> {
    const tracker = this.tracker;
    if (!tracker) return;
    await tracker.stopLoopOnly();
    if (this.tracker !== tracker) return; // superseded
    this.trackerRunning = false;
    this.lastTrackingStatus = "unavailable";
    this.cb?.onTrackingStatus("unavailable");
    if (this.cameraReady) this.setPhase("camera-only");
  }

  /** Camera off: cancel inference AND release all media (Q016 rule). */
  private async stopCameraAndTracking(): Promise<void> {
    await this.releaseBundle(this.generation);
    this.setPhase("idle");
  }

  /** Release the CURRENT bundle's resources (idempotent). */
  private async releaseBundle(generation: number): Promise<void> {
    // A newer bundle exists — never touch it (Q017 P0-1: stale cleanup
    // must not destroy a newer session).
    if (generation !== this.generation) return;
    this.generation++; // synchronous ownership invalidation
    const tracker = this.tracker;
    const camera = this.camera;
    const video = this.video;
    this.camera = null;
    this.tracker = null;
    this.video = null;
    this.cameraReady = false;
    this.trackerRunning = false;
    if (video) {
      try {
        this.cb?.detachPreview(video);
      } catch {
        // detach is best-effort; srcObject=null is the safety net below.
        video.srcObject = null;
      }
      this.cb?.onVideoElement(null);
    }
    // Full release: tracker.stop() stops inference and the landmarker;
    // camera.stop() stops any remaining tracks (the real HandTrackerService
    // also stops the camera — both are idempotent, so calling both is safe
    // and covers structural fakes that only implement one).
    if (tracker) {
      try {
        await tracker.stop();
      } catch {
        // Already stopped / double stop: safe to ignore.
      }
    }
    if (camera) {
      try {
        await camera.stop();
      } catch {
        // Already stopped.
      }
    }
  }

  /** Deferred-release path: nobody re-leased — tear everything down. */
  private releaseBundleNow(): void {
    if (this.camera === null && this.tracker === null && this.video === null) return;
    // Batch D02: the lease is gone (cb null) — detach the preview DIRECTLY
    // (the manager owns the video element) so the element cannot hold the
    // stopped stream as a stale reference. camera/tracker stop runs below
    // via releaseBundle; detachPreview is best-effort with the same
    // srcObject=null safety net.
    const video = this.video;
    if (video) {
      try {
        video.srcObject = null;
      } catch {
        // Detach is best-effort; the tracks are stopped regardless.
      }
    }
    // Reuse the same release path; statuses route to cb (null here) so
    // the honest "idle" is emitted by stop() through the suppressed-less
    // callback path — but cb is null, so hosts already unmounted.
    void this.releaseBundle(this.generation);
    this.setPhase("idle");
  }

  private setPhase(next: SessionPhase): void {
    this.phase = next;
    this.cb?.onPhase(next);
  }
}

/** Minimal document surface used for page-lifecycle binding (testable). */
export interface PageLifecycleTarget {
  readonly visibilityState: DocumentVisibilityState | string;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
}

/**
 * G03: bind page visibility / pagehide / pageshow to the manager's
 * suspension. Returns an unbind function. Phone lock and tab switching
 * surface as visibilitychange → "hidden" in mobile and desktop browsers;
 * pagehide covers navigation away / bfcache entry.
 */
export function bindPageLifecycle(
  manager: HandSessionManager,
  doc: PageLifecycleTarget,
  win: Pick<PageLifecycleTarget, "addEventListener" | "removeEventListener"> = doc
): () => void {
  const sync = () => manager.setPageHidden(doc.visibilityState === "hidden");
  const onHide = () => manager.setPageHidden(true);
  doc.addEventListener("visibilitychange", sync);
  win.addEventListener("pagehide", onHide);
  win.addEventListener("pageshow", sync);
  sync();
  return () => {
    doc.removeEventListener("visibilitychange", sync);
    win.removeEventListener("pagehide", onHide);
    win.removeEventListener("pageshow", sync);
  };
}

/** The app-wide single owner. Bridges lease this instance. */
export const handSessionManager = new HandSessionManager();

if (typeof document !== "undefined" && typeof window !== "undefined") {
  bindPageLifecycle(handSessionManager, document, window);
}
