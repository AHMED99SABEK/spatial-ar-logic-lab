import { afterEach, describe, expect, it, vi } from "vitest";
import { handFrameToViewport } from "./handViewport";
import { HAND_BONES, MASK_MARGIN_PX, PALM_OUTLINE, coverRect, handMask } from "./handOcclusion";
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
