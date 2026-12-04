/**
 * Shared app-level types — FROZEN CONTRACT (see INTEGRATION_CONTRACTS.md).
 * Owner: integration lead. Changes require approval from impacted owners.
 */

export type Language = "en" | "ms";

export type FontSizePreference = "small" | "default" | "large";

export type InteractionPreference = "hand" | "touch" | "auto";

export type CameraFacing = "environment" | "user";

/**
 * Video mirroring override (Batch A A01). "auto" mirrors from the camera's
 * ACTUAL hardware facing (a laptop's front webcam mirrors even when the
 * requested preference is "environment"); "mirrored"/"unmirrored" force the
 * presentation regardless of hardware. One authoritative choice shared by
 * the video preview, hand reticle, interaction ray and viewport mapping.
 */
export type MirrorMode = "auto" | "mirrored" | "unmirrored";

export interface AppSettings {
  language: Language;
  fontSize: FontSizePreference;
  interaction: InteractionPreference;
  cameraFacing: CameraFacing;
  mirrorMode: MirrorMode;
}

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

export interface AppStatus {
  camera: CameraStatus;
  tracking: TrackingStatus;
}
