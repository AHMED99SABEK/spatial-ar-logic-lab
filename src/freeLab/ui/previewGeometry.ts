/**
 * Batch I2 — geometry used ONLY by the temporary 2D preview.
 *
 * Port anchors here are the I0 PROPOSED visual anchors (contracts README,
 * agreement 5). Member A owns the real port geometry in src/freeLab/scene/;
 * this file is deleted with TemporarySceneAdapter at K0.
 */
import { PLACEMENT_BOUNDS, type BoardPosition, type FreeLabComponentType, type PortId } from "../contracts";

export const BOARD_SIZE_FOR_PREVIEW = {
  width: PLACEMENT_BOUNDS.maxX - PLACEMENT_BOUNDS.minX,
  depth: PLACEMENT_BOUNDS.maxZ - PLACEMENT_BOUNDS.minZ,
} as const;

const TWO_INPUT = { in1: { x: -0.35, z: -0.1 }, in2: { x: -0.35, z: 0.1 }, out: { x: 0.35, z: 0 } };

export const PREVIEW_PORT_ANCHORS: Readonly<
  Record<FreeLabComponentType, Partial<Record<PortId, BoardPosition>>>
> = {
  AND: TWO_INPUT,
  OR: TWO_INPUT,
  NAND: TWO_INPUT,
  NOR: TWO_INPUT,
  XOR: TWO_INPUT,
  XNOR: TWO_INPUT,
  NOT: { in1: { x: -0.35, z: 0 }, out: { x: 0.35, z: 0 } },
  SWITCH: { out: { x: 0.12, z: 0 } },
  LED: { in1: { x: -0.068, z: 0 } },
};
