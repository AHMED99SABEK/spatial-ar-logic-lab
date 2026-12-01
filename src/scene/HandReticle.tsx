/**
 * HandReticle — Member 2 (SDD §4.4). DOM overlay showing the hand cursor:
 * a small ring that follows the pinch midpoint, tightening and changing
 * color when a pinch is engaged. Rendered above the canvas, below UI chrome.
 * Color is never the only signal — pinch also shrinks the ring and adds a
 * center dot (SDD §19.9 accessibility).
 */

import { memo } from "react";
import type { InteractionFrame } from "../types/interaction";

export interface HandReticleProps {
  frame: InteractionFrame;
  /** Front camera: the video preview is mirrored for presentation, so the
   *  reticle must mirror to stay under the physical hand. Rear camera
   *  (default) is unmirrored. */
  mirrored?: boolean;
}

const RETICLE_STYLE_IDLE = {
  borderColor: "#FBBF24",
  size: 44,
  opacity: 0.85,
};

const RETICLE_STYLE_PINCH = {
  borderColor: "#27C5D9",
  size: 28,
  opacity: 1,
};

export const HandReticle = memo(function HandReticle({
  frame,
  mirrored = false,
}: HandReticleProps) {
  // Low-confidence frames render a faint "searching" reticle.
  const confident = frame.confidence >= 0.5;
  const pinching = frame.grabActive;
  const style = pinching ? RETICLE_STYLE_PINCH : RETICLE_STYLE_IDLE;

  // normalizedPointer is [0,1] origin top-left of the viewport. Mirroring
  // flips x only — the same presentation transform applied to the preview.
  const x = mirrored ? 1 - frame.normalizedPointer.x : frame.normalizedPointer.x;
  const y = frame.normalizedPointer.y;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-10"
      style={{
        left: `${x * 100}%`,
        top: `${y * 100}%`,
        width: style.size,
        height: style.size,
        marginLeft: -style.size / 2,
        marginTop: -style.size / 2,
        borderRadius: "50%",
        border: `2px solid ${style.borderColor}`,
        opacity: confident ? style.opacity : 0.3,
        transition: "width 120ms ease, height 120ms ease, border-color 120ms ease",
      }}
    >
      {pinching && (
        <div
          className="absolute left-1/2 top-1/2 h-2 w-2 rounded-full"
          style={{
            marginLeft: -4,
            marginTop: -4,
            background: style.borderColor,
          }}
        />
      )}
    </div>
  );
});
