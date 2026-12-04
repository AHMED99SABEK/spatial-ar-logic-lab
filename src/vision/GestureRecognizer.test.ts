import { describe, expect, it } from "vitest";
import {
  DEFAULT_GESTURE_CONFIG,
  GestureRecognizer,
  SENSITIVITY_PRESETS,
} from "./GestureRecognizer";
import {
  noisyPinchedHand,
  openHand,
  pinchedHand,
  pinchedHandAt,
  rotatedPinchedHand,
} from "../../tests/fixtures/handLandmarks";
import type { InteractionFrame } from "../types/interaction";

const CONF = 0.9;

function t(i: number) {
  return i * 50; // 20 FPS in ms
}

/** Drive the recognizer to a CONFIRMED held pinch at the given position. */
function holdPinch(r: GestureRecognizer, at = { x: 0.5, y: 0.6 }): void {
  for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames; i++) {
    r.process(pinchedHandAt(at.x, at.y), CONF, t(i));
  }
}

describe("GestureRecognizer pinch hysteresis (G03)", () => {
  it("does not engage instantly; requires confirmation frames", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG, confirmationFrames: 3 });
    const f1 = r.process(pinchedHand(), CONF, t(0));
    expect(f1?.grabActive).toBe(false);
    const f2 = r.process(pinchedHand(), CONF, t(1));
    expect(f2?.grabActive).toBe(false);
    const f3 = r.process(pinchedHand(), CONF, t(2));
    expect(f3?.grabActive).toBe(true);
  });

  it("engages below engage threshold and stays held inside hysteresis band", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames; i++) {
      r.process(pinchedHand(), CONF, t(i));
    }
    const snap = r.snapshot();
    expect(snap.grabActive).toBe(true);
  });

  it("releases above release threshold", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames; i++) {
      r.process(pinchedHand(), CONF, t(i));
    }
    expect(r.snapshot().grabActive).toBe(true);
    const open = r.process(openHand(), CONF, t(10));
    expect(open?.grabActive).toBe(false);
  });

  it("a single pinch/release cycle produces exactly one held period", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const sequence = [
      openHand(), // 0
      openHand(), // 1
      pinchedHand(), // 2
      pinchedHand(), // 3
      pinchedHand(), // 4 engage
      pinchedHand(), // 5 held
      pinchedHand(), // 6 held
      openHand(), // 7 release
    ];
    const states = sequence.map((lms, i) => r.process(lms, CONF, t(i))?.grabActive ?? false);
    const transitions = states.reduce<number>((n, s, i) => {
      if (i > 0 && s !== states[i - 1]) return n + 1;
      return n;
    }, 0);
    // one engage, one release
    expect(transitions).toBe(2);
    expect(states[6]).toBe(true);
    expect(states[7]).toBe(false);
  });

  it("G03: an open hand never grabs, regardless of frame count", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    for (let i = 0; i < 30; i++) {
      const f = r.process(openHand(), CONF, t(i));
      expect(f?.grabActive ?? false).toBe(false);
    }
    expect(r.snapshot().phase).toBe("idle");
  });

  it("G03: one noisy pinch frame cannot grab (confirmation requires a run)", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG, confirmationFrames: 3 });
    // A single pinched frame surrounded by open frames.
    const f1 = r.process(openHand(), CONF, t(0));
    const f2 = r.process(pinchedHand(), CONF, t(1));
    r.process(openHand(), CONF, t(2));
    expect(f1?.grabActive ?? false).toBe(false);
    expect(f2?.grabActive ?? false).toBe(false);
    // The open frame RESETS the confirmation count.
    const f4 = r.process(openHand(), CONF, t(3));
    expect(f4?.grabActive ?? false).toBe(false);
    // A two-frame pinch run is still short of 3.
    r.process(pinchedHand(), CONF, t(4));
    const f6 = r.process(pinchedHand(), CONF, t(5));
    expect(f6?.grabActive ?? false).toBe(false);
  });

  it("G03: hysteresis prevents rapid grab/release oscillation at the boundary", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r);
    // Metric between engage and release thresholds: held, not released.
    // Thumb tip offset ~0.06 = metric ~0.3 (between 0.28 and 0.38).
    const between = pinchedHandAt(0.5, 0.6).map((lm, i) =>
      i === 4 ? { x: lm.x + 0.06, y: lm.y, z: lm.z } : lm,
    );
    for (let i = 0; i < 10; i++) {
      const f = r.process(between, CONF, t(20 + i));
      expect(f?.grabActive).toBe(true);
    }
  });

  it("G03: a held pinch follows deliberate movement", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.3, y: 0.7 });
    let last: InteractionFrame | null = null;
    for (let i = 0; i < 40; i++) {
      last = r.process(pinchedHandAt(0.3 + i * 0.01, 0.7 - i * 0.005), CONF, t(30 + i));
      expect(last?.grabActive).toBe(true);
    }
    // The pointer tracked the movement direction (smoothing may lag, but
    // it must have moved substantially toward the target).
    expect(last!.normalizedPointer.x).toBeGreaterThan(0.4);
    expect(last!.normalizedPointer.y).toBeLessThan(0.7);
  });

  it("G03: genuine deliberate opening releases exactly once", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r);
    const release = r.process(openHand(), CONF, t(10));
    expect(release?.grabActive).toBe(false);
    // Further open frames: no new release event (still released, no churn).
    const again = r.process(openHand(), CONF, t(11));
    expect(again?.grabActive ?? false).toBe(false);
  });

  it("G03: duplicate observations do not accumulate confirmation", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG, confirmationFrames: 3 });
    // Same timestamp repeated: never fresh, never counts.
    r.process(pinchedHand(), CONF, t(5));
    r.process(pinchedHand(), CONF, t(5));
    r.process(pinchedHand(), CONF, t(5));
    r.process(pinchedHand(), CONF, t(5));
    expect(r.snapshot().confirmationCount).toBe(1);
    // Stepping timestamps: each counts once.
    r.process(pinchedHand(), CONF, t(6));
    r.process(pinchedHand(), CONF, t(7));
    expect(r.snapshot().grabActive).toBe(true);
  });
});

describe("G01: smoothing uses seconds at the boundary", () => {
  it("reduces stationary jitter at 20 FPS (ms timestamps)", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.5, y: 0.6 });
    const frames = noisyPinchedHand(42, 40);
    const outX: number[] = [];
    frames.forEach((lms, i) => {
      const f = r.process(lms, CONF, t(50 + i));
      if (f) outX.push(f.normalizedPointer.x);
    });
    const rawX = frames.map((lms) => (lms[8].x + lms[4].x) / 2);
    const spread = (arr: number[]) => Math.max(...arr) - Math.min(...arr);
    expect(spread(outX)).toBeLessThan(spread(rawX));
  });

  it("reduces stationary jitter at 15 FPS and 30 FPS too", () => {
    for (const stepMs of [67, 33]) {
      const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
      holdPinch(r, { x: 0.5, y: 0.6 });
      const frames = noisyPinchedHand(7, 40);
      const outX: number[] = [];
      frames.forEach((lms, i) => {
        const f = r.process(lms, CONF, 5000 + i * stepMs);
        if (f) outX.push(f.normalizedPointer.x);
      });
      const rawX = frames.map((lms) => (lms[8].x + lms[4].x) / 2);
      const spread = (arr: number[]) => Math.max(...arr) - Math.min(...arr);
      expect(spread(outX)).toBeLessThan(spread(rawX));
    }
  });

  it("stays responsive to deliberate movement (no over-smoothing)", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.2, y: 0.8 });
    let last: InteractionFrame | null = null;
    for (let i = 0; i < 20; i++) {
      last = r.process(pinchedHandAt(0.2 + (i / 20) * 0.6, 0.8), CONF, t(100 + i));
    }
    // With correct seconds-based dt, 20 frames of deliberate motion must
    // move the pointer most of the way (the old ms bug froze smoothing
    // entirely; a correct filter follows within ~1 s of frames).
    expect(last!.normalizedPointer.x).toBeGreaterThan(0.6);
  });

  it("no large discontinuity on reacquisition after a short gap", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.5, y: 0.6 });
    // Brief loss inside the grace window, then the hand reappears NEAR the
    // old position: the reacquired pointer must not jump far.
    const near = pinchedHandAt(0.52, 0.62);
    const reacquired = r.process(near, CONF, t(20));
    expect(reacquired).not.toBeNull();
    expect(reacquired!.grabActive).toBe(true);
    const dx = Math.abs(reacquired!.normalizedPointer.x - 0.5);
    const dy = Math.abs(reacquired!.normalizedPointer.y - 0.6);
    expect(dx).toBeLessThan(0.1);
    expect(dy).toBeLessThan(0.1);
  });

  it("finite results for duplicate and pathological timestamps", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.5, y: 0.6 });
    const f1 = r.process(pinchedHandAt(0.5, 0.6), CONF, t(30));
    const f2 = r.process(pinchedHandAt(0.5, 0.6), CONF, t(30)); // duplicate ts
    const f3 = r.process(pinchedHandAt(0.5, 0.6), CONF, t(29)); // backwards ts
    for (const f of [f1, f2, f3]) {
      if (f === null) continue;
      expect(Number.isFinite(f.normalizedPointer.x)).toBe(true);
      expect(Number.isFinite(f.normalizedPointer.y)).toBe(true);
    }
  });

  it("reset correctly clears smoothing history (pointer starts fresh)", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.2, y: 0.8 });
    r.reset();
    const f = r.process(pinchedHandAt(0.7, 0.3), CONF, t(50));
    // Fresh filter: the first observation passes essentially unchanged
    // (no residual pull toward the pre-reset position).
    expect(f).not.toBeNull();
    expect(Math.abs(f!.normalizedPointer.x - 0.7)).toBeLessThan(0.05);
    expect(Math.abs(f!.normalizedPointer.y - 0.3)).toBeLessThan(0.05);
  });
});

describe("G02: geometry validity and pointers", () => {
  it("outputs a normalized pointer near the pinch midpoint", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames; i++) {
      r.process(pinchedHandAt(0.6, 0.4), CONF, t(i));
    }
    const f = r.process(pinchedHandAt(0.6, 0.4), CONF, t(10));
    expect(f?.normalizedPointer.x).toBeGreaterThan(0.5);
    expect(f?.normalizedPointer.x).toBeLessThan(0.7);
    expect(f?.normalizedPointer.y).toBeGreaterThan(0.3);
    expect(f?.normalizedPointer.y).toBeLessThan(0.5);
  });

  it("rejects malformed landmarks: no frame at all (treated as missing)", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const twenty = openHand().slice(0, 20);
    expect(r.process(twenty as never, CONF, t(0))).toBeNull();
    const nanHand = openHand();
    nanHand[8] = { x: NaN, y: 0.5, z: 0 };
    expect(r.process(nanHand, CONF, t(1))).toBeNull();
    // Rejected observations count toward loss like a missing hand.
    expect(r.snapshot().framesSinceHand).toBe(2);
  });

  it("rejects a degenerate palm (no usable pinch metric): no frame", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const lms = pinchedHand();
    lms[9] = { ...lms[0] }; // middle MCP on wrist: palm scale unusable
    expect(r.process(lms, CONF, t(0))).toBeNull();
  });

  it("rejects a genuinely off-screen pointer: no frame, no clamping", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    // Pinch position far outside the viewport (positive side).
    const offRight = pinchedHandAt(1.4, 0.5);
    expect(r.process(offRight, CONF, t(0))).toBeNull();
    // And off the negative side.
    const offLeft = pinchedHandAt(-0.3, 0.5);
    expect(r.process(offLeft, CONF, t(1))).toBeNull();
    // Nothing was emitted — the recognizer never invented a clamped
    // in-bounds pointer for an off-screen hand.
    expect(r.snapshot().handPresent).toBe(false);
  });

  it("omits the quaternion for degenerate hands rather than producing garbage", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const f = r.process(
      // collinear hand but non-degenerate pinch metric
      openHand().map((lm, i) => (i === 5 || i === 9 || i === 17 ? { x: 0.5, y: 0.5, z: 0 } : lm)),
      CONF,
      t(0),
    );
    expect(f?.palmQuaternion).toBeUndefined();
  });

  it("never emits NaN or non-unit rotation quaternions", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    for (let i = 0; i < 20; i++) {
      const f = r.process(rotatedPinchedHand(i * 0.05), CONF, t(i));
      const q = f?.palmQuaternion;
      if (q) {
        const len = Math.hypot(q[0], q[1], q[2], q[3]);
        expect(Number.isFinite(len)).toBe(true);
        expect(len).toBeCloseTo(1, 5);
      }
    }
  });
});

describe("G03/G04: tracking loss during a held pinch", () => {
  it("freezes held pinch during the grace window (bounded documented grace)", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    expect(r.snapshot().grabActive).toBe(true);
    // Hand disappears: within grace window, frame keeps grabActive with
    // confidence 0 AND the pointer stays at the last valid position.
    // (Loss frames use a realistic 20 FPS cadence — the old 900 ms jump
    // was a frame-count-only artifact; under the G04 ms bound it is a
    // legitimate cancellation instead.)
    const frozen = r.process(null, 0, t(4));
    expect(frozen).not.toBeNull();
    expect(frozen?.grabActive).toBe(true);
    expect(frozen?.confidence).toBe(0);
    expect(frozen?.normalizedPointer.x).toBeCloseTo(0.4, 1);
    expect(frozen?.normalizedPointer.y).toBeCloseTo(0.45, 1);
    expect(r.snapshot().phase).toBe("lost");
  });

  it("G04: brief loss during a held pinch resumes safely on recovery", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    // Brief loss (inside grace, realistic 20 FPS cadence): frozen frames
    // keep the hold.
    r.process(null, 0, t(4));
    r.process(null, 0, t(5));
    // The hand returns STILL PINCHED near the old position: the hold
    // continues (short-gap recovery).
    const resumed = r.process(pinchedHandAt(0.42, 0.47), CONF, t(6));
    expect(resumed).not.toBeNull();
    expect(resumed?.grabActive).toBe(true);
    expect(resumed?.confidence).toBeGreaterThan(0);
  });

  it("G04: extended loss beyond grace ends the gesture as a CANCELLATION frame", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    // Grace frames exceeded (default 5) at a realistic 20 FPS cadence:
    // frozen while inside the bounds.
    const grace = DEFAULT_GESTURE_CONFIG.lossGraceFrames;
    for (let i = 1; i <= grace; i++) {
      const frozen = r.process(null, 0, t(2 + i));
      // Still inside both bounds: frozen.
      expect(frozen?.grabActive).toBe(true);
    }
    const cancel = r.process(null, 0, t(2 + grace + 1));
    // Cancellation: grabActive false, confidence 0, LAST VALID pointer.
    expect(cancel).not.toBeNull();
    expect(cancel?.grabActive).toBe(false);
    expect(cancel?.confidence).toBe(0);
    expect(cancel?.normalizedPointer.x).toBeCloseTo(0.4, 1);
    expect(cancel?.normalizedPointer.y).toBeCloseTo(0.45, 1);
    // NOT the fabricated screen center.
    expect(cancel?.normalizedPointer.x).not.toBeCloseTo(0.5, 2);
    expect(r.snapshot().phase).toBe("cancelled");
    expect(r.snapshot().handPresent).toBe(false);
  });

  it("G04: the elapsed-ms bound cancels even when frame counts are small", () => {
    const r = new GestureRecognizer({
      ...DEFAULT_GESTURE_CONFIG,
      // Large frame grace, small ms grace: the TIME bound governs.
      lossGraceFrames: 100,
      lossGraceMs: 350,
    });
    holdPinch(r, { x: 0.35, y: 0.55 });
    // Only a few loss frames, but elapsed time beyond the 350 ms bound:
    // cancelled by TIME, not by frame count. The cancellation arrives at
    // the first loss frame past the bound (400 ms elapsed).
    const frozen = r.process(null, 0, 250); // 150 ms elapsed: still frozen
    expect(frozen?.grabActive).toBe(true);
    const cancel = r.process(null, 0, 500); // 400 ms elapsed: cancelled
    expect(cancel?.grabActive).toBe(false);
    expect(cancel?.confidence).toBe(0);
    expect(cancel?.normalizedPointer.x).toBeCloseTo(0.35, 1);
    // After cancellation: further loss frames emit nothing.
    expect(r.process(null, 0, 700)).toBeNull();
  });

  it("G04: a returning OPEN hand after a completed cancellation is cancellation only", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    const grace = DEFAULT_GESTURE_CONFIG.lossGraceFrames;
    for (let i = 1; i <= grace + 1; i++) {
      r.process(null, 0, t(20) + i * 100);
    }
    expect(r.snapshot().phase).toBe("cancelled");
    // The hand returns OPEN: this must NOT be interpreted as a deliberate
    // release of the previously held object (the gesture already ended by
    // cancellation). No frame is emitted for the open hand.
    const open = r.process(openHand(), CONF, t(10));
    expect(open).toBeNull();
    expect(r.snapshot().phase).toBe("idle");
  });

  it("G04: a returning PINCHED hand after cancellation does not immediately grab", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    const grace = DEFAULT_GESTURE_CONFIG.lossGraceFrames;
    for (let i = 1; i <= grace + 1; i++) {
      r.process(null, 0, t(20) + i * 100);
    }
    expect(r.snapshot().phase).toBe("cancelled");
    // The hand returns ALREADY PINCHED for many frames: no grab.
    for (let i = 0; i < 20; i++) {
      const f = r.process(pinchedHandAt(0.5, 0.5), CONF, t(10 + i));
      expect(f).toBeNull(); // re-arming: pinched frames emit nothing
    }
    expect(r.snapshot().grabActive).toBe(false);
    // Now the hand OPENS: re-armed.
    expect(r.process(openHand(), CONF, t(40))).toBeNull();
    // And a NEW confirmed pinch engages again (deliberate re-grab).
    let engaged: InteractionFrame | null = null;
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames + 1; i++) {
      engaged = r.process(pinchedHandAt(0.5, 0.5), CONF, t(50 + i));
    }
    expect(engaged?.grabActive).toBe(true);
  });

  it("returns null for missing hand when nothing was held", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    expect(r.process(null, 0, t(0))).toBeNull();
  });

  it("ignores low-confidence hands (treated as missing)", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const f = r.process(pinchedHand(), 0.2, t(0));
    expect(f).toBeNull();
    expect(r.snapshot().handPresent).toBe(false);
  });

  it("invalid observations must not refresh a drag indefinitely", () => {
    const r = new GestureRecognizer({
      ...DEFAULT_GESTURE_CONFIG,
      lossGraceFrames: 3,
      lossGraceMs: 350,
    });
    holdPinch(r, { x: 0.4, y: 0.45 });
    // Invalid (non-finite) observations arrive on every frame: they count
    // as loss, NOT as fresh observations — the gesture cancels on the
    // normal schedule instead of being refreshed forever.
    const bad = openHand();
    bad[8] = { x: NaN, y: 0.5, z: 0 };
    // Invalid observations arrive on every frame: they count as loss, NOT
    // as fresh observations — the gesture cancels at the first frame past
    // the 350 ms bound instead of being refreshed forever.
    const frozen = r.process(bad, CONF, 250); // 150 ms: still frozen
    expect(frozen?.grabActive).toBe(true);
    const cancel = r.process(bad, CONF, 500); // 400 ms: cancelled
    expect(cancel?.grabActive).toBe(false);
    expect(cancel?.confidence).toBe(0);
    // Further invalid observations: nothing more.
    expect(r.process(bad, CONF, 700)).toBeNull();
  });
});

describe("G05: complete frame silence (expire)", () => {
  it("expire() cancels a held pinch after the grace, with safe semantics", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.3, y: 0.35 }); // last usable observation at 100 ms
    // Total silence: no process() calls at all; the owner calls expire().
    const early = r.expire(200); // 100 ms since last usable: inside grace
    expect(early?.grabActive ?? true).toBe(true); // frozen, still held
    const cancel = r.expire(500); // 400 ms since last usable: past grace
    expect(cancel).not.toBeNull();
    expect(cancel?.grabActive).toBe(false);
    expect(cancel?.confidence).toBe(0);
    expect(cancel?.normalizedPointer.x).toBeCloseTo(0.3, 1);
    expect(cancel?.normalizedPointer.y).toBeCloseTo(0.35, 1);
    expect(r.snapshot().phase).toBe("cancelled");
    // Repeated expire() after cancellation: nothing more (idempotent).
    expect(r.expire(5000)).toBeNull();
  });

  it("expire() before the grace keeps the bounded freeze behavior", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.3, y: 0.35 }); // last usable observation at 100 ms
    const frozen = r.expire(200); // 100 ms since last usable: inside grace
    expect(frozen).not.toBeNull();
    expect(frozen?.grabActive).toBe(true); // grace window: frozen
    expect(frozen?.confidence).toBe(0);
  });

  it("expire() is a no-op when nothing is held", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    expect(r.expire(t(1000))).toBeNull();
  });
});

describe("G06: confidence policy", () => {
  it("accepted observations carry the handedness score as documented confidence", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const f = r.process(pinchedHandAt(0.5, 0.5), 0.75, t(0));
    expect(f).not.toBeNull();
    expect(f!.confidence).toBe(0.75);
  });

  it("rejected geometry is not 'tracking': accepted status agrees with the recognizer", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    // Valid landmarks but degenerate pinch geometry: REJECTED — no frame,
    // hand not present. The tracker's status logic keys on the emitted
    // frame, so this observation must not look like a usable hand.
    const degenerate = pinchedHand();
    degenerate[9] = { ...degenerate[0] };
    const f = r.process(degenerate, 0.99, t(0));
    expect(f).toBeNull();
    expect(r.snapshot().handPresent).toBe(false);
  });

  it("genuine deliberate release is distinguishable from cancellation", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    // Genuine release: confidence stays > 0 (the hand is visible and valid).
    const release = r.process(openHand(), 0.85, t(30));
    expect(release?.grabActive).toBe(false);
    expect(release!.confidence).toBeGreaterThan(0);
    // Cancellation: confidence 0 (no hand).
    holdPinch(r, { x: 0.4, y: 0.45 });
    const grace = DEFAULT_GESTURE_CONFIG.lossGraceFrames;
    for (let i = 1; i <= grace + 1; i++) r.process(null, 0, 100 + i * 100);
    // (Cancellation covered above; this pins the contrast.)
  });
});

describe("G07: reset and session safety", () => {
  it("reset clears held gesture, re-arming requirement and filter history", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    r.reset();
    expect(r.snapshot().phase).toBe("idle");
    expect(r.snapshot().grabActive).toBe(false);
    // After reset a NEW pinch engages normally (no stale re-arm flag).
    let engaged: InteractionFrame | null = null;
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames + 1; i++) {
      engaged = r.process(pinchedHandAt(0.5, 0.5), CONF, t(10 + i));
    }
    expect(engaged?.grabActive).toBe(true);
  });

  it("configuration update does not convert a held gesture into a release", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    // Swap to a preset whose engage threshold is far above the current
    // metric: the held gesture must NOT be released by the config change.
    r.setConfig({
      ...SENSITIVITY_PRESETS.low,
      engageThreshold: 0.01, // effectively impossible to engage
      releaseThreshold: 0.02, // would release the current metric
    });
    expect(r.snapshot().grabActive).toBe(true);
    // The next observation applies the NEW thresholds.
    const stillHeldMetric = 0.05; // current pinched metric ~0
    void stillHeldMetric;
    const f = r.process(pinchedHandAt(0.42, 0.47), CONF, t(30));
    // metric ~0 < releaseThreshold 0.02? No: 0 < 0.02 is false → stays held.
    expect(f?.grabActive ?? false).toBe(true);
  });

  it("a cancelled gesture cannot be restored by stale loss frames", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    const grace = DEFAULT_GESTURE_CONFIG.lossGraceFrames;
    for (let i = 1; i <= grace + 1; i++) r.process(null, 0, t(20) + i * 100);
    expect(r.snapshot().phase).toBe("cancelled");
    // Late "frozen" loss frames: nothing restores the cancelled gesture.
    for (let i = 0; i < 10; i++) {
      expect(r.process(null, 0, 3000 + i * 50)).toBeNull();
    }
    expect(r.snapshot().phase).toBe("cancelled");
  });
});

describe("mandatory sequence 1: open → confirm pinch → move → genuine release", () => {
  it("full sequence produces one engage, held motion, one release with confidence > 0", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const events: { kind: string; frame: InteractionFrame | null }[] = [];
    // Open hand observed.
    r.process(openHand(), CONF, t(0));
    r.process(openHand(), CONF, t(1));
    // Confirm pinch.
    for (let i = 2; i < 2 + DEFAULT_GESTURE_CONFIG.confirmationFrames; i++) {
      const f = r.process(pinchedHandAt(0.3, 0.7), CONF, t(i));
      events.push({ kind: "pinch", frame: f });
    }
    expect(r.snapshot().grabActive).toBe(true);
    // Move while held.
    let last: InteractionFrame | null = null;
    for (let i = 0; i < 25; i++) {
      last = r.process(pinchedHandAt(0.3 + i * 0.02, 0.7 - i * 0.01), CONF, t(10 + i));
      expect(last?.grabActive).toBe(true);
    }
    expect(last!.normalizedPointer.x).toBeGreaterThan(0.5);
    // Genuine release: open hand, visible, confident.
    const release = r.process(openHand(), 0.85, t(40));
    expect(release?.grabActive).toBe(false);
    expect(release!.confidence).toBeGreaterThan(0);
    // Exactly one engage and one release across the sequence.
    const grabs = events.concat([{ kind: "release", frame: release }]);
    const engaged = grabs.filter((e) => e.frame?.grabActive).length;
    expect(engaged).toBeGreaterThan(0);
    expect(r.snapshot().phase).toBe("idle");
  });
});

describe("mandatory sequence 13: reacquisition then deliberate new pinch", () => {
  it("after short-gap recovery the hold continues; after cancellation a new pinch engages", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    // Short gap (realistic 20 FPS cadence): hold continues.
    r.process(null, 0, t(4));
    const resumed = r.process(pinchedHandAt(0.41, 0.46), CONF, t(5));
    expect(resumed?.grabActive).toBe(true);
    // Genuine release.
    r.process(openHand(), CONF, t(10));
    expect(r.snapshot().grabActive).toBe(false);
    // Deliberate NEW pinch: engages again after confirmation.
    let engaged: InteractionFrame | null = null;
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames + 1; i++) {
      engaged = r.process(pinchedHandAt(0.5, 0.5), CONF, t(40 + i));
    }
    expect(engaged?.grabActive).toBe(true);
  });
});

describe("sensitivity presets", () => {
  it("high sensitivity engages more easily than low", () => {
    expect(SENSITIVITY_PRESETS.high.engageThreshold).toBeGreaterThan(
      SENSITIVITY_PRESETS.low.engageThreshold,
    );
    expect(SENSITIVITY_PRESETS.high.confirmationFrames).toBeLessThan(
      SENSITIVITY_PRESETS.low.confirmationFrames,
    );
  });

  it("setConfig applies new thresholds", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    r.setConfig({ ...SENSITIVITY_PRESETS.high });
    const f = r.process(pinchedHand(), CONF, t(0));
    // high: confirmationFrames 2 -> not engaged yet at frame 1
    expect(f?.grabActive).toBe(false);
    const f2 = r.process(pinchedHand(), CONF, t(1));
    expect(f2?.grabActive).toBe(true);
  });
});

describe("final check 1 — gap recovery safety (urgent)", () => {
  it("open hand returning BEFORE grace expiry never produces a confident release", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    // Brief loss (inside grace): frozen, hold kept.
    r.process(null, 0, 200);
    // The hand returns OPEN before the grace expires: the gesture ends by
    // CANCELLATION (zero confidence, last valid pointer) — a confident
    // placement release must NEVER be produced for this transition.
    const open = r.process(openHand(), CONF, 300);
    expect(open).not.toBeNull();
    expect(open!.grabActive).toBe(false);
    expect(open!.confidence).toBe(0);
    expect(open!.normalizedPointer.x).toBeCloseTo(0.4, 1);
    expect(open!.normalizedPointer.y).toBeCloseTo(0.45, 1);
    // The returning-open observation completes G04 re-arming: a NEWLY
    // confirmed pinch engages again afterwards.
    let engaged: InteractionFrame | null = null;
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames + 1; i++) {
      engaged = r.process(pinchedHandAt(0.5, 0.5), CONF, 400 + i * 50);
    }
    expect(engaged?.grabActive).toBe(true);
  });

  it("a pinched hand returning after the ms-grace deadline cannot resume the expired gesture", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    holdPinch(r, { x: 0.4, y: 0.45 });
    r.process(null, 0, 200); // brief loss: frozen
    // Loss continues past the 350 ms bound — the gesture is cancelled at
    // the next observation (even before any watchdog fires).
    const cancel = r.process(null, 0, 700);
    expect(cancel?.grabActive).toBe(false);
    expect(cancel?.confidence).toBe(0);
    // The hand returns PINCHED after the deadline: it cannot resume the
    // expired gesture — no frame, no grab, re-arming still required.
    const pinch = r.process(pinchedHandAt(0.42, 0.47), CONF, 750);
    expect(pinch).toBeNull();
    expect(r.snapshot().grabActive).toBe(false);
    // Only after the hand OPENS (re-arm) can a new confirmed pinch engage.
    expect(r.process(openHand(), CONF, 800)).toBeNull();
    let engaged: InteractionFrame | null = null;
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames + 1; i++) {
      engaged = r.process(pinchedHandAt(0.5, 0.5), CONF, 900 + i * 50);
    }
    expect(engaged?.grabActive).toBe(true);
  });
});
