import { InteractionFrame } from "../types/interaction";
import {
  Landmark,
  palmQuaternion,
  pinchMetric,
  pinchMidpoint,
  isUsablePointer,
  isValidLandmarkSet,
} from "./HandPostureMath";
import { OneEuroFilter2D } from "./OneEuroFilter";

/**
 * GestureRecognizer — Member 3 owns this module.
 *
 * Converts landmark frames into normalized InteractionFrames with pinch
 * hysteresis, geometry validation, smoothing, and tracking-loss handling,
 * then emits InteractionFrames. Pure TypeScript, no DOM/Three.js/MediaPipe
 * imports — MediaPipe feeding happens in HandTrackerService.
 *
 * Hysteresis: pinch engages below engageThreshold, releases above
 * releaseThreshold (engage < release). Sensitivity presets shift thresholds.
 *
 * Batch 3 (G01–G07) semantics:
 *
 * CONFIDENCE POLICY (G06): MediaPipe's handedness score is a LABEL
 * classification confidence ("this looks like a Left/Right hand"), NOT a
 * calibrated hand-detection or tracking confidence — the pinned tasks-vision
 * API exposes no per-hand tracking confidence. The recognizer therefore
 * applies a LOCAL VALIDITY POLICY: a hand observation is accepted only when
 * (a) the 21-landmark set is finite (isValidLandmarkSet), (b) the palm
 * scale and pinch geometry are non-degenerate, and (c) the resulting
 * pointer is finite and inside the viewport (isUsablePointer). Accepted
 * frames carry the handedness classification score as `confidence`
 * (documented semantics; minConfidence gates observation ACCEPTANCE, not
 * measured tracking probability). Rejected observations produce NO frame
 * and are treated as "no usable hand" — they must not refresh tracking
 * status, the watchdog, or a drag.
 *
 * LOSS IS NOT RELEASE (G04): a held pinch whose hand disappears freezes
 * for the documented grace window (lossGraceFrames AND a new elapsed-ms
 * bound lossGraceMs — default 350 ms, deliberately shorter than Member 2's
 * 1200 ms SceneController grace so the recognizer cancels FIRST with a
 * proper zero-confidence frame). Beyond the grace the gesture ends with a
 * CANCELLATION frame: grabActive false, confidence 0, and the pointer
 * frozen at the LAST VALID position — never a fabricated screen-center
 * release. Member 2's PR #14 SceneController treats exactly this shape
 * (source "hand", confidence 0, grabActive false) as cancellation.
 *
 * RE-ARMING (G04): after a cancellation, the recognizer requires deliberate
 * re-arming: one observed OPEN hand (pinch metric above the release
 * threshold) before any new pinch can engage. A returning already-pinched
 * hand must not immediately grab again.
 *
 * SILENCE (G05): expire(nowMs) lets the tracker's existing watchdog (or any
 * owner) cancel a stale held gesture on total frame silence using the same
 * safe zero-confidence semantics. No new timer architecture.
 *
 * SMOOTHING (G01): timestamps arrive in MILLISECONDS (InteractionFrame
 * contract; the scene-controller clock domain stays in ms). OneEuroFilter2D
 * expects SECONDS — the conversion happens exactly here, at this boundary.
 */

export interface GestureConfig {
  engageThreshold: number;
  releaseThreshold: number;
  minConfidence: number;
  /** Consecutive pinched frames required before engagement is confirmed. */
  confirmationFrames: number;
  /** Frames of missing hand tolerated before reporting tracking loss. */
  lossGraceFrames: number;
  /**
   * G04: milliseconds without a usable observation before a held gesture is
   * cancelled — a MAXIMUM bound in addition to the frame-count logic.
   * Deliberately shorter than SceneController's 1200 ms grace so the
   * recognizer's zero-confidence cancellation frame arrives first.
   */
  lossGraceMs: number;
  smoothing: { minCutoff: number; beta: number };
}

export const SENSITIVITY_PRESETS: Record<"low" | "medium" | "high", GestureConfig> = {
  low: {
    engageThreshold: 0.24,
    releaseThreshold: 0.34,
    minConfidence: 0.6,
    confirmationFrames: 4,
    lossGraceFrames: 6,
    lossGraceMs: 350,
    smoothing: { minCutoff: 0.9, beta: 0.04 },
  },
  medium: {
    engageThreshold: 0.28,
    releaseThreshold: 0.38,
    minConfidence: 0.5,
    confirmationFrames: 3,
    lossGraceFrames: 5,
    lossGraceMs: 350,
    smoothing: { minCutoff: 1.2, beta: 0.08 },
  },
  high: {
    engageThreshold: 0.32,
    releaseThreshold: 0.42,
    minConfidence: 0.4,
    confirmationFrames: 2,
    lossGraceFrames: 4,
    lossGraceMs: 350,
    smoothing: { minCutoff: 1.6, beta: 0.12 },
  },
};

export const DEFAULT_GESTURE_CONFIG: GestureConfig = { ...SENSITIVITY_PRESETS.medium };

export type GesturePhase = "idle" | "engaging" | "held" | "lost" | "cancelled";

export interface RecognizerStateSnapshot {
  phase: GesturePhase;
  grabActive: boolean;
  handPresent: boolean;
  framesSinceHand: number;
  confirmationCount: number;
}

/** Internal observation after geometry validation (G02). */
interface UsableObservation {
  /** Pinch metric (normalized thumb/index distance), finite. */
  metric: number;
  /** Raw (unfiltered) pointer candidate, inside viewport bounds. */
  pointer: { x: number; y: number };
  landmarks: Landmark[];
}

export class GestureRecognizer {
  private config: GestureConfig;
  private phase: GesturePhase = "idle";
  private confirmationCount = 0;
  private framesSinceHand = 0;
  private pointerFilter: OneEuroFilter2D;
  private lastFrame: InteractionFrame | null = null;
  /**
   * G03: only FRESH usable observations (strictly advancing timestamp)
   * accumulate engagement confirmation. Duplicate/invalid observations
   * must not count.
   */
  private lastObservationTs = -Infinity;
  /**
   * G04: timestamp (ms) of the last USABLE observation — drives the
   * elapsed-ms maximum grace bound.
   */
  private lastUsableAt: number | null = null;
  /** G04: deliberate re-arming required after a cancellation. */
  private rearmRequired = false;

  constructor(config: GestureConfig = DEFAULT_GESTURE_CONFIG) {
    this.config = config;
    this.pointerFilter = new OneEuroFilter2D(config.smoothing);
  }

  setConfig(config: GestureConfig): void {
    this.config = config;
    this.pointerFilter = new OneEuroFilter2D(config.smoothing);
    // G07: a configuration update must not silently convert an existing
    // held gesture into anything else — thresholds apply to NEW
    // observations; the held state itself is untouched.
  }

  reset(): void {
    this.phase = "idle";
    this.confirmationCount = 0;
    this.framesSinceHand = 0;
    this.pointerFilter.reset();
    this.lastFrame = null;
    this.lastObservationTs = -Infinity;
    this.lastUsableAt = null;
    this.rearmRequired = false;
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
   * Returns the normalized frame, or null when there is nothing usable to
   * report (no hand, rejected observation, or idle state with no emission).
   *
   * Rejected observations (invalid landmarks, degenerate geometry,
   * off-screen pointer, sub-minConfidence) are treated EXACTLY like a
   * missing hand (G02/G06): they never produce a frame, never refresh a
   * drag, and count toward loss.
   */
  process(landmarks: Landmark[] | null, confidence: number, timestamp: number): InteractionFrame | null {
    const usable = landmarks !== null ? this.validate(landmarks, confidence) : null;
    if (usable === null) {
      return this.processObservationLost(timestamp);
    }

    // G03: duplicate (non-advancing) timestamps do not accumulate
    // confirmation or count as fresh loss recovery.
    const fresh = timestamp > this.lastObservationTs;
    if (fresh) {
      this.lastObservationTs = timestamp;
      this.lastUsableAt = timestamp;
    }
    return this.processUsable(usable, confidence, timestamp, fresh);
  }

  /**
   * G05: expire a stale held gesture on total frame silence. Called by the
   * tracker's existing watchdog (or any session owner) when no usable
   * observation has arrived for longer than the loss grace. Emits the same
   * safe zero-confidence cancellation frame as bounded loss; never a
   * confident release.
   */
  expire(nowMs: number): InteractionFrame | null {
    if (this.phase !== "held" && this.phase !== "lost") return null;
    const heldSince = this.lastUsableAt;
    if (heldSince !== null && nowMs - heldSince < this.config.lossGraceMs) {
      // Still inside the grace window: silence expiry must not preempt the
      // bounded grace behavior.
      return this.freezeIfHeld(nowMs);
    }
    return this.cancelHeldGesture(nowMs);
  }

  /** G02/G06: validate an observation against the local policy. */
  private validate(landmarks: Landmark[], confidence: number): UsableObservation | null {
    if (!isValidLandmarkSet(landmarks)) return null;
    if (confidence < this.config.minConfidence) return null;

    const metric = pinchMetric(landmarks);
    if (metric === null || !Number.isFinite(metric)) return null;

    const pointer = pinchMidpoint(landmarks);
    if (!isUsablePointer(pointer)) return null;

    return { metric, pointer, landmarks };
  }

  /** Process a usable, validated observation. */
  private processUsable(
    obs: UsableObservation,
    confidence: number,
    timestamp: number,
    fresh: boolean,
  ): InteractionFrame | null {
    const wasActive = this.lastFrame?.grabActive ?? false;

    // G04 re-arming: after a cancellation, require one observed OPEN hand
    // before engagement can begin again. A returning already-pinched hand
    // does NOT immediately grab.
    if (this.rearmRequired) {
      if (obs.metric > this.config.releaseThreshold) {
        // Observed open hand: re-armed. This observation itself cannot
        // engage (it is open); engagement starts from the next pinch.
        this.rearmRequired = false;
        this.phase = "idle";
        this.confirmationCount = 0;
        this.framesSinceHand = 0;
        // No frame: an open hand after cancellation carries no gesture.
        this.lastFrame = null;
        return null;
      }
      // Still pinched after cancellation: NOT re-armed — no engagement,
      // no confirmation accumulation, no frame. (The hand must first open.)
      this.framesSinceHand = 0; // the hand is present, just not usable for a gesture
      return null;
    }

    // Loss recovery: a usable observation while in the lost grace window
    // resumes the held gesture (short-gap recovery stays safe). Only a
    // FRESH observation refreshes the drag. G04 (final check 1): a hand
    // returning OPEN after a tracking gap must NOT be interpreted as a
    // deliberate release of the previously held object — the gap ends the
    // gesture by cancellation instead, and deliberate re-arming (open
    // observed, then a NEW confirmed pinch) is required.
    if (this.phase === "lost") {
      if (!fresh) return this.freezeIfHeld(timestamp);
      if (wasActive && obs.metric > this.config.releaseThreshold) {
        // Returning open during the loss window: cancel the held gesture
        // (zero-confidence, last valid pointer) rather than release it.
        // The open hand IS the G04 re-arm observation: after this
        // cancellation, a NEWLY confirmed pinch may engage again (the
        // returning-open itself cannot place).
        const cancelFrame = this.cancelHeldGesture(timestamp);
        this.rearmRequired = false; // the open hand was observed
        this.phase = "idle";
        return cancelFrame;
      }
      this.phase = wasActive ? "held" : "idle";
    }

    this.framesSinceHand = 0;

    let grabActive = wasActive;
    if (wasActive) {
      if (obs.metric > this.config.releaseThreshold) {
        // G04: genuine deliberate opening — release exactly once.
        grabActive = false;
        this.confirmationCount = 0;
        this.phase = "idle";
      } else {
        this.phase = "held"; // inside hysteresis band
      }
    } else if (obs.metric < this.config.engageThreshold) {
      // G03: engagement requires GENUINE FRESH usable observations —
      // duplicates and invalid frames must not accumulate confirmation.
      if (fresh) this.confirmationCount += 1;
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

    // G01: milliseconds → seconds exactly at the smoothing boundary.
    const filtered = this.pointerFilter.filter(
      obs.pointer.x,
      obs.pointer.y,
      timestamp / 1000,
    );
    if (!Number.isFinite(filtered.x) || !Number.isFinite(filtered.y)) {
      // Filter produced non-finite output (pathological timestamps):
      // reject rather than emit a broken pointer (G02).
      return null;
    }

    // G02: palm rotation is suppressed when the geometry is degenerate —
    // palmQuaternion already returns null; no NaN/non-unit quaternion is
    // ever attached.
    const quat = palmQuaternion(obs.landmarks);

    const frame: InteractionFrame = {
      source: "hand",
      normalizedPointer: filtered,
      grabActive,
      palmQuaternion: quat ? [quat.x, quat.y, quat.z, quat.w] : undefined,
      // G06: accepted observation — the documented handedness-classification
      // score, gated by the local validity policy (validated usable
      // geometry). The score is passed through unchanged: it is a
      // classification confidence under a validity gate, not a fabricated
      // tracking probability.
      confidence,
      timestamp,
    };
    this.lastFrame = frame;
    return frame;
  }

  /** Process a missing/rejected observation. */
  private processObservationLost(timestamp: number): InteractionFrame | null {
    this.framesSinceHand += 1;
    if (this.lastFrame === null) return null;

    // G04: elapsed-ms maximum bound in addition to the frame count.
    const withinTimeGrace =
      this.lastUsableAt === null ||
      timestamp - this.lastUsableAt <= this.config.lossGraceMs;
    const withinFrameGrace = this.framesSinceHand <= this.config.lossGraceFrames;

    if (withinTimeGrace && withinFrameGrace) {
      return this.freezeIfHeld(timestamp);
    }
    // Grace exceeded: end the gesture with safe cancellation semantics
    // (last valid pointer, confidence 0 — never a fabricated position).
    return this.cancelHeldGesture(timestamp);
  }

  /**
   * Bounded documented grace behavior: freeze the pointer, keep pinch
   * held so the scene can pause safely (SDD 7.4).
   */
  private freezeIfHeld(timestamp: number): InteractionFrame | null {
    if (this.phase === "cancelled") return null;
    const wasActive = this.lastFrame?.grabActive ?? false;
    if (!wasActive) {
      // Nothing held: loss of a non-held hand emits nothing.
      this.phase = "idle";
      return null;
    }
    this.phase = "lost";
    const frozen: InteractionFrame = {
      ...this.lastFrame!,
      confidence: 0,
      timestamp,
    };
    this.lastFrame = frozen;
    return frozen;
  }

  /**
   * G04/G05: end a held gesture by cancellation. The cancellation frame
   * uses the LAST VALID pointer and confidence 0 — Member 2's PR #14
   * SceneController treats hand + confidence 0 + grabActive false as
   * tracking-lost cancellation, never placement. Re-arming is required
   * before a new grab (open hand observed first).
   */
  private cancelHeldGesture(timestamp: number): InteractionFrame | null {
    const wasActive = this.lastFrame?.grabActive ?? false;
    this.phase = "cancelled";
    this.confirmationCount = 0;
    this.pointerFilter.reset();
    this.rearmRequired = true;
    if (!wasActive) {
      // Nothing was held: transition to cancelled quietly.
      this.lastFrame = null;
      return null;
    }
    const cancelFrame: InteractionFrame = {
      source: "hand",
      // Last VALID pointer (frozen) — not a fabricated screen-center.
      normalizedPointer: this.lastFrame!.normalizedPointer,
      grabActive: false,
      confidence: 0,
      timestamp,
    };
    this.lastFrame = null;
    return cancelFrame;
  }
}
