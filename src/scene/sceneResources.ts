/**
 * Scene resource management — Member 2 (SDD 7.5, 19.5).
 * Central registry for manually created geometries/materials so disposal is
 * explicit and single-owner. R3F disposes its declaratively-owned objects;
 * anything created outside that path (e.g. cached gate silhouettes) must
 * register here. webglcontextlost is surfaced as a visible recovery state.
 */

import * as THREE from "three";

const registry = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();

export function registerResource<T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(resource: T): T {
  registry.add(resource);
  return resource;
}

export function disposeResource(resource: THREE.BufferGeometry | THREE.Material | THREE.Texture): void {
  if (!registry.has(resource)) return; // never double-dispose shared resources
  registry.delete(resource);
  resource.dispose();
}

export function disposeAllResources(): void {
  for (const resource of registry) resource.dispose();
  registry.clear();
}
/** Attach context-loss recovery to an R3F WebGL renderer (SDD 7.5). */
export function bindContextLossRecovery(
  canvas: HTMLCanvasElement,
  onLost: () => void,
  onRestored: () => void
): () => void {
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  const restored = () => onRestored();
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  return () => {
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
  };
}
