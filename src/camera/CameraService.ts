/**
 * CameraService — Member 3. Camera lifecycle, permission states and
 * rear-camera startup (SDD 2.3, 7.4).
 *
 * Lifecycle:
 *   start(facing) -> getUserMedia -> attaches stream -> "active"
 *   stop()        -> stops every track, clears state -> "idle"
 *   external track "ended" (lock screen, tab backgrounding, camera takeover)
 *                 -> "interrupted"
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

export class CameraError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "CameraError";
    this.code = code;
  }
}

export class CameraService {
  private stream: MediaStream | null = null;
  private trackEndedHandler: (() => void) | null = null;
  private callbacks: CameraServiceCallbacks | null = null;
  private facing: CameraFacing = "environment";

  setCallbacks(callbacks: CameraServiceCallbacks | null): void {
    this.callbacks = callbacks;
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  getFacing(): CameraFacing {
    return this.facing;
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
    if (callbacks) this.callbacks = callbacks;
    await this.stop();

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

    this.emit("requesting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: this.facing },
          width: { ideal: IDEAL_WIDTH },
          height: { ideal: IDEAL_HEIGHT },
        },
        audio: false,
      });

      this.stream = stream;
      this.watchForTrackEnd(stream);
      this.emit("active");
      return stream;
    } catch (err) {
      const mapped = CameraService.mapGetUserMediaError(err);
      this.emit(mapped.status);
      throw new CameraError(mapped.code, mapped.message);
    }
  }

  async switchFacing(facing: CameraFacing): Promise<MediaStream> {
    this.facing = facing;
    return this.start();
  }

  /** Start with an externally provided stream (e.g. shared camera). */
  adoptStream(stream: MediaStream): void {
    void this.stop();
    this.stream = stream;
    this.watchForTrackEnd(stream);
    this.emit("active");
  }

  async stop(): Promise<void> {
    const stream = this.stream;
    this.stream = null;
    this.trackEndedHandler = null;
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop();
      }
    }
    this.emit("idle");
  }

  private watchForTrackEnd(stream: MediaStream): void {
    const first = stream.getVideoTracks()[0];
    if (!first) return;
    this.trackEndedHandler = () => {
      // External interruption: device lock, tab backgrounding, camera taken over.
      this.stream = null;
      this.emit("interrupted");
    };
    first.addEventListener("ended", this.trackEndedHandler, { once: true });
  }

  private emit(status: CameraStatus): void {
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
