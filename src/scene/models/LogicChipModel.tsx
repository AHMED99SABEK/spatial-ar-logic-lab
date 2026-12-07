/**
 * Batch H02: reusable procedural logic module (AND/OR/NOT/NAND/NOR/XOR/XNOR).
 *
 * Abstract educational module drawn as a generic DIP-14 package — NOT a
 * physical 74-series pinout (see componentSpecs.ts). Geometry and materials
 * are shared across every instance; only the printed marking differs.
 * Visual only: no raycast participation beyond the parent's hitbox group.
 */
import { DIP, type LogicModelType } from "./componentSpecs";
import {
  dipBodyGeometry,
  dipDotGeometry,
  dipMarkingGeometry,
  dipNotchGeometry,
  dipPinsGeometry,
  icBodyMaterial,
  icMarkingMaterial,
  notchMaterial,
  standardMaterial,
} from "./sharedAssets";

export interface LogicChipModelProps {
  type: LogicModelType;
  /** <1 dims the package (inventory-locked state). */
  opacity?: number;
}

const BODY_CENTER_Y = DIP.bodyBottomY + DIP.body.height / 2;
const TOP_Y = DIP.bodyBottomY + DIP.body.height + 0.001;

export function LogicChipModel({ type, opacity }: LogicChipModelProps) {
  const bodyMaterial = icBodyMaterial(opacity);
  return (
    <group name={`logic-model:${type}`}>
      <mesh geometry={dipBodyGeometry()} material={bodyMaterial} position={[0, BODY_CENTER_Y, 0]} />
      <mesh geometry={dipPinsGeometry()} material={standardMaterial("pinMetal")} />
      {/* Orientation: half-moon notch on the pin-1 end + pin-1 dimple. */}
      <mesh
        geometry={dipNotchGeometry()}
        material={notchMaterial()}
        position={[-DIP.body.width / 2 + 0.002, TOP_Y + 0.0005, 0]}
      />
      <mesh
        geometry={dipDotGeometry()}
        material={notchMaterial()}
        position={[-DIP.body.width / 2 + 0.06, TOP_Y + 0.0005, DIP.body.depth / 2 - 0.045]}
      />
      <mesh
        geometry={dipMarkingGeometry()}
        material={icMarkingMaterial(type, opacity ?? 1)}
        position={[0.02, TOP_Y + 0.001, 0]}
        renderOrder={1}
      />
    </group>
  );
}
