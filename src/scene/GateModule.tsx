/**
 * Gate modules (AND / XOR / OR / NOT) — Member 2, Phase C restyle (P0.03).
 * Each gate renders as a TRELLIS.2-generated DIP IC (visual skin) over the
 * unchanged procedural hitbox. If the GLB is unavailable, a procedural
 * graphite DIP package with silver leads renders instead — identical
 * silhouette, same interaction geometry.
 *
 * The gate name itself is a readable label (P0.04) so type no longer
 * depends on color or silhouette alone (SDD 19.9).
 */

import * as THREE from "three";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { GateType } from "../types/circuit";
import { GATE_SIZE } from "./boardLayout";
import { IC, STATE } from "./palette";import { TextLabel } from "./TextLabel";
import { MODEL_URLS, cloneModelSkin, cloneModelSkinWithOpacity, useModelSkin, type ModelSkin } from "./useModelSkin";

// Shared temp vector: no per-frame allocations in the render loop (SDD 7.5).
const POSITION_TMP = new THREE.Vector3();

export type GateVisualState = "idle" | "hover" | "grabbed" | "snap-ok" | "snap-bad" | "locked" | "invalid-flash" | "inventory-locked";

const GATE_LABEL: Record<GateType, string> = {
  AND: "AND",
  XOR: "XOR",
  OR: "OR",
  NOT: "NOT",
};

/** GLB target footprint: fills the existing hitbox width. */
const SKIN_TARGET_WIDTH = GATE_SIZE.width + 0.24;

function gateModelUrl(type: GateType): string | null {
  if (type === "AND") return MODEL_URLS.andIc;
  if (type === "XOR") return MODEL_URLS.xorIc;
  // OR / NOT have no generated model yet — procedural DIP fallback.
  return null;
}

/**
 * Procedural fallback: graphite DIP package with silver leads, notch at
 * the -Z edge. Mirrors the GLB's proportions so a fallback swap is not
 * visually jarring. `opacity` < 1 renders the inventory-locked dimming.
 */
function ProceduralDip({ opacity }: { opacity?: number }) {
  const bodyH = 0.1;
  const transparent = opacity !== undefined;
  return (
    <group>
      <mesh>
        <boxGeometry args={[GATE_SIZE.width, bodyH, GATE_SIZE.depth]} />
        <meshStandardMaterial color={IC.body} roughness={IC.roughness} metalness={0.1} transparent={transparent} opacity={opacity ?? 1} />
      </mesh>
      {/* Notch (half-cylinder cut illusion: darker inset at -Z edge) */}
      <mesh position={[0, bodyH / 2 - 0.01, -GATE_SIZE.depth / 2 - 0.005]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.045, 0.045, 0.02, 12, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color="#12181c" roughness={0.85} metalness={0.05} />
      </mesh>
      {/* Silver leads: two rows along X */}
      {[-0.16, -0.05, 0.06, 0.17].map((x) =>
        [GATE_SIZE.depth / 2, -GATE_SIZE.depth / 2].map((z) => (
          <mesh key={`${x}:${z}`} position={[x, -0.01, z + (z > 0 ? 0.06 : -0.06)]}>
            <boxGeometry args={[0.03, 0.03, 0.16]} />
            <meshStandardMaterial color={IC.pins} roughness={0.25} metalness={0.92} />
          </mesh>
        ))
      )}
    </group>
  );
}

function ModelSkinNode({ skin, opacity }: { skin: ModelSkin; opacity?: number }) {
  // Clone per mount: multiple gates can share one GLB, and a three.js
  // object can only live under one parent. The clone shares geometry and
  // materials with the cached root, so memory stays flat. Batch B: when a
  // clone needs transparency (inventory-locked dimming), its shared
  // materials are cloned once per mount so the tint never leaks into the
  // other gate or the cached root.
  const clone = useMemo(
    () => (opacity !== undefined ? cloneModelSkinWithOpacity(skin, opacity) : cloneModelSkin(skin)),
    [skin, opacity]
  );
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    const host = group.current;
    if (!host) return;
    host.add(clone.root);
    return () => {
      host.remove(clone.root);
    };
  }, [clone]);
  return <group ref={group} />;
}

export interface GateModuleProps {
  gateType: GateType;
  position: [number, number, number];
  yaw?: number;
  state?: GateVisualState;
  /** Stable interaction ID; sockets pin to this via userData. */
  interactionId: string;
  /** True while the user is actively dragging this gate: the transform is
   *  applied 1:1 with no smoothing. When false (placement animation,
   *  return-to-staging), the gate eases toward `position`/`yaw`.
   *  Batch B: "inventory-locked" state additionally dims the chip body via
   *  `lockedOpacity` (the tray's LOCKED caption + neutral pad carry the
   *  explanation — color is never the only channel, SDD 19.9). */
  animating?: boolean;
  /** 0–1 body opacity; <1 only for the inventory-locked state. */
  lockedOpacity?: number;
}

export function GateModule({
  gateType,
  position,
  yaw = 0,
  state = "idle",
  interactionId,
  animating = true,
  lockedOpacity,
}: GateModuleProps) {
  const groupRef = useRef<THREE.Group>(null);
  const modelUrl = gateModelUrl(gateType);
  const skin = useModelSkin(
    useMemo(
      () => ({ url: modelUrl, targetWidth: SKIN_TARGET_WIDTH }),
      [modelUrl]
    )
  );
  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    if (animating) {
      // Eased placement / return-to-staging motion. Rate-limited exponential
      // smoothing; frame-rate independent via delta clamping.
      const t = Math.min(1, delta * 10);
      group.position.lerp(POSITION_TMP.set(...position), t);
      // Shortest-path yaw interpolation
      let yawDelta = yaw - group.rotation.y;
      yawDelta = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta));
      group.rotation.y += yawDelta * t;
    } else {
      // Live drag: follow the pointer exactly.
      group.position.set(position[0], position[1], position[2]);
      group.rotation.y = yaw;
    }
  });

  const labelAccent =
    state === "snap-ok"
      ? STATE.teal
      : state === "snap-bad" || state === "invalid-flash"
        ? STATE.red
        : state === "inventory-locked"
          ? STATE.neutral
          : STATE.labelChip;

  return (
    <group
      ref={groupRef}
      name={`gate:${interactionId}`}
      userData={{ interactionKind: "component", interactionId, gateType }}
    >
      {skin ? (
        <ModelSkinNode skin={skin} opacity={lockedOpacity} />
      ) : (
        <ProceduralDip opacity={lockedOpacity} />
      )}

      {/* Readable gate name above the chip (P0.04) — type never depends on
          color/silhouette alone. */}
      {/* G02: lifted clear of the chip body (top at +0.16) so the
          name tag never covers the IC. */}
      <TextLabel
        text={GATE_LABEL[gateType]}
        width={0.34}
        position={[0, 0.4, 0]}
        accent={labelAccent}
      />

      {/* Invisible oversized hitbox for touch/hand targeting (44px min) —
          unchanged from the pre-skin geometry so drag/snap behavior is
          identical with or without GLBs. */}
      <mesh position={[0, 0, 0]} visible={false}>
        <boxGeometry args={[GATE_SIZE.width + 0.5, GATE_SIZE.height + 0.45, GATE_SIZE.depth + 0.4]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}
