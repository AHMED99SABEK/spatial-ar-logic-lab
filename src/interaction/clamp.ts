/**
 * Transform clamping — Member 2. Pure functions keeping the camera-relative
 * workspace inside the usable range (SDD 7.1 Gesture 3: the board must not
 * disappear behind the camera or outside the viewport).
 */

export interface WorkspaceClampBounds {
  /** Camera-relative bounds for the board root origin. */
  x: [min: number, max: number];
  y: [min: number, max: number];
  z: [min: number, max: number];
  /** Yaw clamp for workspace rotation (radians). */
  yaw: [min: number, max: number];
}

export const WORKSPACE_CLAMP_BOUNDS: WorkspaceClampBounds = {
  x: [-2.5, 2.5],
  y: [-1.5, 0.8],
  z: [-6.0, -2.0],
  yaw: [-Math.PI / 3, Math.PI / 3],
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
