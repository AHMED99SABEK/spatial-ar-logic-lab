/**
 * Transform clamping — Member 2. Pure functions keeping the camera-relative
 * workspace inside the usable range (SDD 7.1 Gesture 3: the board must not
 * disappear behind the camera or outside the viewport).
 *
 * Batch A (A02 requirement 8): the bounds below are derived from the
 * DEFAULT_CAMERA projection (0, 4.4, 0.5 looking at the workspace home, fov
 * 50) — the board's usable content (sockets, staging, switches, LED) must
 * stay inside the viewport at the narrowest phone portrait aspect (~0.42)
 * for EVERY pose reachable by repositioning. Origin-only clamping was
 * insufficient: the old generous range let a repositioned board drift far
 * enough that a third of the content sat off-screen. The reposition range
 * is deliberately modest: the fixed camera pose means moving the board
 * sideways trades board visibility for view angle, so ±0.15 / ±0.15 /
 * ±0.1 (x/z/yaw) keeps the full usable content visible while still
 * allowing deliberate adjustment around home.
 */

import { BOARD } from "../scene/boardLayout";

export interface WorkspaceClampBounds {
  /** Camera-relative bounds for the board root origin. */
  x: [min: number, max: number];
  y: [min: number, max: number];
  z: [min: number, max: number];
  /** Yaw clamp for workspace rotation (radians). */
  yaw: [min: number, max: number];
}

export const WORKSPACE_CLAMP_BOUNDS: WorkspaceClampBounds = {
  x: [-0.15, 0.15],
  y: [-0.9, -0.7],
  z: [-4.15, -3.85],
  yaw: [-Math.PI / 24, Math.PI / 24],
};

export interface WorkspaceTransform {
  position: [number, number, number];
  yaw: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampWorkspaceTransform(
  transform: WorkspaceTransform,
  bounds: WorkspaceClampBounds = WORKSPACE_CLAMP_BOUNDS
): WorkspaceTransform {
  return {
    position: [
      clamp(transform.position[0], bounds.x[0], bounds.x[1]),
      clamp(transform.position[1], bounds.y[0], bounds.y[1]),
      clamp(transform.position[2], bounds.z[0], bounds.z[1]),
    ],
    yaw: clamp(transform.yaw, bounds.yaw[0], bounds.yaw[1]),
  };
}

/** Half-extents of the board INCLUDING the perimeter handle ring
 *  (WorkspaceHandle: board size + 0.35 margin + corner zones). */
export const BOARD_HALF_EXTENT = {
  x: (BOARD.width + 0.35) / 2,
  z: (BOARD.height + 0.35) / 2,
} as const;

/** Vertical NDC band the projected board must stay inside to remain usable
 *  on screen (HUD bands cover the margins above/below). */
export const VISIBLE_NDC_BAND: readonly [min: number, max: number] = [-0.92, 0.92];

/**
 * True when the workspace's ORIGIN is already inside the clamp bounds —
 * i.e. `clampWorkspaceTransform` is the identity for it. Hosts use this to
 * decide whether a scene-reported transform needs normalization (A02
 * requirement 7: the renderer's eased state may transiently overshoot).
 */
export function workspaceWithinBounds(
  transform: WorkspaceTransform,
  bounds: WorkspaceClampBounds = WORKSPACE_CLAMP_BOUNDS
): boolean {
  const clamped = clampWorkspaceTransform(transform, bounds);
  return (
    clamped.position[0] === transform.position[0] &&
    clamped.position[1] === transform.position[1] &&
    clamped.position[2] === transform.position[2] &&
    clamped.yaw === transform.yaw
  );
}

/** Constrain a dragged component to a generous envelope around the board
 *  workspace. The y-range must include BOTH the staging height (~0.35) and
 *  the socket height (~-0.6 in world space), otherwise a geometrically
 *  correct drag can never reach snap range. */
export const COMPONENT_Y_RANGE: readonly [min: number, max: number] = [-1.5, 3.0];

export function clampComponentPosition(
  position: readonly [number, number, number],
  _planeY: number,
  limit: number = 6
): [number, number, number] {
  return [
    clamp(position[0], -limit, limit),
    clamp(position[1], COMPONENT_Y_RANGE[0], COMPONENT_Y_RANGE[1]),
    clamp(position[2], -limit, limit),
  ];
}
