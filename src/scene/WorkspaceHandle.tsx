/**
 * Dedicated workspace perimeter handle — Member 2 (SDD 6.3, ADR-004).
 * Thin cyan outline with four corner grab zones; brighter on hover/approach.
 * Grab zones hit-test separately from component hitboxes; the outline strip
 * is narrow so it does not compete with component targets (SDD 7.2.3).
 */

import * as THREE from "three";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BOARD } from "./boardLayout";

const HANDLE_IDLE = "#27C5D9";
const HANDLE_HOVER = "#668CFF";
const HANDLE_GRABBED = "#F1F5F9";
const STRIP_HALF = 0.035;
const CORNER_SIZE = 0.16;

export type HandleVisualState = "idle" | "hover" | "grabbed";

export interface WorkspaceHandleProps {
  state?: HandleVisualState;
  interactionId?: string;
}

function outlineColor(state: HandleVisualState): string {
  switch (state) {
    case "hover":
      return HANDLE_HOVER;
    case "grabbed":
      return HANDLE_GRABBED;
    default:
      return HANDLE_IDLE;
  }
}

export function WorkspaceHandle({
  state = "idle",
  interactionId = "workspace-perimeter",
}: WorkspaceHandleProps) {
  const w = BOARD.width + 0.35;
  const h = BOARD.height + 0.35;
  const color = outlineColor(state);
  const opacity = state === "idle" ? 0.35 : 0.9;

  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity,
      }),
    [color, opacity]
  );

  const cornerMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        emissive: new THREE.Color(color),
        emissiveIntensity: state === "idle" ? 0.25 : 0.9,
      }),
    [color, state]
  );

  const pulseRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (state !== "hover" || !pulseRef.current) return;
    const s = 1 + Math.sin(clock.elapsedTime * 6) * 0.06;
    pulseRef.current.scale.set(s, 1, s);
  });

  const halfW = w / 2;
  const halfH = h / 2;

  return (
    <group
      name="workspace-handle"
      userData={{ interactionKind: "workspace-handle", interactionId }}
      ref={pulseRef}
    >
      {/* Thin outline strips */}
      {(
        [
          { pos: [0, 0, -halfH], size: [w, 0.02, STRIP_HALF * 2] },
          { pos: [0, 0, halfH], size: [w, 0.02, STRIP_HALF * 2] },
          { pos: [-halfW, 0, 0], size: [STRIP_HALF * 2, 0.02, h] },
          { pos: [halfW, 0, 0], size: [STRIP_HALF * 2, 0.02, h] },
        ] as const
      ).map((strip, i) => (
        <mesh key={i} position={strip.pos as unknown as [number, number, number]} material={material}>
          <boxGeometry args={strip.size as unknown as [number, number, number]} />
        </mesh>
      ))}
      {/* Corner grab zones */}
      {(
        [
          [-halfW, -halfH],
          [halfW, -halfH],
          [-halfW, halfH],
          [halfW, halfH],
        ] as const
      ).map(([x, z]) => (
        <mesh key={`${x}:${z}`} position={[x, 0.02, z]} material={cornerMaterial}>
          <boxGeometry args={[CORNER_SIZE, 0.08, CORNER_SIZE]} />
        </mesh>
      ))}
    </group>
  );
}
