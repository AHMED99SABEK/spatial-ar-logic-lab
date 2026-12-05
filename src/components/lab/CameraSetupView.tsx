import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  CircleAlert,
  Eye,
  Hand,
  RefreshCw,
  Scan,
} from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { Button, IconButton } from "../ui";
import { HandInputBridge } from "../../scene/HandInputBridge";
import { canContinueFromSetup, isStuckWaitingForSetup, type SetupPhase } from "./setupEscape";
import { useSessionIntents } from "./useSessionIntents";
import type { InteractionFrame } from "../../types/interaction";

/**
 * Camera & Tracking Setup (Page 03, SDD §4.4-adjacent, D022).
 *
 * Prepares the user for spatial interaction before the gesture tutorial /
 * workspace. Camera + tracking reuse Member 2/3's HandInputBridge (the
 * only camera owner — no duplicated initialization): the bridge creates
 * the <video> element, mirrors CameraService/HandTrackerService status
 * into the shared store, and this screen only READS that state.
 *
 * Honesty rules: every readiness state reflects the real store status —
 * "Ready" appears only after the actual capability reported success; a
 * touch-only path is always offered (SDD hard rule 3: camera failure
 * never blocks the lesson). Permission is requested ONLY on explicit
 * user action, and retry is user-initiated.
 *
 * Escape hatch (Q010): if the camera/tracking stack gets stuck (slow
 * device, covered camera, MediaPipe initialized but no hand detected),
 * a 15-second recovery timeout reveals a visible "Continue with touch
 * controls" option so nobody is trapped on this screen. It is a recovery
 * mechanism only — it never gates or delays the normal paths, and it
 * disarms as soon as Continue unlocks for real.
 */

type SetupPhaseAlias = SetupPhase;

/** Recovery delay before the touch-escape option appears (Q010: ~15 s). */
const TOUCH_ESCAPE_DELAY_MS = 15_000;

export function CameraSetupView({
  onBack,
  onContinue,
}: {
  onBack: () => void;
  /** Continue into the gesture tutorial / workspace flow. */
  onContinue: (handTracking: boolean) => void;
}) {
  const t = useT();
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const trackingStatus = useAppStore((s) => s.trackingStatus);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handFrameEmitterRef = useRef<((frame: InteractionFrame) => void) | null>(null);
  // Batch D01/D02: explicit intents live in the shared store slice —
  // arming here (user action only) persists across navigation into the
  // tutorial/workspace so the warm camera is REUSED, never reacquired.
  const { intents, setCameraOn, setTrackingOn } = useSessionIntents(true);
  const active = intents.cameraEnabled;
  const [phase, setPhase] = useState<SetupPhaseAlias>("idle");
  // P0-2: reactive preview adoption — the bridge fires onVideoElementChange
  // the moment the manager creates/replaces/clears the element. No polling,
  // no one-time ref callbacks, no re-binding drift.
  const [previewVideo, setPreviewVideo] = useState<HTMLVideoElement | null>(null);
  const [touchEscapeReady, setTouchEscapeReady] = useState(false);

  const enableCamera = useCallback(() => {
    // Single user-initiated request (SDD §2.3): arm camera + tracking.
    setCameraOn(true);
    setTrackingOn(true);
  }, [setCameraOn, setTrackingOn]);

  const retry = useCallback(() => {
    // Full stop/start of the bridge lifecycle (idempotent per its contract).
    setCameraOn(false);
    setPreviewVideo(null);
    setTouchEscapeReady(false);
    window.setTimeout(() => enableCamera(), 250);
  }, [enableCamera, setCameraOn]);

  // Readiness — derived ONLY from the shared derivation (setupEscape.ts,
  // unit-tested; never optimistic).
  const cameraGranted = cameraStatus === "active";
  // Q014: "camera-only" (preview live, tracker unavailable) also unlocks.
  const cameraReady =
    cameraGranted &&
    (phase === "tracking" || phase === "touch-only" || phase === "camera-only");
  const cameraUnavailable = ["denied", "unavailable", "busy", "interrupted"].includes(
    cameraStatus
  );
  const trackingReady = trackingStatus === "tracking";
  const trackingUnavailable = trackingStatus === "unavailable";
  const canContinue = canContinueFromSetup(cameraStatus, trackingStatus, phase);

  // Q010 recovery: while the user is stuck on a locked Continue (bridge
  // starting or tracking never succeeded), run one timeout that reveals
  // the touch-escape option. It never delays or gates anything — it only
  // ADDS an exit — and disarms the moment Continue unlocks for real or
  // the camera stack reports an honest failure.
  const stuckWaiting = isStuckWaitingForSetup(active, canContinue, phase);
  useEffect(() => {
    if (!stuckWaiting) return;
    const id = window.setTimeout(() => setTouchEscapeReady(true), TOUCH_ESCAPE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [stuckWaiting]);

  // Cleanup on unmount (the retry path clears its own state above).
  useEffect(
    () => () => {
      // Nothing to clear: the interval is owned by the effect above.
    },
    []
  );

  return (
    <div className="relative flex h-full flex-col overflow-y-auto overflow-x-hidden">
      {/* Blueprint grid backdrop (subtle, consistent across pages) */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-grid) 1px, transparent 1px), linear-gradient(90deg, var(--color-grid) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
        }}
        aria-hidden
      />

      {/* A. Header */}
      <header className="relative z-10 flex items-center gap-2 px-3 pt-3">
        <IconButton aria-label={t("nav.back")} onClick={onBack}>
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-title font-semibold text-text-primary">
            {t("cameraSetup.heading")}
          </h1>
          <p className="mt-0.5 truncate text-caption text-text-secondary">
            {t("cameraSetup.subheading")}
          </p>
        </div>
      </header>

      <div className="relative z-10 flex flex-col gap-4 px-4 pb-6 pt-4">
        {/* B. Camera preview area — large, framed like an AR viewfinder */}
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <div className="relative aspect-[4/3] w-full">
            {previewVideo ? (
              /* The manager's LIVE element, adopted reactively (P0-2): the
                 stream is already attached and playing — mounting the
                 element itself shows the real footage. */
              <PreviewHost video={previewVideo} />
            ) : (
              /* Pre-permission viewfinder: scanning frame with AR corner
                  brackets — the "point at your workspace" invitation */
              <div
                className="flex h-full w-full flex-col items-center justify-center gap-3 bg-surface-raised"
                aria-hidden
              >
                <div className="relative flex size-24 items-center justify-center">
                  {/* corner brackets (AR viewfinder grammar) */}
                  {["top-0 left-0 border-t-2 border-l-2 rounded-tl-md",
                    "top-0 right-0 border-t-2 border-r-2 rounded-tr-md",
                    "bottom-0 left-0 border-b-2 border-l-2 rounded-bl-md",
                    "bottom-0 right-0 border-b-2 border-r-2 rounded-br-md"].map((c) => (
                    <span key={c} className={`absolute size-6 border-primary/70 ${c}`} />
                  ))}
                  <Camera className="size-8 text-primary" />
                  <Scan className="absolute -bottom-1 -right-1 size-5 text-accent" />
                </div>
                <p className="px-8 text-center text-caption text-text-secondary">
                  {cameraUnavailable
                    ? t("cameraSetup.previewUnavailable")
                    : t("cameraSetup.previewHint")}
                </p>
              </div>
            )}
            {/* Tracking status overlay */}
            {previewVideo && (
              <div
                className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full border border-overlay-border bg-overlay-surface px-2.5 py-1 text-caption font-medium text-overlay-text shadow-elevation-1 backdrop-blur-md"
                role="status"
              >
                {trackingReady ? (
                  <Check className="size-3.5 text-success" aria-hidden />
                ) : (
                  <CircleAlert className="size-3.5 text-warning" aria-hidden />
                )}
                {trackingReady
                  ? t("cameraSetup.overlayTracking")
                  : t("cameraSetup.overlayWaiting")}
              </div>
            )}
          </div>
        </div>

        {/* C. Permission explanation + action — compact, one row + button */}
        <div className="rounded-lg border border-border bg-surface p-4 shadow-elevation-1">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-primary">
              <Eye className="size-5" aria-hidden />
            </span>
            <p className="text-body leading-relaxed text-text-secondary">
              {t("cameraSetup.permissionExplanation")}
            </p>
          </div>
          {!active && !cameraUnavailable ? (
            <Button
              block
              size="lg"
              className="mt-3"
              icon={<Camera className="size-4" aria-hidden />}
              onClick={enableCamera}
            >
              {t("cameraSetup.enableCamera")}
            </Button>
          ) : null}
          {cameraStatus === "requesting" || phase === "starting" ? (
            <p role="status" className="mt-3 text-caption text-text-secondary">
              {t("cameraSetup.checking")}
            </p>
          ) : null}
          {cameraUnavailable && (
            <div className="mt-3 flex flex-col gap-2">
              <p role="alert" className="flex items-start gap-2 text-caption text-warning">
                <CameraOff className="mt-0.5 size-4 shrink-0" aria-hidden />
                {t("cameraSetup.errors.cameraUnavailable")}
              </p>
              <Button
                variant="secondary"
                block
                icon={<RefreshCw className="size-4" aria-hidden />}
                onClick={retry}
              >
                {t("cameraSetup.retry")}
              </Button>
            </div>
          )}
        </div>

        {/* D. Tracking readiness — compact honest checklist, no card chrome */}
        <div className="rounded-lg border border-border bg-surface p-4 shadow-elevation-1">
          <h2 className="text-technical font-semibold uppercase tracking-[0.14em] text-text-secondary">
            {t("cameraSetup.readiness.heading")}
          </h2>
          <ul className="mt-2.5 flex flex-col gap-2">
            <ReadinessRow
              icon={<Camera className="size-4" aria-hidden />}
              label={t("cameraSetup.readiness.permission")}
              state={
                cameraGranted ? "ready" : phase === "starting" ? "checking" : "waiting"
              }
              readyText={t("cameraSetup.readiness.ready")}
              checkingText={t("cameraSetup.readiness.checking")}
              waitingText={t("cameraSetup.readiness.waiting")}
              unavailableText={t("cameraSetup.readiness.unavailable")}
              unavailable={cameraStatus === "denied"}
            />
            <ReadinessRow
              icon={<Scan className="size-4" aria-hidden />}
              label={t("cameraSetup.readiness.camera")}
              state={
                cameraReady ? "ready" : phase === "starting" ? "checking" : "waiting"
              }
              readyText={t("cameraSetup.readiness.ready")}
              checkingText={t("cameraSetup.readiness.checking")}
              waitingText={t("cameraSetup.readiness.waiting")}
              unavailableText={t("cameraSetup.readiness.unavailable")}
              unavailable={cameraUnavailable && cameraStatus !== "denied"}
            />
            <ReadinessRow
              icon={<Hand className="size-4" aria-hidden />}
              label={t("cameraSetup.readiness.tracking")}
              state={
                trackingReady
                  ? "ready"
                  : trackingUnavailable && phase === "touch-only"
                    ? "unavailable"
                    : phase === "starting"
                      ? "checking"
                      : "waiting"
              }
              readyText={t("cameraSetup.readiness.ready")}
              checkingText={t("cameraSetup.readiness.checking")}
              waitingText={t("cameraSetup.readiness.waiting")}
              unavailableText={t("cameraSetup.readiness.unavailable")}
              unavailable={trackingUnavailable && phase === "touch-only"}
            />
          </ul>
        </div>

        {/* E. Continue action — enabled only when checks pass; the Q010
            touch-escape below is the recovery path when they never do. */}
        <Button
          block
          size="lg"
          disabled={!canContinue}
          onClick={() => onContinue(trackingReady)}
        >
          {cameraUnavailable ? t("cameraSetup.continueTouch") : t("cameraSetup.continue")}
        </Button>
        {touchEscapeReady && !canContinue && (
          <Button
            variant="secondary"
            block
            size="lg"
            icon={<Hand className="size-4" aria-hidden />}
            onClick={() => onContinue(false)}
          >
            {t("cameraSetup.continueTouch")}
          </Button>
        )}
      </div>

      {/* Hidden bridge host: owns camera + tracker lifecycle (Member 2/3).
          onVideoElementChange adopts the manager's live preview element
          reactively (P0-2). */}
      <HandInputBridge
        videoRef={videoRef}
        onFrame={(frame) => handFrameEmitterRef.current?.(frame)}
        cameraEnabled={active}
        trackingEnabled={active}
        onVideoElementChange={setPreviewVideo}
        onPhaseChange={setPhase}
      >
        <span aria-hidden />
      </HandInputBridge>
    </div>
  );
}

/** Mounts the manager's LIVE video element into the viewfinder (P0-2).
 *  The element already carries the playing stream — no srcObject copy, no
 *  second play() that could reject silently. Mirroring follows the
 *  SELECTED facing (store setting) — the geometry is not guessed before
 *  metadata; only the CSS mirror, which the mapping in handViewport.ts
 *  compensates for. Unmounting only removes it from the DOM (the manager
 *  owns its lifecycle). */
function PreviewHost({ video }: { video: HTMLVideoElement }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const cameraFacing = useAppStore((s) => s.settings.cameraFacing);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    video.className = "absolute inset-0 h-full w-full object-cover";
    if (cameraFacing === "user") video.style.transform = "scaleX(-1)";
    else video.style.transform = "";
    host.appendChild(video);
    return () => {
      if (video.parentElement === host) host.removeChild(video);
    };
  }, [video, cameraFacing]);
  return <div ref={hostRef} className="absolute inset-0" />;
}

function ReadinessRow({
  icon,
  label,
  state,
  readyText,
  checkingText,
  waitingText,
  unavailableText,
  unavailable,
}: {
  icon: React.ReactNode;
  label: string;
  state: "ready" | "checking" | "waiting" | "unavailable";
  readyText: string;
  checkingText: string;
  waitingText: string;
  unavailableText: string;
  unavailable: boolean;
}) {
  const tone =
    state === "ready" ? "text-success" : state === "checking" ? "text-accent" : "text-text-secondary";
  const stateText =
    state === "ready"
      ? readyText
      : state === "checking"
        ? checkingText
        : state === "unavailable" || unavailable
          ? unavailableText
          : waitingText;
  return (
    <li className="flex items-center gap-2.5">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-sm
        border border-border bg-surface-raised text-text-secondary">
        {icon}
      </span>
      <span className="min-w-0 flex-1 text-caption font-medium text-text-primary">{label}</span>
      <span
        className={`flex items-center gap-1.5 text-caption font-semibold ${tone}`}
        aria-live="polite"
      >
        {state === "ready" && <Check className="size-3.5" aria-hidden />}
        {state === "checking" && (
          <span
            aria-hidden
            className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        )}
        {stateText}
      </span>
    </li>
  );
}
