import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame } from "@react-three/fiber";

/**
 * Hero spatial illustration for the welcome page (reference spec §10).
 * A glass-like central cube with internal divisions, smaller floating cubes,
 * glossy spheres, thin elliptical orbit lines, and a fading perspective grid.
 * Rendered with transparent materials over the page background so there is
 * no hard image boundary. Motion is a slow orbit drift, disabled under
 * prefers-reduced-motion.
 */

const GLASS = { r: 1.4, g: 1.3, b: 1.8 } as const;

function GlassMaterial({ opacity = 0.35, tint = GLASS }: { opacity?: number; tint?: { r: number; g: number; b: number } }) {
  return (
    <meshPhysicalMaterial
      color={new THREE.Color(tint.r / 2.55, tint.g / 2.55, tint.b / 2.55)}
      transparent
      opacity={opacity}
      roughness={0.08}
      metalness={0.05}
      transmission={0}
      side={THREE.DoubleSide}
      depthWrite={false}
    />
  );
}

function EdgeBox({ size, color }: { size: number; color: string }) {
  const geo = useMemo(() => new THREE.BoxGeometry(size, size, size), [size]);
  return (
    <group>
      {/* faces */}
      <mesh geometry={geo}>
        <GlassMaterial opacity={0.16} />
      </mesh>
      {/* glowing edges */}
      <lineSegments>
        <edgesGeometry args={[geo]} />
        <lineBasicMaterial color={color} transparent opacity={0.9} />
      </lineSegments>
    </group>
  );
}

function Orbit({
  rx,
  ry,
  color,
  opacity,
}: {
  rx: number;
  ry: number;
  color: string;
  opacity: number;
}) {
  const geo = useMemo(() => {
    const curve = new THREE.EllipseCurve(0, 0, rx, ry, 0, Math.PI * 2);
    const pts = curve.getPoints(128).map((p) => new THREE.Vector3(p.x, p.y, 0));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [rx, ry]);
  return (
    <line>
      <primitive object={geo} attach="geometry" />
      <lineBasicMaterial color={color} transparent opacity={opacity} />
    </line>
  );
}

function Spin({ children, speed = 0.1, axis = "y" as "y" | "z" }: { children: React.ReactNode; speed?: number; axis?: "y" | "z" }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!ref.current) return;
    const d = reducedMotion() ? 0 : delta;
    if (axis === "y") ref.current.rotation.y += d * speed;
    else ref.current.rotation.z += d * speed;
  });
  return <group ref={ref}>{children}</group>;
}

function Float({ children, y = 0.1, period = 4 }: { children: React.ReactNode; y?: number; period?: number }) {
  const ref = useRef<THREE.Group>(null);
  const t = useRef(0);
  useFrame((_, delta) => {
    if (!ref.current) return;
    t.current += reducedMotion() ? 0 : delta;
    ref.current.position.y = Math.sin((t.current * Math.PI * 2) / period) * y;
  });
  return <group ref={ref}>{children}</group>;
}

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Spheres() {
  const spheres = [
    { p: [1.55, 0.35, 0.4] as const, c: "#4385ff" },
    { p: [-1.5, -0.55, 0.3] as const, c: "#895bff" },
    { p: [0.35, 1.35, -0.5] as const, c: "#39dfff" },
    { p: [-0.75, 1.15, 0.55] as const, c: "#438cff" },
  ];
  return (
    <>
      {spheres.map(({ p, c }, i) => (
        <mesh key={i} position={p as unknown as [number, number, number]}>
          <sphereGeometry args={[0.055, 24, 24]} />
          <meshStandardMaterial color={c} roughness={0.15} metalness={0.6} />
        </mesh>
      ))}
    </>
  );
}

function Scene() {
  return (
    <group>
      {/* Lighting: cyan key, blue ambient, violet rim */}
      <ambientLight intensity={1.1} color="#bcd8ff" />
      <directionalLight position={[3, 4, 5]} intensity={1.6} color="#39dfff" />
      <directionalLight position={[-4, 2, -3]} intensity={0.8} color="#895bff" />
      <pointLight position={[0, 3, 2]} intensity={12} color="#22d3ee" distance={9} />

      {/* Central glass cube with internal divisions */}
      <Spin speed={0.12}>
        <group>
          <EdgeBox size={1.55} color="#5541ff" />
          {/* internal cube sections */}
          <mesh>
            <boxGeometry args={[0.62, 0.62, 0.62]} />
            <GlassMaterial opacity={0.3} tint={{ r: 1.7, g: 1.5, b: 2.4 }} />
          </mesh>
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(0.62, 0.62, 0.62)]} />
            <lineBasicMaterial color="#39dfff" transparent opacity={0.95} />
          </lineSegments>
          {/* mid-size inner section */}
          <mesh>
            <boxGeometry args={[1.02, 1.02, 1.02]} />
            <GlassMaterial opacity={0.14} />
          </mesh>
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(1.02, 1.02, 1.02)]} />
            <lineBasicMaterial color="#895bff" transparent opacity={0.5} />
          </lineSegments>
        </group>
      </Spin>

      {/* Orbit lines */}
      <group rotation={[0.35, 0, -0.42]}>
        <Orbit rx={2.15} ry={1.45} color="#5541ff" opacity={0.35} />
      </group>
      <group rotation={[-0.5, 0.6, 0.15]}>
        <Orbit rx={1.85} ry={1.1} color="#c9d3f7" opacity={0.55} />
      </group>
      <group rotation={[0.2, -0.8, 0.5]}>
        <Orbit rx={2.0} ry={1.3} color="#39dfff" opacity={0.3} />
      </group>

      {/* Floating smaller cubes */}
      <Float y={0.08} period={5}>
        <group position={[-1.7, 0.85, 0.3]} rotation={[0.4, 0.7, 0]}>
          <EdgeBox size={0.42} color="#438cff" />
        </group>
      </Float>
      <Float y={0.1} period={6}>
        <group position={[1.85, 0.15, -0.2]} rotation={[0.2, -0.5, 0.3]}>
          <EdgeBox size={0.62} color="#895bff" />
        </group>
      </Float>
      <Float y={0.07} period={4.5}>
        <group position={[-1.35, -1.0, 0.5]} rotation={[-0.3, 0.2, 0.5]}>
          <EdgeBox size={0.3} color="#39dfff" />
        </group>
      </Float>
      <Float y={0.09} period={5.5}>
        <group position={[0.5, -1.25, 0.4]} rotation={[0.5, 0.3, -0.2]}>
          <EdgeBox size={0.36} color="#5541ff" />
        </group>
      </Float>

      <Spheres />

      {/* Perspective grid platform, fading into the background */}
      <gridHelper
        args={[7, 14, "#c9d3f7", "#e1e7f8"]}
        position={[0, -1.85, 0]}
      />
    </group>
  );
}

export function SpatialIllustration() {
  return (
    <div className="h-full w-full" aria-hidden>
      <Canvas
        camera={{ position: [0, 0.6, 5.4], fov: 42 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
        style={{ background: "transparent" }}
      >
        <Suspense fallback={null}>
          <Scene />
        </Suspense>
      </Canvas>
    </div>
  );
}
