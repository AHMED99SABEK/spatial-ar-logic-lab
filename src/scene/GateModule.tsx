/**
 * Gate modules — Member 2. Batch H02: every gate renders the shared
 * procedural LogicChipModel (abstract educational module drawn as a
 * generic DIP package) over the UNCHANGED invisible interaction hitbox,
 * so drag/snap/hit-test behaviour is identical to the pre-H build.
 *
 * The gate name is printed on the package AND shown as a floating label
 * (P0.04) so type never depends on colour or silhouette alone (SDD 19.9).
 * H05: a soft contact shadow stays on the surface below the chip while it
 * is carried, scaling/fading with height (per-frame, no React state).
 */

import * as THREE from "three";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { GateType } from "../types/circuit";
import { BOARD } from "./boardLayout";
import { STATE } from "./palette";
import { TextLabel } from "./TextLabel";
import { LogicChipModel } from "./models/LogicChipModel";
import { BREADBOARD_TOP_Y, GATE_HITBOX } from "./models/componentSpecs";
import { flatUnitPlane } from "./models/sharedAssets";
import { contactShadowMaterial, contactShadowTexture } from "./ContactShadow";

// Shared temp vector: no per-frame allocations in the render loop (SDD 7.5).
const POSITION_TMP = new THREE.Vector3();

export type GateVisualState = "idle" | "hover" | "grabbed" | "snap-ok" | "snap-bad" | "locked" | "invalid-flash" | "inventory-locked";

/** Surface height below a gate (board-local): breadboard top on the board,
 *  the tray/bench plane off it. */
export function surfaceYBelow(x: number, z: number): number {
  const onBoard = Math.abs(x) <= BOARD.width / 2 && Math.abs(z) <= BOARD.height / 2;
  return onBoard ? BREADBOARD_TOP_Y + 0.003 : 0.012;
}

/** Shadow footprint scale for a chip at `height` above its surface. */
export function gateShadowScale(height: number): number {
  return 1 + Math.min(0.6, Math.max(0, height) * 1.2);
}

const SHADOW_SIZE = { width: 0.95, depth: 0.55 } as const;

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
  const shadowRef = useRef<THREE.Mesh>(null);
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
    const shadow = shadowRef.current;
    if (shadow) {
      const surface = surfaceYBelow(group.position.x, group.position.z);
      shadow.position.y = surface - group.position.y;
      const s = gateShadowScale(group.position.y - surface - 0.16);
      shadow.scale.set(SHADOW_SIZE.width * s, 1, SHADOW_SIZE.depth * s);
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
      <LogicChipModel type={gateType} opacity={lockedOpacity} />
      <mesh
        ref={shadowRef}
        geometry={flatUnitPlane()}
        material={contactShadowMaterial(contactShadowTexture())}
        renderOrder={-1}
        raycast={() => null}
      />

      {/* Readable gate name above the chip (P0.04) — type never depends on
          color/silhouette alone. */}
      {/* H02: the package top sits at −0.02 (seated pins touch the
          breadboard); the tag floats just above it, never over the body. */}
      <TextLabel
        text={gateType}
        width={0.34}
        position={[0, 0.2, 0]}
        accent={labelAccent}
      />

      {/* Invisible oversized hitbox for touch/hand targeting (44px min) —
          unchanged from the pre-skin geometry so drag/snap behavior is
          identical with or without GLBs. */}
      <mesh position={[0, 0, 0]} visible={false}>
        <boxGeometry args={[GATE_HITBOX.width, GATE_HITBOX.height, GATE_HITBOX.depth]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}
