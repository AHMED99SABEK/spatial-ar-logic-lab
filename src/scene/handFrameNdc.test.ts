/**
 * G-2 / D027 regression tests: hand-frame coordinate mapping from the
 * video frame to the interactive viewport.
 *
 * G-2 root cause: the InteractionFrame contract documents normalizedPointer
 * as [0,1] origin top-left (what the recognizer emits, per MediaPipe), but
 * the SceneController consumes viewport NDC [-1,1] y-up (matching
 * SceneBridge's pointer conversion at source). Raw hand frames therefore
 * raycast to a different screen region than the reticle showed — pinch-grab
 * missed gates.
 *
 * D027 extension: the video frame and the viewport also differ by the
 * object-cover CROP (a landscape camera in a portrait viewport shows only
 * the middle of the x axis) and by front-camera MIRRORING. handViewport.ts
 * owns the full mapping; the reticle and the interaction ray share it, so
 * the visible cursor always sits on the raycast's screen position.
 */

import { describe, expect, it } from "vitest";
import {
  handFrameToViewport,
  viewportToNdc,
  videoCropsHorizontally,
  type ViewportMapping,
} from "./handViewport";

/** No crop, no mirror: 16:9 video in a 16:9 viewport (desktop default). */
const IDENTITY: ViewportMapping = {
  mirrored: false,
  videoWidth: 1280,
  videoHeight: 720,
  viewportWidth: 1280,
  viewportHeight: 720,
};

/** Portrait phone with a 16:9 landscape camera: x is cropped ~21%. */
const PORTRAIT_CROP: ViewportMapping = {
  mirrored: false,
  videoWidth: 1280,
  videoHeight: 720,
  viewportWidth: 390,
  viewportHeight: 720,
};

/** Portrait phone, front camera: crop + mirror. */
const PORTRAIT_CROP_MIRRORED: ViewportMapping = {
  ...PORTRAIT_CROP,
  mirrored: true,
};

/** The full hand-frame pipeline used at LabScene's emitter boundary. */
function handFrameToNdc(
  point: { x: number; y: number },
  mapping: ViewportMapping
) {
  return viewportToNdc(handFrameToViewport(point, mapping));
}

describe("G-2: [0,1]→NDC base conversion (no crop/mirror)", () => {
  it("screen center maps to NDC center", () => {
    const out = handFrameToNdc({ x: 0.5, y: 0.5 }, IDENTITY);
    expect(out.x).toBe(0);
    expect(Math.abs(out.y)).toBe(0); // -(0) may be -0
  });

  it("top-left of the video maps to NDC (-1, +1)", () => {
    const out = handFrameToNdc({ x: 0, y: 0 }, IDENTITY);
    expect(out).toEqual({ x: -1, y: 1 });
  });

  it("bottom-right maps to NDC (+1, -1) — y inversion is the critical half", () => {
    const out = handFrameToNdc({ x: 1, y: 1 }, IDENTITY);
    expect(out).toEqual({ x: 1, y: -1 });
  });

  it("the G-2 repro case: hand at video (0.25, 0.25) must NOT stay at NDC (0.25, 0.25)", () => {
    const out = handFrameToNdc({ x: 0.25, y: 0.25 }, IDENTITY);
    expect(out).toEqual({ x: -0.5, y: 0.5 });
    expect(out).not.toEqual({ x: 0.25, y: 0.25 });
  });

  it("round-trip: gate at known viewport NDC is reachable by a hand at the matching video point", () => {
    // A gate rendered at screen (346, 423) of a 390×720 canvas sits at
    // viewport fraction (0.887, 0.587). With a 1:1 mapping (no crop), the
    // hand must be at the SAME fractions to raycast at the same NDC.
    const viewportFrac = { x: 346 / 390, y: 423 / 720 };
    const hand = handFrameToNdc(viewportFrac, IDENTITY);
    expect(hand.x).toBeCloseTo((346 / 390) * 2 - 1, 10);
    expect(hand.y).toBeCloseTo(-((423 / 720) * 2 - 1), 10);
  });
});

describe("D027: object-cover crop mapping", () => {
  it("portrait phone with landscape camera crops x, not y", () => {
    expect(videoCropsHorizontally(PORTRAIT_CROP)).toBe(true);
    expect(videoCropsHorizontally(IDENTITY)).toBe(false);
  });

  it("video center is still viewport center under crop", () => {
    const out = handFrameToViewport({ x: 0.5, y: 0.5 }, PORTRAIT_CROP);
    expect(out).toEqual({ x: 0.5, y: 0.5 });
  });

  it("video x=0 (left edge of the SENSOR) is cropped off-screen in portrait", () => {
    const out = handFrameToViewport({ x: 0, y: 0.5 }, PORTRAIT_CROP);
    // 16:9 video in 390:720 viewport: visible x fraction = (390/720)/(1280/720) ≈ 0.305
    expect(out.x).toBeCloseTo(0.5 - 0.305 / 2, 2); // ≈ 0.347, NOT 0
    expect(out.y).toBe(0.5);
  });

  it("the OLD buggy behavior (raw x passed as viewport x) points ~15% of the screen away", () => {
    const buggy = 0; // raw video-x used as viewport-x directly
    const correct = handFrameToViewport({ x: 0, y: 0.5 }, PORTRAIT_CROP).x;
    expect(Math.abs(correct - buggy)).toBeGreaterThan(0.3);
  });

  it("y maps 1:1 when the video is wider than the viewport (no vertical crop)", () => {
    const out = handFrameToViewport({ x: 0.5, y: 0 }, PORTRAIT_CROP);
    expect(out.y).toBe(0);
    const out2 = handFrameToViewport({ x: 0.5, y: 1 }, PORTRAIT_CROP);
    expect(out2.y).toBe(1);
  });
});

describe("D027: front-camera mirroring", () => {
  it("mirror flips the MAPPED x, not the raw sensor x (crop first, then flip)", () => {
    const unmirrored = handFrameToViewport({ x: 0.8, y: 0.5 }, PORTRAIT_CROP);
    const mirrored = handFrameToViewport({ x: 0.8, y: 0.5 }, PORTRAIT_CROP_MIRRORED);
    expect(mirrored.x).toBeCloseTo(1 - unmirrored.x, 10);
    expect(mirrored.y).toBe(unmirrored.y);
  });

  it("video center stays centered under mirror + crop", () => {
    const out = handFrameToViewport({ x: 0.5, y: 0.5 }, PORTRAIT_CROP_MIRRORED);
    expect(out).toEqual({ x: 0.5, y: 0.5 });
  });

  it("reticle and interaction ray use the same helper: identical output for identical input", () => {
    // HandReticle renders handFrameToViewport(...)*100% as CSS left/top;
    // LabScene raycasts viewportToNdc(handFrameToViewport(...)). The cursor
    // is under the raycast by construction when both call this module.
    const frame = { x: 0.25, y: 0.75 };
    const reticlePos = handFrameToViewport(frame, PORTRAIT_CROP_MIRRORED);
    const rayNdc = viewportToNdc(reticlePos);
    // Ray NDC should correspond to the same viewport fractions:
    expect(rayNdc.x).toBeCloseTo(reticlePos.x * 2 - 1, 10);
    expect(rayNdc.y).toBeCloseTo(-(reticlePos.y * 2 - 1), 10);
  });
});
