/**
 * TRELLIS.2 GLB model loading — Member 2, Phase C pilot (D026).
 * The generated models are visual SKINS only: every interactive surface
 * (hit proxies, snap anchors, drag math) stays procedural. If a model is
 * missing, fails to parse, or the browser can't decode it, the scene
 * silently falls back to the procedural geometry — the app never depends
 * on the assets being present.
 *
 * Models load from the committed /models/ bundle (same origin, no runtime
 * AI, no remote requests). Loads are one-per-model via a shared cache.
 */

import * as THREE from "three";
import { useEffect, useState } from "react";

/** Parsed + normalized model: geometry is baked to sit on origin, +Y up,
 * facing +Z (toward the camera), at the given target size. */
export interface ModelSkin {
  root: THREE.Group;
  /** Union bounds of the normalized model (local space). */
  size: THREE.Vector3;
}

export interface ModelSkinSpec {
  /** URL under /models/, e.g. "/models/and-ic.glb"; null = no skin
   * (procedural fallback), no fetch attempted. */
  url: string | null;
  /** Longest horizontal footprint the model should occupy (scene units). */
  targetWidth: number;
}

const CACHE = new Map<string, ModelSkin | null>();
const pending = new Map<string, Promise<ModelSkin | null>>();

function normalize(root: THREE.Group, targetWidth: number): ModelSkin {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const footprint = Math.max(size.x, size.z);
  // GLBs are ~meter real-world scale (19mm DIP); scale to scene units.
  const scale = footprint > 0 ? targetWidth / footprint : 1;
  root.scale.setScalar(scale);

  // Re-measure after scaling, then center the model on the origin and drop
  // it onto the y=0 plane (components sit ON the board surface).
  const scaled = new THREE.Box3().setFromObject(root);
  const center = scaled.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= scaled.min.y;

  return { root, size: scaled.getSize(new THREE.Vector3()) };
}

async function loadModel(url: string, targetWidth: number): Promise<ModelSkin | null> {
  try {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    // Skins never participate in raycasts — the procedural hit proxy owns
    // interaction; the skin is purely visual.
    root.traverse((obj) => {
      obj.raycast = () => {};
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).frustumCulled = true;
      }
    });
    return normalize(root, targetWidth);
  } catch {
    // Missing file / parse error / unsupported: procedural fallback.
    return null;
  }
}

/** In-scene React hook. Returns null until loaded (fallback renders in
 * the meantime) or permanently on failure. A null `url` never loads.
 * The cached root is shared; mounts that attach it must clone it
 * (see cloneModelSkin) because a three.js object has one parent. */
export function useModelSkin(spec: ModelSkinSpec): ModelSkin | null {
  const cacheKey = spec.url ?? "none";
  const [skin, setSkin] = useState<ModelSkin | null>(CACHE.get(cacheKey) ?? null);

  useEffect(() => {
    if (!spec.url) {
      setSkin(null);
      return;
    }
    if (CACHE.has(cacheKey)) {
      setSkin(CACHE.get(cacheKey) ?? null);
      return;
    }
    let alive = true;
    let job = pending.get(cacheKey);
    if (!job) {
      job = loadModel(spec.url, spec.targetWidth);
      pending.set(cacheKey, job);
      // Cache the settled result (null included) so every later mount is
      // synchronous and a failed load never retries per frame.
      job.then((result) => {
        CACHE.set(cacheKey, result);
        pending.delete(cacheKey);
      });
    }
    job.then((result) => {
      if (alive) setSkin(result);
    });
    return () => {
      alive = false;
    };
  }, [spec.url, spec.targetWidth, cacheKey]);

  return skin;
}

/** Clone a cached skin for exclusive use by one mount. Clones share
 *  geometry + material references with the cache (cheap), and skins don't
 *  raycast so cloned transforms are purely visual. */
export function cloneModelSkin(skin: ModelSkin): ModelSkin {
  const root = skin.root.clone();
  root.traverse((obj) => {
    obj.raycast = () => {};
  });
  return { root, size: skin.size.clone() };
}

/**
 * Batch B: clone with per-mount materials and opacity applied — used for
 * the inventory-locked dimming. Material clones are per-mount so the shared
 * cache root (and the other gate) never inherits the transparency.
 */
export function cloneModelSkinWithOpacity(skin: ModelSkin, opacity: number): ModelSkin {
  const root = skin.root.clone();
  root.traverse((obj) => {
    obj.raycast = () => {};
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.material) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mesh.material = materials.map((m) => {
        const cloned = m.clone();
        cloned.transparent = true;
        cloned.opacity = opacity;
        return cloned;
      });
      if (Array.isArray(mesh.material) && materials.length === 1) {
        mesh.material = mesh.material[0];
      }
    }
  });
  return { root, size: skin.size.clone() };
}

/** Model URLs for the skins integrated in Phase C. */
export const MODEL_URLS = {
  andIc: "/models/and-ic.glb",
  xorIc: "/models/xor-ic.glb",
  toggleSwitch: "/models/toggle-switch.glb",
  led: "/models/led-5mm.glb",
} as const;

/** Test hook: clear the model cache. */
export function clearModelSkinCache(): void {
  CACHE.clear();
  pending.clear();
}
