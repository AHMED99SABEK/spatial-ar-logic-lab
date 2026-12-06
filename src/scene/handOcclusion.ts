/**
 * Batch J1 — lightweight hand occlusion geometry (owner: Member A).
 *
 * The scene is camera-relative: the learner's real hand is always between
 * the camera and the virtual board. Occlusion therefore needs no depth:
 * redraw the camera's own hand pixels ON TOP of the 3D canvas, inside a
 * mask shaped like the hand (palm polygon + round-capped finger bones built
 * from the 21 MediaPipe landmarks). The mask uses the SAME video→canvas
 * mapping as the hand pointer (handViewport.ts: object-cover + mirroring),
 * so mask, video backdrop and reticle can never disagree.
 */
import type { Landmark } from "../vision/HandPostureMath";
import { handFrameToViewport, hasValidDimensions, type ViewportMapping } from "./handViewport";

/** Finger bones (MediaPipe landmark indices), thumb first. */
export const HAND_BONES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [5, 6], [6, 7], [7, 8],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [17, 18], [18, 19], [19, 20],
];

/** Palm outline: wrist, thumb base, index/middle/ring/pinky knuckles. */
export const PALM_OUTLINE: readonly number[] = [0, 1, 2, 5, 9, 13, 17];

/** Finger thickness as a fraction of the palm length (wrist → middle knuckle). */
export const FINGER_WIDTH_RATIO = 0.3;
/** Extra mask margin (px) so inference latency does not expose a halo. */
export const MASK_MARGIN_PX = 3;

export interface HandMask {
  readonly palm: readonly (readonly [number, number])[];
  readonly bones: readonly { readonly a: readonly [number, number]; readonly b: readonly [number, number] }[];
  /** Stroke width (px) for the bones. */
  readonly width: number;
  readonly bounds: { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number };
}

/**
 * Hand mask in canvas CSS pixels, or null when the mapping is unknown, the
 * landmarks are incomplete or the hand lies entirely outside the canvas.
 */
export function handMask(landmarks: readonly Landmark[] | null, mapping: ViewportMapping): HandMask | null {
  if (!landmarks || landmarks.length !== 21 || !hasValidDimensions(mapping)) return null;
  const pts: [number, number][] = [];
  for (const lm of landmarks) {
    if (!Number.isFinite(lm.x) || !Number.isFinite(lm.y)) return null;
    const v = handFrameToViewport({ x: lm.x, y: lm.y }, mapping);
    pts.push([v.x * mapping.viewportWidth, v.y * mapping.viewportHeight]);
  }
  const palmLength = Math.hypot(pts[9][0] - pts[0][0], pts[9][1] - pts[0][1]);
  if (!(palmLength > 1)) return null;
  const width = palmLength * FINGER_WIDTH_RATIO + 2 * MASK_MARGIN_PX;
  const half = width / 2;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const bounds = {
    minX: Math.min(...xs) - half,
    minY: Math.min(...ys) - half,
    maxX: Math.max(...xs) + half,
    maxY: Math.max(...ys) + half,
  };
  if (bounds.maxX < 0 || bounds.maxY < 0 || bounds.minX > mapping.viewportWidth || bounds.minY > mapping.viewportHeight) {
    return null;
  }
  return {
    palm: PALM_OUTLINE.map((i) => pts[i]),
    bones: HAND_BONES.map(([a, b]) => ({ a: pts[a], b: pts[b] })),
    width,
    bounds,
  };
}

/** Where an object-cover video is drawn on a canvas of the given size (unmirrored). */
export function coverRect(videoWidth: number, videoHeight: number, canvasWidth: number, canvasHeight: number): { dx: number; dy: number; dw: number; dh: number } {
  const scale = Math.max(canvasWidth / videoWidth, canvasHeight / videoHeight);
  const dw = videoWidth * scale;
  const dh = videoHeight * scale;
  return { dx: (canvasWidth - dw) / 2, dy: (canvasHeight - dh) / 2, dw, dh };
}
