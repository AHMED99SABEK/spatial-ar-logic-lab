/**
 * Procedural Digital Logic Lab board — Member 2 (SDD 8.1), Phase C
 * restyle (P0.03/P0.04): ivory breadboard on a green PCB carrier, copper
 * traces, readable canvas-texture labels, and TRELLIS.2 GLB skins for the
 * toggle switches and LED (with procedural fallbacks).
 *
 * All socket/staging coordinates and interactive hitboxes are unchanged
 * from the geometry-hardened Phase B state — this pass is visual only.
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
  SWITCH_HITBOX,
} from "./boardLayout";
import { BREADBOARD, PCB, STATE, TRACE } from "./palette";
import { registerResource } from "./sceneResources";
import { TextLabel } from "./TextLabel";
import { MODEL_URLS, cloneModelSkin, useModelSkin, type ModelSkin } from "./useModelSkin";

/** Scene-local interaction kind for the A/B toggle switches (Batch C).
 *  The FROZEN InteractionTarget union is untouched: the bridge's hit test
 *  converts this userData kind into the scene-local switch target the
 *  controller understands, exactly as it does for components. */
export type SwitchId = "a" | "b";

/** Breadboard top-face texture: hole grid + power rails, drawn on canvas
 * so the ivory board reads as real hardware at mobile distance. */
function makeBreadboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  if (!ctx) return registerResource(texture);

  ctx.fillStyle = BREADBOARD.color;
  ctx.fillRect(0, 0, 512, 512);

  // Hole grid: 5-hole groups (classic breadboard strips). Board maps
  // 2.8 x 1.8 units to the texture; spacing tuned to stay visible.
  ctx.fillStyle = BREADBOARD.holeColor;
  const cols = 28;
  const rows = 18;
  const dx = 512 / (cols + 1);
  const dy = 512 / (rows + 1);
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      // Groups of 5 with a channel between groups.
      const inGroup = r % 6 < 5;
      if (!inGroup) continue;
      ctx.beginPath();
      ctx.arc(dx * (c + 1), dy * (r + 1), 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Power rails along the long edges.
  ctx.fillStyle = BREADBOARD.railPositive;
  ctx.fillRect(0, 6, 512, 8);
  ctx.fillStyle = BREADBOARD.railGround;
  ctx.fillRect(0, 498, 512, 8);

  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return registerResource(texture);
}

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
    return new THREE.TubeGeometry(curve, 4, 0.03, 8, false);
  }, [from, to]);

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(active ? TRACE.active : TRACE.idle),
        emissive: new THREE.Color(active ? TRACE.active : "#000000"),
        emissiveIntensity: active ? TRACE.activeEmissive : 0,
        roughness: TRACE.roughness,
        metalness: TRACE.metalness,
      }),
    [active]
  );

  return <mesh geometry={geometry} material={material} />;
}

function SkinNode({ skin, rotation }: { skin: ModelSkin; rotation?: [number, number, number] }) {
  const clone = useMemo(() => cloneModelSkin(skin), [skin]);
  const group = useRef<THREE.Group>(null);
  useMemo(() => {
    if (rotation && group.current) group.current.rotation.set(...rotation);
  }, [rotation]);
  return (
    <group ref={group} rotation={rotation}>
      <primitive object={clone.root} />
    </group>
  );
}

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
  const skin = useModelSkin(
    useMemo(() => ({ url: MODEL_URLS.toggleSwitch, targetWidth: 0.3 }), [])
  );
  // Tilt the bat toward on/off; the GLB's local +Y is up along the bat.
  const batRef = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const bat = batRef.current;
    if (!bat) return;
    // ±25° throw around Z; eased so the flip reads as a physical toggle.
    const target = value ? -0.44 : 0.44;
    bat.rotation.z += (target - bat.rotation.z) * Math.min(1, delta * 12);
  });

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
      {/* Mount pad on the board — emissive-tinged while hovered/engaged */}
      <mesh position={[0, 0.01, 0]} material={padMaterial}>
        <boxGeometry args={[0.34, 0.04, 0.26]} />
      </mesh>
      {skin ? (
        <group ref={batRef} position={[0, 0.03, 0]}>
          <SkinNode skin={skin} />
        </group>
      ) : (
        // Procedural fallback toggle
        <group ref={batRef} position={[0, 0.06, 0]}>
          <mesh position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.035, 0.05, 0.08, 12]} />
            <meshStandardMaterial color="#8a9296" roughness={0.3} metalness={0.85} />
          </mesh>
          <mesh position={[0, 0.13, 0]} rotation={[0, 0, value ? -0.3 : 0.3]}>
            <boxGeometry args={[0.05, 0.18, 0.05]} />
            <meshStandardMaterial color={STATE.red} roughness={0.35} />
          </mesh>
        </group>
      )}
      {showHalo && (
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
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
  const skin = useModelSkin(useMemo(() => ({ url: MODEL_URLS.led, targetWidth: 0.14 }), []));
  const emissiveMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(on ? STATE.teal : "#3f4a52"),
        emissive: new THREE.Color(on ? STATE.teal : "#000000"),
        emissiveIntensity: on ? 1.1 : 0,
        roughness: 0.15,
        metalness: 0,
      }),
    [on]
  );

  return (
    <group position={LED_POS as [number, number, number]}>
      {skin ? (
        <SkinNode skin={skin} />
      ) : (
        <>
          <mesh position={[0, 0.07, 0]} material={emissiveMaterial}>
            <cylinderGeometry args={[0.08, 0.08, 0.14, 16]} />
          </mesh>
          <mesh position={[0, 0, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.04, 16]} />
            <meshStandardMaterial color="#B9C3C6" roughness={0.3} metalness={0.8} />
          </mesh>
        </>
      )}
      {/* Halo: subtle light pool when ON — readable state beyond the
          dome's own emissive (SDD 19.9). */}
      {on && (
        <mesh position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.1, 0.24, 24]} />
          <meshBasicMaterial color={STATE.teal} transparent opacity={0.35} toneMapped={false} />
        </mesh>
      )}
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
  const outlineOpacity = highlighted ? 0.95 : snapHint ? 0.8 : occupied ? 0.25 : 0.12;

  return (
    <group
      ref={groupRef}
      position={position as [number, number, number]}
      name={`socket:${socketId}`}
    >
      {/* Silkscreen outline frame (amber when it's the objective) */}
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[0.78, 0.02, 0.62]} />
        <meshBasicMaterial
          color={outlineColor}
          transparent
          opacity={outlineOpacity}
        />
      </mesh>
      {/* Contact pads */}
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} position={[x, 0.03, 0]}>
          <boxGeometry args={[0.1, 0.04, 0.44]} />
          <meshStandardMaterial color={IC_PINS} roughness={0.25} metalness={0.9} />
        </mesh>
      ))}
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

const IC_PINS = "#B9C3C6";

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
  const breadboardTexture = useMemo(() => makeBreadboardTexture(), []);

  return (
    <group>
      {/* PCB carrier: green substrate slightly larger than the breadboard */}
      <mesh position={[0, -0.02, 0]}>
        <boxGeometry args={[BOARD.width + 0.12, BOARD.thickness, BOARD.height + 0.12]} />
        <meshStandardMaterial color={PCB.color} roughness={PCB.roughness} metalness={PCB.metalness} />
      </mesh>
      {/* Ivory breadboard top with hole-grid texture */}
      <mesh position={[0, BOARD.thickness / 2 + 0.005, 0]}>
        <boxGeometry args={[BOARD.width, 0.04, BOARD.height]} />
        <meshStandardMaterial
          color={BREADBOARD.color}
          roughness={BREADBOARD.roughness}
          metalness={0.05}
          map={breadboardTexture}
        />
      </mesh>
      {/* Breadboard side walls (visible at the tilted viewing angle) */}
      <mesh position={[0, BOARD.thickness / 2 - 0.03, 0]}>
        <boxGeometry args={[BOARD.width + 0.02, BOARD.thickness, BOARD.height + 0.02]} />
        <meshStandardMaterial color={BREADBOARD.sideColor} roughness={0.8} metalness={0.02} />
      </mesh>

      {/* Decorative copper traces (static) */}
      {[-0.6, 0, 0.6].map((z) => (
        <mesh key={z} position={[0, BOARD.thickness / 2 + 0.04, z]}>
          <boxGeometry args={[BOARD.width - 0.3, 0.01, 0.04]} />
          <meshStandardMaterial color={TRACE.idle} roughness={TRACE.roughness} metalness={TRACE.metalness} />
        </mesh>
      ))}

      {/* Signal traces: A,B → slot1; slot1 out + B → slot2; slot2 → LED */}
      <SignalTrace
        from={[-0.95, BOARD.thickness / 2 + 0.05, 0.35]}
        to={[-0.65, BOARD.thickness / 2 + 0.05, 0.28]}
        active={inputA === 1}
      />
      <SignalTrace
        from={[-0.95, BOARD.thickness / 2 + 0.05, -0.35]}
        to={[-0.65, BOARD.thickness / 2 + 0.05, -0.28]}
        active={inputB === 1}
      />
      <SignalTrace
        from={[-0.3, BOARD.thickness / 2 + 0.05, 0]}
        to={[0.35, BOARD.thickness / 2 + 0.05, 0]}
        active={andOutput === 1}
      />
      <SignalTrace
        from={[1.1, BOARD.thickness / 2 + 0.05, 0]}
        to={[1.25, BOARD.thickness / 2 + 0.05, 0]}
        active={finalOutput === 1}
      />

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
