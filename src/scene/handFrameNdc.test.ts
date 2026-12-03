/**
 * Hand-frame → viewport mapping tests (Q012 P0 rewrite).
 *
 * G-2 root cause: InteractionFrame.normalizedPointer is [0,1] origin
 * top-left (MediaPipe convention), but SceneController consumes viewport
 * NDC [-1,1] y-up. handViewport.ts owns the full mapping.
 *
 * Q012 correction: the D027 formula MULTIPLIED by the visible fraction,
 * which compresses cropped-out sensor points back inside the viewport.
 * object-cover EXPANDS the visible band, so sensor deltas must be DIVIDED
 * by the fraction. The cases below are computed independently as pixel
 * projections (expected = (px - vw/2)/vw …), not from the implementation.
 */

import { describe, expect, it } from "vitest";
import {
  handFrameToViewport,
  hasValidDimensions,
  isWithinViewport,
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

/** Portrait video in a landscape viewport: y is cropped instead. */
const LANDSCAPE_CROP: ViewportMapping = {
  mirrored: false,
  videoWidth: 720,
  videoHeight: 1280,
  viewportWidth: 844,
  viewportHeight: 390,
};

/** Independent pixel-projection oracle: video fraction → rendered CSS
 * pixel (UNIFORM cover scale = max of the two ratios) → viewport
 * fraction. Avoids copying the implementation's normalized math. */
function coverScale(m: ViewportMapping): number {
  return Math.max(
    m.viewportWidth / m.videoWidth,
    m.viewportHeight / m.videoHeight
  );
}

function expectedViewportX(videoX: number, m: ViewportMapping): number {
  const scale = coverScale(m);
  const renderedX = videoX * m.videoWidth * scale;
  const offset = (m.videoWidth * scale - m.viewportWidth) / 2;
  return (renderedX - offset) / m.viewportWidth;
}

function expectedViewportY(videoY: number, m: ViewportMapping): number {
  const scale = coverScale(m);
  const renderedY = videoY * m.videoHeight * scale;
  const offset = (m.videoHeight * scale - m.viewportHeight) / 2;
  return (renderedY - offset) / m.viewportHeight;
}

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

  it("identity mapping is 1:1 (no crop, no mirror)", () => {
    const out = handFrameToViewport({ x: 0.25, y: 0.75 }, IDENTITY);
    expect(out).toEqual({ x: 0.25, y: 0.75 });
  });
});

describe("Q012 P0: object-cover crop — DIVIDE by the visible fraction", () => {
  it("portrait phone with landscape camera crops x, not y", () => {
    expect(videoCropsHorizontally(PORTRAIT_CROP)).toBe(true);
    expect(videoCropsHorizontally(IDENTITY)).toBe(false);
  });

  it("reviewer's case: 1280×720 video in 390×720 viewport, sensor x=0.34765625 → viewport x=0", () => {
    // The left crop edge of the visible band: (0.34765625 - 0.5) * 1280 *
    // (390/1280) / 390 + 0.5 = -0.15234375 * 390 / 390 + 0.5… independently:
    // the visible band is [0.5 - 390/(2·1280), 0.5 + 390/(2·1280)] of the
    // sensor, i.e. x=0.34765625 projects to CSS pixel 0 = viewport 0.
    const out = handFrameToViewport({ x: 0.34765625, y: 0.5 }, PORTRAIT_CROP);
    expect(out.x).toBeCloseTo(0, 10);
    expect(out.y).toBeCloseTo(0.5, 10);
  });

  it("reviewer's case: sensor x=0.65234375 (right crop edge) → viewport x=1", () => {
    const out = handFrameToViewport({ x: 0.65234375, y: 0.5 }, PORTRAIT_CROP);
    expect(out.x).toBeCloseTo(1, 10);
  });

  it("reviewer's case: sensor x=0 maps OUTSIDE the viewport (≈ -1.141)", () => {
    const out = handFrameToViewport({ x: 0, y: 0.5 }, PORTRAIT_CROP);
    // Rendered width 1280, centered crop hides (1280-390)/2 = 445 px per
    // side → sensor x=0 is 445/390 ≈ 1.141 viewport-widths off-canvas.
    expect(out.x).toBeCloseTo(-445 / 390, 10);
    expect(isWithinViewport(out)).toBe(false);
  });

  it("cropped-out points are NOT clamped into [0,1]", () => {
    const left = handFrameToViewport({ x: 0, y: 0.5 }, PORTRAIT_CROP);
    const right = handFrameToViewport({ x: 1, y: 0.5 }, PORTRAIT_CROP);
    expect(left.x).toBeLessThan(0);
    expect(right.x).toBeGreaterThan(1);
  });

  it("matches the independent pixel-projection oracle across the band", () => {
    for (const videoX of [0.2, 0.34765625, 0.5, 0.65234375, 0.8]) {
      const out = handFrameToViewport({ x: videoX, y: 0.5 }, PORTRAIT_CROP);
      expect(out.x).toBeCloseTo(expectedViewportX(videoX, PORTRAIT_CROP), 10);
    }
  });

  it("vertical crop case: 720×1280 video in 844×390 viewport crops y", () => {
    expect(videoCropsHorizontally(LANDSCAPE_CROP)).toBe(false);
    // Rendered height 1280·(844/720) ≈ 1500.4; the visible band is sensor
    // y ∈ [0.370, 0.630], so 0.34765625 is already cropped off-screen.
    const topY = expectedViewportY(0.34765625, LANDSCAPE_CROP);
    const top = handFrameToViewport({ x: 0.5, y: 0.34765625 }, LANDSCAPE_CROP);
    expect(top.y).toBeCloseTo(topY, 10);
    expect(top.y).toBeLessThan(0);
    const below = handFrameToViewport({ x: 0.5, y: 0.15 }, LANDSCAPE_CROP);
    expect(below.y).toBeCloseTo(expectedViewportY(0.15, LANDSCAPE_CROP), 10);
    expect(isWithinViewport(below)).toBe(false);
    expect(below.x).toBeCloseTo(0.5, 10); // x uncropped: 1:1
  });

  it("the OLD D027 multiply formula is wrong: it compresses sensor 0 → ≈0.347 instead of −1.141", () => {
    const buggy = (0 - 0.5) * (390 / 1280) + 0.5; // old formula
    const correct = handFrameToViewport({ x: 0, y: 0.5 }, PORTRAIT_CROP).x;
    expect(buggy).toBeCloseTo(0.34765625, 6);
    expect(correct).toBeCloseTo(-445 / 390, 6);
  });
});

describe("Q012 P0: front-camera mirroring (applied AFTER crop mapping)", () => {
  it("mirror flips the MAPPED x: sensor 0.65234375 (right crop edge) → viewport 0 when mirrored", () => {
    const out = handFrameToViewport(
      { x: 0.65234375, y: 0.5 },
      PORTRAIT_CROP_MIRRORED
    );
    expect(out.x).toBeCloseTo(0, 10);
  });

  it("mirror maps mirrored out-of-band sensor points outside the viewport too", () => {
    const out = handFrameToViewport({ x: 0, y: 0.5 }, PORTRAIT_CROP_MIRRORED);
    expect(out.x).toBeCloseTo(1 + 445 / 390, 6);
    expect(isWithinViewport(out)).toBe(false);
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
    expect(rayNdc.x).toBeCloseTo(reticlePos.x * 2 - 1, 10);
    expect(rayNdc.y).toBeCloseTo(-(reticlePos.y * 2 - 1), 10);
  });
});

describe("Q012 P0: invalid geometry and viewport-bounds guards", () => {
  it("unready video metadata (0×0) passes coordinates through instead of producing NaN", () => {
    const m: ViewportMapping = {
      mirrored: false,
      videoWidth: 0,
      videoHeight: 0,
      viewportWidth: 390,
      viewportHeight: 720,
    };
    expect(hasValidDimensions(m)).toBe(false);
    const out = handFrameToViewport({ x: 0.25, y: 0.25 }, m);
    expect(out).toEqual({ x: 0.25, y: 0.25 });
    expect(Number.isFinite(out.x)).toBe(true);
  });

  it("unready viewport (0 height) also passes through; mirror still applies", () => {
    const m: ViewportMapping = {
      mirrored: true,
      videoWidth: 1280,
      videoHeight: 720,
      viewportWidth: 0,
      viewportHeight: 0,
    };
    const out = handFrameToViewport({ x: 0.25, y: 0.25 }, m);
    expect(out).toEqual({ x: 0.75, y: 0.25 });
  });

  it("isWithinViewport flags the edges inclusively and rejects out-of-band points", () => {
    expect(isWithinViewport({ x: 0, y: 1 })).toBe(true);
    expect(isWithinViewport({ x: -0.001, y: 0.5 })).toBe(false);
    expect(isWithinViewport({ x: 0.5, y: 1.001 })).toBe(false);
  });
});
