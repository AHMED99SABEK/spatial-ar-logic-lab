/**
 * Batch H06 fix — hit-test priority between overlapping interaction boxes.
 *
 * Defect: a gate seated in socket 1 keeps its oversized (touch-friendly)
 * invisible hitbox, which spans board x ∈ [-1.15, -0.15]. Under the
 * production camera every ray aimed at the far (B) input switch enters that
 * box first, so once AND was placed a physical tap on switch B selected the
 * (locked, immovable) gate instead and B could only be set from the HUD.
 *
 * Rule: a LOCKED (socket-placed) component does not shadow an input switch
 * behind it on the same ray. If nothing interactive lies behind it, the
 * locked component is still returned (unchanged behaviour). Unlocked
 * components, the workspace handle and the switches keep nearest-first
 * order. Hitboxes themselves are unchanged.
 */
import type { HitTestResult } from "../interaction/SceneController";

export interface RayHitCandidate {
  result: HitTestResult;
  /** True only for a component that is locked in a socket. */
  lockedComponent: boolean;
}

/** Picks the target from nearest-first ray hits (see rule above). */
export function pickHitTarget(candidates: readonly RayHitCandidate[]): HitTestResult | null {
  let lockedFallback: HitTestResult | null = null;
  for (const c of candidates) {
    if (c.lockedComponent) {
      lockedFallback ??= c.result;
      continue;
    }
    if (lockedFallback && c.result.target.kind !== "input-switch") return lockedFallback;
    return c.result;
  }
  return lockedFallback;
}
