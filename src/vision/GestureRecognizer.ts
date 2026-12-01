import { InteractionFrame } from "../types/interaction";
import { Landmark, palmQuaternion, pinchMetric, pinchMidpoint } from "./HandPostureMath";
import { OneEuroFilter2D } from "./OneEuroFilter";

/**
 * GestureRecognizer — Member 3 owns this module.
 *
 * Converts landmark frames into normalized InteractionFrames with pinch
 * hysteresis, confidence gating, smoothing, and tracking-loss handling, then
 * emits InteractionFrames. Pure TypeScript, no DOM/Three.js/MediaPipe
 * imports — MediaPipe feeding happens in HandTrackerService.
 *
 * Hysteresis: pinch engages below engageThreshold, releases above
 * releaseThreshold (engage < release). Sensitivity presets shift thresholds.
 */

export interface GestureConfig {
  engageThreshold: number;
  releaseThreshold: number;
  minConfidence: number;
  /** Consecutive pinched frames required before engagement is confirmed. */
  confirmationFrames: number;
  /** Frames of missing hand tolerated before reporting tracking loss. */
  lossGraceFrames: number;
  smoothing: { minCutoff: number; beta: number };
}

export const SENSITIVITY_PRESETS: Record<"low" | "medium" | "high", GestureConfig> = {
  low: {
    engageThreshold: 0.24,
    releaseThreshold: 0.34,
    minConfidence: 0.6,
    confirmationFrames: 4,
    lossGraceFrames: 6,
    smoothing: { minCutoff: 0.9, beta: 0.04 },
  },
  medium: {
    engageThreshold: 0.28,
    releaseThreshold: 0.38,
    minConfidence: 0.5,
    confirmationFrames: 3,
    lossGraceFrames: 5,
    smoothing: { minCutoff: 1.2, beta: 0.08 },
  },
  high: {
    engageThreshold: 0.32,
    releaseThreshold: 0.42,
    minConfidence: 0.4,
    confirmationFrames: 2,
    lossGraceFrames: 4,
    smoothing: { minCutoff: 1.6, beta: 0.12 },
  },
};

export const DEFAULT_GESTURE_CONFIG: GestureConfig = { ...SENSITIVITY_PRESETS.medium };

export type GesturePhase = "idle" | "engaging" | "held" | "lost";

export interface RecognizerStateSnapshot {
  phase: GesturePhase;
  grabActive: boolean;
  handPresent: boolean;
  framesSinceHand: number;
  confirmationCount: number;
}

export class GestureRecognizer {
  private config: GestureConfig;
  private phase: GesturePhase = "idle";
  private confirmationCount = 0;
  private framesSinceHand = 0;
  private pointerFilter: OneEuroFilter2D;
  private lastFrame: InteractionFrame | null = null;

  constructor(config: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.config = config;
    this.pointerFilter = new OneEuroFilter2D(config.smoothing);
  }

  setConfig(config: GestureConfig): void {
    this.config = config;
    this.pointerFilter = new OneEuroFilter2D(config.smoothing);
  }

  reset(): void {
    this.phase = "idle";
    this.confirmationCount = 0;
    this.framesSinceHand = 0;
    this.pointerFilter.reset();
    this.lastFrame = null;
  }

  snapshot(): RecognizerStateSnapshot {
    return {
      phase: this.phase,
      grabActive: this.lastFrame?.grabActive ?? false,
      handPresent: this.framesSinceHand === 0 && this.lastFrame !== null,
      framesSinceHand: this.framesSinceHand,
      confirmationCount: this.confirmationCount,
    };
  }

  /**
   * Feed one raw MediaPipe result. Pass landmarks = null for "no hand found".
   * Returns the normalized frame (or null while lost).
   */
  process(landmarks: Landmark[] | null, confidence: number, timestamp: number): InteractionFrame | null {
    if (!landmarks || landmarks.length === 0 || confidence < this.config.minConfidence) {
      return this.processHandLost(timestamp);
    }

    this.framesSinceHand = 0;
    const metric = pinchMetric(landmarks);
    const raw = pinchMidpoint(landmarks);
    const filtered = this.pointerFilter.filter(raw.x, raw.y, timestamp);
    const wasActive = this.lastFrame?.grabActive ?? false;

    let grabActive = wasActive;
    if (wasActive) {
      if (metric > this.config.releaseThreshold) {
        grabActive = false;
        this.confirmationCount = 0;
        this.phase = "idle";
      }
    } else if (metric < this.config.engageThreshold) {
      this.confirmationCount += 1;
      if (this.confirmationCount >= this.config.confirmationFrames) {
        grabActive = true;
        this.phase = "held";
      } else {
        this.phase = "engaging";
      }
    } else {
      this.confirmationCount = 0;
      if (this.phase !== "held") this.phase = "idle";
    }

    const quat = palmQuaternion(landmarks);
    const frame: InteractionFrame = {
      source: "hand",
      normalizedPointer: filtered,
      grabActive,
      palmQuaternion: quat ? [quat.x, quat.y, quat.z, quat.w] : undefined,
      confidence,
      timestamp,
    };
    this.lastFrame = frame;
    return frame;
  }

  private processHandLost(timestamp: number): InteractionFrame | null {
    this.framesSinceHand += 1;
    if (this.lastFrame === null) return null;

    if (this.framesSinceHand <= this.config.lossGraceFrames && this.lastFrame.grabActive) {
      // Grace window: freeze pointer, keep pinch held so scene can pause safely.
      const frozen: InteractionFrame = {
        ...this.lastFrame,
        confidence: 0,
        timestamp,
      };
      this.phase = "lost";
      return frozen;
    }

    // Beyond grace: tracking lost, release anything held.
    this.phase = "lost";
    const wasActive = this.lastFrame.grabActive;
    this.lastFrame = null;
    this.confirmationCount = 0;
    this.pointerFilter.reset();
    if (wasActive) {
      return {
        source: "hand",
        normalizedPointer: { x: 0.5, y: 0.5 },
        grabActive: false,
        confidence: 0,
        timestamp,
      };
    }
    return null;
  }

  /**
  /**
   * Scene-controller helper: returns the frame to feed into
   * SceneController.handleFrame(), or null when the gesture is idle (no
   * hand / no active pinch). The scene controller owns hit testing and
   * transform phases; this class only normalizes hand observations.
   */
  toFrame(frame: InteractionFrame | null): InteractionFrame | null {
    if (frame === null) return null;
    if (frame.grabActive) return frame;
    // Released or lost: surface one final release frame when a grab just ended.
    const previous = this.lastFrame;
    if (previous?.grabActive && !frame.grabActive) return frame;
    return null;
  }

}
