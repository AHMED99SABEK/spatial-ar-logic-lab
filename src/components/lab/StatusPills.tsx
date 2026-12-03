import { Camera, Hand, LoaderCircle, MousePointerClick } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import type { CameraStatus, TrackingStatus } from "../../types/app";

/**
 * Compact camera + hand-tracking status indicators (Batch 3A §6, Batch 3A-8
 * corrections). INFORMATIONAL ONLY — these are read-only status readouts,
 * not controls: no button semantics, no hover/press affordances, default
 * cursor. The interactive camera/hand controls live on the toolbar (hand
 * toggle) and are coordinated with Members 2/3.
 *
 * A success dot shows only when the store actually reports the
 * active/tracking status — never optimistically. Full status sentences
 * stay available as the tooltip/sr-only text.
 */
type PillState = "ok" | "warn" | "busy" | "off";

const cameraState: Record<CameraStatus, PillState> = {
  idle: "off",
  requesting: "busy",
  active: "ok",
  denied: "warn",
  unavailable: "warn",
  busy: "warn",
  interrupted: "warn",
};

const handState: Record<TrackingStatus, PillState> = {
  unavailable: "off",
  initializing: "busy",
  searching: "busy",
  tracking: "ok",
  lost: "warn",
};

const dotClass: Record<PillState, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  busy: "bg-warning animate-pulse",
  off: "bg-overlay-text-secondary/40",
};

/** Compact label per status — a word, not a cryptic abbreviation. */
const cameraLabelKey: Record<CameraStatus, string> = {
  idle: "camera",
  requesting: "starting",
  active: "camera",
  denied: "touchMode",
  unavailable: "touchMode",
  busy: "starting",
  interrupted: "touchMode",
};

const handLabelKey: Record<TrackingStatus, string> = {
  unavailable: "touchMode",
  initializing: "starting",
  searching: "searching",
  tracking: "handOn",
  lost: "handLost",
};

function Pill({
  icon,
  state,
  label,
  title,
}: {
  icon: "camera" | "hand" | "touch";
  state: PillState;
  label: string;
  title: string;
}) {
  const Icon = icon === "camera" ? Camera : icon === "hand" ? Hand : MousePointerClick;
  return (
    <span
      title={title}
      className="hud-chip inline-flex h-6 items-center gap-1.5 px-2
        text-technical font-semibold uppercase tracking-wider text-overlay-text-secondary"
    >
      {state === "busy" ? (
        <LoaderCircle className="size-3 animate-spin text-warning" aria-hidden />
      ) : (
        <Icon className="size-3" aria-hidden />
      )}
      <span aria-hidden className={`size-1.5 rounded-full ${dotClass[state]}`} />
      <span className="sr-only">{title}</span>
      {label}
    </span>
  );
}

export function StatusPills() {
  const t = useT();
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const trackingStatus = useAppStore((s) => s.trackingStatus);
  const p = (k: string) => t(`workspace.hud.pills.${k}`);

  return (
    <div className="flex flex-wrap items-center gap-1">
      <Pill
        icon="camera"
        state={cameraState[cameraStatus]}
        label={p(cameraLabelKey[cameraStatus])}
        title={t(`workspace.camera.${cameraStatus}`)}
      />
      <Pill
        icon={handLabelKey[trackingStatus] === "touchMode" ? "touch" : "hand"}
        state={handState[trackingStatus]}
        label={p(handLabelKey[trackingStatus])}
        title={t(`workspace.tracking.${trackingStatus}`)}
      />
    </div>
  );
}
