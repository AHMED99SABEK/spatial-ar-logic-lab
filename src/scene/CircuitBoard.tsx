/**
 * Procedural Digital Logic Lab board — Member 2 (SDD 8.1).
 * Batch H: realistic breadboard (H01), procedural toggle switches and LED
 * from the shared component library (H02/H03) and automatically generated
 * jumper wires for the guided circuit (H04).
 *
 * All socket/staging coordinates and interactive hitboxes are unchanged
 * from the geometry-hardened Phase B state — this pass is visual only.
 */

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { SocketId, SocketOccupancy } from "../types/circuit";
import {
  LED_POS,
  SOCKET_ANCHORS,
  SOCKET_LABELS,
  SWITCH_A_POS,
  SWITCH_B_POS,
  SWITCH_HITBOX,
} from "./boardLayout";
import { BREADBOARD, STATE } from "./palette";
import { registerResource } from "./sceneResources";
import { TextLabel } from "./TextLabel";
import { Breadboard } from "./models/Breadboard";
import { BREADBOARD_TOP_Y } from "./models/componentSpecs";
import { guidedWires } from "./models/guidedWiring";
import { LedModel } from "./models/LedModel";
import { ToggleSwitchModel } from "./models/ToggleSwitchModel";
import { Wire } from "./models/Wire";

/** Scene-local interaction kind for the A/B toggle switches (Batch C).
 *  The FROZEN InteractionTarget union is untouched: the bridge's hit test
 *  converts this userData kind into the scene-local switch target the
 *  controller understands, exactly as it does for components. */
export type SwitchId = "a" | "b";

export type SwitchVisualState = "idle" | "hover" | "engaged";

function InputSwitch({
  position,
  label,
  value,
  visualState,
  onText,
  offText,
  switchId,
}: {
  position: readonly [number, number, number];
  label: string;
  value: 0 | 1;
  visualState: SwitchVisualState;
  /** i18n'd ON/OFF words (scene files stay i18n-free — passed in). */
  onText: string;
  offText: string;
  /** "a" | "b" — the interaction id used by userData + hit testing. */
  switchId: SwitchId;
}) {
  // Batch C engagement feedback — color + geometry, never color alone:
  // hover/engagement brightens the pad outline AND adds a halo ring.
  const accent =
    visualState === "engaged"
      ? STATE.amber
      : visualState === "hover"
        ? STATE.teal
        : value
          ? STATE.teal
          : STATE.neutral;
  const showHalo = visualState !== "idle";
  const padMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(BREADBOARD.sideColor),
        emissive: new THREE.Color(accent),
        emissiveIntensity: visualState === "idle" ? 0 : 0.35,
        roughness: 0.7,
        metalness: 0.1,
      }),
    [accent, visualState]
  );

  return (
    <group position={position as [number, number, number]}>
      {/* Mount plate on the breadboard — emissive-tinged while hovered/engaged */}
      <mesh position={[0, BREADBOARD_TOP_Y + 0.003, 0]} material={padMaterial}>
        <boxGeometry args={[0.3, 0.006, 0.23]} />
      </mesh>
      <ToggleSwitchModel value={value} />
      {showHalo && (
        <mesh position={[0, BREADBOARD_TOP_Y + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.26, 0.36, 24]} />
          <meshBasicMaterial color={accent} transparent opacity={0.55} toneMapped={false} />
        </mesh>
      )}
      <TextLabel text={label} width={0.22} position={[0, 0.42, 0]} accent={value ? STATE.teal : STATE.neutral} />
      {/* Batch C01: current value as text (0/1 + ON/OFF) — never color alone */}
      <TextLabel
        text={`${label}=${value} ${value ? onText : offText}`}
        width={0.44}
        position={[0.02, -0.18, 0]}
        accent={accent}
      />
      {/* Invisible hit area: one shared size for the procedural and GLB
          model paths, generous for pinch/touch targeting (see
          SWITCH_HITBOX in boardLayout — bounded height/depth so the two
          tilted boxes split the screen cleanly), and disjoint from the
          sockets, gates, perimeter handle and tray. */}
      <mesh
        position={[0, 0.15, 0]}
        visible={false}
        userData={{ interactionKind: "input-switch", switchId }}
      >
        <boxGeometry args={[SWITCH_HITBOX.width, SWITCH_HITBOX.height, SWITCH_HITBOX.depth]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}

function OutputLed({ on }: { on: boolean }) {
  return (
    <group position={LED_POS as [number, number, number]}>
      {/* H03: lit state is the evaluator's final output bit, nothing else. */}
      <LedModel output={on ? 1 : 0} color="red" />
      <TextLabel text="Y" width={0.22} position={[0, 0.42, 0]} accent={on ? STATE.teal : STATE.neutral} />
    </group>
  );
}

/**
 * Socket visual states (Q008 usability pass, restyled P0.03):
 *  - occupied: gate locked in, calm teal tint
 *  - highlighted: current objective target — amber outline + pulsing
 *    emissive + a "DROP HERE" beacon above the socket
 *  - snapHint: a gate is being dragged near — outline brightens amber
 */
function GateSocket({
  socketId,
  position,
  occupied,
  highlighted,
  snapHint,
}: {
  socketId: SocketId;
  position: readonly [number, number, number];
  occupied: boolean;
  highlighted: boolean;
  snapHint?: boolean;
}) {
  const label = SOCKET_LABELS[socketId] ?? socketId;
  const groupRef = useRef<THREE.Group>(null);

  // Objective pulse: the required socket breathes so it reads as the target
  // even in a busy scene (Q008 items 4/5). Reduced-motion respected via the
  // amplitude only (a static glow remains if prefers-reduced-motion).
  const pulse = useRef(0);
  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (highlighted && !reduced) {
      pulse.current += delta * 4;
      const s = 1 + Math.sin(pulse.current) * 0.05;
      group.scale.set(s, 1, s);
    } else {
      group.scale.set(1, 1, 1);
    }
  });

  const outlineColor = occupied ? STATE.teal : highlighted || snapHint ? STATE.amber : STATE.neutral;
  // H01: translucent fill so the breadboard holes stay visible; the
  // outline line carries the strong state cue.
  const outlineOpacity = highlighted ? 0.55 : snapHint ? 0.5 : occupied ? 0.18 : 0.1;

  return (
    <group
      ref={groupRef}
      position={position as [number, number, number]}
      name={`socket:${socketId}`}
    >
      {/* H01: drop-zone footprint printed ON the breadboard surface where
          the chip straddles the centre channel (amber when it's the
          objective). Same 0.78 × 0.62 extent as before. */}
      <mesh position={[0, SOCKET_SURFACE_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[0.78, 0.62]} />
        <meshBasicMaterial
          color={outlineColor}
          transparent
          opacity={outlineOpacity}
          depthWrite={false}
        />
      </mesh>
      <lineSegments position={[0, SOCKET_SURFACE_Y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={socketOutlineGeometry()}>
        <lineBasicMaterial color={outlineColor} transparent opacity={Math.min(1, outlineOpacity + 0.45)} />
      </lineSegments>
      {/* Readable socket label (P0.04). G02: kept INSIDE the socket's
          drop zone (frame z ∈ ±0.31, snap radius 0.55) on its far half,
          instead of floating in front of the frame where it read as a
          separate target; hidden once the socket is occupied so it never
          sits on top of the placed IC (the chip carries its own name). */}
      {!occupied && <TextLabel
        text={label}
        width={0.66}
        position={[0, 0.12, 0]}
        renderOrder={2}
        accent={highlighted ? STATE.amber : snapHint ? STATE.amber : occupied ? STATE.teal : STATE.neutral}
      />}
      {/* DROP HERE beacon on the required socket (Q008 item 5) */}
      {highlighted && !occupied && (
        <DropHereBeacon />
      )}
    </group>
  );
}

/** Socket-local Y of the breadboard surface (socket anchors float above it). */
const SOCKET_SURFACE_Y = BREADBOARD_TOP_Y - SOCKET_ANCHORS[0].position[1] + 0.002;

let SOCKET_OUTLINE: THREE.EdgesGeometry | null = null;
function socketOutlineGeometry(): THREE.EdgesGeometry {
  SOCKET_OUTLINE ??= registerResource(new THREE.EdgesGeometry(new THREE.PlaneGeometry(0.78, 0.62)));
  return SOCKET_OUTLINE;
}

/**
 * "DROP HERE" indicator: a floating amber plate above the required socket,
 * sized to be legible at mobile distance. Shape + wording (the label
 * sprite below reads the gate type) so it's readable without color vision.
 */
function DropHereBeacon() {
  const beaconRef = useRef<THREE.Group>(null);
  useFrame((state) => {
    const g = beaconRef.current;
    if (!g) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    // Gentle bob so it reads as an invitation, not decoration.
    g.position.y = reduced ? 0.55 : 0.55 + Math.sin(state.clock.elapsedTime * 3) * 0.03;
  });
  return (
    <group ref={beaconRef} position={[0, 0.55, 0]}>
      {/* Main plate */}
      <mesh>
        <boxGeometry args={[0.66, 0.16, 0.04]} />
        <meshStandardMaterial
          color={STATE.amber}
          emissive={STATE.amber}
          emissiveIntensity={1.2}
          roughness={0.4}
        />
      </mesh>
      {/* Chevron bar pointing down at the socket */}
      <mesh position={[0, -0.14, 0]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.14, 0.14, 0.03]} />
        <meshStandardMaterial
          color={STATE.text}
          emissive={STATE.text}
          emissiveIntensity={0.9}
        />
      </mesh>
    </group>
  );
}

export interface CircuitBoardProps {
  sockets: SocketOccupancy;
  inputA: 0 | 1;
  inputB: 0 | 1;
  andOutput: 0 | 1;
  finalOutput: 0 | 1;
  /** Socket to highlight as the current objective's target. */
  highlightSocket?: SocketId | null;
  /** Socket a dragged gate is currently hovering near (snap preview). */
  snapHintSocket?: SocketId | null;
  /** Batch C: hover/engagement state for the interactive A/B switches. */
  switchAState?: SwitchVisualState;
  switchBState?: SwitchVisualState;
  /** Batch C: i18n'd ON/OFF words for the switch value labels. */
  switchOnText?: string;
  switchOffText?: string;
}

export function CircuitBoard({
  sockets,
  inputA,
  inputB,
  andOutput,
  finalOutput,
  highlightSocket = null,
  snapHintSocket = null,
  switchAState = "idle",
  switchBState = "idle",
  switchOnText = "ON",
  switchOffText = "OFF",
}: CircuitBoardProps) {
  const socket1 = SOCKET_ANCHORS[0];
  const socket2 = SOCKET_ANCHORS[1];
  const wires = useMemo(
    () => guidedWires({ inputA, inputB, andOutput, finalOutput }),
    [inputA, inputB, andOutput, finalOutput]
  );

  return (
    <group>
      <Breadboard />

      {/* H04: automatically generated jumper wires; each carries the
          evaluator value it is given (never recomputed here). */}
      {wires.map((w) => (
        <Wire key={w.id} start={w.start} end={w.end} color={w.color} signal={w.signal} />
      ))}

      <InputSwitch
        position={SWITCH_A_POS}
        label="A"
        value={inputA}
        visualState={switchAState}
        onText={switchOnText}
        offText={switchOffText}
        switchId="a"
      />
      <InputSwitch
        position={SWITCH_B_POS}
        label="B"
        value={inputB}
        visualState={switchBState}
        onText={switchOnText}
        offText={switchOffText}
        switchId="b"
      />

      <GateSocket
        socketId={socket1.socketId}
        position={socket1.position}
        occupied={sockets.gate_slot_1 !== null}
        highlighted={highlightSocket === "gate_slot_1"}
        snapHint={snapHintSocket === "gate_slot_1"}
      />
      <GateSocket
        socketId={socket2.socketId}
        position={socket2.position}
        occupied={sockets.gate_slot_2 !== null}
        highlighted={highlightSocket === "gate_slot_2"}
        snapHint={snapHintSocket === "gate_slot_2"}
      />

      <OutputLed on={finalOutput === 1} />
    </group>
  );
}
