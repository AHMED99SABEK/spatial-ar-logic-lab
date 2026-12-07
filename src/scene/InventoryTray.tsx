/**
 * InventoryTray — Member 2 (Batch B02). The virtual component tray: a
 * labelled staging area holding the pre-populated AND / XOR ICs.
 *
 * Pure presentation in BOARD-LOCAL space (rendered inside LabScene's
 * workspace group, so it follows the board like every other interaction
 * geometry). The chips themselves are the regular GateModule instances
 * owned by the SceneController — this component draws only the tray
 * surface, the "COMPONENTS" label and per-slot state chips:
 *  - available: teal outline (grab me now)
 *  - locked: neutral outline + LOCKED caption (lesson order)
 *  - empty: dashed ghost outline (the chip is placed / in flight)
 *  - highlighted: amber pulse (tile/button asked for attention, B05)
 *
 * No interaction userData here — the chips' own hitboxes are the targets,
 * so hit testing, dragging and snapping are untouched.
 */

import * as THREE from "three";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { STATE } from "./palette";
import { TextLabel } from "./TextLabel";
import { TRAY_PAD_SIZE, type TrayLayout } from "./boardLayout";

export type TraySlotState = "available" | "locked" | "empty" | "highlighted";

export interface InventoryTrayProps {
  layout: TrayLayout;
  andState: TraySlotState;
  xorState: TraySlotState;
  /** i18n'd strings (LabScene passes them in — scene files stay i18n-free). */
  label: string;
  lockedCaption: string;
}

function TrayPad({
  position,
  state,
  caption,
  arrangement,
}: {
  position: readonly [number, number, number];
  state: TraySlotState;
  caption: string;
  arrangement: TrayLayout["arrangement"];
}) {
  const pulseRef = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const g = pulseRef.current;
    if (!g || state !== "highlighted") return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    g.rotation.y += delta * 2.2;
  });

  const outline =
    state === "available"
      ? STATE.teal
      : state === "highlighted"
        ? STATE.amber
        : STATE.neutral;
  const opacity = state === "available" ? 0.55 : state === "highlighted" ? 0.9 : 0.25;

  return (
    <group ref={pulseRef} position={[...position] as [number, number, number]}>
      {/* Outline pad on the board plane (below the chip's board height so
          the pad reads as a surface, not a plate in front of the chip). */}
      <mesh position={[0, -0.345, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[TRAY_PAD_SIZE.width, TRAY_PAD_SIZE.depth]} />
        <meshBasicMaterial
          color={outline}
          transparent
          opacity={opacity}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Frame border for legibility over the camera feed */}
      <lineSegments>
        <edgesGeometry args={[new THREE.PlaneGeometry(TRAY_PAD_SIZE.width, TRAY_PAD_SIZE.depth)]} />
        <lineBasicMaterial color={outline} transparent opacity={Math.min(1, opacity + 0.35)} />
      </lineSegments>
      {/* Slot caption: the chip's own label sprite names the gate above the
          chip center, so an occupied pad carries no second name — the only
          pad captions are the LOCKED explanation (replaces the name on
          locked slots) and the ghost gate name on empty (placed) slots. */}
      {caption !== "AND" && caption !== "XOR" ? (
        <TextLabel
          text={caption}
          width={0.62}
          // G02: never over the locked chip's body or pins. Below-board row:
          // in front of the pad (toward the camera). Beside column: the
          // locked XOR pad is the FAR pad, so the caption stacks above the
          // chip's name tag instead of falling into the gap over the AND
          // chip.
          position={
            arrangement === "below"
              ? [0, -0.3, TRAY_PAD_SIZE.depth / 2 + 0.14]
              : [0, 0.62, 0]
          }
          accent={STATE.neutral}
        />
      ) : state === "empty" ? (
        <TextLabel
          text={caption}
          width={0.42}
          position={[0, 0.26, 0]}
          accent={STATE.neutral}
        />
      ) : null}
    </group>
  );
}

export function InventoryTray({ layout, andState, xorState, label, lockedCaption }: InventoryTrayProps) {
  // Tray title: portrait — centered between the perimeter handle's near edge
  // and the slot row (its own band, clear of the chips and the DOM dock);
  // beside — above the column's AND pad, same height as the chip labels but
  // horizontally disjoint from the chip centers.
  const titlePosition: [number, number, number] =
    layout.arrangement === "beside"
      ? // G02: in front of the column's near (AND) pad — below it on
        // screen, clear of both chips, their name tags and the LOCKED
        // caption (which stacks above the far XOR chip).
        [layout.slotAnd[0], 0.05, layout.slotAnd[2] + TRAY_PAD_SIZE.depth / 2 + 0.14]
      : // G02: in front of the AND pad (the pad that is never lesson-
        // locked, so it never competes with the LOCKED caption under XOR),
        // low on the board plane so it never overlaps a chip.
        [layout.slotAnd[0], 0.05, layout.slotAnd[2] + TRAY_PAD_SIZE.depth / 2 + 0.14];

  return (
    <group name="inventory-tray">
      <TextLabel text={label} width={0.85} position={titlePosition} accent={STATE.amber} />
      <TrayPad
        position={layout.slotAnd}
        state={andState}
        caption={andState === "locked" ? lockedCaption : "AND"}
        arrangement={layout.arrangement}
      />
      <TrayPad
        position={layout.slotXor}
        state={xorState}
        caption={xorState === "locked" ? lockedCaption : "XOR"}
        arrangement={layout.arrangement}
      />
    </group>
  );
}

/** Convenience mapping for the slot states the scene derives from sockets. */
export function slotStateFor(
  gateType: "AND" | "XOR",
  sockets: { gate_slot_1: string | null; gate_slot_2: string | null },
  highlighted: boolean
): TraySlotState {
  const placed =
    gateType === "AND" ? sockets.gate_slot_1 !== null : sockets.gate_slot_2 !== null;
  if (placed) return "empty";
  if (gateType === "XOR" && sockets.gate_slot_1 === null) return "locked";
  return highlighted ? "highlighted" : "available";
}
