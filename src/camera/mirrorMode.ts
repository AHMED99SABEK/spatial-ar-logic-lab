/**
 * Mirror resolution — Batch A (A01). One authoritative mirror decision
 * shared by the video presentation, hand reticle, interaction ray and
 * viewport coordinate mapping.
 *
 * Root cause being fixed: the scene mirrored from the REQUESTED camera
 * preference (default "environment") — a laptop's front webcam then renders
 * UNMIRRORED while MediaPipe still reports sensor-frame coordinates, so
 * hand movement feels horizontally inverted. CameraService already reads
 * the ACTUAL hardware facing from the live track settings; this module
 * turns that (plus the user's override) into the single mirrored flag.
 *
 * Rules (A01 requirements 1–5):
 *  - "auto": mirror iff the ACTUAL facing is "user" (front). When the
 *    hardware facing is unavailable (Firefox desktop, sanitized track
 *    settings), fall back to the requested preference — the old behavior,
 *    with the explicit override as the escape hatch.
 *  - "mirrored"/"unmirrored": force the flag regardless of hardware.
 *  - The flag is applied EXACTLY ONCE per coordinate path (handViewport
 *    applies it at the video→viewport mapping; the video element's CSS
 *    scaleX(-1) is a presentation flip of the same flag — never both in
 *    the coordinate math).
 */

import type { MirrorMode } from "../types/app";

/** Requested camera facing: the app's preference ("environment" default). */
export type RequestedFacing = "environment" | "user";
/** Actual hardware facing reported by the live track settings, when known. */
export type ActualFacing = "environment" | "user" | null;

export function resolveMirrored(
  mirrorMode: MirrorMode,
  actualFacing: ActualFacing,
  requestedFacing: RequestedFacing
): boolean {
  if (mirrorMode === "mirrored") return true;
  if (mirrorMode === "unmirrored") return false;
  // Auto: the hardware's own report wins; unknown hardware falls back to
  // the requested preference (preserves prior behavior where the browser
  // gives no facing info — the manual override covers the mismatch case).
  const effective = actualFacing ?? requestedFacing;
  return effective === "user";
}
