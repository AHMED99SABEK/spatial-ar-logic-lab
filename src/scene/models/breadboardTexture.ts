/**
 * Batch H01: printed top face of the breadboard (canvas texture).
 * Draws ivory plastic with subtle grain, the terminal-strip hole grid with
 * lettered rows and numbered columns, the recessed centre channel, and the
 * red (+) / blue (−) power rails. Visual only — holes are not connected.
 */
import * as THREE from "three";
import { registerResource } from "../sceneResources";
import {
  BREADBOARD_TEXTURE_PX_PER_UNIT as PX,
  ROW_LETTERS,
  boardToTexture,
  breadboardLayout,
  textureSize,
} from "./breadboardLayout";

export const BREADBOARD_COLORS = {
  ivory: "#f1ecdf",
  hole: "#3b3a36",
  holeRim: "#d9d3c3",
  channel: "#ddd6c4",
  print: "#6f6a5e",
  railPositive: "#c62828",
  railNegative: "#1e4fd0",
} as const;

/** Deterministic PRNG so the surface grain is identical every load. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawHole(ctx: CanvasRenderingContext2D, x: number, z: number): void {
  const [px, py] = boardToTexture(x, z);
  const s = 0.036 * PX;
  ctx.fillStyle = BREADBOARD_COLORS.holeRim;
  ctx.fillRect(px - s / 2 - 2, py - s / 2 - 2, s + 4, s + 4);
  ctx.fillStyle = BREADBOARD_COLORS.hole;
  ctx.fillRect(px - s / 2, py - s / 2, s, s);
  // Inner shadow on the far edge: reads as depth under the oblique camera.
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillRect(px - s / 2, py - s / 2, s, s * 0.35);
}

export function drawBreadboard(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const layout = breadboardLayout();

  ctx.fillStyle = BREADBOARD_COLORS.ivory;
  ctx.fillRect(0, 0, width, height);

  // Subtle moulded-plastic grain.
  const rand = mulberry32(1337);
  for (let i = 0; i < 2600; i++) {
    const shade = rand() < 0.5 ? "rgba(0,0,0,0.025)" : "rgba(255,255,255,0.05)";
    ctx.fillStyle = shade;
    ctx.fillRect(rand() * width, rand() * height, 1 + rand() * 2, 1 + rand() * 2);
  }

  // Centre channel: recessed groove with shaded walls.
  const [, c0] = boardToTexture(0, layout.channel.zMin);
  const [, c1] = boardToTexture(0, layout.channel.zMax);
  const groove = ctx.createLinearGradient(0, c0, 0, c1);
  groove.addColorStop(0, "#b9b1a0");
  groove.addColorStop(0.25, BREADBOARD_COLORS.channel);
  groove.addColorStop(0.85, BREADBOARD_COLORS.channel);
  groove.addColorStop(1, "#c8c0ae");
  ctx.fillStyle = groove;
  ctx.fillRect(0, c0, width, c1 - c0);

  // Power rails: coloured guide lines + polarity signs at both ends.
  for (const rail of layout.rails) {
    const colour = rail.polarity === "+" ? BREADBOARD_COLORS.railPositive : BREADBOARD_COLORS.railNegative;
    const [, ly] = boardToTexture(0, rail.lineZ);
    ctx.fillStyle = colour;
    ctx.fillRect(0.06 * PX, ly - 2, width - 0.12 * PX, 4);
    ctx.font = `700 ${Math.round(0.05 * PX)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const [, ry] = boardToTexture(0, rail.z);
    ctx.fillText(rail.polarity === "+" ? "+" : "−", 0.035 * PX, ry);
    ctx.fillText(rail.polarity === "+" ? "+" : "−", width - 0.035 * PX, ry);
    for (const x of layout.railHoleXs) drawHole(ctx, x, rail.z);
  }

  // Terminal strips a–j.
  for (const letter of ROW_LETTERS) {
    for (const x of layout.columnXs) drawHole(ctx, x, layout.rowZ[letter]);
  }

  // Printed labels.
  ctx.fillStyle = BREADBOARD_COLORS.print;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 ${Math.round(0.042 * PX)}px "Segoe UI", system-ui, sans-serif`;
  for (const n of layout.numberedColumns) {
    const x = layout.columnXs[n - 1];
    for (const z of layout.numberZ) {
      const [px, py] = boardToTexture(x, z);
      ctx.fillText(String(n), px, py);
    }
  }
  for (const letter of ROW_LETTERS) {
    for (const x of layout.letterX) {
      const [px, py] = boardToTexture(x, layout.rowZ[letter]);
      ctx.fillText(letter, px, py);
    }
  }
}

let BREADBOARD_TEXTURE: THREE.CanvasTexture | null = null;

/** One shared breadboard texture (registered for disposal). */
export function breadboardTexture(): THREE.CanvasTexture {
  if (BREADBOARD_TEXTURE) return BREADBOARD_TEXTURE;
  const [w, h] = textureSize();
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (ctx) drawBreadboard(ctx, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  BREADBOARD_TEXTURE = registerResource(texture);
  return BREADBOARD_TEXTURE;
}
