/**
 * Batch I3 — Free Lab camera framing (owner: Member A).
 *
 * Same fixed camera pose and tilted workspace as the Guided Lab (so the
 * Batch H models, lighting and hand mapping behave identically); only the
 * vertical fov adapts so the whole breadboard plus floating labels fills
 * the scene pane in portrait, landscape and desktop. Free Lab's DOM panels
 * sit beside or below the canvas, never over it, so the insets are small.
 */
import * as THREE from "three";
import { BOARD, WORKSPACE_HOME, WORKSPACE_TILT_RAD } from "../../scene/boardLayout";
import { DEFAULT_FOV, MAX_FOV, MIN_FOV, makeFramedCamera } from "../../scene/cameraFraming";

/** Pixel margin kept free around the board in the scene pane. */
export const FRAME_MARGIN_PX = 10;
/** Highest floating label above the board plane (switch tag). */
const LABEL_TOP_Y = 0.5;

/** Board-local points that must stay visible: board corners + label tops. */
export function freeLabEnvelope(): [number, number, number][] {
  const hx = BOARD.width / 2 + 0.04;
  const hz = BOARD.height / 2 + 0.04;
  const corners: [number, number][] = [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]];
  return corners.flatMap(([x, z]) => [
    [x, 0, z] as [number, number, number],
    [x, LABEL_TOP_Y, z] as [number, number, number],
  ]);
}

function workspaceMatrix(): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...WORKSPACE_HOME),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(WORKSPACE_TILT_RAD, 0, 0, "YXZ")),
    new THREE.Vector3(1, 1, 1)
  );
}

export function freeLabEnvelopeFits(fov: number, width: number, height: number): boolean {
  const cam = makeFramedCamera(fov, width / height);
  const matrix = workspaceMatrix();
  const xMax = 1 - (2 * FRAME_MARGIN_PX) / width;
  const yMax = 1 - (2 * FRAME_MARGIN_PX) / height;
  const v = new THREE.Vector3();
  return freeLabEnvelope().every((p) => {
    v.set(p[0], p[1], p[2]).applyMatrix4(matrix).project(cam);
    return Math.abs(v.x) <= xMax && Math.abs(v.y) <= yMax;
  });
}

/** Smallest fov (largest board) that keeps the whole envelope in the pane. */
export function freeLabFramingFov(width: number, height: number): number {
  if (!(width > 0 && height > 0)) return DEFAULT_FOV;
  if (freeLabEnvelopeFits(MIN_FOV, width, height)) return MIN_FOV;
  if (!freeLabEnvelopeFits(MAX_FOV, width, height)) return MAX_FOV;
  let lo = MIN_FOV;
  let hi = MAX_FOV;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (freeLabEnvelopeFits(mid, width, height)) hi = mid;
    else lo = mid;
  }
  return Math.ceil(hi * 100) / 100;
}
