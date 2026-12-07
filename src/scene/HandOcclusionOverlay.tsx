/**
 * Batch J1 — lightweight hand occlusion overlay (owner: Member A).
 *
 * A 2D canvas stacked above the WebGL canvas (pointer-events: none). While
 * hand tracking is active and a fresh hand sample exists, it draws the live
 * camera video clipped to the hand mask, so the learner's real hand appears
 * in front of virtual chips, switches and wires. With no fresh hand it stays
 * cleared (a cheap per-frame check); when tracking is off its animation loop
 * is not running at all. No depth estimation, no extra dependencies.
 */
import { useEffect, useRef } from "react";
import { latestHandLandmarks } from "../vision/handLandmarkChannel";
import { coverRect, handMask, type HandMask } from "./handOcclusion";

/**
 * Samples older than this are treated as "no hand" (≈ 4–5 tracker frames).
 * An explicit loss is immediate: the tracker publishes null on the first
 * frame without an accepted hand, and the next animation frame clears.
 */
export const OCCLUSION_MAX_AGE_MS = 160;
const MAX_DPR = 1.5;

export interface HandOcclusionOverlayProps {
  /** Live camera element (the same one shown as the backdrop). */
  videoElement: HTMLVideoElement | null;
  /** The bridge's authoritative mirror flag (same as backdrop + pointer). */
  mirrored: boolean;
  /** Tracking is on and the camera is live. */
  active: boolean;
}

function traceMask(ctx: CanvasRenderingContext2D, mask: HandMask): void {
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  mask.palm.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = mask.palmStroke;
  ctx.stroke(); // pads the palm outline by half the palm stroke
  // One path per bone width (fingers, fingertips): two strokes per frame.
  const widths = [...new Set(mask.bones.map((bone) => bone.width))];
  for (const width of widths) {
    ctx.beginPath();
    for (const { a, b, width: w } of mask.bones) {
      if (w !== width) continue;
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
    }
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

export function HandOcclusionOverlay({ videoElement, mirrored, active }: HandOcclusionOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let frame = 0;
    let drewLast = false;

    const clear = () => {
      if (!drewLast) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drewLast = false;
    };

    const draw = () => {
      frame = requestAnimationFrame(draw);
      const video = videoElement;
      const rect = canvas.getBoundingClientRect();
      if (!video || video.readyState < 2 || document.hidden || rect.width === 0) return clear();
      const sample = latestHandLandmarks(OCCLUSION_MAX_AGE_MS);
      const mapping = {
        mirrored,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        viewportWidth: rect.width,
        viewportHeight: rect.height,
      };
      const mask = handMask(sample?.landmarks ?? null, mapping);
      if (!mask) return clear();

      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      traceMask(ctx, mask);
      // Keep only the video pixels inside the mask.
      ctx.globalCompositeOperation = "source-in";
      const r = coverRect(video.videoWidth, video.videoHeight, rect.width, rect.height);
      if (mirrored) {
        ctx.translate(rect.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, r.dx, r.dy, r.dw, r.dh);
      ctx.globalCompositeOperation = "source-over";
      drewLast = true;
    };

    if (active) frame = requestAnimationFrame(draw);
    else clear();
    return () => {
      cancelAnimationFrame(frame);
      drewLast = true;
      clear();
    };
  }, [videoElement, mirrored, active]);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" data-hand-occlusion={active ? "on" : "off"} />;
}
