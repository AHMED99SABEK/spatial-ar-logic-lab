import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";

/**
 * 3D circuit preview for the Laboratory Selection card (Page 02, D021).
 *
 * A faithful miniature of the actual lesson board — proportional board
 * slab, two socket pads (empty → highlighted cyan), the two gate modules
 * floating slightly above their sockets, input switches, and the LED —
 * rendered in the SDD dark palette with cyan edges. It is a PREVIEW:
 * static proportions from boardLayout constants, slow ambient rotation
 * only (halts under prefers-reduced-motion), no interaction. Lightweight:
 * primitives, no textures, DPR capped, no post-processing.
 */

const BOARD_COLOR = "#0f3d3e";
const SOCKET_COLOR = "#1f4f52";
const EDGE_CYAN = "#27C5D9";
const EDGE_BLUE = "#668CFF";
const LED_ON = "#4ADE80";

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
        <meshStandardMaterial color={BOARD_COLOR} roughness={0.8} metalness={0.1} />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[boardGeo]} />
        <lineBasicMaterial color={EDGE_CYAN} transparent opacity={0.4} />
      </lineSegments>

      {/* Two sockets — highlighted as the lesson targets */}
      {[-0.6, 0.6].map((x) => (
        <group key={x} position={[x, 0.09, 0]}>
          <mesh>
            <boxGeometry args={[0.62, 0.05, 0.5]} />
            <meshStandardMaterial color={SOCKET_COLOR} emissive={EDGE_CYAN} emissiveIntensity={0.35} />
          </mesh>
        </group>
      ))}

      {/* Gate modules floating above their sockets */}
      {[-0.6, 0.6].map((x) => (
        <group key={`gate-${x}`} position={[x, 0.35, 0]}>
          <mesh>
            <boxGeometry args={[0.44, 0.24, 0.3]} />
            <meshStandardMaterial color="#202D3D" roughness={0.4} metalness={0.3} />
          </mesh>
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(0.44, 0.24, 0.3)]} />
            <lineBasicMaterial color={x < 0 ? EDGE_CYAN : EDGE_BLUE} transparent opacity={0.9} />
          </lineSegments>
        </group>
      ))}

      {/* Input switches (A / B) */}
      {[-1.15, -1.0].map((x, i) => (
        <mesh key={`sw-${i}`} position={[x, 0.14, i === 0 ? 0.32 : -0.32]}>
          <boxGeometry args={[0.16, 0.16, 0.16]} />
          <meshStandardMaterial color="#151F30" emissive={EDGE_BLUE} emissiveIntensity={0.3} />
        </mesh>
      ))}

      {/* Output LED */}
      <mesh position={[1.2, 0.16, 0]}>
        <sphereGeometry args={[0.12, 16, 16]} />
        <meshStandardMaterial color={LED_ON} emissive={LED_ON} emissiveIntensity={0.9} />
      </mesh>

      {/* Signal trace hint: thin cyan line from sockets to LED */}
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
        <lineBasicMaterial color={EDGE_CYAN} transparent opacity={0.5} />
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
        <ambientLight intensity={0.7} color="#668CFF" />
        <directionalLight position={[2, 4, 4]} intensity={1.2} color="#27C5D9" />
        <pointLight position={[0, 2, 2]} intensity={6} color="#27C5D9" distance={6} />
        <Scene />
      </Canvas>
    </div>
  );
}
