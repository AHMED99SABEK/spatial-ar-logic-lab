/**
 * CameraService — Member 3. Camera lifecycle, permission states and
 * rear-camera startup (SDD 2.3, 7.4).
 *
 * Ownership model (Q014 service-level audit, P0.02 + review C01–C06):
 *   Every acquisition attempt and adopted stream is bound to a generation
 *   counter. stop(), restart and supersession bump the generation, so a
 *   late-arriving getUserMedia resolution/rejection or track "ended" event
 *   from an older generation is stale by construction: it never mutates the
 *   current session's state and never emits status — it only releases the
 *   resources it created (its stream's live tracks are stopped).
 *
 *   Native acquisition is serialized per instance (C01): at most one
 *   getUserMedia call is in flight. A different-facing start while one is
 *   pending supersedes the application intent and queues; the queued
 *   request launches only after the previous native call settles, and only
 *   if it is still the latest valid intent. Stopping a queued request
 *   prevents its future startup.
 *
 *   getUserMedia permission prompts cannot reliably be aborted — browser
 *   support for cancelling via AbortController is not universal. Invalidation
 *   therefore settles the abandoned APPLICATION caller promptly with
 *   CameraError("aborted") (C02) while the native promise keeps being
 *   observed independently: late streams are released, late rejections are
 *   consumed silently.
 *
 * Lifecycle:
 *   start() on a live session for the same facing -> returns the owned
 *       stream without re-requesting (idempotent).
 *   start() while an equivalent request is pending -> shares that request
 *       (deduplication). A non-equivalent start supersedes it.
 *   stop() during a pending permission request -> the caller settles with
 *       "aborted" immediately; the late native stream is released.
 *   external track "ended" (lock screen, takeover) -> "interrupted";
 *       ownership is invalidated and remaining owned live tracks are
 *       released (C05). No automatic retry: only an explicit start()
 *       recovers.
 *
 * Never requests microphone (video-only constraints). No Three.js imports.
 */

import type { CameraStatus } from "../types/app";

export interface CameraServiceCallbacks {
  onStatus: (status: CameraStatus) => void;
}

const IDEAL_WIDTH = 640;
const IDEAL_HEIGHT = 480;

export type CameraFacing = "environment" | "user";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  // Mark the promise as handled at creation: C02 settles callers
  // synchronously during invalidation, before the application caller's
  // own handler attaches. The rejection still reaches real consumers.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

interface TrackEndedListener {
  track: MediaStreamTrack;
  handler: () => void;
}

interface PendingRequest {
  /** Generation this request was issued under; stale once it changes. */
  generation: number;
  /** Facing requested when this request was issued. */
  facing: CameraFacing;
  /** Application-level settlement, decoupled from the native promise (C02). */
  settle: Deferred<MediaStream>;
}

export class CameraError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "CameraError";
    this.code = code;
  }
}

function abortedError(): CameraError {
  return new CameraError("aborted", "Camera start was superseded or stopped.");
}

/** A stream is only usable with a live video track (C06). */
function hasLiveVideoTrack(stream: MediaStream): boolean {
  return stream.getVideoTracks().some((t) => t.readyState === "live");
}

function stopTracks(stream: MediaStream, keep?: Set<MediaStreamTrack>): void {
  for (const track of stream.getTracks()) {
    // Only live tracks need releasing; identities shared with the
    // replacement stream are kept (C04).
    if (track.readyState !== "live" || keep?.has(track)) continue;
    try {
      track.stop();
    } catch {
      // A track that refuses to stop is already gone.
    }
  }
}

/** Actual facing reported by the hardware, when the browser provides it. */
function readActualFacing(stream: MediaStream): CameraFacing | null {
  const track = liveVideoTrack(stream);
  const facing = track?.getSettings?.().facingMode;
  return facing === "user" || facing === "environment" ? facing : null;
}

/** First LIVE video track; dead or absent tracks are never selected. */
function liveVideoTrack(stream: MediaStream): MediaStreamTrack | undefined {
  return stream.getVideoTracks().find((t) => t.readyState === "live");
}

export class CameraService {
  private stream: MediaStream | null = null;
  private trackEndedListener: TrackEndedListener | null = null;
  private callbacks: CameraServiceCallbacks | null = null;
  private facing: CameraFacing = "environment";
  private actualFacing: CameraFacing | null = null;
  /** Facing requested when the owned stream was acquired or adopted. */
  private ownedForFacing: CameraFacing | null = null;
  /** Monotonic session counter; bumps on every teardown or supersession. */
  private generation = 0;
  private pending: PendingRequest | null = null;
  private lastEmitted: CameraStatus | null = null;
  /** True while a native getUserMedia call is unresolved (C01). */
  private nativeInFlight = false;

  setCallbacks(callbacks: CameraServiceCallbacks | null): void {
    this.callbacks = callbacks;
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  getFacing(): CameraFacing {
    return this.actualFacing ?? this.facing;
  }

  /**
   * Batch A (A01): the ACTUAL hardware facing reported by the live track's
   * settings — null when the browser provides no facingMode or no live
   * stream is owned. Unlike getFacing(), this NEVER falls back to the
   * requested preference, so callers can distinguish "unknown hardware"
   * (null → resolver falls back to the requested preference, or the manual
   * override applies) from a genuine front/rear report.
   */
  getActualFacing(): CameraFacing | null {
    return this.actualFacing;
  }

  isActive(): boolean {
    return (
      this.stream !== null &&
      this.stream.getVideoTracks().some((t) => t.readyState === "live")
    );
  }

  static isSecureContext(): boolean {
    return typeof window !== "undefined" && window.isSecureContext === true;
  }

  async start(callbacks?: CameraServiceCallbacks): Promise<MediaStream> {
    if (callbacks) this.setCallbacks(callbacks);

    if (!CameraService.isSecureContext()) {
      // Team contract has no "insecure-context" status; report as unavailable.
      this.emit("unavailable");
      throw new CameraError(
        "insecure-context",
        "Camera requires HTTPS or localhost.",
      );
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      this.emit("unavailable");
      throw new CameraError(
        "unsupported",
        "getUserMedia is not available in this browser.",
      );
    }

    // Idempotent: a live session already satisfies this facing request.
    if (
      this.pending === null &&
      this.stream !== null &&
      this.isActive() &&
      (this.ownedForFacing === this.facing || this.actualFacing === this.facing)
    ) {
      return this.stream;
    }

    // Deduplicate: an equivalent request is already in flight.
    if (this.pending !== null && this.pending.facing === this.facing) {
      return this.pending.settle.promise;
    }

    // Supersede: settle the abandoned application caller promptly (C02),
    // silently release the owned stream and invalidate any in-flight
    // non-equivalent request. No idle emission here — internal startup
    // must not churn status (a leading idle was previously visible on
    // every start).
    this.invalidate();

    // Register generation + pending ownership BEFORE emitting (C03): a
    // synchronous onStatus callback that re-enters start()/stop()/
    // switchFacing() must see this request (dedup) or a newer generation —
    // never a window where a duplicate native request could be created or
    // a cancelled attempt resurrected.
    const generation = this.generation;
    const settle = createDeferred<MediaStream>();
    this.pending = { generation, facing: this.facing, settle };
    this.emit("requesting");

    if (generation !== this.generation || this.pending?.settle !== settle) {
      // A synchronous callback superseded or stopped this request during
      // the status emission; it was already settled with "aborted".
      return settle.promise;
    }

    if (this.nativeInFlight) {
      // C01: queued behind the unresolved native acquisition; launched
      // after it settles, provided this intent is still the latest.
      return settle.promise;
    }

    this.issueNative(generation, this.facing);
    return settle.promise;
  }

  async switchFacing(facing: CameraFacing): Promise<MediaStream> {
    this.facing = facing;
    return this.start();
  }

  /**
   * Take exclusive ownership of an externally provided stream (e.g. shared
   * camera). This is an ownership TRANSFER, not a borrow: the previous
   * owner must not stop the stream afterwards. Re-adopting the currently
   * owned live stream is an idempotent no-op (C04). Tracks shared with the
   * incoming stream survive the swap (C04). A stream without a live video
   * track is refused and reported honestly (C06).
   */
  adoptStream(stream: MediaStream): void {
    if (this.stream === stream && this.isActive()) {
      return; // already exclusively owned and live
    }
    // Silent release of what we owned, keeping shared track identities
    // alive; any pending application caller settles with "aborted" (C02).
    this.invalidate(new Set(stream.getTracks()));
    if (!hasLiveVideoTrack(stream)) {
      // Refused: the invalid stream stays the caller's responsibility.
      this.emit("unavailable");
      return;
    }
    this.takeOwnership(
      stream,
      this.generation,
      readActualFacing(stream) ?? this.facing,
    );
    this.emit("active");
  }

  async stop(): Promise<void> {
    // C02: a pending application caller settles with "aborted" now, even
    // though the native permission request remains unresolved; the native
    // promise keeps being observed for late cleanup. A queued replacement
    // request is cleared here, so it never launches.
    this.invalidate();
    // Honest terminal state, but only on transition: repeated stop() stays
    // idempotent and internal startup paths stay silent.
    if (this.lastEmitted !== null && this.lastEmitted !== "idle") {
      this.emit("idle");
    }
  }

  /** Issue the native getUserMedia call; at most one per instance (C01). */
  private issueNative(generation: number, facing: CameraFacing): void {
    this.nativeInFlight = true;
    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: facing },
          width: { ideal: IDEAL_WIDTH },
          height: { ideal: IDEAL_HEIGHT },
        },
        audio: false,
      })
      .then(
        (stream) => this.onNativeSettled(generation, stream),
        (err: unknown) => this.onNativeSettled(generation, null, err),
      );
  }

  /** Native acquisition settled: adopt, report or clean up; then drain the queue (C01). */
  private onNativeSettled(
    generation: number,
    stream: MediaStream | null,
    error?: unknown,
  ): void {
    this.nativeInFlight = false;
    if (generation !== this.generation) {
      // Stale: the newer session owns state and status. Release a late
      // stream (C02); consume a late rejection silently.
      if (stream) stopTracks(stream);
      this.drainQueue();
      return;
    }
    const pending = this.pending;
    this.pending = null;
    if (!pending) {
      this.drainQueue();
      return;
    }
    if (stream === null) {
      const mapped = CameraService.mapGetUserMediaError(error);
      this.emit(mapped.status);
      pending.settle.reject(new CameraError(mapped.code, mapped.message));
    } else if (!hasLiveVideoTrack(stream)) {
      // C06: never report "active" for a stream without a live video
      // track; release the unusable resource.
      stopTracks(stream);
      this.emit("unavailable");
      pending.settle.reject(
        new CameraError(
          "invalid-stream",
          "Camera stream has no live video track.",
        ),
      );
    } else {
      this.takeOwnership(stream, generation, pending.facing);
      this.emit("active");
      if (generation !== this.generation) {
        // A synchronous onStatus callback invalidated this session during
        // the "active" emission (C03): the caller learns it was aborted.
        pending.settle.reject(abortedError());
      } else {
        pending.settle.resolve(stream);
      }
    }
    this.drainQueue();
  }

  /** Launch the latest queued intent, if still valid and the native slot is free (C01). */
  private drainQueue(): void {
    if (this.nativeInFlight) return;
    const pending = this.pending;
    if (!pending) return;
    if (pending.generation !== this.generation) {
      this.pending = null;
      pending.settle.reject(abortedError());
      return;
    }
    this.issueNative(pending.generation, pending.facing);
  }

  private takeOwnership(
    stream: MediaStream,
    generation: number,
    requestedFacing: CameraFacing,
  ): void {
    this.stream = stream;
    this.actualFacing = readActualFacing(stream);
    this.ownedForFacing = requestedFacing;
    this.watchForTrackEnd(stream, generation);
  }

  private watchForTrackEnd(stream: MediaStream, generation: number): void {
    const first = liveVideoTrack(stream);
    if (!first) return;
    const handler = () => {
      if (generation !== this.generation) return; // stale event, ignore
      // External interruption: device lock, tab backgrounding, camera
      // takeover. Invalidate ownership, remove listeners and release any
      // remaining owned live tracks (C05); recovery requires an explicit
      // start() — no automatic retry.
      this.invalidate();
      this.emit("interrupted");
    };
    first.addEventListener("ended", handler);
    this.trackEndedListener = { track: first, handler };
  }

  /**
   * Invalidate all generations: settle the pending application caller
   * (C02), stop owned live tracks — except identities shared with the
   * replacement stream (C04) — drop listeners, clear state.
   */
  private invalidate(keepTracks?: Set<MediaStreamTrack>): void {
    const pending = this.pending;
    this.pending = null;
    this.generation += 1;
    this.detachTrackEndListener();
    const stream = this.stream;
    this.stream = null;
    this.actualFacing = null;
    this.ownedForFacing = null;
    if (stream) stopTracks(stream, keepTracks);
    if (pending) pending.settle.reject(abortedError());
  }

  private detachTrackEndListener(): void {
    const listener = this.trackEndedListener;
    this.trackEndedListener = null;
    if (listener) {
      listener.track.removeEventListener("ended", listener.handler);
    }
  }

  private emit(status: CameraStatus): void {
    this.lastEmitted = status;
    this.callbacks?.onStatus(status);
  }

  private static mapGetUserMediaError(err: unknown): {
    code: string;
    status: CameraStatus;
    message: string;
  } {
    const name = err instanceof Error ? err.name : String(err);
    switch (name) {
      case "NotAllowedError":
      case "SecurityError":
        return {
          code: "permission-denied",
          status: "denied",
          message: "Camera permission was denied.",
        };
      case "NotFoundError":
      case "OverconstrainedError":
        return {
          code: "no-camera",
          status: "unavailable",
          message: "No suitable camera was found.",
        };
      case "NotReadableError":
        // Team contract: "busy" covers camera-in-use-by-another-app.
        return {
          code: "camera-busy",
          status: "busy",
          message: "Camera is in use by another application.",
        };
      case "AbortError":
        return {
          code: "aborted",
          status: "unavailable",
          message: "Camera startup was aborted.",
        };
      default:
        return {
          code: "unknown",
          status: "unavailable",
          message: "Camera failed to start.",
        };
    }
  }
}
