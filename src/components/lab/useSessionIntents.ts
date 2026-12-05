/**
 * useSessionIntents — Batch D01/D02. One hook binding the store's
 * session-intent slice (the navigation-surviving source of truth) to the
 * per-view HandInputBridge props, plus the honest operating-mode
 * derivation for D01's three modes:
 *
 *   1. camera OFF + tracking OFF  → "off"           (plain simulator/touch)
 *   2. camera ON  + tracking OFF  → "camera-only"   (camera lab, touch/mouse)
 *   3. camera ON  + tracking ON   → "full"          (gesture-controlled)
 *
 * `enabled` lets a view opt out entirely (e.g. the tutorial BEFORE the user
 * presses "Practice with gestures"): intents from the store are only
 * forwarded while the view is opted in, so mounting a view never starts
 * hardware by itself (SDD §2.3 explicit permission rule). When a view opts
 * out, the bridge receives false/false and the manager reconciles the
 * camera down or releases it (deferred-release reuse keeps it warm when
 * the next view arms the same intents again).
 */

import { useCallback } from "react";
import { useAppStore } from "../../store/useAppStore";
import type { CameraStatus, TrackingStatus } from "../../types/app";

export type OperatingMode = "off" | "camera-only" | "camera-and-tracking";

export function operatingModeOf(
  cameraOn: boolean,
  trackingOn: boolean
): OperatingMode {
  if (!cameraOn) return "off";
  return trackingOn ? "camera-and-tracking" : "camera-only";
}

export function useSessionIntents(enabled: boolean): {
  /** Props for <HandInputBridge cameraEnabled trackingEnabled>. */
  intents: { cameraEnabled: boolean; trackingEnabled: boolean };
  mode: OperatingMode;
  setCameraOn: (on: boolean) => void;
  setTrackingOn: (on: boolean) => void;
  /** D04: honest derived UI state (terminal failures etc.). */
  cameraFailed: boolean;
  cameraStatus: CameraStatus;
  trackingStatus: TrackingStatus;
} {
  const cameraOn = useAppStore((s) => s.sessionIntents.cameraOn);
  const trackingOn = useAppStore((s) => s.sessionIntents.trackingOn);
  const setSessionIntents = useAppStore((s) => s.setSessionIntents);
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const trackingStatus = useAppStore((s) => s.trackingStatus);

  // Enabling tracking while the camera is off safely requests camera
  // access TOO (D01 mode 3 cannot exist without the camera): flipping
  // trackingOn implies cameraOn. Turning the camera off stops tracking
  // (manager rule: camera-off cancels inference and releases media).
  const armTracking = useCallback(
    (on: boolean) => {
      if (on) setSessionIntents({ trackingOn: true, cameraOn: true });
      else setSessionIntents({ trackingOn: false });
    },
    [setSessionIntents]
  );
  const armCamera = useCallback(
    (on: boolean) => {
      if (!on) setSessionIntents({ cameraOn: false, trackingOn: false });
      else setSessionIntents({ cameraOn: true });
    },
    [setSessionIntents]
  );

  const mode = operatingModeOf(enabled && cameraOn, enabled && trackingOn);

  const cameraFailed =
    cameraStatus === "denied" ||
    cameraStatus === "unavailable" ||
    cameraStatus === "busy" ||
    cameraStatus === "interrupted";

  return {
    intents: {
      cameraEnabled: enabled && cameraOn,
      trackingEnabled: enabled && cameraOn && trackingOn,
    },
    mode,
    setCameraOn: armCamera,
    setTrackingOn: armTracking,
    cameraFailed,
    cameraStatus,
    trackingStatus,
  };
}
