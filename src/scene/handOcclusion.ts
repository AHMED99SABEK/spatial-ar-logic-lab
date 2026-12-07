/**
 * Batch J1 — lightweight hand occlusion geometry (owner: Member A).
 *
 * The scene is camera-relative: the learner's real hand is always between
 * the camera and the virtual board. Occlusion therefore needs no depth:
 * redraw the camera's own hand pixels ON TOP of the 3D canvas, inside a
 * mask shaped like the hand (palm polygon + round-capped finger bones built
 * from the 21 MediaPipe landmarks; L1.2 tightened it to separate finger,
 * fingertip and palm widths). The mask uses the SAME video→canvas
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

/**
 * L1.2 calibration. Widths are fractions of the palm length (wrist → middle
 * knuckle), so the mask scales with the apparent hand size. Real-device
 * testing showed the J1 values (one 0.30 width for every bone and the palm
 * edge, plus a 3 px margin) cut out a visible band of background around the
 * fingers and palm, so the mask now uses three tighter widths.
 */
/** Finger bones (proximal and middle phalanges, and the thumb). */
export const FINGER_WIDTH_RATIO = 0.2;
/** Distal phalanges: fingertips taper. */
export const FINGERTIP_WIDTH_RATIO = 0.16;
/** Padding added around the palm polygon on each side. */
export const PALM_PAD_RATIO = 0.07;
/** Extra margin (px, each side) so tracker latency does not expose a halo. */
export const MASK_MARGIN_PX = 1;

/** Distal bones (ending at a fingertip landmark). */
const TIP_BONES = new Set(["3-4", "7-8", "11-12", "15-16", "19-20"]);

export interface MaskBone {
  readonly a: readonly [number, number];
  readonly b: readonly [number, number];
  /** Stroke width (px) for this bone, round-capped. */
  readonly width: number;
}

export interface HandMask {
  readonly palm: readonly (readonly [number, number])[];
  /** Stroke width (px) used to round the palm outline (half of it pads the palm). */
  readonly palmStroke: number;
  readonly bones: readonly MaskBone[];
  /** Widest bone stroke (px). */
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
  const fingerWidth = palmLength * FINGER_WIDTH_RATIO + 2 * MASK_MARGIN_PX;
  const tipWidth = palmLength * FINGERTIP_WIDTH_RATIO + 2 * MASK_MARGIN_PX;
  const palmStroke = 2 * (palmLength * PALM_PAD_RATIO + MASK_MARGIN_PX);

  const bones: MaskBone[] = HAND_BONES.map(([i, j]) => {
    const a = pts[i];
    const tip = TIP_BONES.has(`${i}-${j}`);
    if (!tip) return { a, b: pts[j], width: fingerWidth };
    // A round cap would overshoot the fingertip landmark by half the width:
    // end the segment early so the cap ends at the tip (plus the margin).
    const dx = pts[j][0] - a[0];
    const dy = pts[j][1] - a[1];
    const len = Math.hypot(dx, dy);
    const back = len > 0 ? Math.min((tipWidth / 2 - MASK_MARGIN_PX) / len, 0.5) : 0;
    return { a, b: [pts[j][0] - dx * back, pts[j][1] - dy * back] as const, width: tipWidth };
  });

  const half = Math.max(fingerWidth, palmStroke) / 2;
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
    palmStroke,
    bones,
    width: fingerWidth,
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
