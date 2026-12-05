import { describe, expect, it } from "vitest";
import {
  IDENTITY_QUATERNION,
  LM,
  basisToQuaternion,
  isUsablePointer,
  isValidLandmarkSet,
  normalizeQuaternion,
  palmBasis,
  palmQuaternion,
  palmScale,
  pinchMetric,
  pinchMidpoint,
  quaternionSlerp,
  wristYawDelta,
} from "./HandPostureMath";
import {
  degenerateCollinearHand,
  openHand,
  pinchedHand,
  pinchedHandAt,
  rotatedPinchedHand,
} from "../../tests/fixtures/handLandmarks";

describe("palmScale", () => {
  it("uses wrist-to-middle-MCP distance", () => {
    const lms = openHand();
    const expected = Math.hypot(lms[LM.MIDDLE_MCP].x - lms[LM.WRIST].x, lms[LM.MIDDLE_MCP].y - lms[LM.WRIST].y);
    expect(palmScale(lms)).toBeCloseTo(expected, 6);
  });

  it("never returns zero for a valid hand", () => {
    expect(palmScale(openHand())).toBeGreaterThan(0);
  });

  it("G02: returns null for a degenerate (near-zero spread) hand", () => {
    const lms = openHand();
    // Collapse middle MCP onto the wrist: no usable palm scale.
    lms[LM.MIDDLE_MCP] = { ...lms[LM.WRIST] };
    expect(palmScale(lms)).toBeNull();
  });
});

describe("pinchMetric", () => {
  it("is near zero for a pinched hand", () => {
    expect(pinchMetric(pinchedHand())!).toBeLessThan(0.05);
  });

  it("is well above release threshold for an open hand", () => {
    expect(pinchMetric(openHand())!).toBeGreaterThan(0.5);
  });

  it("decreases monotonically as thumb approaches index", () => {
    const m1 = pinchMetric(pinchedHandAt(0.5, 0.6))!;
    const m2 = pinchMetric(openHand())!;
    expect(m2).toBeGreaterThan(m1);
  });

  it("G02: pinch metric is palm-size normalized (works at different hand scales)", () => {
    // A small hand (all coordinates halved around the wrist) and a large
    // hand (doubled) with the SAME pinch posture produce the same metric.
    const small = pinchedHandAt(0.4, 0.5).map((lm) => ({
      x: 0.5 + (lm.x - 0.5) * 0.5,
      y: 0.9 + (lm.y - 0.9) * 0.5,
      z: lm.z,
    }));
    const large = pinchedHandAt(0.4, 0.5).map((lm) => ({
      x: 0.5 + (lm.x - 0.5) * 1.8,
      y: 0.9 + (lm.y - 0.9) * 1.8,
      z: lm.z,
    }));
    const mSmall = pinchMetric(small);
    const mLarge = pinchMetric(large);
    expect(mSmall).not.toBeNull();
    expect(mLarge).not.toBeNull();
    expect(Math.abs((mSmall as number) - (mLarge as number))).toBeLessThan(1e-9);
  });

  it("G02: returns null for a degenerate palm (no fake 'open')", () => {
    const lms = pinchedHand();
    lms[LM.MIDDLE_MCP] = { ...lms[LM.WRIST] };
    expect(pinchMetric(lms)).toBeNull();
  });
});

describe("pinchMidpoint", () => {
  it("is the average of thumb and index tips", () => {
    const lms = pinchedHandAt(0.4, 0.5);
    const mid = pinchMidpoint(lms)!;
    expect(mid.x).toBeCloseTo((lms[LM.THUMB_TIP].x + lms[LM.INDEX_TIP].x) / 2, 6);
    expect(mid.y).toBeCloseTo((lms[LM.THUMB_TIP].y + lms[LM.INDEX_TIP].y) / 2, 6);
  });

  it("tracks requested pinch position", () => {
    expect(pinchMidpoint(pinchedHandAt(0.7, 0.3))).toEqual({ x: 0.7, y: 0.3 });
  });

  it("G02: returns null when tips are missing — no invented screen-center pointer", () => {
    const lms = pinchedHandAt(0.4, 0.5);
    delete (lms as unknown as Record<number, LandmarkLike>)[LM.THUMB_TIP];
    expect(pinchMidpoint(lms)).toBeNull();
  });
});

interface LandmarkLike {
  x: number;
  y: number;
  z?: number;
}

describe("G02: isValidLandmarkSet", () => {
  it("accepts a well-formed 21-point hand", () => {
    expect(isValidLandmarkSet(openHand())).toBe(true);
  });

  it("rejects wrong counts", () => {
    expect(isValidLandmarkSet(openHand().slice(0, 20))).toBe(false);
    expect(isValidLandmarkSet([])).toBe(false);
    expect(isValidLandmarkSet(null)).toBe(false);
    expect(isValidLandmarkSet(undefined)).toBe(false);
  });

  it("rejects non-finite coordinates", () => {
    const lms = openHand();
    lms[8] = { x: NaN, y: 0.5, z: 0 };
    expect(isValidLandmarkSet(lms)).toBe(false);
    const lms2 = openHand();
    lms2[8] = { x: 0.5, y: Infinity, z: 0 };
    expect(isValidLandmarkSet(lms2)).toBe(false);
    const lms3 = openHand();
    lms3[8] = { x: 0.5, y: 0.5, z: NaN };
    expect(isValidLandmarkSet(lms3)).toBe(false);
  });

  it("rejects null entries", () => {
    const lms = openHand() as (LandmarkLike | null)[];
    lms[8] = null;
    expect(isValidLandmarkSet(lms as never)).toBe(false);
  });
});

describe("G02: isUsablePointer", () => {
  it("accepts finite in-bounds pointers (with epsilon)", () => {
    expect(isUsablePointer({ x: 0.5, y: 0.5 })).toBe(true);
    expect(isUsablePointer({ x: 0, y: 1 })).toBe(true);
    expect(isUsablePointer({ x: -0.0005, y: 1.0005 })).toBe(true);
  });

  it("rejects null and non-finite pointers", () => {
    expect(isUsablePointer(null)).toBe(false);
    expect(isUsablePointer({ x: NaN, y: 0.5 })).toBe(false);
    expect(isUsablePointer({ x: 0.5, y: Infinity })).toBe(false);
  });

  it("rejects genuinely off-screen pointers (never clamped)", () => {
    expect(isUsablePointer({ x: -0.2, y: 0.5 })).toBe(false);
    expect(isUsablePointer({ x: 1.4, y: 0.5 })).toBe(false);
    expect(isUsablePointer({ x: 0.5, y: -0.3 })).toBe(false);
    expect(isUsablePointer({ x: 0.5, y: 2 })).toBe(false);
  });
});

describe("palmBasis / palmQuaternion", () => {
  it("builds an orthonormal basis for a normal hand", () => {
    const basis = palmBasis(openHand());
    expect(basis).not.toBeNull();
    if (!basis) return;
    const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
      a.x * b.x + a.y * b.y + a.z * b.z;
    expect(Math.abs(dot(basis.forward, basis.up))).toBeLessThan(1e-6);
    expect(Math.abs(dot(basis.forward, basis.right))).toBeLessThan(1e-6);
    expect(Math.abs(dot(basis.up, basis.right))).toBeLessThan(1e-6);
  });

  it("rejects a collinear degenerate hand", () => {
    expect(palmBasis(degenerateCollinearHand())).toBeNull();
    expect(palmQuaternion(degenerateCollinearHand())).toBeNull();
  });

  it("returns a unit quaternion for a valid hand", () => {
    const q = palmQuaternion(openHand());
    expect(q).not.toBeNull();
    if (!q) return;
    const len = Math.hypot(q.w, q.x, q.y, q.z);
    expect(len).toBeCloseTo(1, 6);
  });

  it("produces different orientations for rotated hands", () => {
    const q0 = palmQuaternion(rotatedPinchedHand(0));
    const q1 = palmQuaternion(rotatedPinchedHand(Math.PI / 6));
    expect(q0).not.toBeNull();
    expect(q1).not.toBeNull();
    if (!q0 || !q1) return;
    const d = Math.hypot(q0.w - q1.w, q0.x - q1.x, q0.y - q1.y, q0.z - q1.z);
    expect(d).toBeGreaterThan(0.01);
  });
});

describe("quaternion helpers", () => {
  it("normalizes and rejects zero quaternions", () => {
    expect(normalizeQuaternion({ w: 2, x: 0, y: 0, z: 0 })).toEqual({ w: 1, x: 0, y: 0, z: 0 });
    expect(normalizeQuaternion({ w: 0, x: 0, y: 0, z: 0 })).toBeNull();
  });

  it("slerp of identity with itself is identity", () => {
    expect(quaternionSlerp(IDENTITY_QUATERNION, IDENTITY_QUATERNION, 0.5)).toEqual(IDENTITY_QUATERNION);
  });

  it("slerp endpoints match inputs", () => {
    const a = IDENTITY_QUATERNION;
    const b = normalizeQuaternion({ w: 0.9239, x: 0, y: 0.3827, z: 0 })!;
    expect(quaternionSlerp(a, b, 0).w).toBeCloseTo(a.w, 6);
    const at1 = quaternionSlerp(a, b, 1);
    expect(at1.w).toBeCloseTo(b.w, 6);
  });
});

describe("wristYawDelta", () => {
  it("returns null for missing quaternions", () => {
    expect(wristYawDelta(null, IDENTITY_QUATERNION)).toBeNull();
    expect(wristYawDelta(IDENTITY_QUATERNION, null)).toBeNull();
  });

  it("detects in-plane wrist rotation", () => {
    const q0 = palmQuaternion(rotatedPinchedHand(0))!;
    const q1 = palmQuaternion(rotatedPinchedHand(Math.PI / 4))!;
    const delta = wristYawDelta(q0, q1);
    expect(delta).not.toBeNull();
    expect(Math.abs(delta as number)).toBeGreaterThan(0.3);
  });

  it("is near zero for identical poses", () => {
    const q = palmQuaternion(openHand())!;
    expect(Math.abs(wristYawDelta(q, q) as number)).toBeLessThan(1e-6);
  });
});

describe("basisToQuaternion", () => {
  it("converts an axis-aligned basis", () => {
    const q = basisToQuaternion({
      forward: { x: 0, y: 0, z: 1 },
      up: { x: 0, y: 1, z: 0 },
      right: { x: 1, y: 0, z: 0 },
    });
    expect(q).not.toBeNull();
    if (!q) return;
    const len = Math.hypot(q.w, q.x, q.y, q.z);
    expect(len).toBeCloseTo(1, 6);
  });
});
