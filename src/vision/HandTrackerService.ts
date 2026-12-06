import {
  FilesetResolver,
  HandLandmarker,
  HandLandmarkerResult,
} from "@mediapipe/tasks-vision";
import { CameraService } from "../camera/CameraService";
import type { TrackingStatus } from "../types/app";
import { DEFAULT_GESTURE_CONFIG, GestureRecognizer, GestureConfig } from "./GestureRecognizer";
import { Landmark } from "./HandPostureMath";
import { publishHandLandmarks } from "./handLandmarkChannel";

/**
 * HandTrackerService — Member 3 owns this module.
 *
 * Wires CameraService + MediaPipe HandLandmarker + GestureRecognizer into a
 * single inference loop. Emits normalized InteractionFrames via a
 * callback; never mutates scene objects.
 *
 * Lifecycle rules (SDD §7.4, Q013/Q014 Batch 2 + review corrections
 * HT-C01..HT-C10):
 *  - Startup ownership is registered synchronously before the first await
 *    (HT-C01): start() is NOT async — it claims a ticket synchronously and
 *    returns the ticket's promise, so equivalent concurrent starts on the
 *    same video+stream receive the IDENTICAL promise (deduplication is
 *    observable). Different inputs supersede the previous startup (its
 *    caller settles false promptly, HT-C08). Immediate start/stop and
 *    same-turn concurrency never resurrect cancelled work.
 *    Initialization ownership (initPromise) is registered before the
 *    "initializing" emission so synchronous callback re-entry deduplicates
 *    instead of double-initializing.
 *  - Every asynchronous stage — success AND failure — re-checks ownership
 *    before publishing status or error (HT-C02): late fileset, GPU, CPU
 *    and playback rejections from a cancelled generation are consumed
 *    silently (their detectors closed) and never affect a newer session.
 *    Ownership is rechecked after external callbacks (detectForVideo,
 *    play()) before emitting frames or scheduling further work.
 *  - GPU delegate first, CPU fallback, camera-only/touch on total failure.
 *  - Inference only on new video frames. Frame identity is the video
 *    element's currentTime (seconds) — ONE consistent identity per video
 *    session, used by BOTH the requestVideoFrameCallback path and the rAF
 *    fallback (HT-C04/HT-C05): repeated callbacks or ticks without a new
 *    composed frame produce no inference and no gesture frames. rVFC
 *    metadata (mediaTime/expectedDisplayTime) is never mixed into the
 *    identity (mediaTime is seconds, expectedDisplayTime is ms; mediaTime
 *    0 is a VALID media timestamp). MediaPipe inference timestamps are
 *    kept separately strictly monotonic.
 *  - HT-C06: a bounded, generation-scoped watchdog (setTimeout — does not
 *    depend on receiving rVFC callbacks) removes a stale "tracking" status
 *    once usable frames stop arriving entirely, after the agreed loss
 *    threshold. Cancelled on shutdown, degradation and restart; never
 *    emits interaction frames and never synthesizes a placement-capable
 *    release — actual drag cancellation stays with the scene controller
 *    (Batch 3 coordination).
 *  - stopLoopOnly() stops inference and releases the detector WITHOUT
 *    touching camera tracks, the preview's srcObject or a working video,
 *    and reports the honest terminal "lost" status: tracking is off, but
 *    the CAMERA is not unavailable (HT-C10). stop() additionally stops
 *    the camera (transitional compatibility with current main — see
 *    TRANSITIONAL VIDEO NOTE below), capturing the stopping generation's
 *    resources synchronously and guarding its async tail, so an obsolete
 *    stop() can never detach, pause or stop a newer session's resources
 *    (HT-C03).
 *
 * Video independence (Q014): MediaPipe failure must never stop working
 * camera footage. The tracker attaches/plays the video element only when
 * necessary, BEFORE MediaPipe initialization. If transitional playback
 * genuinely rejects, the startup fails honestly (false): no detector is
 * initialized and no "searching" is claimed — while the camera itself is
 * left running for the caller (HT-C07).
 *
 * Landmark validity (HT-C09): a result is usable hand tracking only when
 * it carries 21 finite landmarks; malformed or incomplete results are
 * treated as "no hand" and can never produce "tracking" status or unsafe
 * interaction frames. The handedness classification score is NOT a
 * calibrated tracking confidence — see the TEMPORARY CONFIDENCE POLICY
 * note in infer(). Gesture threshold tuning and loss-release redesign
 * stay in Batch 3.
 *
 * TRANSITIONAL VIDEO NOTE (to remove when the corrected bridge — separate
 * camera/tracking intent, per Q014 — is integrated): current main's
 * HandInputBridge still depends on tracker.start() to attach and play the
 * preview video. Until that bridge lands, start() keeps attaching/playing
 * the stream, but only when the element has a different source or
 * playback is not already running. This compatibility behavior lives in
 * ensureVideoAttached(); the corrected bridge will own video attachment
 * and playback entirely, at which point that method (and the video-release
 * half of stop()) must be deleted.
 */

export interface HandTrackerOptions {
  modelAssetPath: string;
  /** WASM root path for FilesetResolver, e.g. public/vision/wasm. */
  wasmBasePath: string;
  config?: Partial<GestureConfig>;
  minInferenceFps?: number;
}

export interface HandTrackerCallbacks {
  onStatus: (status: TrackingStatus) => void;
  onFrame: (frame: ReturnType<GestureRecognizer["process"]>) => void;
  onError?: (error: unknown) => void;
}

const DEFAULT_MIN_INFERENCE_FPS = 20;

/**
 * G-1: ms without a detected hand before the tracker reports "searching"
 * again. Slightly longer than the recognizer's loss grace so the freeze
 * frame contract (scene pause) completes before the UI re-labels. The
 * frame-loss watchdog reuses this threshold (HT-C06).
 */
const HAND_LOSS_REPORT_MS = 600;

/**
 * Consecutive inference errors before the tracker degrades to
 * camera-only/touch operation instead of retrying forever (error loop
 * control). One clean result resets the counter.
 */
const MAX_CONSECUTIVE_INFERENCE_ERRORS = 3;

/** MediaPipe's HandLandmarker requires a strictly increasing timestamp. */
const INFERENCE_TIMESTAMP_EPSILON_MS = 1;

/** MediaPipe hand landmarks: 21 points per hand, all finite (HT-C09). */
const EXPECTED_LANDMARK_COUNT = 21;

/**
 * Final correction 1: the watchdog's consistent monotonic clock —
 * performance.now() (sub-millisecond, monotonic) with a Date.now()
 * fallback for non-browser environments.
 */
function monotonicNow(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

/**
 * G-1 pure status decision (exported for unit testing): given whether a
 * hand was seen this frame and when it was last seen, returns the status
 * to emit — or null to keep the previous status.
 */
export function nextTrackingStatus(
  handSeen: boolean,
  now: number,
  lastSeenHandAt: number | null
): TrackingStatus | null {
  if (handSeen) return "tracking";
  if (lastSeenHandAt !== null && now - lastSeenHandAt > HAND_LOSS_REPORT_MS) {
    return "searching";
  }
  return null;
}

/**
 * HTMLMediaElement.HAVE_CURRENT_DATA (2) — the earliest readyState at
 * which videoWidth/videoHeight/currentTime are meaningful. (Inlined: no
 * DOM global at test time. readyState 2 is HAVE_CURRENT_DATA, NOT
 * HAVE_METADATA, which is 1.)
 */
const HAVE_CURRENT_DATA = 2;

/**
 * True when the video element can actually be used for inference: it must
 * be connected to a stream with a live video track, have loaded current
 * data (nonzero intrinsic dimensions) and not be paused. Structural
 * stream check (not instanceof MediaStream) so the module also runs in
 * non-DOM/SSR-style test environments and cross-realm polyfills.
 */
function isVideoInferable(video: HTMLVideoElement): boolean {
  if (video.readyState < HAVE_CURRENT_DATA) return false;
  if (video.videoWidth <= 0 || video.videoHeight <= 0) return false;
  const stream = video.srcObject as unknown as MediaStream | null;
  if (!stream || typeof stream.getVideoTracks !== "function") return false;
  if (!stream.getVideoTracks().some((t) => t.readyState === "live")) return false;
  return !video.paused;
}

/**
 * HT-C09: a landmark set is a usable hand only when exactly 21 landmarks
 * with finite coordinates are present. Malformed results are rejected.
 */
function isValidHand(landmarks: Landmark[] | undefined): landmarks is Landmark[] {
  if (!landmarks || landmarks.length !== EXPECTED_LANDMARK_COUNT) return false;
  for (const lm of landmarks) {
    if (lm === null || typeof lm !== "object") return false;
    if (!Number.isFinite(lm.x) || !Number.isFinite(lm.y)) return false;
    if (lm.z !== undefined && !Number.isFinite(lm.z)) return false;
  }
  return true;
}

/** Settle-once deferred (double settlement is a silent no-op). */
interface Deferred<T> {
  promise: Promise<T>;
  settle: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let settled = false;
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  // Mark as handled at creation: teardown settles the application caller
  // synchronously before its own handler attaches; real consumers still
  // get the settlement.
  promise.catch(() => undefined);
  return {
    promise,
    settle(value: T) {
      if (settled) return;
      settled = true;
      resolve(value);
    },
  };
}

/**
 * One pending startup claim (HT-C01): registered synchronously so
 * equivalent concurrent start() calls (same video+stream) share it and
 * different inputs supersede it. Carries the application-level settlement,
 * decoupled from the still-observed native promises (HT-C08).
 */
interface StartupTicket {
  video: HTMLVideoElement;
  stream: MediaStream;
  generation: number;
  settle: Deferred<boolean>;
}

export class HandTrackerService {
  private camera: CameraService;
  private recognizer: GestureRecognizer;
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private callbacks: HandTrackerCallbacks | null = null;
  private loopRunning = false;
  private lastInferenceTime = 0;
  /** Last inference timestamp where a hand was actually detected (G-1). */
  private lastSeenHandAt: number | null = null;
  private rafHandle: number | null = null;
  /** Pending rVFC handle, when the browser returns one. */
  private vfcHandle: number | null = null;
  private readonly minInferenceIntervalMs: number;
  private readonly options: HandTrackerOptions;
  private usingVideoFrameCallback = false;

  /**
   * Monotonic session counter. Bumped synchronously by teardownSync() —
   * and therefore by stopLoopOnly(), stop() and every superseding start()
   * — and re-checked after every await in every async stage: any callback,
   * resolution or continuation carrying an older generation is stale by
   * construction; it must not mutate state, emit status/error, emit frames
   * or schedule further work; it only releases the resources it created
   * (a late detector is closed, never installed, and never replaces or
   * closes a newer detector).
   */
  private generation = 0;
  /** Initialization deduplication (P0.03 #1): equivalent concurrent calls. */
  private initPromise: Promise<boolean> | null = null;
  /** Pending startup claim (HT-C01): dedup + supersession + settlement. */
  private startup: StartupTicket | null = null;
  /**
   * HT-C08: cancellation signals per generation. teardownSync() resolves
   * every live signal, so awaiters of native stages (model loading,
   * video.play()) settle promptly with false instead of waiting; the
   * abandoned native promises keep being observed by their own stage
   * continuations (late detectors are closed, late errors consumed).
   */
  private readonly cancelSignals = new Map<number, Deferred<boolean>>();
  /** Consecutive failed detectForVideo calls; one clean result resets it. */
  private consecutiveInferenceErrors = 0;
  /** Last timestamp handed to detectForVideo (strictly increasing). */
  private lastInferenceTs = 0;
  /** Last status actually emitted (de-duplicated). */
  private lastEmittedStatus: TrackingStatus | null = null;
  /**
   * R2-07 (final correction 1): monotonicNow() (performance.now()) stamp
   * of the last usable hand detection — the watchdog's consistent
   * monotonic clock (separate from the inference callback timestamp
   * domain).
   */
  private lastSeenHandWallAt: number | null = null;
  /**
   * R2-01: set by teardownResourcesSync when it tore down a RUNNING loop;
   * consumed by notifyTeardownSync() AFTER the replacement ownership is
   * registered, so the external "lost" notification can never observe or
   * clobber a half-registered startup.
   */
  private pendingTeardownNotification = false;
  /**
   * R2-04: TRANSITIONAL preview ownership, separate from the
   * inference-loop reference. stopLoopOnly() preserves it (footage keeps
   * running); full stop() releases it (correct old element); a start()
   * claiming a different element replaces it.
   */
  private previewVideo: HTMLVideoElement | null = null;
  /** Frame-loss watchdog timer id (HT-C06). */
  private watchdogHandle: ReturnType<typeof setTimeout> | null = null;
  /**
   * Frame identity of the last processed video frame (HT-C04/HT-C05):
   * video.currentTime in SECONDS — one consistent identity per session,
   * for both rVFC and rAF paths. -1 = no frame yet this session.
   */
  private lastFrameTime = -1;

  constructor(camera: CameraService, options: HandTrackerOptions) {
    this.camera = camera;
    this.options = options;
    this.recognizer = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG, ...options.config });
    this.minInferenceIntervalMs = 1000 / (options.minInferenceFps ?? DEFAULT_MIN_INFERENCE_FPS);
  }

  getRecognizer(): GestureRecognizer {
    return this.recognizer;
  }

  setCallbacks(callbacks: HandTrackerCallbacks): void {
    this.callbacks = callbacks;
  }

  /**
   * Loads MediaPipe assets and creates the HandLandmarker. Tries GPU
   * delegate, falls back to CPU; on total failure reports "unavailable"
   * and returns false — never throws, the camera preview keeps running.
   *
   * Equivalent concurrent calls share one initialization (dedup). A
   * stopLoopOnly()/stop() during initialization cancels it: callers settle
   * promptly with false (HT-C08), and any detector created afterwards by
   * the still-running native stage is closed, never installed.
   */
  async initialize(): Promise<boolean> {
    if (this.landmarker) return true;
    if (this.initPromise) {
      // Dedup — also raced against cancellation so sharers settle promptly.
      return this.awaitNative(this.initPromise, this.generation);
    }

    // HT-C01: ownership (the initPromise slot) is registered BEFORE the
    // "initializing" status emission, so a synchronous onStatus callback
    // that re-enters initialize()/stop()/start() sees this claim (dedup)
    // or a newer generation — never a window where a duplicate native
    // request could be created or a cancelled attempt resurrected.
    const generation = this.generation;
    const promise = this.createLandmarker(generation);
    this.initPromise = promise;
    this.reportStatus("initializing");
    // R2-05: honest cancellation status — if the onStatus callback (or a
    // concurrent cancellation) invalidates this generation, "initializing"
    // must not remain the final published status. The "lost" notification
    // for a torn-down running loop is issued by notifyTeardownSync(); for
    // a startup that never ran the loop, settle on "unavailable" only if
    // nothing newer owns the tracker.
    try {
      return await this.awaitNative(promise, generation);
    } finally {
      if (this.initPromise === promise) this.initPromise = null;
      if (
        generation !== this.generation &&
        this.lastEmittedStatus === "initializing" &&
        this.startup === null &&
        !this.loopRunning
      ) {
        // Cancelled during initializing and nothing newer is claiming the
        // status: publish the honest terminal state. "unavailable" here
        // means tracking is unavailable — the CAMERA is not unavailable.
        this.reportStatus("unavailable");
      }
    }
  }

  /**
   * Await a native stage but settle promptly with false when ownership of
   * `generation` is lost (HT-C08). The raced stage promises never reject
   * on this path; the abandoned native work keeps being observed by its
   * own continuation (late detectors closed, late errors consumed).
   */
  private async awaitNative<T>(
    promise: Promise<T>,
    generation: number,
  ): Promise<Awaited<T> | false> {
    if (generation !== this.generation) return false;
    return Promise.race([
      promise,
      this.cancelSignalFor(generation).then((): false => false),
    ]);
  }

  private cancelSignalFor(generation: number): Promise<boolean> {
    let signal = this.cancelSignals.get(generation);
    if (!signal) {
      signal = createDeferred<boolean>();
      this.cancelSignals.set(generation, signal);
    }
    return signal.promise;
  }

  /** Resolve every live cancellation signal (ownership changed). */
  private releaseCancelSignals(): void {
    for (const signal of this.cancelSignals.values()) signal.settle(true);
    this.cancelSignals.clear();
  }

  /**
   * GPU-first, CPU-fallback detector creation guarded by generation. Every
   * success AND failure path re-checks ownership before publishing status
   * or error (HT-C02). A detector created after cancellation (or after
   * another detector took over) is closed, never assigned.
   */
  private async createLandmarker(generation: number): Promise<boolean> {
    let fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
    try {
      fileset = await FilesetResolver.forVisionTasks(this.options.wasmBasePath);
    } catch (filesetError) {
      // HT-C02: stale failure — an obsolete session owns state and status;
      // consume it silently.
      if (generation !== this.generation) return false;
      this.callbacks?.onError?.(filesetError);
      // R2-03: the error callback may have cancelled or superseded this
      // generation (e.g. a stop() from onError) — do not publish
      // "unavailable" from an obsolete failure.
      if (generation !== this.generation) return false;
      this.reportStatus("unavailable");
      return false;
    }
    if (generation !== this.generation) {
      return false; // cancelled while resolving the WASM fileset
    }

    let created: HandLandmarker;
    try {
      created = await this.createDetector(fileset, "GPU");
    } catch (gpuError) {
      // HT-C02: stale GPU failure — not published, no CPU fallback.
      if (generation !== this.generation) return false;
      this.callbacks?.onError?.(gpuError);
      // R2-03: recheck ownership AFTER the error callback — if it stopped
      // or superseded this generation, the CPU fallback must NOT start.
      if (generation !== this.generation) return false;
      try {
        created = await this.createDetector(fileset, "CPU");
      } catch (cpuError) {
        // HT-C02: stale CPU failure — not published.
        if (generation !== this.generation) return false;
        this.callbacks?.onError?.(cpuError);
        // R2-03: recheck after the error callback before publishing.
        if (generation !== this.generation) return false;
        // Total failure: honest state, no partial landmarker left behind.
        this.reportStatus("unavailable");
        return false;
      }
    }
    if (generation !== this.generation || this.landmarker) {
      // Cancelled or superseded while the final await was in flight: the
      // freshly created detector must be closed so it never replaces the
      // current one and never leaks.
      closeDetector(created);
      return false;
    }
    this.landmarker = created;
    return true;
  }

  /** Shared option set for both delegate attempts. */
  private landmarkerOptions(delegate: "GPU" | "CPU") {
    return {
      baseOptions: {
        modelAssetPath: this.options.modelAssetPath,
        delegate,
      },
      runningMode: "VIDEO" as const,
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };
  }

  private async createDetector(
    fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
    delegate: "GPU" | "CPU",
  ): Promise<HandLandmarker> {
    return HandLandmarker.createFromOptions(fileset, this.landmarkerOptions(delegate));
  }

  /**
   * Starts camera + inference loop. attachVideo gives the service the
   * <video> element used for preview + frame timestamps.
   *
   * HT-C01: NOT async — the ticket is claimed synchronously before any
   * await, and the ticket's promise is returned directly, so equivalent
   * concurrent starts on the SAME video+stream receive the identical
   * promise (observable deduplication); different inputs supersede (the
   * abandoned caller settles false promptly, HT-C08).
   *
   * Compatibility with current main's HandInputBridge (see TRANSITIONAL
   * VIDEO NOTE in the file header): the stream is attached and playback
   * started BEFORE MediaPipe initialization whenever the video is not
   * already fed and playing, so a MediaPipe failure never leaves the
   * preview black. A working preview is never re-attached or replayed.
   * If transitional playback genuinely rejects, the startup fails
   * honestly (HT-C07): false, no detector initialization, no "searching"
   * claim — while the camera itself is left running for the caller.
   */
  start(video: HTMLVideoElement, stream: MediaStream): Promise<boolean> {
    // HT-C01: dedup — an equivalent pending startup (same video + stream)
    // shares its ticket and its promise.
    const pending = this.startup;
    if (pending && pending.video === video && pending.stream === stream) {
      return pending.settle.promise;
    }

    // Supersede (different inputs, or a fresh call after completion):
    // R2-01 — pure resource teardown first, then the synchronous
    // ownership claim, and ONLY THEN the external "lost" notification.
    // A reentrant start() from that notification sees the replacement
    // ticket already registered, so it can never be overwritten by the
    // outer start (and can never overwrite it).
    this.teardownResourcesSync();
    const generation = this.generation;
    const ticket: StartupTicket = {
      video,
      stream,
      generation,
      settle: createDeferred<boolean>(),
    };
    this.startup = ticket;
    this.video = video;
    this.previewVideo = video; // R2-04: transitional preview ownership
    void this.runStartup(ticket, generation);
    this.notifyTeardownSync(); // emits "lost" if the torn-down loop ran
    return ticket.settle.promise;
  }

  /**
   * R2-05: honest terminal status for a cancelled startup — the sequence
   * must not end on "searching"/"initializing" once tracking is known to
   * be off. Uses the existing frozen types; "unavailable" means TRACKING
   * is unavailable, not the camera.
   */
  private reportCancelledStartupStatus(): void {
    if (this.startup !== null || this.loopRunning) return; // a newer claim owns status
    this.reportStatus("unavailable");
  }

  /** Startup body: runs after the ticket is synchronously claimed. */
  private async runStartup(
    ticket: StartupTicket,
    generation: number,
  ): Promise<void> {
    try {
      // TRANSITIONAL: video attach/play before MediaPipe init, only when
      // necessary. A genuine playback rejection fails the startup honestly
      // (HT-C07); cancellation settles promptly without waiting for play()
      // to settle (HT-C08).
      const playbackOk = await this.awaitNative(
        this.ensureVideoAttached(ticket.video, ticket.stream, generation),
        generation,
      );
      if (generation !== this.generation || this.startup !== ticket) {
        // stop()/stopLoopOnly()/a superseding start() ran while the video
        // was attaching: this startup is cancelled and already settled
        // false; do not proceed and do not emit status.
        return;
      }
      if (!playbackOk) {
        // HT-C07: playback genuinely rejected — no detector, no "searching".
        this.startup = null;
        ticket.settle.settle(false);
        this.reportStatus("unavailable");
        return;
      }

      if (!this.landmarker) {
        const ok = await this.initialize(); // dedups concurrent inits
        if (generation !== this.generation || this.startup !== ticket) {
          // Shutdown raced the initialization: already settled false; do
          // not resurrect the loop.
          return;
        }
        if (!ok) {
          this.startup = null;
          ticket.settle.settle(false);
          return;
        }
      }
      // R2-02: keep startup ownership until the loop is installed. The
      // "searching" status is published BEFORE settling true, and
      // ownership is rechecked after the external onStatus callback: if
      // that callback stops or supersedes the tracker, the caller must
      // receive false, never a true for a non-running startup.
      this.reportStatus("searching");
      if (generation !== this.generation || this.startup !== ticket) {
        // The onStatus callback cancelled or superseded this startup
        // (already settled false). R2-05: publish the honest terminal
        // status — "searching" must not remain the final state of a
        // cancelled startup.
        this.reportCancelledStartupStatus();
        return;
      }
      this.startLoop(generation);
      if (generation !== this.generation || this.startup !== ticket || !this.loopRunning) {
        // startLoop refused (or a callback re-entered and stopped it):
        // the startup is cancelled; do not resolve true for a
        // non-running session. R2-05: close with the honest terminal.
        this.reportCancelledStartupStatus();
        return;
      }
      this.startup = null;
      ticket.settle.settle(true);
    } catch (err) {
      // R2-08 / final correction 3: an unexpected startup failure must
      // never leave the ticket permanently unresolved or reject the
      // fire-and-forget startup. Scope the cleanup to this generation:
      // the FULL resource teardown (detector, inference callbacks,
      // watchdog, cancel signals) runs only while this generation still
      // owns the tracker — never touching a newer session — and the
      // CAMERA is never stopped (it works independently).
      if (generation !== this.generation || this.startup !== ticket) {
        return; // cancelled or superseded while failing: already settled
      }
      this.callbacks?.onError?.(err);
      // Recheck after the error callback: a reentrant stop()/start() may
      // have taken ownership while the callback ran.
      if (generation !== this.generation || this.startup !== ticket) {
        return; // a newer session owns the cleanup now
      }
      // Scoped teardown: releases the detector, cancels pending inference
      // callbacks (rVFC + rAF) and the watchdog, resolves cancel signals
      // and settles the ticket false — everything except the camera and
      // the transitional preview, which keep working.
      this.teardownResourcesSync();
      ticket.settle.settle(false);
      // Guarded terminal status: publish only if nothing newer claimed
      // ownership during the teardown.
      if (generation !== this.generation) return;
      this.reportStatus("unavailable");
    }
  }

  /**
   * TRANSITIONAL (remove with the corrected bridge — see file header):
   * attach srcObject and start playback only when the element has a
   * different source or playback is not already running. A working video
   * is never re-attached or replayed. A genuine play() rejection fails
   * the startup (HT-C07); a late play() rejection from a cancelled
   * startup is consumed silently (HT-C02) and ownership is rechecked
   * after the external play() callback (HT-C02).
   */
  private async ensureVideoAttached(
    video: HTMLVideoElement,
    stream: MediaStream,
    generation: number,
  ): Promise<boolean> {
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    if (!video.paused) {
      return true; // already playing — never replayed (Q014)
    }
    try {
      await video.play();
    } catch (err) {
      // HT-C02: a late playback rejection from a cancelled startup must
      // not affect a newer session — consumed silently.
      if (generation !== this.generation) return false;
      // HT-C07: honest failure — the bridge/store must learn playback
      // failed; the startup reports it and returns false.
      this.callbacks?.onError?.(
        err instanceof Error ? err : new Error(String(err)),
      );
      return false;
    }
    // HT-C02: recheck ownership after the external play() callback.
    return generation === this.generation;
  }

  /**
   * Starts exactly one inference loop. Scheduling is guarded by the
   * startup generation, so a stale start() can never schedule a callback
   * after a newer session (or a shutdown) took over.
   */
  private startLoop(generation: number): void {
    if (this.loopRunning || !this.video) return;
    this.loopRunning = true;
    this.usingVideoFrameCallback =
      typeof this.video.requestVideoFrameCallback === "function";

    if (this.usingVideoFrameCallback) {
      // Final correction 2: each callback captures the handle it was
      // registered under and clears the stored handle ONLY if the store
      // still holds that same handle — a stale callback (delivered after
      // a restart registered a new handle) can never erase a newer
      // session's pending handle.
      let myHandle = -1;
      const tick = (now: number, _metadata: VideoFrameCallbackMetadata) => {
        void _metadata; // frame identity is currentTime (HT-C04)
        this.releaseVfcHandleIfOwned(myHandle);
        // Stale callback (pre-restart): rejected before inference, frame
        // emission or rescheduling.
        if (generation !== this.generation) return;
        if (!this.loopRunning || !this.video) return;
        this.tryInferOnNewFrame(now, generation);
        // R2-06: recheck ownership AND loop-running state immediately
        // before rescheduling — after degradation or cancellation there
        // must be zero pending inference callbacks.
        if (generation !== this.generation || !this.loopRunning || !this.video) return;
        myHandle = this.scheduleVideoFrameCallback(tick);
      };
      myHandle = this.scheduleVideoFrameCallback(tick);
    } else {
      let myHandle: number | null = null;
      const tick = (now: number) => {
        this.releaseRafHandleIfOwned(myHandle);
        if (generation !== this.generation) return;
        if (!this.loopRunning || !this.video) return;
        this.tryInferOnNewFrame(now, generation);
        // R2-06: recheck ownership AND loop-running state immediately
        // before rescheduling.
        if (generation !== this.generation || !this.loopRunning || !this.video) return;
        myHandle = requestAnimationFrame(tick);
        this.rafHandle = myHandle;
      };
      myHandle = requestAnimationFrame(tick);
      this.rafHandle = myHandle;
    }
    this.armWatchdog(generation);
  }

  /**
   * HT-C04/HT-C05: one frame identity — video.currentTime (seconds) —
   * for both rVFC and rAF paths. A callback/tick only proceeds when the
   * element has composed a NEW frame (currentTime strictly advanced), so
   * repeated callbacks or ticks without a new frame produce no inference
   * and no gesture frames.
   */
  private tryInferOnNewFrame(now: number, generation: number): void {
    if (generation !== this.generation) return;
    const video = this.video;
    if (!video || !this.loopRunning) return;
    if (!isVideoInferable(video)) {
      // Not an error: the element is not delivering usable frames. The
      // watchdog (HT-C06) owns stale-status removal, so the callback path
      // stays silent here.
      return;
    }
    if (video.currentTime <= this.lastFrameTime) {
      return; // duplicate frame: no inference, no frame emission
    }
    this.lastFrameTime = video.currentTime;
    this.infer(now, generation);
  }

  private scheduleVideoFrameCallback(
    tick: (now: number, metadata: VideoFrameCallbackMetadata) => void,
  ): number {
    if (!this.loopRunning || !this.video) return -1;
    // requestVideoFrameCallback returns a cancellation handle (Chrome,
    // per spec); store it so teardown can cancel a pending callback
    // instead of relying on the generation guard alone.
    const handle = this.video.requestVideoFrameCallback(
      tick as VideoFrameRequestCallback,
    );
    this.vfcHandle = handle;
    return handle;
  }

  /**
   * Final correction 2: a callback clears the stored handle only when the
   * stored handle IS the one it was registered under — a stale callback
   * (delivered after a restart re-registered a new handle) must never
   * erase a newer session's pending handle.
   */
  private releaseVfcHandleIfOwned(handle: number): void {
    if (this.vfcHandle === handle) this.vfcHandle = null;
  }

  /** rAF counterpart of releaseVfcHandleIfOwned. */
  private releaseRafHandleIfOwned(handle: number | null): void {
    if (handle !== null && this.rafHandle === handle) this.rafHandle = null;
  }

  private cancelPendingCallbacks(): void {
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
    if (this.vfcHandle !== null) {
      const video = this.video as
        | (HTMLVideoElement & { cancelVideoFrameCallback?: (handle: number) => void })
        | null;
      if (video && typeof video.cancelVideoFrameCallback === "function") {
        try {
          video.cancelVideoFrameCallback(this.vfcHandle);
        } catch {
          // A handle that refuses cancellation is already invalid.
        }
      }
      this.vfcHandle = null;
    }
  }

  /**
   * HT-C06 / R2-07 (final): bounded, generation-scoped frame-loss
   * watchdog. When a tracking session has seen a hand but no hand-bearing
   * frame arrives (frames stopped entirely — no rVFC callback, no
   * currentTime advance), the stale "tracking" status is removed once the
   * elapsed time since the LAST usable hand detection exceeds
   * HAND_LOSS_REPORT_MS, measured on one consistent monotonic clock
   * (performance.now(), recorded at detection time). After reporting the
   * loss the watchdog DISARMS — no repeated 1 ms timer — and re-arms only
   * when a NEW valid hand detection stamps the clock (or a fresh loop
   * starts). Cancelled on shutdown/degradation/restart, never emits
   * interaction frames, and never synthesizes a placement-capable release
   * (drag cancellation is Batch 3 / scene-controller work).
   */
  private armWatchdog(generation: number): void {
    this.cancelWatchdog();
    const wall = this.lastSeenHandWallAt;
    if (wall === null) return; // no hand seen: nothing to lose yet
    const check = () => {
      // Stale timer: cancelled or superseded (R2-03: never re-arm after
      // cancellation).
      if (generation !== this.generation) return;
      if (!this.loopRunning) return;
      const seenAt = this.lastSeenHandWallAt;
      if (seenAt === null) return; // reset meanwhile: disarmed
      const elapsed = monotonicNow() - seenAt;
      if (elapsed >= HAND_LOSS_REPORT_MS) {
        // No hand-bearing frame for longer than the loss threshold: the
        // "tracking" status is stale — remove it and DISARM (no repeated
        // 1 ms timer; the report stands until a NEW valid hand detection
        // re-arms the watchdog via infer()).
        this.reportStatus("searching");
        // R2-03: recheck ownership AFTER the external status callback —
        // if it stopped or superseded tracking, do nothing further.
        if (generation !== this.generation || !this.loopRunning) return;
        // G05 (Batch 3): coordinate recognizer state with the watchdog —
        // a stale held pinch (total frame silence) is invalidated with the
        // same safe zero-confidence cancellation semantics. Never a
        // confident release; re-arming stays required in the recognizer.
        // Final check (2): the expire timestamp must share the
        // recognizer's clock domain and must not double-count elapsed
        // time. The recognizer's silence clock is lastUsableAt (the
        // inference-callback timestamp of the last ACCEPTED observation),
        // which equals this.lastSeenHandAt — NOT lastInferenceTime, which
        // advances on every attempt INCLUDING rejected observations. The
        // monotonic elapsed since the wall stamp is added to that accepted
        // base, giving exactly the recognizer's own deadline.
        const silenceFrame = this.recognizer.expire(
          (this.lastSeenHandAt ?? 0) + elapsed,
        );
        if (silenceFrame !== null && generation === this.generation && this.loopRunning) {
          this.callbacks?.onFrame(silenceFrame);
        }
        return;
      }
      // Ordinary timer tolerance: the last detection moved while the timer
      // was pending — re-check at the true deadline (bounded, single
      // pending timer at a time).
      this.watchdogHandle = setTimeout(check, Math.max(1, HAND_LOSS_REPORT_MS - elapsed));
    };
    this.watchdogHandle = setTimeout(check, Math.max(1, wall + HAND_LOSS_REPORT_MS - monotonicNow()));
  }

  private cancelWatchdog(): void {
    if (this.watchdogHandle !== null) {
      clearTimeout(this.watchdogHandle);
      this.watchdogHandle = null;
    }
  }

  /**
   * One inference attempt. Throttle is checked before calling MediaPipe;
   * the timestamp passed to detectForVideo is strictly increasing by
   * construction and kept separate from the video frame identity.
   */
  private infer(now: number, generation: number): void {
    if (generation !== this.generation) return;
    if (!this.video || !this.landmarker || !this.loopRunning) return;
    if (now - this.lastInferenceTime < this.minInferenceIntervalMs) return;
    this.lastInferenceTime = now;

    let result: HandLandmarkerResult;
    try {
      result = this.landmarker.detectForVideo(
        this.video,
        this.nextInferenceTimestamp(now),
      );
    } catch (err) {
      this.handleInferenceError(err, generation);
      return;
    }
    // HT-C02: recheck ownership after the external detector callback,
    // before emitting frames or publishing status.
    if (generation !== this.generation) return;
    this.consecutiveInferenceErrors = 0;

    // HT-C09 + G02/G06 (Batch 3): landmark validity — 21 finite landmarks
    // required. Malformed or incomplete results are treated as "no hand":
    // they can never produce "tracking" status or unsafe interaction frames.
    const lm = result.landmarks?.[0] as Landmark[] | undefined;
    const validHand = isValidHand(lm);

    // CONFIDENCE POLICY (G06, Batch 3 — replaces the temporary HT-C09
    // note): MediaPipe's handedness score is a LABEL classification
    // confidence, NOT calibrated hand-detection or tracking confidence —
    // the pinned tasks-vision API exposes no per-hand tracking confidence.
    // The recognizer's local validity policy (valid landmarks + usable
    // pinch geometry + in-viewport pointer, gated by minConfidence)
    // decides acceptance; accepted frames carry the handedness score as
    // the documented `confidence`, rejected observations behave exactly
    // like a missing hand (no frame, no drag refresh, no status refresh).
    const confidence = validHand ? result.handednesses?.[0]?.[0]?.score ?? 0 : 0;
    const frame = this.recognizer.process(validHand ? lm : null, confidence, now);

    // Status honesty (GUI_UX_REPORT G-1) + G06 coordination: only a
    // USABLE-AND-ACCEPTED observation refreshes tracking status and the
    // watchdog. The recognizer's acceptance is authoritative — a hand
    // with valid landmarks but degenerate geometry or a rejected pointer
    // must not keep claiming "tracking" (the frame comes back null and
    // the recognizer counts it toward loss).
    const acceptedHand = frame !== null && frame.confidence > 0;
    if (acceptedHand) {
      this.lastSeenHandAt = now;
      // R2-07 (final correction 1): monotonic stamp for the frame-loss
      // watchdog (performance.now()), independent of the inference
      // callback's timestamp. A NEW valid detection RE-ARMS the watchdog:
      // after a reported loss, the next detection restarts the loss
      // window, and repeated detections refresh the deadline.
      this.lastSeenHandWallAt = monotonicNow();
      if (generation === this.generation && this.loopRunning) {
        this.armWatchdog(generation);
      }
    }
    const status = nextTrackingStatus(acceptedHand, now, this.lastSeenHandAt);
    if (status !== null) this.reportStatus(status);
    // R2-03: recheck ownership AFTER the external status callback — if it
    // cancelled or superseded tracking, no stale frame may be emitted.
    if (generation !== this.generation || !this.loopRunning) return;
    // J1: the same accepted observation feeds the occlusion side channel.
    publishHandLandmarks(acceptedHand && validHand ? lm : null);
    this.callbacks?.onFrame(frame);
  }

  /**
   * Monotonic, strictly increasing inference timestamp: never <= the last
   * one used, even when the caller's clock stalls or steps backwards.
   * Kept separate from the video frame identity (HT-C04).
   */
  private nextInferenceTimestamp(now: number): number {
    this.lastInferenceTs = Math.max(
      this.lastInferenceTs + INFERENCE_TIMESTAMP_EPSILON_MS,
      now,
    );
    return this.lastInferenceTs;
  }

  /** Error-loop control (P0.03 #5): bounded retries, then degradation. */
  private handleInferenceError(err: unknown, generation: number): void {
    // HT-C02: a stale error must not affect a newer session.
    if (generation !== this.generation) return;
    this.callbacks?.onError?.(err);
    // R2-03: recheck ownership AFTER the error callback — a reentrant
    // stop()/start() from onError must not have newer error state mutated.
    if (generation !== this.generation) return;
    this.consecutiveInferenceErrors += 1;
    if (this.consecutiveInferenceErrors >= MAX_CONSECUTIVE_INFERENCE_ERRORS) {
      // Inference cannot continue: degrade to camera-only/touch instead of
      // spinning an error loop. Camera stays on, preview stays live, the
      // detector is released and the loop is stopped honestly.
      // Final correction 3: guard the terminal status after callback
      // re-entry — a reentrant start() from the "lost" notification may
      // claim ownership after the teardown; the degradation's
      // "unavailable" must not land on the newer session. The snapshot is
      // taken right after the synchronous teardown (which bumps the
      // generation), so a reentrant start during the "lost" notification
      // raises this.generation above it.
      this.teardownResourcesSync();
      const degradedGeneration = this.generation;
      this.notifyTeardownSync(); // "lost" (callbacks may re-enter here)
      if (degradedGeneration === this.generation) {
        this.reportStatus("unavailable");
      }
    }
  }

  /**
   * Synchronous teardown core (HT-C01/HT-C03/HT-C08, R2-01): invalidates
   * ownership, settles pending startup callers promptly, cancels all
   * timers/callbacks, closes the detector and resets loop state. PURE —
   * no external status notification happens here, so a reentrant
   * start()/stop() from a callback always sees fully-settled state and a
   * registered (or absent) ownership claim. Call notifyTeardownSync()
   * after the replacement claim is in place.
   */
  private teardownResourcesSync(): void {
    this.generation += 1; // invalidates pending startups + stale callbacks
    const startup = this.startup;
    this.startup = null;
    const wasRunning = this.loopRunning;
    this.loopRunning = false;
    publishHandLandmarks(null); // J1: no stale hand after teardown
    this.pendingTeardownNotification = wasRunning;
    this.cancelPendingCallbacks();
    this.cancelWatchdog();
    if (this.landmarker) {
      const landmarker = this.landmarker;
      this.landmarker = null;
      closeDetector(landmarker);
    }
    this.initPromise = null;
    this.releaseCancelSignals();
    this.recognizer.reset();
    // R2-04: the inference-loop reference is cleared, but the TRANSITIONAL
    // preview ownership survives here — resetPreview keeps the last video
    // (stopLoopOnly must not lose it; full stop releases it explicitly).
    this.resetLoopState();
    // HT-C08: the cancelled startup's caller settles promptly with false.
    if (startup) startup.settle.settle(false);
  }

  /**
   * External teardown notification (R2-01): publishes the honest terminal
   * "lost" for a torn-down RUNNING loop — AFTER the caller has registered
   * any replacement ownership, so a reentrant start() from the onStatus
   * callback cannot be overwritten by an outer start (both callers
   * settle correctly; every superseded ticket settles false).
   */
  private notifyTeardownSync(): void {
    const wasRunning = this.pendingTeardownNotification;
    this.pendingTeardownNotification = false;
    // HT-C10: tracking was running and now is not — report the honest
    // terminal "lost" (existing frozen type). "lost" means tracking is
    // off; the CAMERA is not unavailable and stays untouched.
    if (wasRunning) this.reportStatus("lost");
  }

  /**
   * Stop inference only; camera keeps running (e.g. during UI-only phases).
   *
   * Q014 tracker-only shutdown contract: cancels pending tracker startup
   * (HT-C08 — its caller settles false promptly), cancels inference (rVFC
   * + rAF handles + watchdog), closes the detector and resets throttle/
   * frame state. It does NOT stop camera tracks, does NOT detach the
   * preview's srcObject and does NOT pause a working video. Repeated
   * calls are safe; a late detector (created by a startup this shutdown
   * invalidated) is closed by its own generation guard, never installed,
   * and never destroys a newer detector.
   */
  async stopLoopOnly(): Promise<void> {
    // R2-01: pure teardown first, then the external notification — a
    // reentrant start() from the "lost" callback registers its ticket
    // before any callback runs, so both callers settle correctly.
    this.teardownResourcesSync();
    this.notifyTeardownSync();
  }

  /**
   * Full stop: inference loop + camera tracks + landmarker release.
   *
   * HT-C03: the stopping generation's resources are captured BEFORE
   * teardown (ownership is invalidated synchronously). The async tail is
   * guarded: an element claimed by a newer session (this.video === video)
   * is never detached or paused by the obsolete stop; the camera is only
   * stopped when no newer session is running or pending; the terminal
   * "unavailable" status is only published when the stopping generation
   * still owns the tracker (R2-03). Mutable current-session fields are
   * never reread after the cleanup awaits.
   */
  async stop(): Promise<void> {
    // R2-04: the TRANSITIONAL preview ownership is captured BEFORE
    // teardown — stopLoopOnly() no longer clears it, so a full stop
    // following a tracker-only stop releases the CORRECT old preview.
    const video = this.video ?? this.previewVideo;
    this.teardownResourcesSync();
    const stopGeneration = this.generation;
    // R2-01: the "lost" notification is issued AFTER pure teardown with
    // no replacement ticket of stop's own — a reentrant start() from the
    // callback registers its own ownership (bumping the generation), so
    // the camera/status guards below see the newer session.
    this.notifyTeardownSync();
    // TRANSITIONAL (remove with the corrected bridge — see file header):
    // current main's bridge relies on stop() to release the preview video.
    // Release only when a newer session has NOT claimed an element
    // (this.video is null here unless a reentrant start() registered one).
    if (video && this.video === null) {
      // Real browser pause() semantics: synchronous, returns a promise we
      // intentionally do not await (void) — pause never rejects for
      // already-paused/gone elements, and no artificial async logic is
      // introduced.
      video.pause?.();
      if (video.srcObject !== null) {
        video.srcObject = null;
      }
      // Final correction 3: clear the RELEASED transitional preview
      // ownership — but only when it is still the released element; a
      // newer session's ownership (registered during the notification)
      // is never cleared.
      if (this.previewVideo === video) {
        this.previewVideo = null;
      }
    }
    // Camera shutdown only when no newer session took over (HT-C03).
    if (this.startup === null && !this.loopRunning && this.video === null) {
      await this.camera.stop();
    }
    if (stopGeneration === this.generation) {
      // R2-03: publish the terminal status only if the stopping
      // generation still owns the tracker — never into a newer session.
      this.reportStatus("unavailable");
    }
  }

  /** Frame/timestamp/throttle state reset for a fresh session. */
  private resetLoopState(): void {
    this.lastFrameTime = -1;
    this.lastSeenHandAt = null;
    this.lastSeenHandWallAt = null;
    this.lastInferenceTime = 0;
    this.lastInferenceTs = 0;
    this.consecutiveInferenceErrors = 0;
    this.usingVideoFrameCallback = false;
    this.video = null;
    // R2-04: the transitional preview ownership deliberately survives a
    // loop-state reset — only stop() (full stop) or a new start() that
    // claims a different element replaces it.
  }

  /**
   * Status emission with de-duplication: repeated identical statuses do
   * not churn consumers; repeated shutdowns stay quiet.
   */
  private reportStatus(status: TrackingStatus): void {
    if (this.lastEmittedStatus === status) return;
    this.lastEmittedStatus = status;
    this.callbacks?.onStatus(status);
  }

  isRunning(): boolean {
    return this.loopRunning;
  }
}

/**
 * Closes a detector that must not survive (cancelled init, shutdown,
 * supersession). close() on an already-closed detector can throw — that
 * means it is already gone, which is the goal.
 */
function closeDetector(detector: HandLandmarker): void {
  try {
    detector.close();
  } catch {
    // already closed
  }
}
