/**
 * Batch I0 — Free Lab coordinate system and placement rules (owner: Member B).
 *
 * Every physical dimension is DERIVED from Member A's Batch H constants
 * (boardLayout / componentSpecs / breadboardLayout); nothing is redefined.
 * Pure functions, shared by the authoritative state (final validation) and
 * FreeLabScene (drag-preview feedback), so both always agree.
 *
 * Coordinate system (board-local, confirmed by Member A):
 *   +X right · +Y up from the board · +Z toward the viewer
 *   rotation around +Y, counter-clockwise seen from above (three.js rotation.y)
 *   stored placement = { x, z } + quarter turns; Y comes from each model.
 */
import { DIP, HOLE_PITCH, LED, TOGGLE, dipVisualBounds } from "../../scene/models/componentSpecs";
import { TOP_FACE } from "../../scene/models/breadboardLayout";
import type {
  BoardPosition,
  ComponentId,
  FreeLabComponentType,
  FreeLabValidation,
  FreeLabValidationError,
  QuarterTurns,
} from "./types";
import { FREE_LAB_COMPONENT_TYPES, isGateType } from "./ports";

/** Placement grid pitch = breadboard hole pitch (0.1 scene units). */
export const PLACEMENT_GRID = HOLE_PITCH;

/** Supported rotations. */
export const QUARTER_TURNS: readonly QuarterTurns[] = [0, 1, 2, 3];

/**
 * Placement area: a component's whole footprint must lie inside the printed
 * top face of the existing breadboard (board 2.8 × 1.8 minus its rounded edge).
 */
export const PLACEMENT_BOUNDS = {
  minX: -TOP_FACE.width / 2,
  maxX: TOP_FACE.width / 2,
  minZ: -TOP_FACE.depth / 2,
  maxZ: TOP_FACE.depth / 2,
} as const;

/** Footprint on the board plane at rotation 0 (X width × Z depth). */
export interface Footprint {
  readonly width: number;
  readonly depth: number;
}

const GATE_FOOTPRINT: Footprint = {
  width: DIP.body.width, // 0.7
  depth: dipVisualBounds().max[2] - dipVisualBounds().min[2], // 0.372 (pin rows)
};
const SWITCH_FOOTPRINT: Footprint = { width: TOGGLE.housing.width, depth: TOGGLE.housing.depth };
const LED_FOOTPRINT: Footprint = { width: LED.flangeRadius * 2, depth: LED.flangeRadius * 2 };

/** Unrotated footprint of a component type. */
export function footprintOf(type: FreeLabComponentType): Footprint {
  if (isGateType(type)) return GATE_FOOTPRINT;
  return type === "SWITCH" ? SWITCH_FOOTPRINT : LED_FOOTPRINT;
}

/** Quarter turns → radians for three.js `rotation.y`. */
export function quarterTurnsToRadians(rotation: QuarterTurns): number {
  return (rotation * Math.PI) / 2;
}

export function isQuarterTurns(value: unknown): value is QuarterTurns {
  return value === 0 || value === 1 || value === 2 || value === 3;
}

/**
 * Rotate a component-local offset (x, z) by the component's rotation, with
 * the three.js convention: Ry(θ) maps (x, z) → (x cosθ + z sinθ, −x sinθ + z cosθ).
 * Exact for quarter turns (no floating-point drift).
 */
export function rotateOffset(offset: BoardPosition, rotation: QuarterTurns): BoardPosition {
  const { x, z } = offset;
  switch (rotation) {
    case 0:
      return { x, z };
    case 1:
      return { x: z, z: -x };
    case 2:
      return { x: -x, z: -z };
    case 3:
      return { x: -z, z: x };
  }
}

/** A component-local offset → board-local position, after rotation and translation. */
export function localToBoard(
  position: BoardPosition,
  rotation: QuarterTurns,
  localOffset: BoardPosition
): BoardPosition {
  const r = rotateOffset(localOffset, rotation);
  return { x: position.x + r.x, z: position.z + r.z };
}

/** Axis-aligned footprint rectangle on the board plane. */
export interface FootprintRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** The rotated footprint rectangle of a component placed at `position`. */
export function footprintRect(
  type: FreeLabComponentType,
  position: BoardPosition,
  rotation: QuarterTurns
): FootprintRect {
  const f = footprintOf(type);
  const swap = rotation % 2 === 1;
  const halfW = (swap ? f.depth : f.width) / 2;
  const halfD = (swap ? f.width : f.depth) / 2;
  return {
    minX: position.x - halfW,
    maxX: position.x + halfW,
    minZ: position.z - halfD,
    maxZ: position.z + halfD,
  };
}

const EPS = 1e-6;

/** True when the position lies on the 0.1 placement grid. */
export function isOnGrid(position: BoardPosition): boolean {
  const onAxis = (v: number) => Math.abs(v / PLACEMENT_GRID - Math.round(v / PLACEMENT_GRID)) < EPS;
  return onAxis(position.x) && onAxis(position.z);
}

/** Snap a free board-local point to the nearest grid point. */
export function snapToGrid(position: BoardPosition): BoardPosition {
  const snap = (v: number) => {
    const s = Math.round(v / PLACEMENT_GRID) * PLACEMENT_GRID;
    return Math.round(s * 1e6) / 1e6 + 0; // trim float noise, normalise -0
  };
  return { x: snap(position.x), z: snap(position.z) };
}

export function isInsideBounds(rect: FootprintRect): boolean {
  return (
    rect.minX >= PLACEMENT_BOUNDS.minX - EPS &&
    rect.maxX <= PLACEMENT_BOUNDS.maxX + EPS &&
    rect.minZ >= PLACEMENT_BOUNDS.minZ - EPS &&
    rect.maxZ <= PLACEMENT_BOUNDS.maxZ + EPS
  );
}

/** Footprints overlap when their interiors intersect; touching edges is allowed. */
export function rectsOverlap(a: FootprintRect, b: FootprintRect): boolean {
  return a.minX < b.maxX - EPS && b.minX < a.maxX - EPS && a.minZ < b.maxZ - EPS && b.minZ < a.maxZ - EPS;
}

/** The minimal shape placement validation needs. */
export interface PlacementCandidate {
  readonly id: ComponentId;
  readonly type: FreeLabComponentType;
  readonly position: BoardPosition;
  readonly rotation: QuarterTurns;
}

/**
 * Validate one component's placement against the board and the other
 * placed components (a component never collides with itself, so moving or
 * rotating in place is allowed). Used by the authoritative state for final
 * changes and by the scene for live drag-preview feedback.
 */
export function validatePlacement(
  candidate: PlacementCandidate,
  others: readonly PlacementCandidate[]
): FreeLabValidation {
  const errors: FreeLabValidationError[] = [];
  if (!FREE_LAB_COMPONENT_TYPES.includes(candidate.type)) {
    return { ok: false, errors: [{ code: "unknown-type", componentIds: [candidate.id] }] };
  }
  if (!Number.isFinite(candidate.position.x) || !Number.isFinite(candidate.position.z)) {
    return { ok: false, errors: [{ code: "invalid-position", componentIds: [candidate.id] }] };
  }
  if (!isQuarterTurns(candidate.rotation)) {
    errors.push({ code: "invalid-rotation", componentIds: [candidate.id] });
    return { ok: false, errors };
  }
  if (!isOnGrid(candidate.position)) {
    errors.push({ code: "off-grid", componentIds: [candidate.id] });
  }
  const rect = footprintRect(candidate.type, candidate.position, candidate.rotation);
  if (!isInsideBounds(rect)) {
    errors.push({ code: "out-of-bounds", componentIds: [candidate.id] });
  }
  for (const other of others) {
    if (other.id === candidate.id) continue;
    // Others are trusted state (already validated); skip any malformed entry defensively.
    if (!Number.isFinite(other.position.x) || !Number.isFinite(other.position.z)) continue;
    if (rectsOverlap(rect, footprintRect(other.type, other.position, other.rotation))) {
      errors.push({ code: "overlap", componentIds: [candidate.id, other.id] });
    }
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
