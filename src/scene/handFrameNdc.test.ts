/**
 * G-2 regression tests (GUI_UX_REPORT): hand-frame coordinate conversion
 * at the LabScene boundary.
 *
 * Root cause: the InteractionFrame contract documents normalizedPointer
 * as [0,1] origin top-left (what the recognizer emits, per MediaPipe), but
 * the SceneController consumes NDC [-1,1] y-up (matching SceneBridge's
 * pointer conversion at source). Raw hand frames therefore raycast to a
 * different screen region than the reticle showed — pinch-grab missed
 * gates. LabScene converts hand frames [0,1]→NDC before the controller;
 * pointer frames arrive pre-converted and pass through.
 */

import { describe, expect, it } from "vitest";

/**
 * The conversion applied in LabScene's handFrameEmitterRef handler,
 * extracted here so the regression pins the exact math.
 */
export function handFrameToNdc(frame: {
  source: "hand" | "pointer";
  normalizedPointer: { x: number; y: number };
}) {
  if (frame.source !== "hand") return frame;
  return {
    ...frame,
    normalizedPointer: {
      x: frame.normalizedPointer.x * 2 - 1,
      y: -(frame.normalizedPointer.y * 2 - 1),
    },
  };
}

describe("hand-frame [0,1]→NDC conversion (G-2)", () => {
  it("screen center maps to NDC center", () => {
    const out = handFrameToNdc({ source: "hand", normalizedPointer: { x: 0.5, y: 0.5 } });
    expect(out.normalizedPointer.x).toBe(0);
    expect(Math.abs(out.normalizedPointer.y)).toBe(0); // -(0) may be -0
  });

  it("top-left of the screen maps to NDC (-1, +1)", () => {
    const out = handFrameToNdc({ source: "hand", normalizedPointer: { x: 0, y: 0 } });
    expect(out.normalizedPointer).toEqual({ x: -1, y: 1 });
  });

  it("bottom-right maps to NDC (+1, -1) — y inversion is the critical half", () => {
    const out = handFrameToNdc({ source: "hand", normalizedPointer: { x: 1, y: 1 } });
    expect(out.normalizedPointer).toEqual({ x: 1, y: -1 });
  });

  it("the G-2 repro case: hand at screen (0.25, 0.25) must NOT stay at NDC (0.25, 0.25)", () => {
    // Previously the raw frame reached the controller unchanged, so the
    // ray pointed at NDC (0.25, 0.25) — lower-right of center — while the
    // user's hand was upper-left. The conversion must move it to the
    // correct upper-left NDC.
    const out = handFrameToNdc({ source: "hand", normalizedPointer: { x: 0.25, y: 0.25 } });
    expect(out.normalizedPointer).toEqual({ x: -0.5, y: 0.5 });
    expect(out.normalizedPointer).not.toEqual({ x: 0.25, y: 0.25 });
  });

  it("pointer frames pass through unchanged (already NDC from SceneBridge)", () => {
    const frame = { source: "pointer" as const, normalizedPointer: { x: 0.25, y: -0.75 } };
    expect(handFrameToNdc(frame)).toBe(frame);
  });

  it("round-trip: gate at known NDC is reachable by a hand at the matching screen point", () => {
    // A gate rendered at screen (346, 423) of a 390×720 canvas sits at
    // screen fraction (0.887, 0.587). A pinch there must raycast at the
    // same NDC the pointer path would produce for that pixel.
    const screenFrac = { x: 346 / 390, y: 423 / 720 };
    const hand = handFrameToNdc({ source: "hand", normalizedPointer: screenFrac });
    const pointerEquivalent = {
      x: (346 / 390) * 2 - 1,
      y: -((423 / 720) * 2 - 1),
    };
    expect(hand.normalizedPointer.x).toBeCloseTo(pointerEquivalent.x, 10);
    expect(hand.normalizedPointer.y).toBeCloseTo(pointerEquivalent.y, 10);
  });
});
