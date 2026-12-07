/**
 * Batch H01: pure breadboard layout (board-local units).
 *
 * Classic solderless-breadboard arrangement along Z (far → near):
 *   [+ / − power rails] [rows a–e] [centre channel] [rows f–j] [+ / − rails]
 * Columns run along X with numbered labels. The two gate sockets sit on the
 * centre channel, exactly like a DIP chip straddling it.
 *
 * VISUAL ONLY: no electrical connectivity between holes is modelled.
 */
import { BOARD, SOCKET_ANCHORS } from "../boardLayout";
import { HOLE_PITCH } from "./componentSpecs";

export const ROW_LETTERS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"] as const;

export interface BreadboardLayout {
  /** Column X positions (left → right); column numbers are index + 1. */
  columnXs: number[];
  /** Terminal-strip row Z positions keyed by letter. */
  rowZ: Record<(typeof ROW_LETTERS)[number], number>;
  /** Centre channel (Z extent). */
  channel: { zMin: number; zMax: number };
  /** Power rails: hole rows plus the coloured guide line beside each. */
  rails: Array<{ z: number; polarity: "+" | "-"; lineZ: number }>;
  /** X positions of rail holes (groups of five with gaps). */
  railHoleXs: number[];
  /** Columns that get a printed number (1, 5, 10, …, last). */
  numberedColumns: number[];
  /** Z of the printed column-number strips (far and near side). */
  numberZ: [number, number];
  /** X of the printed row-letter strips (left and right side). */
  letterX: [number, number];
}

export function breadboardLayout(): BreadboardLayout {
  const halfSpan = 1.25;
  const count = Math.round((2 * halfSpan) / HOLE_PITCH) + 1;
  const columnXs = Array.from({ length: count }, (_, i) => -halfSpan + i * HOLE_PITCH);

  const rowZ = {} as BreadboardLayout["rowZ"];
  ROW_LETTERS.forEach((letter, i) => {
    // a–e: z = −0.56 … −0.16 ; f–j: z = 0.16 … 0.56
    rowZ[letter] = i < 5 ? -0.56 + i * HOLE_PITCH : 0.16 + (i - 5) * HOLE_PITCH;
  });

  const railHoleXs = columnXs.filter((_, i) => i % 6 !== 5);
  const rails: BreadboardLayout["rails"] = [
    { z: -0.82, polarity: "+", lineZ: -0.86 },
    { z: -0.74, polarity: "-", lineZ: -0.695 },
    { z: 0.74, polarity: "-", lineZ: 0.695 },
    { z: 0.82, polarity: "+", lineZ: 0.86 },
  ];

  const numberedColumns = columnXs
    .map((_, i) => i + 1)
    .filter((n) => n === 1 || n % 5 === 0 || n === count);

  return {
    columnXs,
    rowZ,
    channel: { zMin: -0.08, zMax: 0.08 },
    rails,
    railHoleXs,
    numberedColumns,
    numberZ: [-0.625, 0.625],
    letterX: [-1.32, 1.32],
  };
}

/** Rounded-edge radius of the board body; the printed top face is inset by it. */
export const BOARD_EDGE_RADIUS = 0.03;

/** Printed top face (board-local extent) — the body minus its rounded edge. */
export const TOP_FACE = {
  width: BOARD.width - 2 * BOARD_EDGE_RADIUS,
  depth: BOARD.height - 2 * BOARD_EDGE_RADIUS,
} as const;

/** Board-local → canvas pixel mapping for the top-face texture. */
export const BREADBOARD_TEXTURE_PX_PER_UNIT = 400;

export function textureSize(): [number, number] {
  return [
    Math.round(TOP_FACE.width * BREADBOARD_TEXTURE_PX_PER_UNIT),
    Math.round(TOP_FACE.depth * BREADBOARD_TEXTURE_PX_PER_UNIT),
  ];
}

export function boardToTexture(x: number, z: number): [number, number] {
  return [
    (x + TOP_FACE.width / 2) * BREADBOARD_TEXTURE_PX_PER_UNIT,
    (z + TOP_FACE.depth / 2) * BREADBOARD_TEXTURE_PX_PER_UNIT,
  ];
}

/** Sanity helper used by tests: do both sockets straddle the channel? */
export function socketsStraddleChannel(layout: BreadboardLayout = breadboardLayout()): boolean {
  return SOCKET_ANCHORS.every(
    (a) => a.position[2] >= layout.channel.zMin && a.position[2] <= layout.channel.zMax
  );
}
