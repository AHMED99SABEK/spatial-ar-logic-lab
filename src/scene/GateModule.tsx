/**
 * Procedural gate modules (AND / XOR / OR / NOT) — Member 2.
 * Each gate is a real 3D object with an interaction hitbox and clear
 * selected state (SDD 6.4). Distinct silhouettes so gate type is readable
 * without color alone (accessibility, SDD 19.9).
 */

import * as THREE from "three";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { GateType } from "../types/circuit";
import { GATE_SIZE } from "./boardLayout";
import { disposeResource, registerResource } from "./sceneResources";

const BODY_COLOR = "#2a4a75";
const PIN_COLOR = "#c5d2e3";
const SELECT_COLOR = "#27C5D9";
const SNAP_OK_COLOR = "#4ADE80";
const SNAP_BAD_COLOR = "#F87171";

// Shared temp vector: no per-frame allocations in the render loop (SDD 7.5).
const POSITION_TMP = new THREE.Vector3();

export type GateVisualState = "idle" | "hover" | "grabbed" | "snap-ok" | "snap-bad" | "locked" | "invalid-flash";

const STATE_TINT: Record<GateVisualState, { color: string; emissive: number }> = {
  // Q008 item 7 — gate visibility: brighter idle body + baseline emissive
  // so gates separate from the dark board; state tints stronger so snap
  // feedback reads instantly on a small screen.
  idle: { color: BODY_COLOR, emissive: 0.12 },
  hover: { color: "#36598c", emissive: 0.25 },
  grabbed: { color: SELECT_COLOR, emissive: 0.5 },
  "snap-ok": { color: SNAP_OK_COLOR, emissive: 0.75 },
  "snap-bad": { color: SNAP_BAD_COLOR, emissive: 0.75 },
  "invalid-flash": { color: SNAP_BAD_COLOR, emissive: 1.1 },
  locked: { color: "#3f8f68", emissive: 0.25 },
};

function gateSilhouetteGeometry(type: GateType): THREE.BufferGeometry {
  switch (type) {
    case "AND": {
      // D-shaped body
      const shape = new THREE.Shape();
      const w = GATE_SIZE.width;
      const h = GATE_SIZE.height;
      shape.moveTo(-w / 2, -h / 2);
      shape.lineTo(0, -h / 2);
      shape.absarc(0, 0, h / 2, -Math.PI / 2, Math.PI / 2, false);
      shape.lineTo(-w / 2, h / 2);
      shape.closePath();
      return new THREE.ExtrudeGeometry(shape, { depth: GATE_SIZE.depth, bevelEnabled: false });
    }
    case "XOR": {
      // Body with double-curve left edge
      const shape = new THREE.Shape();
      const w = GATE_SIZE.width;
      const h = GATE_SIZE.height;
      shape.moveTo(-w / 2, -h / 2);
      shape.lineTo(0, -h / 2);
      shape.absarc(0, 0, h / 2, -Math.PI / 2, Math.PI / 2, false);
      shape.lineTo(-w / 2, h / 2);
      shape.quadraticCurveTo(-w / 2 - 0.1, 0, -w / 2, -h / 2);
      return new THREE.ExtrudeGeometry(shape, { depth: GATE_SIZE.depth, bevelEnabled: false });
    }
    case "OR": {
      const shape = new THREE.Shape();
      const w = GATE_SIZE.width;
      const h = GATE_SIZE.height;
      shape.moveTo(-w / 2, -h / 2);
      shape.quadraticCurveTo(w / 2 + 0.15, -h / 2, w / 2 + 0.15, 0);
      shape.quadraticCurveTo(w / 2 + 0.15, h / 2, -w / 2, h / 2);
      shape.quadraticCurveTo(-w / 2 + 0.05, 0, -w / 2, -h / 2);
      return new THREE.ExtrudeGeometry(shape, { depth: GATE_SIZE.depth, bevelEnabled: false });
    }
    case "NOT": {
      // Triangle body
      const shape = new THREE.Shape();
      const w = GATE_SIZE.width * 0.8;
      const h = GATE_SIZE.height;
      shape.moveTo(-w / 2, -h / 2);
      shape.lineTo(w / 2, 0);
      shape.lineTo(-w / 2, h / 2);
      shape.closePath();
      return new THREE.ExtrudeGeometry(shape, { depth: GATE_SIZE.depth, bevelEnabled: false });
    }
  }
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
   *  return-to-staging), the gate eases toward `position`/`yaw`. */
  animating?: boolean;
}

export function GateModule({
  gateType,
  position,
  yaw = 0,
  state = "idle",
  interactionId,
  animating = true,
}: GateModuleProps) {
  const groupRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => gateSilhouetteGeometry(gateType), [gateType]);
  const tint = STATE_TINT[state];

  const bodyMaterial = useMemo(
    () =>
      registerResource(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(tint.color),
          emissive: new THREE.Color(tint.color),
          emissiveIntensity: tint.emissive,
          roughness: 0.55,
          metalness: 0.2,
        })
      ),
    [tint]
  );

  // Materials are created outside R3F's declarative ownership (useMemo),
  // so disposal is explicit and single-owner via the registry.
  useEffect(() => () => disposeResource(bodyMaterial), [bodyMaterial]);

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

  // Center extrusions (they extrude along +Z from origin).
  const centerOffset: [number, number, number] = [0, 0, -GATE_SIZE.depth / 2];

  return (
    <group
      ref={groupRef}
      name={`gate:${interactionId}`}
      userData={{ interactionKind: "component", interactionId, gateType }}
    >
      <group position={centerOffset}>
        <mesh geometry={geometry} material={bodyMaterial} />
        {/* Input/output pins */}
        {[-0.08, 0.08].map((y) => (
          <mesh key={`in-${y}`} position={[-GATE_SIZE.width / 2 - 0.12, y, GATE_SIZE.depth / 2]}>
            <boxGeometry args={[0.24, 0.06, 0.06]} />
            <meshStandardMaterial color={PIN_COLOR} />
          </mesh>
        ))}
        <mesh position={[GATE_SIZE.width / 2 + 0.02, 0, GATE_SIZE.depth / 2]}>
          <boxGeometry args={[0.3, 0.06, 0.06]} />
          <meshStandardMaterial color={PIN_COLOR} />
        </mesh>
        {/* Invisible oversized hitbox for touch/hand targeting (44px min) */}
        <mesh position={[0, 0, GATE_SIZE.depth / 2]} visible={false}>
          <boxGeometry args={[GATE_SIZE.width + 0.5, GATE_SIZE.height + 0.45, GATE_SIZE.depth + 0.4]} />
        </mesh>
      </group>
    </group>
  );
}
