import {
  FilesetResolver,
  HandLandmarker,
  HandLandmarkerResult,
} from "@mediapipe/tasks-vision";
import { CameraService } from "../camera/CameraService";
import type { TrackingStatus } from "../types/app";
import { DEFAULT_GESTURE_CONFIG, GestureRecognizer, GestureConfig } from "./GestureRecognizer";
import { Landmark } from "./HandPostureMath";

/**
 * HandTrackerService — Member 3 owns this module.
 *
 * Wires CameraService + MediaPipe HandLandmarker + GestureRecognizer into a
 * single inference loop. Emits normalized InteractionFrames via a
 * callback; never mutates scene objects.
 *
 * Lifecycle rules (SDD §7.4):
 *  - Initialize HandLandmarker once per camera session (not per render).
 *  - Inference only on new video frames (requestVideoFrameCallback with
 *    rAF fallback), throttled to minInferenceFps.
 *  - GPU delegate first, CPU fallback, touch-only on total failure.
 *  - stop() cancels the loop and stops camera tracks; no duplicate loops.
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

export class HandTrackerService {
  private camera: CameraService;
  private recognizer: GestureRecognizer;
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private callbacks: HandTrackerCallbacks | null = null;
  private loopRunning = false;
  private lastInferenceTime = 0;
  private rafHandle: number | null = null;
  private lastVideoTimestamp = -1;
  private readonly minInferenceIntervalMs: number;
  private readonly options: HandTrackerOptions;
  private usingVideoFrameCallback = false;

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
   * delegate, falls back to CPU; on total failure reports "unavailable".
   */
  async initialize(): Promise<boolean> {
    this.callbacks?.onStatus("initializing");
    try {
      const fileset = await FilesetResolver.forVisionTasks(this.options.wasmBasePath);
      try {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: this.options.modelAssetPath,
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch (gpuError) {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: this.options.modelAssetPath,
            delegate: "CPU",
          },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      return true;
    } catch (err) {
      this.landmarker = null;
      this.callbacks?.onStatus("unavailable");
      this.callbacks?.onError?.(err);
      return false;
    }
  }

  /**
   * Starts camera + inference loop. attachVideo gives the service the
   * <video> element used for preview + frame timestamps.
   */
  async start(video: HTMLVideoElement, stream: MediaStream): Promise<boolean> {
    await this.stopLoopOnly();
    if (!this.landmarker) {
      const ok = await this.initialize();
      if (!ok) return false;
    }
    this.video = video;
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    this.callbacks?.onStatus("searching");
    this.startLoop();
    return true;
  }

  private startLoop(): void {
    if (this.loopRunning || !this.video) return;
    this.loopRunning = true;
    this.usingVideoFrameCallback =
      typeof this.video.requestVideoFrameCallback === "function";

    if (this.usingVideoFrameCallback) {
      const tick = (now: number, metadata: { presentTime?: number }) => {
        if (!this.loopRunning) return;
        const frameTs = metadata.presentTime ?? now;
        if (frameTs !== this.lastVideoTimestamp) {
          this.lastVideoTimestamp = frameTs;
          this.infer(now);
        }
        this.video!.requestVideoFrameCallback(tick as VideoFrameRequestCallback);
      };
      this.video.requestVideoFrameCallback(tick as VideoFrameRequestCallback);
    } else {
      const tick = (now: number) => {
        if (!this.loopRunning) return;
        if (now - this.lastInferenceTime >= this.minInferenceIntervalMs) {
          this.infer(now);
        }
        this.rafHandle = requestAnimationFrame(tick);
      };
      this.rafHandle = requestAnimationFrame(tick);
    }
  }

  private infer(now: number): void {
    if (!this.video || !this.landmarker) return;
    if (now - this.lastInferenceTime < this.minInferenceIntervalMs) return;
    this.lastInferenceTime = now;

    let result: HandLandmarkerResult;
    try {
      result = this.landmarker.detectForVideo(this.video, now);
    } catch (err) {
      this.callbacks?.onError?.(err);
      return;
    }

    const confidence = result.handednesses?.[0]?.[0]?.score ?? 0;
    const lm = result.landmarks?.[0] as Landmark[] | undefined;
    const frame = this.recognizer.process(lm ?? null, confidence, now);
    if (frame !== null && lm) this.callbacks?.onStatus("tracking");
    this.callbacks?.onFrame(frame);
  }

  /** Stop inference only; camera keeps running (e.g. during UI-only phases). */
  async stopLoopOnly(): Promise<void> {
    this.loopRunning = false;
    if (this.rafHandle !== null) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = null;
    }
    this.recognizer.reset();
    this.lastVideoTimestamp = -1;
  }

  /** Full stop: inference loop + camera tracks + landmarker release. */
  async stop(): Promise<void> {
    await this.stopLoopOnly();
    await this.camera.stop();
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // already closed
      }
      this.landmarker = null;
    }
    this.video = null;
    this.callbacks?.onStatus("unavailable");
  }

  isRunning(): boolean {
    return this.loopRunning;
  }
}
