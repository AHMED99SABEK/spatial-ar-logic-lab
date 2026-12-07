/**
 * Tutorial practice logic — Batch D03. Pure state machine driving the
 * GENUINE interactive gesture tutorial: a practice object must be hovered,
 * grabbed (pinch), dragged near the target and deliberately released ON the
 * target to complete a practice action. No timers advance it, tracking loss
 * never completes it, and it is fully isolated from the real lesson (no
 * store writes, no LessonEngine, no SceneController — hosts render from the
 * returned state and forward NOTHING into the lab).
 *
 * Input: the SAME frozen InteractionFrame contract the lab consumes. The
 * practice controller is the ONLY consumer of hand frames inside the
 * tutorial; practice interactions never emit SceneCommands.
 *
 * Semantics (mirrors the lab's placement rules, SDD §6.5):
 *  - release with the pointer inside the target ring = SUCCESS (one per
 *    completed action; the object re-arms at its spawn point for retry);
 *  - release outside the target = RETRY (object returns to spawn, no
 *    penalty — a deliberate release was still performed);
 *  - release while the pointer was never near the object (grab missed) =
 *    idle, nothing happened;
 *  - tracking loss mid-drag = CANCEL (object returns to spawn; practice
 *    step not completed — hard rule: loss cannot complete practice).
 */

import type { InteractionFrame } from "../../types/interaction";

export type PracticePhase =
  | "idle" // object resting at spawn, waiting for the hand
  | "hover" // reticle over the object, pinch to grab
  | "dragging" // grabbed; moving toward the target
  | "success" // released inside the target
  | "retry" // released outside the target (returns to spawn)
  | "lost"; // tracking lost mid-drag (canceled)

export interface PracticeObject {
  /** Spawn point in normalized [0,1] tutorial-stage coordinates. */
  spawn: { x: number; y: number };
  /** Practice target center in normalized [0,1] tutorial-stage coords. */
  target: { x: number; y: number };
  /** Normalized radii (of the 1x1 stage) for hover/grab and success. */
  grabRadius: number;
  targetRadius: number;
  /** Current object position (normalized stage coords). */
  position: { x: number; y: number };
  phase: PracticePhase;
}

export interface TutorialPracticeConfig {
  grabRadius?: number;
  targetRadius?: number;
  spawn?: { x: number; y: number };
  target?: { x: number; y: number };
  /** Consecutive lost frames that cancel an active drag (grace window). */
  lossGraceFrames?: number;
}

export const DEFAULT_PRACTICE_CONFIG: Required<TutorialPracticeConfig> = {
  grabRadius: 0.08,
  targetRadius: 0.09,
  spawn: { x: 0.22, y: 0.62 },
  target: { x: 0.78, y: 0.38 },
  lossGraceFrames: 8,
};

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class TutorialPracticeController {
  private obj: PracticeObject;
  private readonly cfg: Required<TutorialPracticeConfig>;
  private lostFrames = 0;
  /** True while the pinch is holding the object (grab engagement). */
  private holding = false;
  // A pinch must begin after an observed open hand; never acquire mid-pinch.
  private pinchArmed = false;
  private completed = false;
  /** Counts of genuine learner actions (for honest feedback). */
  private stats = { grabs: 0, releases: 0, successes: 0, cancels: 0, retries: 0 };

  constructor(cfg: TutorialPracticeConfig = {}) {
    this.cfg = { ...DEFAULT_PRACTICE_CONFIG, ...cfg };
    this.obj = TutorialPracticeController.initialObject(this.cfg);
  }

  private static initialObject(
    cfg: Required<TutorialPracticeConfig>
  ): PracticeObject {
    return {
      spawn: cfg.spawn,
      target: cfg.target,
      grabRadius: cfg.grabRadius,
      targetRadius: cfg.targetRadius,
      position: { ...cfg.spawn },
      phase: "idle",
    };
  }

  /** Immutable view for rendering. */
  state(): PracticeObject {
    return { ...this.obj, position: { ...this.obj.position } };
  }

  isCompleted(): boolean {
    return this.completed;
  }

  actionStats(): Readonly<{
    grabs: number;
    releases: number;
    successes: number;
    cancels: number;
    retries: number;
  }> {
    return { ...this.stats };
  }

  /** Reset the whole practice (Retry button / new attempt). */
  reset(): void {
    this.obj = TutorialPracticeController.initialObject(this.cfg);
    this.lostFrames = 0;
    this.holding = false;
    this.pinchArmed = false;
    this.completed = false;
    this.stats = { grabs: 0, releases: 0, successes: 0, cancels: 0, retries: 0 };
  }

  /** Reset only the current attempt (invalid release / loss cancel). */
  private backToSpawn(phase: PracticePhase): void {
    this.obj = {
      ...this.obj,
      position: { ...this.obj.spawn },
      phase,
    };
    this.holding = false;
  }

  /**
   * Feed ONE frame. `handPresent=false` models tracking loss (the bridge
   * reports lost via zero-confidence frames OR a null frame from the
   * recognizer — hosts normalize both into handPresent=false).
   */
  update(frame: InteractionFrame | null): PracticeObject {
    // Hand-source frames only: pointer/touch input must never drive the
    // gesture tutorial (it is gesture practice, not a mouse shortcut).
    const handPresent = frame !== null && frame.source === "hand" && frame.confidence > 0;

    // Once successful, keep the result stable until explicit reset.
    if (this.completed) return this.state();
    if (!handPresent) {
      this.pinchArmed = false;
      return this.handleHandLost();
    }
    const recovering = this.lostFrames > 0;
    this.lostFrames = 0;
    // An open hand returning after a gap is NOT an observed release.
    if (recovering && this.holding && !frame.grabActive) {
      this.stats.cancels++;
      this.backToSpawn("lost");
      return this.state();
    }
    const freshPinch = frame.grabActive && this.pinchArmed;
    this.pinchArmed = !frame.grabActive;
    const p = frame.normalizedPointer;

    if (this.holding) {
      // Dragging: the object follows the pointer (grab owns the gesture
      // until release — same rule as the lab controller, SDD §7.2).
      this.obj.position = { x: p.x, y: p.y };
      this.obj.phase = "dragging";
      if (!frame.grabActive) {
        // DELIBERATE RELEASE — the only completion path.
        this.stats.releases++;
        this.holding = false;
        const inside = dist(p, this.obj.target) <= this.obj.targetRadius;
        if (inside) {
          this.stats.successes++;
          this.completed = true;
          this.obj.phase = "success";
        } else {
          this.stats.retries++;
          this.backToSpawn("retry");
        }
      }
      return this.state();
    }

    // Not holding: hover detection over the object at spawn.
    if (dist(p, this.obj.position) <= this.obj.grabRadius) {
      this.obj.phase = "hover";
      if (freshPinch) {
        // Genuine fresh pinch ACQUIRED the object.
        this.holding = true;
        this.stats.grabs++;
        this.obj.phase = "dragging";
      }
    } else {
      this.obj.phase = "idle";
    }
    return this.state();
  }

  private handleHandLost(): PracticeObject {
    if (!this.holding) {
      if (this.lostFrames === 0 && this.obj.phase === "hover") {
        this.obj.phase = "idle";
      }
      // Lost while idle: statuses unchanged (the host shows "tracking
      // lost" from its own tracking status; practice stays idle).
      return this.state();
    }
    this.lostFrames++;
    if (this.lostFrames >= this.cfg.lossGraceFrames) {
      // Beyond the grace window: cancel the drag, return the object.
      // HARD RULE: tracking loss NEVER completes the practice.
      this.stats.cancels++;
      this.backToSpawn("lost");
    }
    return this.state();
  }

  /** Explicit cancel (user pressed Retry / Skip / navigation) — always safe. */
  cancel(): void {
    this.pinchArmed = false;
    if (this.holding) {
      this.stats.cancels++;
      this.backToSpawn("idle");
    } else if (this.obj.phase !== "success") {
      this.obj.phase = "idle";
    }
    this.lostFrames = 0;
  }
}
