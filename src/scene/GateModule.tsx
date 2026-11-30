/**
 * Procedural gate modules (AND / XOR / OR / NOT) — Member 2.
 * Each gate is a real 3D object with an interaction hitbox and clear
 * selected state (SDD 6.4). Distinct silhouettes so gate type is readable
 * without color alone (accessibility, SDD 19.9).
 */

import * as THREE from "three";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type { GateType } from "../types/circuit";
import { GATE_SIZE } from "./boardLayout";

const BODY_COLOR = "#1c2f45";
const PIN_COLOR = "#91A1B5";
const SELECT_COLOR = "#27C5D9";
const SNAP_OK_COLOR = "#4ADE80";
const SNAP_BAD_COLOR = "#F87171";

export type GateVisualState = "idle" | "hover" | "grabbed" | "snap-ok" | "snap-bad" | "locked";

const STATE_TINT: Record<GateVisualState, { color: string; emissive: number }> = {
  idle: { color: BODY_COLOR, emissive: 0 },
  hover: { color: "#24405f", emissive: 0.1 },
  grabbed: { color: SELECT_COLOR, emissive: 0.35 },
  "snap-ok": { color: SNAP_OK_COLOR, emissive: 0.5 },
  "snap-bad": { color: SNAP_BAD_COLOR, emissive: 0.5 },
  locked: { color: "#2f6b52", emissive: 0.12 },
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
}

export function GateModule({
  gateType,
  position,
  yaw = 0,
  state = "idle",
  interactionId,
}: GateModuleProps) {
  const groupRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => gateSilhouetteGeometry(gateType), [gateType]);
  const tint = STATE_TINT[state];

  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(tint.color),
        emissive: new THREE.Color(tint.color),
        emissiveIntensity: tint.emissive,
        roughness: 0.55,
        metalness: 0.2,
      }),
    [tint]
  );

  useFrame(() => {
    const group = groupRef.current;
    if (!group) return;
    group.position.set(position[0], position[1], position[2]);
    group.rotation.y = yaw;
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
