import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Hand, RefreshCw } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { Button, IconButton, ProgressIndicator } from "../ui";
import { HandInputBridge } from "../../scene/HandInputBridge";
import type { InteractionFrame } from "../../types/interaction";

/**
 * Gesture Tutorial (Page 04, SDD §4.4, D023).
 *
 * Teaches the three gestures the tracking stack actually supports
 * (InteractionFrame contract: pinch = grabActive, drag = normalizedPointer
 * movement, release = grabActive dropping) — nothing invented. Tracking
 * feedback is REAL: when hand tracking is live (bridge phase 'tracking'),
 * incoming frames drive a live cursor dot + pinch indicator; when tracking
 * is unavailable the feedback panel says so honestly and the tutorial
 * remains completable via the Next controls (touch fallback, hard rule 3).
 * Progress state lives in the shared store (tutorialSeen) and persists per
 * SDD §10.2. Camera lifecycle reuses the HandInputBridge — no second
 * MediaPipe initialization.
 */

type Step = 0 | 1 | 2; // pinch → drag → release
const STEP_COUNT = 3;

type BridgePhase = "idle" | "starting" | "camera-only" | "tracking" | "touch-only";

export function GestureTutorialView({
  onBack,
  onContinueToLab,
}: {
  onBack: () => void;
  onContinueToLab: () => void;
}) {
  const t = useT();
  const trackingStatus = useAppStore((s) => s.trackingStatus);
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const setTutorialSeen = useAppStore((s) => s.setTutorialSeen);
  const [step, setStep] = useState<Step>(0);
  const [completed, setCompleted] = useState<Set<Step>>(new Set());
  const [showCompletion, setShowCompletion] = useState(false);

  // Q017 P0-1: EXPLICIT user intent only — the bridge's intents never
  // derive from cameraStatus (status-driven startup restarts the camera
  // on every status change). The user enables practice via the toggle;
  // arriving from Page 03 with a warm camera keeps it warm (the manager
  // reuses the live bundle), but the tutorial never turns anything on by
  // itself.
  const [practiceLive, setPracticeLive] = useState(false);
  const cameraWarm = cameraStatus === "active";

  // Live tracking feedback (real frames only)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handFrameEmitterRef = useRef<((frame: InteractionFrame) => void) | null>(null);
  const [phase, setPhase] = useState<BridgePhase>("idle");
  const trackingLive = phase === "tracking" && trackingStatus === "tracking";
  // Pinch state sampled from real frames at UI rate (drives the pinch
  // illustration's thumb gap). DOM-level updates handle the live cursor.
  const [pinchLive, setPinchLive] = useState(false);
  const lastPinchFlip = useRef(0);
  const samplePinch = useCallback((frame: InteractionFrame) => {
    if (frame.source !== "hand") return;
    const now = performance.now();
    if (now - lastPinchFlip.current > 120) {
      lastPinchFlip.current = now;
      setPinchLive(frame.grabActive);
    }
  }, []);

  const onFrame = useCallback((frame: InteractionFrame) => {
    if (frame.source !== "hand") return; // pointer frames are not gesture feedback
    // Direct DOM updates for the live dot (high-frequency; no re-renders).
    const dot = document.getElementById("gesture-tutorial-dot");
    const pinch = document.getElementById("gesture-tutorial-pinch");
    if (dot) {
      dot.style.left = `${frame.normalizedPointer.x * 100}%`;
      dot.style.top = `${frame.normalizedPointer.y * 100}%`;
      dot.style.opacity = "1";
    }
    if (pinch) pinch.textContent = "";
  }, []);

  // Record real gesture events against the current step (truthful feedback):
  // pinch step completes on a real pinch; drag on pointer movement while
  // pinched; release on pinch release after movement.
  const gestureProgress = useRef({ moved: false, wasPinching: false });
  const trackFrame = useCallback(
    (frame: InteractionFrame) => {
      if (frame.source !== "hand") return;
      const gp = gestureProgress.current;
      if (frame.grabActive) {
        gp.moved = true; // any motion during pinch counts as drag evidence
        if (!gp.wasPinching && step === 0) markComplete(0);
      } else if (gp.wasPinching && step === 2 && gp.moved) {
        markComplete(2);
      } else if (gp.wasPinching && step === 1 && gp.moved) {
        markComplete(1);
      }
      gp.wasPinching = frame.grabActive;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step]
  );

  const markComplete = (s: Step) => {
    setCompleted((prev) => {
      if (prev.has(s)) return prev;
      const next = new Set(prev);
      next.add(s);
      return next;
    });
  };

  // The bridge is active only while tracking could be live; frames route to
  // BOTH the live-dot updater and the step tracker.
  useEffect(() => {
    handFrameEmitterRef.current = (frame: InteractionFrame) => {
      onFrame(frame);
      trackFrame(frame);
      samplePinch(frame);
    };
  }, [onFrame, trackFrame, samplePinch]);

  const steps = useMemo(
    () => [
      { key: "pinch", illustration: <PinchIllustration active={pinchLive} /> },
      { key: "drag", illustration: <DragIllustration /> },
      { key: "release", illustration: <ReleaseIllustration /> },
    ] as const,
    [pinchLive]
  );

  const next = () => {
    if (step < STEP_COUNT - 1) {
      markComplete(step); // explicit navigation also completes the viewed step
      setStep((s) => (s + 1) as Step);
    } else {
      markComplete(2);
      setShowCompletion(true);
    }
  };
  const prev = () => {
    if (showCompletion) {
      setShowCompletion(false);
      return;
    }
    if (step > 0) setStep((s) => (s - 1) as Step);
  };
  const repeat = () => {
    // Replay the current demonstration: reset its completion + gesture evidence.
    setCompleted((prev) => {
      const nextSet = new Set(prev);
      nextSet.delete(step);
      return nextSet;
    });
    gestureProgress.current = { moved: false, wasPinching: false };
  };

  const finish = () => {
    setTutorialSeen(true); // persists per SDD §10.2 → returning users skip
    onContinueToLab();
  };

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
            {t("tutorial.heading")}
          </h1>
          <p className="mt-0.5 truncate text-caption text-text-secondary">
            {t("tutorial.subheading")}
          </p>
        </div>
      </header>

      <div className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-6 pt-4">
        {!showCompletion ? (
          <>
            {/* C. Gesture demonstration */}
            <article className="overflow-hidden rounded-lg border border-border bg-surface shadow-elevation-1">
              {/* Illustration stage (also the live tracking surface) */}
              <div
                className="relative aspect-[4/3] w-full overflow-hidden border-b border-border bg-surface-raised"
                role="img"
                aria-label={t(`tutorial.steps.${steps[step].key}.illustrationLabel`)}
              >
                {steps[step].illustration}
                {/* Live REAL tracking feedback overlay: visible only while
                    hand tracking is genuinely live. */}
                {trackingLive && (
                  <>
                    <span
                      id="gesture-tutorial-dot"
                      className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-surface/60 opacity-0 transition-opacity"
                      style={{ left: "50%", top: "50%" }}
                      aria-hidden
                    />
                    <span
                      className="pointer-events-none absolute right-2.5 top-2.5 flex items-center gap-1.5 rounded-full border border-overlay-border bg-overlay-surface px-2.5 py-1 text-caption text-overlay-text backdrop-blur-md"
                      role="status"
                    >
                      <span id="gesture-tutorial-pinch" className="text-caption" aria-hidden />
                      {t("tutorial.liveTracking")}
                    </span>
                  </>
                )}
              </div>

              <div className="p-4">
                <p className="text-technical font-semibold uppercase tracking-wider text-primary">
                  {t("tutorial.stepLabel", { current: step + 1, total: STEP_COUNT })}
                </p>
                <h2 className="mt-1 text-subtitle font-semibold text-text-primary">
                  {t(`tutorial.steps.${steps[step].key}.title`)}
                </h2>
                <p className="mt-1.5 text-body leading-relaxed text-text-secondary">
                  {t(`tutorial.steps.${steps[step].key}.description`)}
                </p>
                <p className="mt-2 text-caption leading-relaxed text-text-secondary">
                  {t(`tutorial.steps.${steps[step].key}.expected`)}
                </p>

                {/* Truthful recognition feedback + EXPLICIT practice toggle
                    (the only way tracking starts here — never status churn) */}
                <div className="mt-3 flex items-center gap-2" aria-live="polite">
                  {completed.has(step) ? (
                    <span className="flex items-center gap-1.5 rounded-full border border-success/40 bg-success-soft px-3 py-1 text-caption font-semibold text-success">
                      <Check className="size-3.5" aria-hidden />
                      {t("tutorial.recognized")}
                    </span>
                  ) : trackingLive ? (
                    <span className="rounded-full border border-border bg-surface-raised px-3 py-1 text-caption text-text-secondary">
                      {t(`tutorial.steps.${steps[step].key}.tryIt`)}
                    </span>
                  ) : (
                    <span className="rounded-full border border-border bg-surface-raised px-3 py-1 text-caption text-text-secondary">
                      {t("tutorial.trackingOff")}
                    </span>
                  )}
                  <button
                    onClick={() => setPracticeLive((on) => !on)}
                    className="flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1 text-caption font-semibold text-primary transition-colors hover:bg-surface-soft focus-visible:outline-2 focus-visible:outline-primary"
                    aria-pressed={practiceLive}
                  >
                    <Hand className="size-3.5" aria-hidden />
                    {practiceLive
                      ? t("tutorial.practiceOn")
                      : cameraWarm
                        ? t("tutorial.practiceResume")
                        : t("tutorial.practiceStart")}
                  </button>
                  <button
                    onClick={repeat}
                    className="ml-auto flex items-center gap-1.5 rounded-full px-3 py-1 text-caption font-semibold text-primary transition-colors hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                    {t("tutorial.repeat")}
                  </button>
                </div>
              </div>
            </article>

            {/* D. Tutorial progress + navigation */}
            <div className="rounded-lg border border-border bg-surface p-4 shadow-elevation-1">
              <ProgressIndicator
                value={(step + 1) / STEP_COUNT}
                label={t("tutorial.stepLabel", { current: step + 1, total: STEP_COUNT })}
              />
              <div className="mt-4 flex gap-2">
                <Button
                  variant="secondary"
                  block
                  disabled={step === 0}
                  onClick={prev}
                  icon={<ArrowLeft className="size-4" aria-hidden />}
                >
                  {t("tutorial.previous")}
                </Button>
                <Button block onClick={next} icon={<ArrowRight className="size-4" aria-hidden />}>
                  {step === STEP_COUNT - 1 ? t("tutorial.finish") : t("tutorial.next")}
                </Button>
              </div>
            </div>

            {/* B. Tutorial introduction (footer note placement keeps the
                gesture first) */}
            <p className="px-1 text-caption leading-relaxed text-text-secondary">
              {t("tutorial.intro")}
              {!trackingLive && cameraStatus !== "active" && ` ${t("tutorial.touchNote")}`}
            </p>
          </>
        ) : (
          /* E. Completion */
          <article className="flex flex-1 flex-col items-center justify-center gap-4 rounded-lg border border-success/30 bg-surface p-8 text-center shadow-elevation-1">
            <span className="flex size-16 items-center justify-center rounded-full bg-success-soft text-success">
              <Check className="size-8" aria-hidden />
            </span>
            <div>
              <h2 className="text-subtitle font-semibold text-text-primary">
                {t("tutorial.completeTitle")}
              </h2>
              <p className="mt-1.5 text-body leading-relaxed text-text-secondary">
                {t("tutorial.completeBody")}
              </p>
            </div>
            <Button block size="lg" icon={<Hand className="size-5" aria-hidden />} onClick={finish}>
              {t("tutorial.continueToLab")}
            </Button>
            <Button variant="ghost" block onClick={prev}>
              {t("tutorial.reviewGestures")}
            </Button>
          </article>
        )}
      </div>

      {/* Camera/tracking lifecycle host (reuses the single app-wide
          session manager — a warm camera from Page 03 stays warm; the
          user's practice toggle is the ONLY activation). */}
      <HandInputBridge
        videoRef={videoRef}
        onFrame={(frame) => handFrameEmitterRef.current?.(frame)}
        cameraEnabled={practiceLive}
        trackingEnabled={practiceLive}
        onPhaseChange={setPhase}
      >
        <span aria-hidden />
      </HandInputBridge>
    </div>
  );
}

/* ---------- Gesture illustrations (SVG, token-colored, animated) ---------- */

const HAND_STROKE = "var(--color-primary)";
const HAND_NODE = "var(--color-accent-vivid)";
const MOTION = "var(--color-secondary-accent)";

function HandBase({ pinchGap, animate }: { pinchGap: number; animate?: boolean }) {
  // Stylized hand: palm + fingers; the thumb-index gap is the pinch state.
  // Animated between open/pinched on the pinch step (halts under
  // prefers-reduced-motion via the CSS rule below).
  return (
    <div className={animate ? "gesture-pinch-demo" : ""}>
      <style>{`
        @keyframes pinch-demo {
          0%, 55% { --pinch-gap: 16 }
          70%, 100% { --pinch-gap: 2 }
        }
        @media (prefers-reduced-motion: reduce) {
          .gesture-pinch-demo { animation: none !important }
        }
      `}</style>
      <svg viewBox="0 0 120 120" className="h-40 w-40" fill="none" aria-hidden>
        <g stroke={HAND_STROKE} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          {/* palm */}
          <path d="M38 66 Q38 44 52 44 Q66 44 66 66 L66 84 Q66 96 52 96 Q38 96 38 84 Z" />
          {/* fingers */}
          <path d="M44 44 L44 26" />
          <path d="M52 42 L52 22" />
          <path d="M60 44 L60 26" />
          {/* thumb — position driven by pinchGap */}
          <path d={`M40 60 Q28 ${52 + pinchGap} 34 ${38 + pinchGap}`} />
          {/* contact nodes: thumb + index tips */}
          <circle cx="44" cy="26" r="3.5" fill={HAND_NODE} stroke="none" />
          <circle cx={34} cy={38 + pinchGap} r="3.5" fill={HAND_NODE} stroke="none" />
          {/* pinch "spark" when nearly closed */}
          {pinchGap < 6 && (
            <circle cx="39" cy="32" r="5" fill="none" stroke={HAND_NODE} strokeWidth="1.5" opacity="0.7" />
          )}
        </g>
      </svg>
    </div>
  );
}

function PinchIllustration({ active }: { active: boolean }) {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <HandBase pinchGap={active ? 2 : 16} />
    </div>
  );
}

function DragIllustration() {
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <HandBase pinchGap={2} />
      {/* motion trail + arrow: three fading ghosts of the pinch node */}
      <svg viewBox="0 0 60 60" className="absolute bottom-4 right-6 h-12 w-12" fill="none" aria-hidden>
        <g stroke={MOTION} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 30 H48" opacity="0.35" />
          <path d="M8 30 H24" opacity="0.6" />
          <path d="M40 22 L48 30 L40 38" />
        </g>
      </svg>
    </div>
  );
}

function ReleaseIllustration() {
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <HandBase pinchGap={26} />
      {/* drop-into-socket motif: a gate chip settling onto its socket */}
      <svg viewBox="0 0 60 60" className="absolute bottom-4 right-6 h-12 w-12" fill="none" aria-hidden>
        <g stroke={MOTION} strokeWidth="3" strokeLinecap="round">
          <path d="M14 44 H46 M20 52 H40" />
        </g>
        <g stroke="var(--color-primary)" strokeWidth="2" strokeLinejoin="round">
          <rect x="24" y="20" width="12" height="10" rx="2" fill="var(--color-surface-raised)" />
        </g>
        <g stroke={MOTION} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M30 8 V14 M25 11 L30 6 L35 11" />
        </g>
      </svg>
    </div>
  );
}
