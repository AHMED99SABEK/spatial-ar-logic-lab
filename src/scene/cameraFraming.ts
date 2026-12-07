/**
 * G02: responsive camera framing.
 *
 * The camera POSE stays fixed (DEFAULT_CAMERA looking at the workspace
 * home — the clamp bounds and projection tests depend on it); only the
 * vertical field of view adapts to the canvas size so the board, the A/B
 * switches and the inventory tray fill the area left free by the DOM HUD:
 *  - wide desktop: a narrower fov → the board is no longer tiny;
 *  - narrow portrait: a wider fov → the switches are no longer clipped.
 *
 * Interaction stays synchronized automatically: hit testing and drag
 * mapping raycast through the live camera (raycaster.setFromCamera), so
 * the projection used for picking is always the rendered projection.
 */
import * as THREE from "three";
import {
  BOARD,
  SWITCH_A_POS,
  SWITCH_B_POS,
  LED_POS,
  TRAY_PAD_SIZE,
  TRAY_Y,
  WORKSPACE_HOME,
  WORKSPACE_TILT_RAD,
  trayLayoutForAspect,
} from "./boardLayout";

export const DEFAULT_CAMERA: readonly [number, number, number] = [0, 4.4, 0.5];
export const DEFAULT_FOV = 50;
export const MIN_FOV = 24;
export const MAX_FOV = 78;

/** Pixel insets the DOM HUD covers on each side of the canvas. */
export interface HudInsets {
  top: number;
  bottom: number;
  side: number;
}

/**
 * HUD coverage per viewport class (measured from the live layout):
 *  - portrait phones: toolbar + status pills + step card on top; the
 *    collapsed Build dock + tutor button at the bottom;
 *  - short landscape phones: thin toolbar on top; compact dock bottom-left;
 *  - desktop / tablet: toolbar on top; dock in the bottom-left corner.
 */
export function hudInsetsFor(width: number, height: number): HudInsets {
  const aspect = width / height;
  if (aspect < 0.75) return { top: 150, bottom: 175, side: 6 };
  if (height < 520) return { top: 64, bottom: 120, side: 16 };
  return { top: 96, bottom: 56, side: Math.round(width * 0.12) };
}

/** Board-local points that must stay visible (content envelope). */
export function contentEnvelope(aspect: number): [number, number, number][] {
  const hx = BOARD.width / 2 + 0.2;
  const hz = BOARD.height / 2 + 0.2;
  const points: [number, number, number][] = [
    [-hx, 0, -hz], [hx, 0, -hz], [-hx, 0, hz], [hx, 0, hz],
    // A/B switches (bat + value label above them) and the output LED.
    [SWITCH_A_POS[0] - 0.25, 0.55, SWITCH_A_POS[2]],
    [SWITCH_B_POS[0] - 0.25, 0.55, SWITCH_B_POS[2]],
    [SWITCH_A_POS[0] - 0.25, 0, SWITCH_A_POS[2] + 0.25],
    [LED_POS[0], 0.55, LED_POS[2]],
  ];
  const tray = trayLayoutForAspect(aspect);
  for (const slot of [tray.slotAnd, tray.slotXor]) {
    const px = TRAY_PAD_SIZE.width / 2;
    const pz = TRAY_PAD_SIZE.depth / 2;
    points.push(
      [slot[0] - px, 0, slot[2] - pz], [slot[0] + px, 0, slot[2] - pz],
      // Captions / tray title in front of the pad.
      [slot[0] - px, 0, slot[2] + pz + 0.45], [slot[0] + px, 0, slot[2] + pz + 0.45],
      // Chip name label above the chip.
      [slot[0], TRAY_Y + 0.55, slot[2]]
    );
  }
  return points;
}

function boardMatrix(): THREE.Matrix4 {
  const euler = new THREE.Euler(WORKSPACE_TILT_RAD, 0, 0, "YXZ");
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...WORKSPACE_HOME),
    new THREE.Quaternion().setFromEuler(euler),
    new THREE.Vector3(1, 1, 1)
  );
}

export function makeFramedCamera(fov: number, aspect: number): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 50);
  cam.position.set(...DEFAULT_CAMERA);
  cam.lookAt(...WORKSPACE_HOME);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

/** True when every envelope point projects inside the free NDC rectangle. */
export function envelopeFits(
  fov: number,
  width: number,
  height: number,
  insets: HudInsets = hudInsetsFor(width, height)
): boolean {
  const aspect = width / height;
  const cam = makeFramedCamera(fov, aspect);
  const matrix = boardMatrix();
  const xMax = 1 - (2 * insets.side) / width;
  const yMax = 1 - (2 * insets.top) / height;
  const yMin = -1 + (2 * insets.bottom) / height;
  const v = new THREE.Vector3();
  return contentEnvelope(aspect).every((p) => {
    v.set(p[0], p[1], p[2]).applyMatrix4(matrix).project(cam);
    return Math.abs(v.x) <= xMax && v.y <= yMax && v.y >= yMin;
  });
}

/**
 * Smallest vertical fov (largest board on screen) whose projection keeps
 * the whole content envelope inside the HUD-free area. Falls back to
 * MAX_FOV when even that cannot fit (extreme aspect ratios).
 */
export function framingFov(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return DEFAULT_FOV;
  const insets = hudInsetsFor(width, height);
  if (envelopeFits(MIN_FOV, width, height, insets)) return MIN_FOV;
  if (!envelopeFits(MAX_FOV, width, height, insets)) return MAX_FOV;
  let lo = MIN_FOV;
  let hi = MAX_FOV;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (envelopeFits(mid, width, height, insets)) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 100) / 100;
}
