import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";

/**
 * Home screen 3D centerpiece (SDD §4.2 / §5B, D020; Batch 2 palette).
 *
 * A procedural glass-like cube cluster with teal illumination and
 * circuit-inspired orbit lines — the same visual language as the product's
 * board/gates, in the Batch 2 premium-lab palette (teal/green/amber, no
 * neon or purple). Lightweight by design: a handful of primitives, no
 * post-processing, no textures, DPR capped, slow rotation that stops
 * entirely under prefers-reduced-motion.
 */

// Palette matched to the design tokens (teal primary, green secondary, amber accent)
const TEAL = "#087F8C";
const GREEN = "#246B45";
const AMBER = "#D99C35";

function CubeCluster() {
  const group = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Mesh>(null);

  const edges = useMemo(
    () => [
      new THREE.BoxGeometry(1.5, 1.5, 1.5),
      new THREE.BoxGeometry(0.6, 0.6, 0.6),
      new THREE.BoxGeometry(1.0, 1.0, 1.0),
    ],
    []
  );

  useFrame((_, delta) => {
    if (reducedMotion()) return;
    if (group.current) group.current.rotation.y += delta * 0.15;
    if (inner.current) {
      inner.current.rotation.x += delta * 0.2;
      inner.current.rotation.y += delta * 0.1;
    }
  });

  return (
    <group ref={group}>
      {/* Central glass cube: transparent faces + teal edges */}
      <mesh geometry={edges[0]}>
        <meshPhysicalMaterial
          color="#8AB8BE"
          transparent
          opacity={0.28}
          roughness={0.2}
          metalness={0.25}
          side={THREE.DoubleSide}
        />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[edges[0]]} />
        <lineBasicMaterial color={TEAL} transparent opacity={0.85} />
      </lineSegments>

      {/* Inner cube: slower counter-rotation, green edges */}
      <mesh ref={inner} geometry={edges[1]}>
        <meshPhysicalMaterial
          color="#9DBFAE"
          transparent
          opacity={0.4}
          roughness={0.25}
          metalness={0.2}
        />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[edges[1]]} />
        <lineBasicMaterial color={GREEN} transparent opacity={0.7} />
      </lineSegments>

      {/* Mid shell: faintest wire cube for depth */}
      <lineSegments>
        <edgesGeometry args={[edges[2]]} />
        <lineBasicMaterial color={TEAL} transparent opacity={0.22} />
      </lineSegments>
    </group>
  );
}

function OrbitLines() {
  const geometries = useMemo(
    () =>
      [1.9, 2.3].map(
        (r) =>
          new THREE.BufferGeometry().setFromPoints(
            new THREE.EllipseCurve(0, 0, r, r * 0.6, 0, Math.PI * 2)
              .getPoints(96)
              .map((p) => new THREE.Vector3(p.x, p.y, 0))
          )
      ),
    []
  );
  return (
    <>
      <group rotation={[0.5, 0, -0.4]}>
        <line>
          <primitive object={geometries[0]} attach="geometry" />
          <lineBasicMaterial color={TEAL} transparent opacity={0.3} />
        </line>
      </group>
      <group rotation={[-0.3, 0.8, 0.2]}>
        <line>
          <primitive object={geometries[1]} attach="geometry" />
          <lineBasicMaterial color={AMBER} transparent opacity={0.22} />
        </line>
      </group>
    </>
  );
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function HomeCenterpiece() {
  return (
    <div className="pointer-events-none h-full w-full" aria-hidden>
      <Canvas
        camera={{ position: [0, 0.4, 4.4], fov: 42 }}
        dpr={[1, 1.3]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
        style={{ background: "transparent" }}
      >
        <ambientLight intensity={0.75} color="#ffffff" />
        <directionalLight position={[3, 4, 5]} intensity={1.2} color="#ffffff" />
        <pointLight position={[0, 2, 3]} intensity={6} color={TEAL} distance={8} />
        <CubeCluster />
        <OrbitLines />
      </Canvas>
    </div>
  );
}
