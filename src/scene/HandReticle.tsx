/**
 * HandReticle — Member 2 (SDD §4.4). DOM overlay showing the hand cursor:
 * a small ring that follows the pinch midpoint, tightening and changing
 * color when a pinch is engaged. Rendered above the canvas, below UI chrome.
 * Color is never the only signal — pinch also shrinks the ring and adds a
 * center dot (SDD §19.9 accessibility).
 */

import { memo } from "react";
import type { InteractionFrame } from "../types/interaction";
import { handFrameToViewport, type ViewportMapping } from "./handViewport";

export interface HandReticleProps {
  frame: InteractionFrame;
  /** Complete video→viewport mapping (mirror + cover crop). The reticle
   *  and the interaction ray use the same helper, so the cursor always
   *  sits on the raycast's screen position (D027). */
  mapping: ViewportMapping;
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
  mapping,
}: HandReticleProps) {
  // Low-confidence frames render a faint "searching" reticle.
  const confident = frame.confidence >= 0.5;
  const pinching = frame.grabActive;
  const style = pinching ? RETICLE_STYLE_PINCH : RETICLE_STYLE_IDLE;

  // Video-frame [0,1] → viewport [0,1]: cover crop + front-camera mirror,
  // the exact transform the interaction path applies (handViewport.ts).
  const pos = handFrameToViewport(frame.normalizedPointer, mapping);
  const x = pos.x;
  const y = pos.y;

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
