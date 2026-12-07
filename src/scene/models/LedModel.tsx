/**
 * Batch H03: reusable procedural 5 mm LED. The lit state comes ONLY from
 * the circuit evaluator's output bit passed in by the caller (AGENTS.md
 * hard rule 1). Glow is bloom-free: an emissive dome, an additive halo
 * sprite and an additive light pool on the board — no lights, no
 * post-processing, constant shader count when toggling.
 */
import { BREADBOARD_TOP_Y, LED, ledVisual, type LedColor } from "./componentSpecs";
import {
  flatUnitPlane,
  glowMaterial,
  ledDomeGeometry,
  ledDomeMaterial,
  ledFlangeGeometry,
  ledLeadsGeometry,
  standardMaterial,
} from "./sharedAssets";
import type * as THREE from "three";

export interface LedModelProps {
  /** Evaluator output bit driving the LED. */
  output: 0 | 1;
  color?: LedColor;
}

const noRaycast = () => null;

export function LedModel({ output, color = "red" }: LedModelProps) {
  const visual = ledVisual(output, color);
  const base = BREADBOARD_TOP_Y;
  const flangeY = base + LED.leadStandoff;
  const halo = glowMaterial(color, "halo") as THREE.SpriteMaterial;
  const pool = glowMaterial(color, "pool") as THREE.MeshBasicMaterial;
  return (
    <group name={`led-model:${visual.on ? "on" : "off"}`}>
      <mesh geometry={ledLeadsGeometry()} material={standardMaterial("pinMetal")} position={[0, base, 0]} />
      <mesh
        geometry={ledFlangeGeometry()}
        material={ledDomeMaterial(color, visual.on)}
        position={[0, flangeY + LED.flangeHeight / 2, 0]}
      />
      <mesh
        geometry={ledDomeGeometry()}
        material={ledDomeMaterial(color, visual.on)}
        position={[0, flangeY + LED.flangeHeight, 0]}
      />
      <sprite
        material={halo}
        position={[0, flangeY + LED.bodyHeight + 0.02, 0]}
        scale={[0.42, 0.42, 1]}
        visible={visual.on}
        raycast={noRaycast}
      />
      <mesh
        geometry={flatUnitPlane()}
        material={pool}
        position={[0, base + 0.002, 0]}
        scale={[0.55, 1, 0.55]}
        visible={visual.on}
        raycast={noRaycast}
      />
    </group>
  );
}
