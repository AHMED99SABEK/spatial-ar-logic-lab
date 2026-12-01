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

const CONF = 0.9;

function t(i: number) {
  return i * 50; // 20 FPS in ms
}

describe("GestureRecognizer pinch hysteresis", () => {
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
    const states = sequence.map((lms, i) => r.process(lms, CONF, t(i))?.grabActive);
    const transitions = states.reduce<number>((n, s, i) => {
      if (i > 0 && s !== states[i - 1]) return n + 1;
      return n;
    }, 0);
    // one engage, one release
    expect(transitions).toBe(2);
    expect(states[6]).toBe(true);
    expect(states[7]).toBe(false);
  });
});

describe("GestureRecognizer smoothing and pointer", () => {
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

  it("reduces jitter compared to raw noisy input", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const frames = noisyPinchedHand(42, 30);
    const filteredX: number[] = [];
    frames.forEach((lms, i) => {
      const f = r.process(lms, CONF, t(i));
      if (f) filteredX.push(f.normalizedPointer.x);
    });
    const rawX = frames.map((lms) => lms[8].x);
    const spread = (arr: number[]) => Math.max(...arr) - Math.min(...arr);
    expect(spread(filteredX)).toBeLessThan(spread(rawX));
  });
});

describe("GestureRecognizer tracking loss", () => {
  it("freezes held pinch during the grace window", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames; i++) {
      r.process(pinchedHand(), CONF, t(i));
    }
    expect(r.snapshot().grabActive).toBe(true);
    // Hand disappears: within grace window, frame keeps grabActive with confidence 0.
    const frozen = r.process(null, 0, t(20));
    expect(frozen).not.toBeNull();
    expect(frozen?.grabActive).toBe(true);
    expect(frozen?.confidence).toBe(0);
    expect(r.snapshot().phase).toBe("lost");
  });

  it("releases after the grace window expires", () => {
    const r = new GestureRecognizer({
      ...DEFAULT_GESTURE_CONFIG,
      lossGraceFrames: 2,
    });
    for (let i = 0; i < DEFAULT_GESTURE_CONFIG.confirmationFrames; i++) {
      r.process(pinchedHand(), CONF, t(i));
    }
    r.process(null, 0, t(20)); // grace frame 1
    const after = r.process(null, 0, t(21)); // grace frame 2
    const expired = r.process(null, 0, t(22)); // beyond grace -> release
    expect(after?.grabActive).toBe(true);
    expect(expired?.grabActive).toBe(false);
    expect(r.snapshot().handPresent).toBe(false);
  });

  it("returns null for missing hand when nothing was held", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    expect(r.process(null, 0, t(0))).toBeNull();
  });

  it("ignores low-confidence hands", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const f = r.process(pinchedHand(), 0.2, t(0));
    expect(f?.grabActive ?? false).toBe(false);
  });
});

describe("GestureRecognizer orientation", () => {
  it("attaches a palm quaternion when the hand is valid", () => {
    const r = new GestureRecognizer({ ...DEFAULT_GESTURE_CONFIG });
    const f = r.process(rotatedPinchedHand(Math.PI / 6), CONF, t(0));
    expect(f?.palmQuaternion).toBeDefined();
    const q = f?.palmQuaternion;
    if (q) {
      const len = Math.hypot(q[0], q[1], q[2], q[3]);
      expect(len).toBeCloseTo(1, 5);
    }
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
