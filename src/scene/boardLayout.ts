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

/** Snap radius for release validation, in board-local units. */
export const SNAP_RADIUS = 0.55;

/** Gate body dimensions shared by all gate modules. */
export const GATE_SIZE = { width: 0.5, height: 0.32, depth: 0.36 } as const;
