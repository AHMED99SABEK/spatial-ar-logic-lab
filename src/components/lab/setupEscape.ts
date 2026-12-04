/**
 * Camera-setup escape-hatch logic (Q010) — extracted from
 * CameraSetupView so the stuck-detection rules are unit-testable without
 * a DOM. The view remains the owner; this module is pure derivation.
 *
 * Rules (all recovery, never gating — see CameraSetupView docs):
 *  - canContinue matches the view: unlocked by real tracking success,
 *    honest tracking-unavailability, or any camera failure state.
 *  - The touch-escape timer runs ONLY while the user is genuinely stuck:
 *    the bridge was activated, Continue is locked, and the bridge has
 *    left the idle phase. It disarms the moment Continue unlocks.
 */

export type CameraStatus =
  | "idle"
  | "requesting"
  | "active"
  | "denied"
  | "unavailable"
  | "busy"
  | "interrupted";

export type TrackingStatus =
  | "unavailable"
  | "initializing"
  | "searching"
  | "tracking"
  | "lost";

/** Q014: "camera-only" = preview live, tracker unavailable — counts as a
 *  camera-ready terminal state (continue unlocks on honest tracker
 *  unavailability, same as "touch-only"). */
export type SetupPhase =
  | "idle"
  | "starting"
  | "camera-only"
  | "tracking"
  | "touch-only";

const CAMERA_UNAVAILABLE: ReadonlySet<string> = new Set([
  "denied",
  "unavailable",
  "busy",
  "interrupted",
]);

/** Mirrors CameraSetupView's derivation exactly. */
export function canContinueFromSetup(
  cameraStatus: CameraStatus,
  trackingStatus: TrackingStatus,
  phase: SetupPhase
): boolean {
  const cameraGranted = cameraStatus === "active";
  const cameraUnavailable = CAMERA_UNAVAILABLE.has(cameraStatus);
  const cameraReady =
    cameraGranted &&
    (phase === "tracking" || phase === "touch-only" || phase === "camera-only");
  const trackingReady = trackingStatus === "tracking";
  const trackingUnavailable = trackingStatus === "unavailable";
  return (cameraReady && (trackingReady || trackingUnavailable)) || cameraUnavailable;
}

/**
 * Whether the recovery timeout should be armed: the user asked for camera
 * (active), cannot continue yet, and the bridge is past idle (starting /
 * tracking / touch-only). Never true when Continue is already unlocked.
 */
export function isStuckWaitingForSetup(
  bridgeActive: boolean,
  canContinue: boolean,
  phase: SetupPhase
): boolean {
  return bridgeActive && !canContinue && phase !== "idle";
}
