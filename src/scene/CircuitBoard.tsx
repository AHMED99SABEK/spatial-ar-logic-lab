/**
 * Procedural Digital Logic Lab board — Member 2 (SDD 8.1).
 * All geometry is procedural Three.js primitives; no external assets.
 */

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { SocketId, SocketOccupancy } from "../types/circuit";
import {
  BOARD,
  LED_POS,
  SOCKET_ANCHORS,
  SOCKET_LABELS,
  SWITCH_A_POS,
  SWITCH_B_POS,
} from "./boardLayout";

const BOARD_COLOR = "#0f3d3e";
const TRACE_COLOR_OFF = "#1d6a66";
const TRACE_COLOR_ON = "#2ee6ff";
const SOCKET_COLOR_EMPTY = "#1f4f52";
const SOCKET_COLOR_ACTIVE = "#27C5D9";

function SignalTrace({
  from,
  to,
  active,
}: {
  from: readonly [number, number, number];
  to: readonly [number, number, number];
  active: boolean;
}) {
  const geometry = useMemo(() => {
    const curve = new THREE.LineCurve3(
      new THREE.Vector3(...from),
      new THREE.Vector3(...to)
    );
    return new THREE.TubeGeometry(curve, 4, 0.035, 8, false);
  }, [from, to]);

  const material = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(active ? TRACE_COLOR_ON : TRACE_COLOR_OFF),
        // ON traces glow; OFF traces stay clearly distinguishable from the
        // board base (Q008 item 7 — trace contrast).
        toneMapped: false,
      }),
    [active]
  );

  return <mesh geometry={geometry} material={material} />;
}

function InputSwitch({
  position,
  label: _label,
  value,
}: {
  position: readonly [number, number, number];
  label: string;
  value: 0 | 1;
}) {
  const leverRef = useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    const lever = leverRef.current;
    if (!lever) return;
    const targetX = value ? 0.09 : -0.09;
    lever.position.x += (targetX - lever.position.x) * Math.min(1, delta * 12);
  });

  return (
    <group position={position as [number, number, number]}>
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[0.34, 0.1, 0.24]} />
        <meshStandardMaterial color="#202D3D" />
      </mesh>
      <mesh ref={leverRef} position={[0, 0.14, 0]}>
        <boxGeometry args={[0.16, 0.06, 0.1]} />
        <meshStandardMaterial
          color={value ? "#4ADE80" : "#91A1B5"}
          emissive={value ? "#4ADE80" : "#000000"}
          emissiveIntensity={value ? 0.7 : 0}
        />
      </mesh>
      <mesh position={[0, -0.16, 0.02]}>
        <planeGeometry args={[0.3, 0.2]} />
        <meshBasicMaterial color="#F1F5F9" transparent opacity={0.001} />
      </mesh>
      {/* Label plate (A/B). Real text labels are DOM overlays owned by
          Member 1; this keeps the scene self-describing for touch play. */}
      <mesh position={[0, 0.32, 0]}>
        <planeGeometry args={[0.18, 0.12]} />
        <meshBasicMaterial color="#668CFF" transparent opacity={0.9} />
      </mesh>
    </group>
  );
}

function OutputLed({ on }: { on: boolean }) {
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(on ? "#4ADE80" : "#123524"),
        emissive: new THREE.Color(on ? "#4ADE80" : "#000000"),
        emissiveIntensity: on ? 1.4 : 0,
      }),
    [on]
  );
  return (
    <group position={LED_POS as [number, number, number]}>
      <mesh material={material}>
        <cylinderGeometry args={[0.16, 0.16, 0.12, 16]} />
      </mesh>
      <mesh position={[0, 0, -0.08]} rotation={[-Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.2, 0.2, 0.04, 16]} />
        <meshStandardMaterial color="#151F30" />
      </mesh>
    </group>
  );
}

/**
 * Socket visual states (Q008 usability pass):
 *  - occupied: gate locked in, calm accent tint
 *  - highlighted: current objective target — high-contrast glow outline +
 *    pulsing emissive + a "DROP HERE" beacon plate above the socket
 *  - snapHint: a gate is being dragged near this socket — outline brightens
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

  const outlineColor = occupied ? SOCKET_COLOR_ACTIVE : snapHint ? "#FBBF24" : "#668CFF";
  const outlineOpacity = highlighted ? 0.95 : snapHint ? 0.8 : occupied ? 0.25 : 0.12;
  const pinColor = occupied ? SOCKET_COLOR_ACTIVE : highlighted ? "#668CFF" : SOCKET_COLOR_EMPTY;

  return (
    <group
      ref={groupRef}
      position={position as [number, number, number]}
      name={`socket:${socketId}`}
    >
      {/* Base pad */}
      <mesh>
        <boxGeometry args={[0.72, 0.06, 0.56]} />
        <meshStandardMaterial color="#0d3335" />
      </mesh>
      {/* High-contrast outline frame (always present, intensity by state) */}
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[0.78, 0.02, 0.62]} />
        <meshBasicMaterial
          color={outlineColor}
          transparent
          opacity={outlineOpacity}
        />
      </mesh>
      {/* Contact pins */}
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} position={[x, 0.07, 0]}>
          <boxGeometry args={[0.1, 0.08, 0.44]} />
          <meshStandardMaterial
            color={pinColor}
            emissive={pinColor}
            emissiveIntensity={highlighted ? 1.2 : snapHint ? 0.9 : 0.2}
          />
        </mesh>
      ))}
      {/* Socket label plate: bright bar above the socket encoding the label
          in height (label text itself is a DOM overlay owned by Member 1). */}
      <mesh position={[0, 0.05, 0.42]}>
        <boxGeometry args={[0.6, 0.02, 0.1]} />
        <meshBasicMaterial color={highlighted ? "#F1F5F9" : "#91A1B5"} transparent opacity={highlighted ? 0.95 : 0.5} />
      </mesh>
      {/* DROP HERE beacon on the required socket (Q008 item 5) */}
      {highlighted && !occupied && (
        <DropHereBeacon label={label} />
      )}
    </group>
  );
}

/**
 * "DROP HERE" indicator: a floating emissive plate above the required
 * socket, sized to be legible at mobile distance. Bicolor + geometry so
 * it's readable without color vision (bright plate + downward arrow-ish
 * chevron bar). Member 1 can replace with an HTML/Drei Text overlay for
 * crisper type; this keeps the scene self-describing.
 */
function DropHereBeacon({ label }: { label: string }) {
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
  void label;
  return (
    <group ref={beaconRef} position={[0, 0.55, 0]}>
      {/* Main plate */}
      <mesh>
        <boxGeometry args={[0.66, 0.16, 0.04]} />
        <meshStandardMaterial
          color="#27C5D9"
          emissive="#27C5D9"
          emissiveIntensity={1.6}
          roughness={0.4}
        />
      </mesh>
      {/* Chevron bar pointing down at the socket */}
      <mesh position={[0, -0.14, 0]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.14, 0.14, 0.03]} />
        <meshStandardMaterial
          color="#F1F5F9"
          emissive="#F1F5F9"
          emissiveIntensity={1.2}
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
}

export function CircuitBoard({
  sockets,
  inputA,
  inputB,
  andOutput,
  finalOutput,
  highlightSocket = null,
  snapHintSocket = null,
}: CircuitBoardProps) {
  const socket1 = SOCKET_ANCHORS[0];
  const socket2 = SOCKET_ANCHORS[1];
  const gateTopY = BOARD.thickness / 2 + 0.05;

  return (
    <group>
      <mesh position={[0, 0, 0]} receiveShadow={false} castShadow={false}>
        <boxGeometry args={[BOARD.width, BOARD.thickness, BOARD.height]} />
        <meshStandardMaterial color={BOARD_COLOR} roughness={0.65} metalness={0.15} />
      </mesh>

      {/* Decorative PCB traces (static, brighter for contrast Q008) */}
      {[-0.6, 0, 0.6].map((z) => (
        <mesh key={z} position={[0, BOARD.thickness / 2 + 0.005, z]}>
          <boxGeometry args={[BOARD.width - 0.3, 0.01, 0.05]} />
          <meshBasicMaterial color={TRACE_COLOR_OFF} />
        </mesh>
      ))}

      {/* Signal traces: A,B → slot1; slot1 out + B → slot2; slot2 → LED */}
      <SignalTrace
        from={[-0.95, BOARD.thickness / 2 + 0.03, 0.35]}
        to={[-0.65, BOARD.thickness / 2 + 0.03, 0.28]}
        active={inputA === 1}
      />
      <SignalTrace
        from={[-0.95, BOARD.thickness / 2 + 0.03, -0.35]}
        to={[-0.65, BOARD.thickness / 2 + 0.03, -0.28]}
        active={inputB === 1}
      />
      <SignalTrace
        from={[-0.3, BOARD.thickness / 2 + 0.03, 0]}
        to={[0.35, BOARD.thickness / 2 + 0.03, 0]}
        active={andOutput === 1}
      />
      <SignalTrace
        from={[1.1, BOARD.thickness / 2 + 0.03, 0]}
        to={[1.25, BOARD.thickness / 2 + 0.03, 0]}
        active={finalOutput === 1}
      />

      <InputSwitch position={SWITCH_A_POS} label="A" value={inputA} />
      <InputSwitch position={SWITCH_B_POS} label="B" value={inputB} />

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
      <mesh position={[0, gateTopY + 0.4, 0]} visible={false}>
        <boxGeometry args={[0.01, 0.01, 0.01]} />
      </mesh>
    </group>
  );
}
