import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";

/**
 * 3D circuit preview for the Laboratory Selection card (Page 02, D021).
 *
 * A faithful miniature of the actual lesson board — proportional board
 * slab, two socket pads (empty → highlighted teal), the two gate modules
 * floating slightly above their sockets, input switches, and the LED —
 * rendered in the Batch 2 premium-lab palette (teal/green, white lighting,
 * realistic board material). It is a PREVIEW: static proportions from
 * boardLayout constants, slow ambient rotation only (halts under
 * prefers-reduced-motion), no interaction. Lightweight: primitives, no
 * textures, DPR capped, no post-processing.
 */

// Batch 2 palette — realistic electronics materials
const BOARD_COLOR = "#1d6a5e";
const SOCKET_COLOR = "#c8cfc8";
const EDGE_TEAL = "#087F8C";
const EDGE_GREEN = "#246B45";
const LED_ON = "#D99C35";
const GATE_BODY = "#2b3a40";

function Scene() {
  const group = useRef<THREE.Group>(null);

  const boardGeo = useMemo(() => new THREE.BoxGeometry(2.6, 0.1, 1.6), []);

  useFrame((_, delta) => {
    if (reducedMotion()) return;
    if (group.current) group.current.rotation.y += delta * 0.12;
  });

  return (
    <group ref={group} position={[0, -0.15, 0]}>
      {/* Board slab */}
      <mesh geometry={boardGeo}>
        <meshStandardMaterial color={BOARD_COLOR} roughness={0.85} metalness={0.05} />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[boardGeo]} />
        <lineBasicMaterial color={EDGE_TEAL} transparent opacity={0.35} />
      </lineSegments>

      {/* Two sockets — highlighted as the lesson targets */}
      {[-0.6, 0.6].map((x) => (
        <group key={x} position={[x, 0.09, 0]}>
          <mesh>
            <boxGeometry args={[0.62, 0.05, 0.5]} />
            <meshStandardMaterial color={SOCKET_COLOR} roughness={0.6} metalness={0.2} />
          </mesh>
        </group>
      ))}

      {/* Gate modules floating above their sockets */}
      {[-0.6, 0.6].map((x) => (
        <group key={`gate-${x}`} position={[x, 0.35, 0]}>
          <mesh>
            <boxGeometry args={[0.44, 0.24, 0.3]} />
            <meshStandardMaterial color={GATE_BODY} roughness={0.4} metalness={0.3} />
          </mesh>
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(0.44, 0.24, 0.3)]} />
            <lineBasicMaterial color={x < 0 ? EDGE_TEAL : EDGE_GREEN} transparent opacity={0.85} />
          </lineSegments>
        </group>
      ))}

      {/* Input switches (A / B) */}
      {[-1.15, -1.0].map((x, i) => (
        <mesh key={`sw-${i}`} position={[x, 0.14, i === 0 ? 0.32 : -0.32]}>
          <boxGeometry args={[0.16, 0.16, 0.16]} />
          <meshStandardMaterial color={GATE_BODY} roughness={0.5} metalness={0.25} />
        </mesh>
      ))}

      {/* Output LED */}
      <mesh position={[1.2, 0.16, 0]}>
        <sphereGeometry args={[0.12, 16, 16]} />
        <meshStandardMaterial color={LED_ON} emissive={LED_ON} emissiveIntensity={0.8} />
      </mesh>

      {/* Signal trace hint: thin teal line from sockets to LED */}
      <line>
        <primitive
          object={
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(-0.6, 0.08, 0),
              new THREE.Vector3(0.6, 0.08, 0),
              new THREE.Vector3(1.1, 0.08, 0),
            ])
          }
          attach="geometry"
        />
        <lineBasicMaterial color={EDGE_TEAL} transparent opacity={0.5} />
      </line>
    </group>
  );
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function LabPreview() {
  return (
    <div className="h-full w-full" aria-hidden>
      <Canvas
        camera={{ position: [0, 1.6, 3.4], fov: 40 }}
        dpr={[1, 1.3]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
        style={{ background: "transparent" }}
      >
        <ambientLight intensity={0.9} color="#ffffff" />
        <directionalLight position={[2, 4, 4]} intensity={1.4} color="#ffffff" />
        <pointLight position={[0, 2, 2]} intensity={4} color={EDGE_TEAL} distance={6} />
        <Scene />
      </Canvas>
    </div>
  );
}
