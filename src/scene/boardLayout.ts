/**
 * Procedural board layout — Member 2. Single source for board dimensions,
 * socket anchors, staging positions and trace endpoints so the R3F view and
 * the interaction math can never disagree about geometry.
 *
 * Usability pass (Q008): socket labels and the workspace pose live here so
 * the 3D view and the interaction math stay derived from one source.
 */

import type { SocketAnchor } from "../interaction/snap";

/** Board plane local coordinates. Board spans x ∈ [-1.4, 1.4], z ∈ [-0.9, 0.9]. */
export const BOARD = {
  width: 2.8,
  height: 1.8,
  thickness: 0.12,
} as const;

export const BOARD_PLANE_Y = 0;

/**
 * Workspace pose (Q008 usability pass): the board is flatter than the old
 * −0.55 desk tilt so a raised camera views the surface at ~35°, giving the
 * board a tall visible band instead of a grazing sliver. LabScene's camera
 * (0, 4.4, 0.5) + this tilt = 35° view onto the board surface with the full
 * board and staging area inside the visible mobile viewport.
 */
export const WORKSPACE_TILT_RAD = -0.25;
export const WORKSPACE_HOME: readonly [number, number, number] = [0, -0.8, -4];

/** Sockets along the board's center line, spaced for clear touch targets. */
export const SOCKET_ANCHORS: readonly SocketAnchor[] = [
  {
    socketId: "gate_slot_1",
    position: [-0.65, BOARD_PLANE_Y + BOARD.thickness / 2 + 0.18, 0],
    allowedYaw: 0,
    label: "AND — Slot 1",
  },
  {
    socketId: "gate_slot_2",
    position: [0.75, BOARD_PLANE_Y + BOARD.thickness / 2 + 0.18, 0],
    allowedYaw: 0,
    label: "XOR — Slot 2",
  },
] as readonly (SocketAnchor & { label: string })[];

/** Human-readable label per socket, for the board overlay. */
export const SOCKET_LABELS: Readonly<Record<string, string>> = {
  gate_slot_1: "AND — Slot 1",
  gate_slot_2: "XOR — Slot 2",
};

/** Input switch pads (left edge) and LED (right edge) in board-local coords. */
export const SWITCH_A_POS: readonly [number, number, number] = [-1.15, 0, 0.35];
export const SWITCH_B_POS: readonly [number, number, number] = [-1.15, 0, -0.35];
export const LED_POS: readonly [number, number, number] = [1.25, 0, 0];

/**
 * Batch C: invisible hit area for each interactive input switch. Sits over
 * the switch body (pad + bat + labels). The z depth and height are bounded
 * so the two tilted hitboxes split the screen cleanly under the production
 * camera's oblique projection: a ray in the overlap band always enters
 * exactly one box first (nearest-depth winner), so every screen point maps
 * to exactly ONE switch — no ambiguous shared region and no hit-area
 * stealing between A and B. The x width is generous (≈100 px at phone
 * portrait) for pinch/touch targeting while its left edge stays clear of
 * the perimeter handle's strip, and the box stays clear of socket 1
 * (x = -0.65) and the staging row (z ≥ 1.0). Projection-tested in the
 * Batch C layout tests.
 */
export const SWITCH_HITBOX = { width: 0.75, height: 0.26, depth: 0.5 } as const;

/** Staging area in front of the board (near edge, toward the camera). */
export const STAGING_SLOTS: readonly [number, number, number][] = [
  [1.1, BOARD_PLANE_Y + 0.35, 1.3],
  [0.2, BOARD_PLANE_Y + 0.35, 1.45],
  [-0.7, BOARD_PLANE_Y + 0.35, 1.3],
  [-1.6, BOARD_PLANE_Y + 0.35, 1.45],
];

export function stagingSlotForIndex(index: number): [number, number, number] {
  const slot = STAGING_SLOTS[index % STAGING_SLOTS.length];
  return [...slot] as [number, number, number];
}

// --- Batch B: pre-populated virtual component tray ---------------------------
//
// One authoritative inventory model for the guided lesson: the two required
// ICs (AND, XOR) start the session ALREADY in a labelled virtual tray beside
// / below the board; the learner grabs them directly (pinch, touch, mouse).
// The tray geometry is derived from the SAME board-local space as sockets so
// hit testing, dragging and snapping keep working unchanged (Batch A).

/** Stable, deterministic instance ids for the guided lesson inventory. */
export const INVENTORY_IDS = {
  and: "inventory-AND",
  xor: "inventory-XOR",
} as const;

/** Board-local height of the tray chips (matches the staging height). */
export const TRAY_Y = BOARD_PLANE_Y + 0.35;

/**
 * Tray arrangement for the current canvas aspect.
 *  - "beside": a column right of the board — only when it fits the viewport.
 *  - "below": a row in front of the board's near edge (narrow portrait).
 *
 * The threshold is projection-derived (see trayLayout tests): with the
 * production camera (0, 4.4, 0.5 looking at the workspace home, fov 50,
 * WORKSPACE_TILT_RAD), a right column at x = +2.05 projects past NDC x = 1
 * below aspect ≈ 0.75, so the layout switches to the below-board row on
 * phone portrait and uses the column whenever the viewport is wide enough
 * (landscape, desktop, tablets in landscape).
 */
export const TRAY_ASPECT_THRESHOLD = 0.75;

export type TrayArrangement = "beside" | "below";

export interface TrayLayout {
  arrangement: TrayArrangement;
  /** Chip positions in board-local space, keyed by inventory id. */
  slotAnd: [number, number, number];
  slotXor: [number, number, number];
}

export function trayLayoutForAspect(aspect: number): TrayLayout {
  if (aspect >= TRAY_ASPECT_THRESHOLD) {
    return {
      arrangement: "beside",
      slotAnd: [2.05, TRAY_Y, 0.5],
      slotXor: [2.05, TRAY_Y, -0.5],
    };
  }
  return {
    arrangement: "below",
    slotAnd: [-0.62, TRAY_Y, 1.55],
    slotXor: [0.62, TRAY_Y, 1.55],
  };
}

/** Visual footprint of one tray pad (board-local units). */
export const TRAY_PAD_SIZE = { width: 1.0, depth: 0.62 } as const;

/** Snap radius for release validation, in board-local units. */
export const SNAP_RADIUS = 0.55;

/** Gate body dimensions shared by all gate modules. */
export const GATE_SIZE = { width: 0.5, height: 0.32, depth: 0.36 } as const;
