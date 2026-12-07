/**
 * Readable in-scene text labels — Member 2, Phase C (P0.04).
 * Canvas-texture sprites: actual text for "AND — Slot 1", "XOR — Slot 2",
 * "A", "B", "Y" instead of abstract color plates. Sprites always face the
 * camera, so labels stay legible while the board tilts/moves; a chip plate
 * behind the text keeps contrast on the ivory breadboard.
 *
 * Textures are canvas-backed (no font loading, no remote requests) and
 * registered in the scene resource registry for disposal.
 */

import * as THREE from "three";
import { useMemo } from "react";
import { STATE } from "./palette";
import { disposeResource, registerResource } from "./sceneResources";

/** Canvas resolution per label. 256×96 keeps the sprite crisp at mobile
 * distance while staying well under texture memory limits. */
const CANVAS_W = 256;
const CANVAS_H = 96;

const LABEL_CACHE = new Map<string, THREE.CanvasTexture>();

function makeLabelTexture(text: string, opts?: { accent?: string }): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return registerResource(new THREE.CanvasTexture(canvas));
  }
  const accent = opts?.accent ?? STATE.labelChip;

  // Chip plate: dark rounded rectangle so light text reads on the ivory
  // breadboard; accent edge on the left marks state at a glance.
  const radius = 14;
  ctx.fillStyle = STATE.labelChip;
  ctx.beginPath();
  ctx.roundRect(4, 12, CANVAS_W - 8, CANVAS_H - 24, radius);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(4, 12, 10, CANVAS_H - 24, 5);
  ctx.fill();

  // Text: white on the chip, sized to fit after the accent bar.
  ctx.fillStyle = STATE.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const isEmDash = text.includes("—");
  const fontSize = isEmDash ? 34 : 52;
  ctx.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(text, CANVAS_W / 2 + 4, CANVAS_H / 2 + 2, CANVAS_W - 40);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;
  return registerResource(texture);
}

function labelTexture(text: string, opts?: { accent?: string }): THREE.CanvasTexture {
  const key = `${text}|${opts?.accent ?? ""}`;
  let tex = LABEL_CACHE.get(key);
  if (!tex) {
    tex = makeLabelTexture(text, opts);
    LABEL_CACHE.set(key, tex);
  }
  return tex;
}

/** Test hook: drop cached label textures (keeps test instances isolated). */
export function clearLabelTextureCache(): void {
  for (const tex of LABEL_CACHE.values()) disposeResource(tex);
  LABEL_CACHE.clear();
}

export interface TextLabelProps {
  text: string;
  /** World-space width; height follows the canvas aspect (256:96). */
  width?: number;
  position: [number, number, number];
  accent?: string;
  /** G02: draw after translucent geometry it sits inside (socket frames). */
  renderOrder?: number;
}

/**
 * Camera-facing label sprite. `width` defaults to the socket-label size
 * (0.72); single-letter labels pass a smaller width.
 */
export function TextLabel({ text, width = 0.72, position, accent, renderOrder }: TextLabelProps) {
  const texture = useMemo(() => labelTexture(text, { accent }), [text, accent]);
  const material = useMemo(
    () =>
      registerResource(
        new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
      ),
    [texture]
  );
  useMemo(() => () => disposeResource(material), [material]);
  const height = (width * CANVAS_H) / CANVAS_W;
  return <sprite scale={[width, height, 1]} position={position} material={material} renderOrder={renderOrder} />;
}
