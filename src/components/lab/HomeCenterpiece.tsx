import { useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";

/**
 * Home screen 3D centerpiece (SDD §4.2 / §5B, D020).
 *
 * A procedural glass-like cube cluster with cyan illumination and
 * circuit-inspired orbit lines — the same visual language as the product's
 * board/gates, in the SDD §4.1 dark palette. Lightweight by design:
 * a handful of primitives, no post-processing, no textures, DPR capped,
 * slow rotation that stops entirely under prefers-reduced-motion.
 */

const BG = "#0B1220";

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
      {/* Central glass cube: transparent faces + cyan glowing edges */}
      <mesh geometry={edges[0]}>
        <meshPhysicalMaterial
          color="#151F30"
          transparent
          opacity={0.55}
          roughness={0.15}
          metalness={0.2}
          side={THREE.DoubleSide}
        />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[edges[0]]} />
        <lineBasicMaterial color="#27C5D9" transparent opacity={0.9} />
      </lineSegments>

      {/* Inner cube: slower counter-rotation, blue edges */}
      <mesh ref={inner} geometry={edges[1]}>
        <meshPhysicalMaterial
          color="#202D3D"
          transparent
          opacity={0.7}
          roughness={0.1}
          metalness={0.3}
        />
      </mesh>
      <lineSegments>
        <edgesGeometry args={[edges[1]]} />
        <lineBasicMaterial color="#668CFF" transparent opacity={0.7} />
      </lineSegments>

      {/* Mid shell: faintest wire cube for depth */}
      <lineSegments>
        <edgesGeometry args={[edges[2]]} />
        <lineBasicMaterial color="#27C5D9" transparent opacity={0.25} />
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
          <lineBasicMaterial color="#27C5D9" transparent opacity={0.35} />
        </line>
      </group>
      <group rotation={[-0.3, 0.8, 0.2]}>
        <line>
          <primitive object={geometries[1]} attach="geometry" />
          <lineBasicMaterial color="#668CFF" transparent opacity={0.25} />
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
        onCreated={({ gl }) => gl.setClearColor(BG, 0)}
        style={{ background: "transparent" }}
      >
        <ambientLight intensity={0.6} color="#668CFF" />
        <directionalLight position={[3, 4, 5]} intensity={1.4} color="#27C5D9" />
        <pointLight position={[0, 2, 3]} intensity={8} color="#27C5D9" distance={8} />
        <CubeCluster />
        <OrbitLines />
      </Canvas>
    </div>
  );
}
