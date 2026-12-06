/**
 * Batch H: shared, lazily-created materials, geometries and textures for
 * the procedural component library. Every gate, switch, LED and wire of
 * the same kind reuses ONE instance (memory + draw-state stays flat as Free
 * Lab adds instances). All are registered in the scene resource registry
 * so `disposeAllResources()` releases them on teardown; three.js re-uploads
 * a disposed resource transparently if a later mount uses it again.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { registerResource } from "../sceneResources";
import {
  DIP,
  LED,
  LED_COLORS,
  LOGIC_EXPRESSION,
  TOGGLE,
  dipPinXs,
  ledVisual,
  type LedColor,
  type LogicModelType,
} from "./componentSpecs";

const cache = new Map<string, unknown>();

/** Memoize one shared resource per key (registered for disposal). */
function shared<T extends THREE.Material | THREE.BufferGeometry | THREE.Texture>(
  key: string,
  create: () => T
): T {
  const hit = cache.get(key) as T | undefined;
  if (hit) return hit;
  const made = registerResource(create());
  cache.set(key, made);
  return made;
}

/** Test hook: number of distinct shared resources created so far. */
export function sharedAssetCount(): number {
  return cache.size;
}

/** Test hook: forget cached resources (they are disposed via the registry). */
export function clearSharedAssets(): void {
  cache.clear();
}

// --- Materials ---------------------------------------------------------------

export const MATERIAL_SPECS = {
  /** Black epoxy IC package: satin, not glossy. */
  icBody: { color: "#17191b", roughness: 0.62, metalness: 0.05 },
  /** Tin-plated leads. */
  pinMetal: { color: "#c8cdd1", roughness: 0.28, metalness: 0.95 },
  /** Polished bat / bushing. */
  chrome: { color: "#e3e6e8", roughness: 0.16, metalness: 1 },
  /** Switch housing: dark blue-grey glass-filled nylon. */
  switchHousing: { color: "#243241", roughness: 0.55, metalness: 0.05 },
  /** Red lever cap: makes the switch readable at phone distance. */
  leverCap: { color: "#c8372b", roughness: 0.35, metalness: 0.05 },
  /** Breadboard ivory ABS (side walls; the top uses the printed texture). */
  ivory: { color: "#efeadc", roughness: 0.8, metalness: 0 },
} as const;

type MaterialKey = keyof typeof MATERIAL_SPECS;

export function standardMaterial(key: MaterialKey): THREE.MeshStandardMaterial {
  return shared(`mat:${key}`, () => new THREE.MeshStandardMaterial({ ...MATERIAL_SPECS[key] }));
}

/** IC body, optionally dimmed (inventory-locked); one material per opacity. */
export function icBodyMaterial(opacity?: number): THREE.MeshStandardMaterial {
  if (opacity === undefined || opacity >= 1) return standardMaterial("icBody");
  const rounded = Math.round(opacity * 100) / 100;
  return shared(
    `mat:icBody@${rounded}`,
    () =>
      new THREE.MeshStandardMaterial({
        ...MATERIAL_SPECS.icBody,
        transparent: true,
        opacity: rounded,
      })
  );
}

export function notchMaterial(): THREE.MeshStandardMaterial {
  return shared("mat:notch", () => new THREE.MeshStandardMaterial({ color: "#0b0c0d", roughness: 0.9 }));
}

/** Printed IC marking (name + expression), one texture/material per type. */
export function icMarkingMaterial(type: LogicModelType, opacity = 1): THREE.MeshBasicMaterial {
  const rounded = Math.round(opacity * 100) / 100;
  return shared(
    `mat:icMark:${type}@${rounded}`,
    () =>
      new THREE.MeshBasicMaterial({
        map: icMarkingTexture(type),
        transparent: true,
        opacity: rounded,
        depthWrite: false,
      })
  );
}

/** Translucent LED dome; ON adds strong emissive (bloom-free glow). */
export function ledDomeMaterial(color: LedColor, on: boolean): THREE.MeshStandardMaterial {
  const palette = LED_COLORS[color];
  return shared(
    `mat:led:${color}:${on ? "on" : "off"}`,
    () =>
      new THREE.MeshStandardMaterial({
        color: on ? palette.on : palette.off,
        emissive: new THREE.Color(on ? palette.on : "#000000"),
        emissiveIntensity: on ? 2.2 : 0,
        roughness: 0.12,
        metalness: 0,
        transparent: true,
        opacity: on ? 0.95 : 0.78,
        toneMapped: !on,
      })
  );
}

/** Additive radial glow (LED halo and light pool); colour per LED colour. */
export function glowMaterial(color: LedColor, kind: "halo" | "pool"): THREE.SpriteMaterial | THREE.MeshBasicMaterial {
  const tint = LED_COLORS[color].glow;
  if (kind === "halo") {
    return shared(
      `mat:glow:halo:${color}`,
      () =>
        new THREE.SpriteMaterial({
          map: radialGlowTexture(),
          color: tint,
          transparent: true,
          opacity: ledVisual(1, color).glowOpacity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
    );
  }
  return shared(
    `mat:glow:pool:${color}`,
    () =>
      new THREE.MeshBasicMaterial({
        map: radialGlowTexture(),
        color: tint,
        transparent: true,
        opacity: ledVisual(1, color).poolOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
  );
}

/** Opacity of a wire whose signal the evaluator could not resolve. */
export const UNRESOLVED_WIRE_OPACITY = 0.38;

/**
 * Wire insulation: matte PVC; HIGH signal adds a faint emissive lift.
 * Batch I3: an unresolved signal (null) renders translucent, so it never
 * reads as LOW (opaque, no glow) or HIGH (opaque, glowing).
 */
export function wireMaterial(color: string, signal: 0 | 1 | null): THREE.MeshStandardMaterial {
  const unresolved = signal === null;
  return shared(
    `mat:wire:${color}:${signal ?? "-"}`,
    () =>
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.48,
        metalness: 0.02,
        emissive: new THREE.Color(signal === 1 ? color : "#000000"),
        emissiveIntensity: signal === 1 ? 0.45 : 0,
        transparent: unresolved,
        opacity: unresolved ? UNRESOLVED_WIRE_OPACITY : 1,
        depthWrite: !unresolved,
      })
  );
}

/** Flat unlit marker material (selection brackets, unresolved rings). */
export function markerMaterial(color: string): THREE.MeshBasicMaterial {
  return shared(`mat:marker:${color}`, () => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
}

// --- Geometries --------------------------------------------------------------

export function dipBodyGeometry(): THREE.BufferGeometry {
  const { width, height, depth, radius } = DIP.body;
  return shared("geo:dipBody", () => new RoundedBoxGeometry(width, height, depth, 2, radius));
}

/**
 * All 14 leads merged into ONE geometry (one draw call per chip). Each lead
 * is a gull-wing: a shoulder leaving the body side, then a vertical leg down
 * to the tip that seats in the breadboard hole.
 */
export function dipPinsGeometry(): THREE.BufferGeometry {
  return shared("geo:dipPins", () => {
    const parts: THREE.BufferGeometry[] = [];
    const shoulderY = DIP.bodyBottomY + 0.022;
    const legHeight = shoulderY - DIP.pinTipY;
    const shoulderLen = DIP.pinRowZ - DIP.body.depth / 2 + DIP.pinThickness;
    for (const side of [-1, 1]) {
      for (const x of dipPinXs()) {
        const shoulder = new THREE.BoxGeometry(DIP.pinWidth, DIP.pinThickness, shoulderLen);
        shoulder.translate(x, shoulderY, side * (DIP.body.depth / 2 + shoulderLen / 2 - DIP.pinThickness));
        parts.push(shoulder);
        const leg = new THREE.BoxGeometry(DIP.pinWidth * 0.7, legHeight, DIP.pinThickness);
        leg.translate(x, DIP.pinTipY + legHeight / 2, side * DIP.pinRowZ);
        parts.push(leg);
      }
    }
    const merged = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    return merged ?? new THREE.BufferGeometry();
  });
}

/** Half-moon orientation notch on the pin-1 short edge (−X). */
export function dipNotchGeometry(): THREE.BufferGeometry {
  return shared("geo:dipNotch", () => {
    const g = new THREE.CircleGeometry(0.03, 16, -Math.PI / 2, Math.PI);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

/** Pin-1 dimple dot. */
export function dipDotGeometry(): THREE.BufferGeometry {
  return shared("geo:dipDot", () => {
    const g = new THREE.CircleGeometry(0.014, 12);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

/** Top-face plane carrying the printed marking. */
export function dipMarkingGeometry(): THREE.BufferGeometry {
  return shared("geo:dipMark", () => {
    const g = new THREE.PlaneGeometry(DIP.body.width - 0.12, DIP.body.depth - 0.04);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

export function toggleHousingGeometry(): THREE.BufferGeometry {
  const { width, height, depth } = TOGGLE.housing;
  return shared("geo:toggleHousing", () => new RoundedBoxGeometry(width, height, depth, 2, 0.014));
}

export function toggleBushingGeometry(): THREE.BufferGeometry {
  const { radius, height } = TOGGLE.bushing;
  return shared("geo:toggleBushing", () => new THREE.CylinderGeometry(radius, radius * 1.1, height, 20));
}

/** Bat with its pivot at the origin (rotate the mesh to throw the switch). */
export function toggleBatGeometry(): THREE.BufferGeometry {
  const { length, baseRadius, tipRadius } = TOGGLE.bat;
  return shared("geo:toggleBat", () => {
    const stem = new THREE.CylinderGeometry(tipRadius, baseRadius, length, 14);
    stem.translate(0, length / 2, 0);
    return stem;
  });
}

/** Coloured lever cap, centred on the bat tip (child of the bat mesh). */
export function toggleCapGeometry(): THREE.BufferGeometry {
  return shared("geo:toggleCap", () => new THREE.SphereGeometry(TOGGLE.bat.capRadius, 16, 12));
}

/** 5 mm LED: cylindrical body + hemispherical dome (one geometry). */
export function ledDomeGeometry(): THREE.BufferGeometry {
  return shared("geo:ledDome", () => {
    const body = new THREE.CylinderGeometry(LED.domeRadius, LED.domeRadius, LED.bodyHeight, 24, 1, true);
    body.translate(0, LED.bodyHeight / 2, 0);
    const dome = new THREE.SphereGeometry(LED.domeRadius, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.translate(0, LED.bodyHeight, 0);
    const merged = mergeGeometries([body.toNonIndexed(), dome.toNonIndexed()]);
    body.dispose();
    dome.dispose();
    return merged ?? new THREE.BufferGeometry();
  });
}

export function ledFlangeGeometry(): THREE.BufferGeometry {
  return shared(
    "geo:ledFlange",
    () => new THREE.CylinderGeometry(LED.flangeRadius, LED.flangeRadius, LED.flangeHeight, 24)
  );
}

/** Both LED leads merged (anode slightly longer, like a real LED). */
export function ledLeadsGeometry(): THREE.BufferGeometry {
  return shared("geo:ledLeads", () => {
    const parts = [-1, 1].map((side) => {
      const len = LED.leadStandoff + (side > 0 ? 0.008 : 0);
      const g = new THREE.CylinderGeometry(LED.leadRadius, LED.leadRadius, len, 8);
      g.translate((side * LED.leadSpacing) / 2, len / 2, 0);
      return g;
    });
    const merged = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    return merged ?? new THREE.BufferGeometry();
  });
}

/** Unit plane lying flat (XZ) — reused by glow pools and shadows. */
/** Brass screw terminal post (radius/height in scene units). */
export function terminalPostGeometry(radius: number, height: number): THREE.BufferGeometry {
  return shared(`geo:terminal:${radius}:${height}`, () => new THREE.CylinderGeometry(radius, radius, height, 16));
}

/** Flat ring lying in the XZ plane. */
export function flatRingGeometry(inner: number, outer: number): THREE.BufferGeometry {
  return shared(`geo:ring:${inner}:${outer}`, () => {
    const g = new THREE.RingGeometry(inner, outer, 40);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

/**
 * Flat ring arc (XZ plane) covering `fraction` of a full turn, starting at
 * 12 o'clock and running clockwise as seen from above. `fraction` is
 * quantised to `steps` so at most `steps` geometries are ever cached.
 */
export function flatArcGeometry(inner: number, outer: number, fraction: number, steps = 12): THREE.BufferGeometry {
  const k = Math.max(1, Math.min(steps, Math.round(Math.max(0, Math.min(1, fraction)) * steps)));
  return shared(`geo:arc:${inner}:${outer}:${k}/${steps}`, () => {
    const theta = (k / steps) * Math.PI * 2;
    const g = new THREE.RingGeometry(inner, outer, Math.max(4, Math.ceil(40 * (k / steps))), 1, Math.PI / 2 - theta, theta);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

/**
 * Four L-shaped corner brackets framing a w × d rectangle on the XZ plane
 * (selection outline: shape, not colour alone). One merged geometry.
 */
export function cornerBracketsGeometry(width: number, depth: number, arm: number, bar: number): THREE.BufferGeometry {
  const key = `geo:brackets:${width.toFixed(3)}:${depth.toFixed(3)}:${arm}:${bar}`;
  return shared(key, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = (sx * width) / 2;
        const cz = (sz * depth) / 2;
        const along = new THREE.BoxGeometry(arm, bar, bar);
        along.translate(cx - (sx * arm) / 2, 0, cz);
        const across = new THREE.BoxGeometry(bar, bar, arm);
        across.translate(cx, 0, cz - (sz * arm) / 2);
        parts.push(along, across);
      }
    }
    const merged = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    return merged;
  });
}

export function flatUnitPlane(): THREE.BufferGeometry {
  return shared("geo:flatUnit", () => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  });
}

// --- Textures ----------------------------------------------------------------

function canvas2d(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null } {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext("2d") };
}

/** Laser-etched style marking: gate name, expression, abstraction notice. */
export function icMarkingTexture(type: LogicModelType): THREE.CanvasTexture {
  return shared(`tex:icMark:${type}`, () => {
    const { canvas, ctx } = canvas2d(512, 160);
    if (ctx) {
      ctx.clearRect(0, 0, 512, 160);
      ctx.fillStyle = "#d9dde0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 68px "Segoe UI", system-ui, sans-serif`;
      ctx.fillText(type, 256, 56, 470);
      ctx.fillStyle = "#a9b0b5";
      ctx.font = `500 34px "Segoe UI", system-ui, sans-serif`;
      ctx.fillText(LOGIC_EXPRESSION[type], 256, 110, 470);
      ctx.font = `500 18px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = "#7d868c";
      ctx.fillText("EDU LOGIC MODULE · 1 GATE", 256, 145, 470);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
}

/** Soft radial falloff (white → transparent), tinted by the material. */
export function radialGlowTexture(): THREE.CanvasTexture {
  return shared("tex:radialGlow", () => {
    const { canvas, ctx } = canvas2d(128, 128);
    if (ctx) {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.25, "rgba(255,255,255,0.55)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(canvas);
  });
}
