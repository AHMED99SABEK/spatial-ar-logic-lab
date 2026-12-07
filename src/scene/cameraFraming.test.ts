/**
 * G02 regression tests — responsive camera framing.
 *
 * Reported defects (verified in the browser at the G01 checkpoint):
 *  - A/B switches clipped on narrow phones (fixed fov 50 at 390×844);
 *  - the board unnecessarily small on desktop (fixed fov 50 at 1280×720).
 * The framing keeps the camera POSE fixed and adapts only the fov, so the
 * clamp bounds and interaction math (which raycast through the live
 * camera) remain valid.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  DEFAULT_FOV,
  MAX_FOV,
  MIN_FOV,
  envelopeFits,
  framingFov,
  makeFramedCamera,
} from "./cameraFraming";
import { BOARD, SWITCH_A_POS, SWITCH_B_POS, WORKSPACE_HOME, WORKSPACE_TILT_RAD } from "./boardLayout";

const VIEWPORTS = {
  portrait: [390, 844],
  landscape: [844, 390],
  desktop: [1280, 720],
} as const;

function boardMatrix(): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...WORKSPACE_HOME),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(WORKSPACE_TILT_RAD, 0, 0, "YXZ")),
    new THREE.Vector3(1, 1, 1)
  );
}

function ndc(local: readonly [number, number, number], fov: number, w: number, h: number) {
  return new THREE.Vector3(...local).applyMatrix4(boardMatrix()).project(makeFramedCamera(fov, w / h));
}

/** Projected board width as a fraction of the viewport width. */
function boardWidthShare(fov: number, w: number, h: number): number {
  const left = ndc([-BOARD.width / 2, 0, BOARD.height / 2], fov, w, h);
  const right = ndc([BOARD.width / 2, 0, BOARD.height / 2], fov, w, h);
  return (right.x - left.x) / 2;
}

describe("G02: responsive camera framing", () => {
  it("reproduces the original defects at the fixed fov 50", () => {
    const [pw, ph] = VIEWPORTS.portrait;
    expect(envelopeFits(DEFAULT_FOV, pw, ph)).toBe(false);
    const [dw, dh] = VIEWPORTS.desktop;
    expect(boardWidthShare(DEFAULT_FOV, dw, dh)).toBeLessThan(0.36);
  });

  for (const [name, [w, h]] of Object.entries(VIEWPORTS)) {
    it(`${name} ${w}×${h}: the whole content envelope fits the HUD-free area`, () => {
      const fov = framingFov(w, h);
      expect(fov).toBeGreaterThanOrEqual(MIN_FOV);
      expect(fov).toBeLessThan(MAX_FOV);
      expect(envelopeFits(fov, w, h)).toBe(true);
    });

    it(`${name} ${w}×${h}: both A/B switches project inside the viewport`, () => {
      const fov = framingFov(w, h);
      for (const pos of [SWITCH_A_POS, SWITCH_B_POS]) {
        const p = ndc([pos[0] - 0.25, 0.3, pos[2]], fov, w, h);
        expect(Math.abs(p.x)).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
      }
    });
  }

  it("desktop: the board is substantially larger than with the fixed fov", () => {
    const [w, h] = VIEWPORTS.desktop;
    expect(boardWidthShare(framingFov(w, h), w, h)).toBeGreaterThan(boardWidthShare(DEFAULT_FOV, w, h) * 1.3);
  });

  it("framing is the tightest fit (a slightly smaller fov no longer fits)", () => {
    const [w, h] = VIEWPORTS.desktop;
    const fov = framingFov(w, h);
    if (fov > MIN_FOV) expect(envelopeFits(fov - 0.5, w, h)).toBe(false);
  });

  it("degenerate sizes fall back to the default fov (canvas not laid out yet)", () => {
    expect(framingFov(0, 0)).toBe(DEFAULT_FOV);
    expect(framingFov(300, 0)).toBe(DEFAULT_FOV);
  });
});
