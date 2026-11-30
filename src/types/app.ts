/**
 * Shared app-level types — FROZEN CONTRACT (see INTEGRATION_CONTRACTS.md).
 * Owner: integration lead. Changes require approval from impacted owners.
 */

export type Language = "en" | "ms";

export type FontSizePreference = "small" | "default" | "large";

export type InteractionPreference = "hand" | "touch" | "auto";

export type CameraFacing = "environment" | "user";

export interface AppSettings {
  language: Language;
  fontSize: FontSizePreference;
  interaction: InteractionPreference;
  cameraFacing: CameraFacing;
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
