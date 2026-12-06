/**
 * Batch J2 — point-to-learn (owner: Member A). Pure, framework-free.
 *
 * A POINTING pose (index finger extended, middle/ring/pinky curled, thumb
 * not pinching) aims at a part with the index fingertip. Holding the point
 * on the same part for POINT_DWELL_MS asks for an explanation through the
 * contract's `onInspect` intent, once per dwell; the learner must point
 * away (or at another part) to ask again. Pinch-to-drag is unaffected: a
 * pinch is never a pointing pose, and pointing is ignored mid-gesture.
 *
 * Thresholds are 2D image-space ratios normalised by the palm length
 * (wrist → middle knuckle), so they do not depend on hand distance. They
 * are unit-tested against synthetic hands; real-camera calibration is a
 * K1 task.
 */
import type { ComponentId } from "../contracts/types";
import { distance2D, palmScale, pinchMetric, type Landmark } from "../../vision/HandPostureMath";

/** MediaPipe fingertip indices. */
const INDEX_TIP = 8;
const CURLED_TIPS = [12, 16, 20] as const;
const WRIST = 0;

/** Index tip must reach at least this far from the wrist (× palm length). */
export const POINT_INDEX_MIN_REACH = 1.3;
/** …and this much further than the furthest curled fingertip (× palm length). */
export const POINT_INDEX_LEAD = 0.45;
/** Curled fingertips stay within this distance of the wrist (× palm length). */
export const POINT_CURLED_MAX_REACH = 1.35;
/** Thumb–index gap above this (normalised) means "not pinching". */
export const POINT_MIN_PINCH_GAP = 0.45;

/** Steady point needed before an inspect request (ms). */
export const POINT_DWELL_MS = 700;
/** Brief tracking/pick dropouts shorter than this keep the dwell (ms). */
export const POINT_GRACE_MS = 200;

/** True when the 21 landmarks form an index-finger pointing pose. */
export function isPointingPose(landmarks: readonly Landmark[] | null): boolean {
  if (!landmarks || landmarks.length !== 21) return false;
  const lms = landmarks as Landmark[];
  const palm = palmScale(lms);
  const pinch = pinchMetric(lms);
  if (palm === null || pinch === null || pinch < POINT_MIN_PINCH_GAP) return false;
  const reach = (i: number) => distance2D(lms[WRIST], lms[i]) / palm;
  const index = reach(INDEX_TIP);
  const curled = Math.max(...CURLED_TIPS.map(reach));
  if (!Number.isFinite(index) || !Number.isFinite(curled)) return false;
  return index >= POINT_INDEX_MIN_REACH && curled <= POINT_CURLED_MAX_REACH && index - curled >= POINT_INDEX_LEAD;
}

/** The index fingertip in video-normalised coordinates (the aim point). */
export function pointingTip(landmarks: readonly Landmark[]): { x: number; y: number } {
  return { x: landmarks[INDEX_TIP].x, y: landmarks[INDEX_TIP].y };
}

export interface DwellState {
  readonly id: ComponentId | null;
  readonly since: number;
  readonly lastSeen: number;
  readonly fired: boolean;
}

export const DWELL_IDLE: DwellState = { id: null, since: 0, lastSeen: 0, fired: false };

export interface DwellStep {
  readonly state: DwellState;
  /** Part currently aimed at (null = none). */
  readonly pointedId: ComponentId | null;
  /** 0..1 dwell progress on `pointedId` (1 once fired). */
  readonly progress: number;
  /** Set exactly once per completed dwell. */
  readonly inspect: ComponentId | null;
}

/**
 * Advance the dwell timer with the part under the fingertip (null = no
 * pointing pose or nothing hit) at time `now` (ms, monotonic).
 */
export function stepDwell(state: DwellState, hitId: ComponentId | null, now: number): DwellStep {
  if (hitId === null) {
    if (state.id !== null && now - state.lastSeen <= POINT_GRACE_MS) {
      return { state, pointedId: state.id, progress: dwellProgress(state, state.lastSeen), inspect: null };
    }
    return { state: DWELL_IDLE, pointedId: null, progress: 0, inspect: null };
  }
  if (hitId !== state.id || now - state.lastSeen > POINT_GRACE_MS) {
    return { state: { id: hitId, since: now, lastSeen: now, fired: false }, pointedId: hitId, progress: 0, inspect: null };
  }
  const next: DwellState = { ...state, lastSeen: now };
  if (!state.fired && now - state.since >= POINT_DWELL_MS) {
    return { state: { ...next, fired: true }, pointedId: hitId, progress: 1, inspect: hitId };
  }
  return { state: next, pointedId: hitId, progress: dwellProgress(next, now), inspect: null };
}

function dwellProgress(state: DwellState, now: number): number {
  if (state.fired) return 1;
  return Math.min(1, Math.max(0, (now - state.since) / POINT_DWELL_MS));
}
