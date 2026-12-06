/**
 * Soft fake contact shadows (Batch E01, shared by Batch H05).
 * One radial-gradient canvas texture + one material for the whole app;
 * no shadow maps (SDD 7.5 budget). Registered for explicit disposal.
 */
import { useMemo } from "react";
import * as THREE from "three";
import { registerResource } from "./sceneResources";

/** Batch E01: one shared soft contact-shadow texture (radial-gradient
 *  canvas). Cheap fake shadows ground the board and gates WITHOUT shadow
 *  maps — the SDD 7.5 performance budget stays intact. Registered in the
 *  scene resource registry for explicit disposal. */
let CONTACT_SHADOW_TEXTURE: THREE.CanvasTexture | null = null;
export function contactShadowTexture(): THREE.CanvasTexture {
  if (CONTACT_SHADOW_TEXTURE) return CONTACT_SHADOW_TEXTURE;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, "rgba(0,0,0,0.38)");
    g.addColorStop(0.55, "rgba(0,0,0,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  CONTACT_SHADOW_TEXTURE = registerResource(new THREE.CanvasTexture(canvas));
  return CONTACT_SHADOW_TEXTURE;
}

/** Shared shadow material — same lifetime as the shared texture (E04). */
let CONTACT_SHADOW_MATERIAL: THREE.MeshBasicMaterial | null = null;
export function contactShadowMaterial(texture: THREE.CanvasTexture): THREE.MeshBasicMaterial {
  if (CONTACT_SHADOW_MATERIAL) return CONTACT_SHADOW_MATERIAL;
  CONTACT_SHADOW_MATERIAL = registerResource(
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      toneMapped: false,
    })
  );
  return CONTACT_SHADOW_MATERIAL;
}

/** One shadow blob: a horizontal plane slightly above the given surface.
 *  The material is SHARED (one per app, cached with the texture) — repeated
 *  scene mounts re-use it instead of leaking registry entries (E04 review
 *  fix). Per-instance opacity is applied through mesh-level color
 *  multiplication is not needed here: the single board shadow uses the
 *  shared default opacity. */
export function ContactShadow({
  position,
  size,
}: {
  position: [number, number, number];
  size: [number, number];
}) {
  const texture = useMemo(() => contactShadowTexture(), []);
  const material = useMemo(() => contactShadowMaterial(texture), [texture]);
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} material={material} renderOrder={-1}>
      <planeGeometry args={size} />
    </mesh>
  );
}
