import { Badge } from "../ui";
import { Camera, Hand } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import type { TrackingStatus, CameraStatus } from "../../types/app";

const trackingTone: Record<TrackingStatus, "neutral" | "success" | "warning"> = {
  unavailable: "neutral",
  initializing: "neutral",
  searching: "warning",
  tracking: "success",
  lost: "warning",
};

const cameraTone: Record<CameraStatus, "neutral" | "success" | "warning"> = {
  idle: "neutral",
  requesting: "neutral",
  active: "success",
  denied: "warning",
  unavailable: "warning",
  busy: "warning",
  interrupted: "warning",
};

/**
 * Compact status chips over the camera feed. The touch fallback is always
 * named on the tracking chip so the lesson's playability is explicit.
 */
export function TrackingChip() {
  const t = useT();
  const trackingStatus = useAppStore((s) => s.trackingStatus);
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge tone={cameraTone[cameraStatus]} className="hud-chip" title={t(`workspace.camera.${cameraStatus}`)}>
        <Camera className="size-3" aria-hidden />
        {t(`workspace.camera.${cameraStatus}`)}
      </Badge>
      <Badge tone={trackingTone[trackingStatus]} className="hud-chip" title={t(`workspace.tracking.${trackingStatus}`)}>
        <Hand className="size-3" aria-hidden />
        {t(`workspace.tracking.${trackingStatus}`)}
      </Badge>
    </div>
  );
}
