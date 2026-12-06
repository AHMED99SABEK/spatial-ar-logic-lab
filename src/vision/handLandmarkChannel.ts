/**
 * Batch J1 — latest-hand-landmarks side channel (owner: Member A).
 *
 * The frozen InteractionFrame contract carries only a pointer and a pinch
 * flag. Lightweight hand occlusion needs the hand's shape, so the tracker
 * also publishes its latest ACCEPTED landmarks here (the same observation
 * that produced an accepted InteractionFrame), and null when the hand is
 * lost or tracking stops. Readers poll `latestHandLandmarks()` from their
 * own animation loop; nothing here starts the camera or tracker.
 */
import type { Landmark } from "./HandPostureMath";

export interface HandLandmarkSample {
  /** 21 landmarks, normalized to the VIDEO frame ([0,1], origin top-left). */
  readonly landmarks: readonly Landmark[];
  /** performance.now() when the observation was published. */
  readonly at: number;
}

let latest: HandLandmarkSample | null = null;

const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Tracker side: publish an accepted observation, or null when the hand is gone. */
export function publishHandLandmarks(landmarks: readonly Landmark[] | null): void {
  latest = landmarks && landmarks.length === 21 ? { landmarks: landmarks.map((p) => ({ ...p })), at: now() } : null;
}

/**
 * Reader side: the latest sample if it is younger than `maxAgeMs`
 * (stale samples are treated as "no hand").
 */
export function latestHandLandmarks(maxAgeMs: number): HandLandmarkSample | null {
  if (!latest) return null;
  return now() - latest.at <= maxAgeMs ? latest : null;
}
