/**
 * Batch H02/H05: reusable procedural SPDT bat-handle toggle switch.
 * The bat eases to its ON/OFF throw with a slight overshoot so the flip
 * reads as a physical toggle. Animation runs in useFrame (no React state),
 * so it never triggers React commits.
 */
import { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { TOGGLE } from "./componentSpecs";
import {
  standardMaterial,
  toggleBatGeometry,
  toggleBushingGeometry,
  toggleCapGeometry,
  toggleHousingGeometry,
} from "./sharedAssets";

/** Target bat angle (around Z) for a switch value: ON leans toward +X. */
export function toggleBatAngle(value: 0 | 1): number {
  return value ? -TOGGLE.throw : TOGGLE.throw;
}

/**
 * One damped-spring step toward the target angle. Pure so the motion can be
 * tested: converges, stays bounded, frame-rate independent via dt clamping.
 */
export function stepToggleSpring(
  angle: number,
  velocity: number,
  target: number,
  dt: number
): { angle: number; velocity: number } {
  const step = Math.min(dt, 1 / 30);
  const stiffness = 260;
  const damping = 22;
  const accel = stiffness * (target - angle) - damping * velocity;
  const nextVelocity = velocity + accel * step;
  return { angle: angle + nextVelocity * step, velocity: nextVelocity };
}

export function ToggleSwitchModel({ value }: { value: 0 | 1 }) {
  const batRef = useRef<THREE.Mesh>(null);
  const motion = useRef({ angle: toggleBatAngle(value), velocity: 0 });
  useFrame((_, delta) => {
    const bat = batRef.current;
    if (!bat) return;
    const target = toggleBatAngle(value);
    const m = motion.current;
    if (Math.abs(target - m.angle) < 1e-4 && Math.abs(m.velocity) < 1e-3) return;
    motion.current = stepToggleSpring(m.angle, m.velocity, target, delta);
    bat.rotation.z = motion.current.angle;
  });

  const { housing, bushing } = TOGGLE;
  const pivotY = housing.y + housing.height + bushing.height;
  return (
    <group name="toggle-switch-model">
      <mesh
        geometry={toggleHousingGeometry()}
        material={standardMaterial("switchHousing")}
        position={[0, housing.y + housing.height / 2, 0]}
      />
      <mesh
        geometry={toggleBushingGeometry()}
        material={standardMaterial("chrome")}
        position={[0, housing.y + housing.height + bushing.height / 2, 0]}
      />
      <mesh
        ref={batRef}
        geometry={toggleBatGeometry()}
        material={standardMaterial("chrome")}
        position={[0, pivotY, 0]}
        rotation={[0, 0, toggleBatAngle(value)]}
      >
        <mesh
          geometry={toggleCapGeometry()}
          material={standardMaterial("leverCap")}
          position={[0, TOGGLE.bat.length, 0]}
        />
      </mesh>
    </group>
  );
}
