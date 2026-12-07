import { afterEach, describe, expect, it, vi } from "vitest";
import { handFrameToViewport } from "./handViewport";
import {
  FINGERTIP_WIDTH_RATIO,
  FINGER_WIDTH_RATIO,
  HAND_BONES,
  MASK_MARGIN_PX,
  PALM_OUTLINE,
  PALM_PAD_RATIO,
  coverRect,
  handMask,
  type HandMask,
} from "./handOcclusion";
import { latestHandLandmarks, publishHandLandmarks } from "../vision/handLandmarkChannel";

/** A flat open hand: wrist at the bottom, fingers pointing up. */
function openHand(cx = 0.5, cy = 0.6, s = 0.2) {
  const pts: { x: number; y: number; z: number }[] = [{ x: cx, y: cy, z: 0 }];
  const fingerXs = [-0.35, -0.15, 0, 0.15, 0.3];
  fingerXs.forEach((fx, f) => {
    for (let j = 1; j <= 4; j++) pts.push({ x: cx + fx * s, y: cy - (f === 0 ? 0.15 : 0.4) * s - j * 0.12 * s, z: 0 });
  });
  return pts;
}

const MAPPING = { mirrored: false, videoWidth: 640, videoHeight: 480, viewportWidth: 400, viewportHeight: 300 };

describe("hand mask", () => {
  it("builds a palm outline and every finger bone in canvas pixels", () => {
    const mask = handMask(openHand(), MAPPING)!;
    expect(mask.palm).toHaveLength(PALM_OUTLINE.length);
    expect(mask.bones).toHaveLength(HAND_BONES.length);
    const wrist = handFrameToViewport({ x: 0.5, y: 0.6 }, MAPPING);
    expect(mask.palm[0][0]).toBeCloseTo(wrist.x * 400);
    expect(mask.palm[0][1]).toBeCloseTo(wrist.y * 300);
    expect(mask.width).toBeGreaterThan(2 * MASK_MARGIN_PX);
  });

  it("mirrors with the same mapping as the hand pointer", () => {
    const plain = handMask(openHand(0.3), MAPPING)!;
    const mirrored = handMask(openHand(0.3), { ...MAPPING, mirrored: true })!;
    expect(mirrored.palm[0][0]).toBeCloseTo(400 - plain.palm[0][0]);
    expect(mirrored.palm[0][1]).toBeCloseTo(plain.palm[0][1]);
  });

  it("scales the finger width with the apparent hand size", () => {
    const small = handMask(openHand(0.5, 0.6, 0.1), MAPPING)!;
    const large = handMask(openHand(0.5, 0.6, 0.3), MAPPING)!;
    expect(large.width - 2 * MASK_MARGIN_PX).toBeCloseTo((small.width - 2 * MASK_MARGIN_PX) * 3, 5);
  });

  it("returns null for missing, incomplete, non-finite or off-canvas hands and unknown geometry", () => {
    expect(handMask(null, MAPPING)).toBeNull();
    expect(handMask(openHand().slice(0, 20), MAPPING)).toBeNull();
    const bad = openHand();
    bad[3] = { x: Number.NaN, y: 0, z: 0 };
    expect(handMask(bad, MAPPING)).toBeNull();
    expect(handMask(openHand(3, 3), MAPPING)).toBeNull();
    expect(handMask(openHand(), { ...MAPPING, videoWidth: 0 })).toBeNull();
  });
});

/** Distance from p to segment ab. */
function segDist(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Point-in-mask, matching what HandOcclusionOverlay draws (bones + padded palm). */
function covered(mask: HandMask, p: readonly [number, number]): boolean {
  if (mask.bones.some((b) => segDist(p, b.a, b.b) <= b.width / 2)) return true;
  const poly = mask.palm;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return true;
  return poly.some((a, i) => segDist(p, a, poly[(i + 1) % poly.length]) <= mask.palmStroke / 2);
}

describe("hand mask calibration (L1.2)", () => {
  const BIG = { mirrored: false, videoWidth: 640, videoHeight: 480, viewportWidth: 1280, viewportHeight: 960 };
  const hand = openHand(0.5, 0.7, 0.4);
  const mask = handMask(hand, BIG)!;
  const pts = hand.map((lm) => {
    const v = handFrameToViewport(lm, BIG);
    return [v.x * 1280, v.y * 960] as const;
  });
  const palm = Math.hypot(pts[9][0] - pts[0][0], pts[9][1] - pts[0][1]);

  it("uses separate, tighter widths for fingers, fingertips and the palm", () => {
    expect(FINGER_WIDTH_RATIO).toBeCloseTo(0.2);
    expect(MASK_MARGIN_PX).toBe(1);
    const fingerW = palm * FINGER_WIDTH_RATIO + 2;
    const tipW = palm * FINGERTIP_WIDTH_RATIO + 2;
    const tips = mask.bones.filter((_, i) => [3, 6, 9, 12, 15].includes(i));
    const others = mask.bones.filter((_, i) => ![3, 6, 9, 12, 15].includes(i));
    for (const b of tips) expect(b.width).toBeCloseTo(tipW);
    for (const b of others) expect(b.width).toBeCloseTo(fingerW);
    expect(mask.palmStroke).toBeCloseTo(2 * (palm * PALM_PAD_RATIO + 1));
    // Strictly thinner than the J1 mask (0.30 × palm + 2 × 3 px everywhere).
    const j1 = palm * 0.3 + 6;
    expect(fingerW).toBeLessThan(j1 * 0.7);
    expect(tipW).toBeLessThan(fingerW);
    expect(mask.palmStroke).toBeLessThan(j1 / 2);
  });

  it("covers each finger's centre line but not the background band the J1 mask cut out", () => {
    for (const [a, b] of HAND_BONES.slice(4)) {
      const mid = [(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2] as const;
      expect(covered(mask, mid)).toBe(true);
    }
    // Beside the middle finger, halfway between it and the ring finger: J1's
    // stroke reached this far (0.15 × palm + 3 px); the new mask must not.
    const [a, b] = [pts[10], pts[11]];
    const side = [(a[0] + b[0]) / 2 + palm * 0.14, (a[1] + b[1]) / 2] as const;
    expect(segDist(side, a, b)).toBeLessThan(palm * 0.15 + 3);
    expect(covered(mask, side)).toBe(false);
  });

  it("ends each fingertip cap at the tip landmark plus the margin", () => {
    for (const [i, [, tip]] of HAND_BONES.entries()) {
      if (![3, 6, 9, 12, 15].includes(i)) continue;
      const bone = mask.bones[i];
      const reach = Math.hypot(bone.b[0] - pts[tip][0], bone.b[1] - pts[tip][1]);
      expect(reach + MASK_MARGIN_PX).toBeCloseTo(bone.width / 2, 5);
      expect(covered(mask, pts[tip])).toBe(true);
    }
  });

  it("keeps the pointing fingertip (the J2 aim point) inside the mask, mirrored or not", () => {
    for (const mirrored of [false, true]) {
      const mapping = { ...BIG, mirrored };
      const m = handMask(hand, mapping)!;
      const v = handFrameToViewport(hand[8], mapping);
      expect(covered(m, [v.x * 1280, v.y * 960])).toBe(true);
    }
  });

  it("mirrors every bone exactly with the pointer mapping", () => {
    const m = handMask(hand, { ...BIG, mirrored: true })!;
    m.bones.forEach((b, i) => {
      expect(b.a[0]).toBeCloseTo(1280 - mask.bones[i].a[0], 5);
      expect(b.b[0]).toBeCloseTo(1280 - mask.bones[i].b[0], 5);
      expect(b.b[1]).toBeCloseTo(mask.bones[i].b[1], 5);
      expect(b.width).toBeCloseTo(mask.bones[i].width, 5);
    });
  });

  it("clears as soon as the tracker reports the hand lost", () => {
    publishHandLandmarks(hand);
    expect(handMask(latestHandLandmarks(160)?.landmarks ?? null, BIG)).not.toBeNull();
    publishHandLandmarks(null);
    expect(handMask(latestHandLandmarks(160)?.landmarks ?? null, BIG)).toBeNull();
  });
});

describe("cover rect", () => {
  it("fills the canvas like CSS object-cover", () => {
    const r = coverRect(640, 480, 300, 400); // portrait canvas, landscape video: crops sides
    expect(r.dh).toBeCloseTo(400);
    expect(r.dw).toBeCloseTo(533.33, 1);
    expect(r.dx).toBeCloseTo(-116.67, 1);
    expect(r.dy).toBeCloseTo(0);
  });
});

describe("hand landmark channel", () => {
  afterEach(() => {
    publishHandLandmarks(null);
    vi.useRealTimers();
  });

  it("publishes accepted landmarks and clears them", () => {
    publishHandLandmarks(openHand());
    expect(latestHandLandmarks(1000)?.landmarks).toHaveLength(21);
    publishHandLandmarks(null);
    expect(latestHandLandmarks(1000)).toBeNull();
  });

  it("ignores incomplete hands and treats old samples as no hand", () => {
    publishHandLandmarks(openHand().slice(0, 10));
    expect(latestHandLandmarks(1000)).toBeNull();
    publishHandLandmarks(openHand());
    expect(latestHandLandmarks(-1)).toBeNull();
  });

  it("copies the landmarks so later tracker mutation cannot change them", () => {
    const hand = openHand();
    publishHandLandmarks(hand);
    hand[0].x = 0.9;
    expect(latestHandLandmarks(1000)?.landmarks[0].x).toBe(0.5);
  });
});

describe("dwell arc geometry", () => {
  it("quantises progress so only a bounded set of arcs is cached", async () => {
    const { flatArcGeometry } = await import("./models/sharedAssets");
    expect(flatArcGeometry(0.4, 0.43, 0.49)).toBe(flatArcGeometry(0.4, 0.43, 0.51));
    expect(flatArcGeometry(0.4, 0.43, 0.25)).not.toBe(flatArcGeometry(0.4, 0.43, 0.5));
    expect(flatArcGeometry(0.4, 0.43, 0)).toBe(flatArcGeometry(0.4, 0.43, 1 / 24));
    expect(flatArcGeometry(0.4, 0.43, 2)).toBe(flatArcGeometry(0.4, 0.43, 1));
  });
});
