/**
 * Batch D03 regression tests — TutorialPracticeController.
 *
 * The practice state machine must accept ONLY genuine gesture sequences:
 * hover → grab → drag → deliberate release-on-target. No timer can advance
 * it; tracking loss can never complete a practice action; retries are
 * always available; and the whole thing is isolated from lesson state (the
 * controller touches no store — enforced structurally: it has no imports
 * beyond the frozen InteractionFrame type).
 */

import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRACTICE_CONFIG,
  TutorialPracticeController,
} from "./tutorialPractice";
import type { InteractionFrame } from "../../types/interaction";

let ts = 0;
function frame(opts: {
  x: number;
  y: number;
  grab?: boolean;
  confidence?: number;
  source?: "hand" | "pointer";
}): InteractionFrame {
  ts += 16;
  return {
    source: opts.source ?? "hand",
    normalizedPointer: { x: opts.x, y: opts.y },
    grabActive: opts.grab ?? false,
    confidence: opts.confidence ?? 0.9,
    timestamp: ts,
  };
}

/** Full valid gesture: hover spawn → pinch → drag to target → release. */
function performValidRelease(c: TutorialPracticeController) {
  const { spawn, target } = DEFAULT_PRACTICE_CONFIG;
  c.update(frame({ x: spawn.x, y: spawn.y })); // hover
  c.update(frame({ x: spawn.x, y: spawn.y, grab: true })); // grab
  // drag in a few steps toward the target
  for (let i = 1; i <= 5; i++) {
    c.update(
      frame({
        x: spawn.x + ((target.x - spawn.x) * i) / 5,
        y: spawn.y + ((target.y - spawn.y) * i) / 5,
        grab: true,
      })
    );
  }
  c.update(frame({ x: target.x, y: target.y, grab: false })); // release on target
}

describe("TutorialPracticeController — genuine progression (D03)", () => {
  it("completes only after hover → grab → drag → valid release on target", () => {
    const c = new TutorialPracticeController();
    expect(c.isCompleted()).toBe(false);
    performValidRelease(c);
    expect(c.isCompleted()).toBe(true);
    expect(c.state().phase).toBe("success");
    const stats = c.actionStats();
    expect(stats).toMatchObject({ grabs: 1, releases: 1, successes: 1 });
  });

  it("does not complete without a grab (hover alone is not progress)", () => {
    const c = new TutorialPracticeController();
    const { spawn, target } = DEFAULT_PRACTICE_CONFIG;
    // hover the object, then jump to the target and "release" without grabbing
    c.update(frame({ x: spawn.x, y: spawn.y }));
    expect(c.state().phase).toBe("hover");
    c.update(frame({ x: target.x, y: target.y, grab: false }));
    expect(c.isCompleted()).toBe(false);
    expect(c.actionStats().releases).toBe(0);
  });

  it("does not complete from a release that never happened (idle frames)", () => {
    const c = new TutorialPracticeController();
    for (let i = 0; i < 50; i++) {
      c.update(frame({ x: 0.5, y: 0.5 })); // idle hand, no pinch, over nothing
    }
    expect(c.isCompleted()).toBe(false);
    expect(c.actionStats().successes).toBe(0);
  });

  it("release OUTSIDE the target is a retry, not success (invalid release)", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ x: spawn.x, y: spawn.y }));
    c.update(frame({ x: spawn.x, y: spawn.y, grab: true }));
    c.update(frame({ x: 0.5, y: 0.5, grab: true })); // dragged to neutral spot
    const after = c.update(frame({ x: 0.5, y: 0.5, grab: false })); // released off-target
    expect(after.phase).toBe("retry");
    expect(c.isCompleted()).toBe(false);
    expect(c.actionStats().retries).toBe(1);
    // object returned to spawn for retry
    expect(after.position).toEqual(DEFAULT_PRACTICE_CONFIG.spawn);
  });

  it("retry path can still complete afterwards (learners can retry)", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    // one failed attempt
    c.update(frame({ x: spawn.x, y: spawn.y }));
    c.update(frame({ x: spawn.x, y: spawn.y, grab: true }));
    c.update(frame({ x: 0.5, y: 0.5, grab: true }));
    c.update(frame({ x: 0.5, y: 0.5, grab: false }));
    expect(c.state().phase).toBe("retry");
    // second attempt succeeds
    performValidRelease(c);
    expect(c.isCompleted()).toBe(true);
    expect(c.actionStats()).toMatchObject({ retries: 1, successes: 1 });
  });
});

describe("TutorialPracticeController — tracking loss (D03/D04)", () => {
  it("tracking loss mid-drag NEVER completes the practice (hard rule)", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ x: spawn.x, y: spawn.y }));
    c.update(frame({ x: spawn.x, y: spawn.y, grab: true }));
    // hand disappears mid-drag: null frame (lost), beyond the grace window
    for (let i = 0; i < DEFAULT_PRACTICE_CONFIG.lossGraceFrames + 2; i++) {
      c.update(null);
    }
    expect(c.isCompleted()).toBe(false);
    expect(c.state().phase).toBe("lost");
    expect(c.actionStats().cancels).toBe(1);
    // object returned to spawn
    expect(c.state().position).toEqual(DEFAULT_PRACTICE_CONFIG.spawn);
  });

  it("zero-confidence frames count as hand-lost", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ x: spawn.x, y: spawn.y }));
    c.update(frame({ x: spawn.x, y: spawn.y, grab: true }));
    for (let i = 0; i < DEFAULT_PRACTICE_CONFIG.lossGraceFrames + 1; i++) {
      c.update(frame({ x: 0.5, y: 0.5, grab: true, confidence: 0 }));
    }
    expect(c.isCompleted()).toBe(false);
    expect(c.state().phase).toBe("lost");
  });

  it("a loss WITHIN the grace window freezes (does not cancel early)", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ x: spawn.x, y: spawn.y }));
    c.update(frame({ x: spawn.x, y: spawn.y, grab: true }));
    for (let i = 0; i < DEFAULT_PRACTICE_CONFIG.lossGraceFrames - 1; i++) {
      c.update(null);
    }
    expect(c.state().phase).toBe("dragging"); // still holding, frozen
    expect(c.actionStats().cancels).toBe(0);
  });

  it("pointer-source frames do not drive practice (hand-only contract)", () => {
    const c = new TutorialPracticeController();
    const { spawn, target } = DEFAULT_PRACTICE_CONFIG;
    // A pointer frame moving spawn→target with grab should do nothing:
    // practice is gesture practice, not a mouse-driven shortcut.
    c.update(frame({ x: spawn.x, y: spawn.y, source: "pointer" }));
    c.update(frame({ x: spawn.x, y: spawn.y, grab: true, source: "pointer" }));
    c.update(frame({ x: target.x, y: target.y, grab: true, source: "pointer" }));
    c.update(frame({ x: target.x, y: target.y, grab: false, source: "pointer" }));
    expect(c.isCompleted()).toBe(false);
    expect(c.actionStats().grabs).toBe(0);
  });
});

describe("TutorialPracticeController — isolation and reset", () => {
  it("reset clears completion and stats (Retry produces a fresh attempt)", () => {
    const c = new TutorialPracticeController();
    performValidRelease(c);
    expect(c.isCompleted()).toBe(true);
    c.reset();
    expect(c.isCompleted()).toBe(false);
    expect(c.state().phase).toBe("idle");
    expect(c.state().position).toEqual(DEFAULT_PRACTICE_CONFIG.spawn);
    expect(c.actionStats()).toMatchObject({
      grabs: 0,
      releases: 0,
      successes: 0,
    });
  });

  it("cancel() returns a held object to spawn (navigation-away safety)", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ x: spawn.x, y: spawn.y }));
    c.update(frame({ x: spawn.x, y: spawn.y, grab: true }));
    expect(c.state().phase).toBe("dragging");
    c.cancel();
    expect(c.state().phase).toBe("idle");
    expect(c.state().position).toEqual(spawn);
    expect(c.actionStats().cancels).toBe(1);
  });

  it("controller never imports or mutates the app store (structural isolation)", async () => {
    // The module's source must not reference the store, LessonEngine or
    // SceneController — the strongest guarantee that practice cannot
    // affect lesson state, metrics or history.
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./tutorialPractice.ts", import.meta.url), "utf8");
    // Import statements only — comments mentioning the rule are fine; a
    // real dependency would require the identifier in code.
    const importLines = src
      .split("\n")
      .filter((l) => /^\s*import\b/.test(l))
      .join("\n");
    expect(importLines).not.toMatch(/useAppStore|LessonEngine|SceneController|localPersistence/);
  });
});


describe("Batch F — fresh engagement and loss recovery", () => {
  it("rejects a pinch already held on first observation", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ ...spawn, grab: true }));
    expect(c.actionStats().grabs).toBe(0);
    c.update(frame({ ...spawn }));
    c.update(frame({ ...spawn, grab: true }));
    expect(c.actionStats().grabs).toBe(1);
  });
  it("does not acquire when an empty pinch moves onto the object", () => {
    const c = new TutorialPracticeController();
    const { spawn, target } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ ...target }));
    c.update(frame({ ...target, grab: true }));
    c.update(frame({ ...spawn, grab: true }));
    expect(c.actionStats().grabs).toBe(0);
  });
  it("does not interpret an open hand after a lost frame as release", () => {
    const c = new TutorialPracticeController();
    const { spawn, target } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ ...spawn }));
    c.update(frame({ ...spawn, grab: true }));
    c.update(frame({ ...target, grab: true }));
    c.update(null);
    c.update(frame({ ...target }));
    expect(c.isCompleted()).toBe(false);
    expect(c.actionStats()).toMatchObject({ successes: 0, cancels: 1 });
  });
  it("requires a new open hand after explicit cancellation", () => {
    const c = new TutorialPracticeController();
    const { spawn } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ ...spawn }));
    c.update(frame({ ...spawn, grab: true }));
    c.cancel();
    c.update(frame({ ...spawn, grab: true }));
    expect(c.actionStats().grabs).toBe(1);
  });
  it("keeps one successful result until reset", () => {
    const c = new TutorialPracticeController();
    performValidRelease(c);
    const { target } = DEFAULT_PRACTICE_CONFIG;
    c.update(frame({ ...target }));
    c.update(frame({ ...target, grab: true }));
    c.update(frame({ ...target }));
    expect(c.state().phase).toBe("success");
    expect(c.actionStats().successes).toBe(1);
  });
});
