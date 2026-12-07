import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  Check,
  CircleAlert,
  Hand,
  RefreshCw,
} from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { Button, IconButton, ProgressIndicator } from "../ui";
import { HandInputBridge } from "../../scene/HandInputBridge";
import type { InteractionFrame } from "../../types/interaction";
import { useSessionIntents } from "./useSessionIntents";
import {
  TutorialPracticeController,
  type PracticeObject,
} from "./tutorialPractice";

/**
 * Gesture Tutorial (Page 04, SDD §4.4, D023) — Batch D03 genuine practice.
 *
 * D03: the illustration stage is now an interactive practice scene. A
 * practice object (virtual "chip") rests at a spawn point beside a practice
 * target ring; the learner must REALLY hover → pinch-acquire → drag →
 * release-on-target. Each accepted action completes its step; completion
 * depends ONLY on the accepted gesture sequence produced by the SAME
 * InteractionFrame stream the lab uses (recognizer → bridge → practice
 * controller). No timers, no simulated success. Tracking loss mid-drag
 * cancels the attempt (never completes it) and the object returns to its
 * spawn for retry. Practice state is fully isolated from the lesson: the
 * controller is a local object; nothing is written to sockets, inputs,
 * LessonEngine, metrics or history.
 *
 * D01/D02: the practice stage exposes the three operating modes through
 * independent camera/tracking toggles bound to the shared store intents —
 * OFF (plain simulator, illustrations + Next), CAMERA-ONLY (live footage
 * with touch/mouse controls), CAMERA+TRACKING (gesture practice). Toggling
 * tracking preserves the live camera; toggling the camera off stops
 * tracking and releases media. Intents survive navigation: a warm camera
 * from Page 03 is reused by the manager (deferred-release lease), and a
 * warm camera from here is reused by the workspace.
 *
 * D04: tracker-initialization failure degrades to camera-only (the
 * footage keeps working); camera failure shows honest recovery text +
 * Retry + touch fallback; navigation away mid-initialization is safe
 * (the manager's generation guards own all cancellation).
 *
 * Skip and "Continue with touch" remain available at every point.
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
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const trackingStatus = useAppStore((s) => s.trackingStatus);
  const setTutorialSeen = useAppStore((s) => s.setTutorialSeen);
  const [step, setStep] = useState<Step>(0);
  const [gestureDone, setGestureDone] = useState<Set<Step>>(new Set());
  const [showCompletion, setShowCompletion] = useState(false);

  // D01/D02: forward the shared session intents to the bridge. These
  // intents default to off and are armed by explicit user actions. An
  // already-authorized camera session can therefore survive navigation
  // from setup into the tutorial.
  const {
    intents,
    mode,
    setCameraOn,
    setTrackingOn,
    cameraFailed,
  } = useSessionIntents(true);
  // Practice is LIVE exactly when the store intents say camera+tracking
  // are on — a single source of truth (no local flag that can diverge from
  // the toggles or from other screens' session intents).
  const practiceLive = mode === "camera-and-tracking";
  const cameraWarm = intents.cameraEnabled;

  // Live tracking feedback (real frames only)
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handFrameEmitterRef = useRef<((frame: InteractionFrame) => void) | null>(null);
  const [phase, setPhase] = useState<BridgePhase>("idle");
  const trackingLive = phase === "tracking" && trackingStatus !== "unavailable";

  // D03: the practice controller — one practice object per step, fully
  // isolated from the lab. Reset per step so each gesture is practiced.
  const practiceRef = useRef(new TutorialPracticeController());
  const [practice, setPractice] = useState<PracticeObject>(practiceRef.current.state());
  // D04: honest tracking-loss signal for feedback (from the store status,
  // mirrored by the bridge) — never advances or completes practice.
  const trackingLost = trackingStatus === "lost";
  const cancelPractice = useCallback(() => {
    practiceRef.current.cancel();
    setPractice(practiceRef.current.state());
    setPinchLive(false);
    const dot = document.getElementById("gesture-tutorial-dot");
    if (dot) dot.style.opacity = "0";
  }, []);
  useEffect(() => {
    if (trackingLost || !practiceLive || cameraFailed) cancelPractice();
  }, [trackingLost, practiceLive, cameraFailed, cancelPractice]);

  // Pinch state sampled from real frames at UI rate (drives the pinch
  // illustration's thumb gap). DOM-level updates handle the live cursor.
  const [pinchLive, setPinchLive] = useState(false);
  const lastPinchFlip = useRef(0);

  const markComplete = useCallback((s: Step) => {
    setGestureDone((prev) => {
      if (prev.has(s)) return prev;
      const next = new Set(prev);
      next.add(s);
      return next;
    });
  }, []);

  // D03 core: route real hand frames through the practice controller.
  // Step → action mapping: step 0 completes on a genuine GRAB, step 1 on
  // a hold that DRAGS the object, step 2 only on a deliberate RELEASE ON
  // TARGET (valid release). Invalid releases and tracking loss return the
  // object for retry — they never complete a step.
  const onFrame = useCallback(
    (frame: InteractionFrame) => {
      if (frame.source !== "hand" || !practiceLive) return;
      if (frame.confidence <= 0) {
        cancelPractice();
        return;
      }

      // Live dot via direct DOM updates (high-frequency; no re-renders).
      const dot = document.getElementById("gesture-tutorial-dot");
      if (dot) {
        dot.style.left = `${frame.normalizedPointer.x * 100}%`;
        dot.style.top = `${frame.normalizedPointer.y * 100}%`;
        dot.style.opacity = "1";
      }
      const now = performance.now();
      if (now - lastPinchFlip.current > 120) {
        lastPinchFlip.current = now;
        setPinchLive(frame.grabActive);
      }

      // Practice simulation (pure controller; no lesson state involved).
      const controller = practiceRef.current;
      const before = controller.state();
      const after = controller.update(frame);

      // Step completion from GENUINE accepted actions only.
      if (step === 0 && before.phase !== "dragging" && after.phase === "dragging") {
        markComplete(0); // pinch acquired the object
      } else if (
        step === 1 &&
        after.phase === "dragging" &&
        Math.hypot(
          after.position.x - before.position.x,
          after.position.y - before.position.y
        ) > 0.02
      ) {
        markComplete(1); // object genuinely dragged
      } else if (step === 2 && after.phase === "success") {
        markComplete(2); // deliberate valid release onto the target
      }

      setPractice(after);
    },
    [step, markComplete, practiceLive, cancelPractice]
  );

  // The bridge is active only while tracking could be live; frames route to
  // the practice pipeline above.
  useEffect(() => {
    handFrameEmitterRef.current = (frame: InteractionFrame) => onFrame(frame);
  }, [onFrame]);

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
      setStep((s) => (s + 1) as Step);
    } else {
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
    // D03: Retry resets the practice attempt AND its completion evidence —
    // the learner must genuinely perform the gesture again.
    practiceRef.current.reset();
    setPractice(practiceRef.current.state());
    setGestureDone((prev) => {
      const nextSet = new Set(prev);
      nextSet.delete(step);
      return nextSet;
    });
  };

  // D03/D04: switching steps swaps in a fresh practice object (isolated per
  // gesture) and cancels any mid-drag attempt from the previous step.
  useEffect(() => {
    practiceRef.current.cancel();
    practiceRef.current.reset();
    setPractice(practiceRef.current.state());
  }, [step]);

  const skip = () => {
    // D03/D04: skip is always available — completion via tutorialSeen, no
    // gesture requirements. Practice teardown is safe (controller cancel),
    // and the camera/tracking session is fully released (D01 mode 1).
    practiceRef.current.cancel();
    setCameraOn(false);
    finish();
  };

  const finish = () => {
    setTutorialSeen(true); // persists per SDD §10.2 → returning users skip
    onContinueToLab();
  };

  // Honest feedback line (one surface at a time).
  const feedbackLine = trackingLost
    ? t("tutorial.feedback.trackingLost")
    : cameraFailed && cameraStatus !== "idle"
      ? t("tutorial.feedback.cameraFailed")
      : phase === "tracking" && !gestureDone.has(step)
        ? t(`tutorial.steps.${steps[step].key}.tryIt`)
        : null;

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
        <button
          onClick={skip}
          className="flex min-h-11 items-center rounded-md px-3 text-caption font-semibold text-primary transition-colors hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-primary"
        >
          {t("tutorial.skip")}
        </button>
      </header>

      <div className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-6 pt-4">
        {!showCompletion ? (
          <>
            {/* C. Gesture demonstration + GENUINE practice stage */}
            <article className="overflow-hidden rounded-lg border border-border bg-surface shadow-elevation-1">
              <div
                className="relative aspect-[4/3] w-full overflow-hidden border-b border-border bg-surface-raised"
                role="img"
                aria-label={t(`tutorial.steps.${steps[step].key}.illustrationLabel`)}
              >
                {/* The practice scene (D03): animated object + target ring,
                    rendered from the controller's real state; falls back to
                    the gesture illustration while practice is off. */}
                {practiceLive && intents.cameraEnabled ? (
                  <PracticeStage object={practice} stepKey={steps[step].key} />
                ) : (
                  steps[step].illustration
                )}
                {/* Live REAL tracking feedback overlay: visible only while
                    hand tracking is genuinely live. */}
                {trackingLive && (
                  <span
                    id="gesture-tutorial-dot"
                    className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-surface/60 opacity-0 transition-opacity"
                    style={{ left: "50%", top: "50%" }}
                    aria-hidden
                  />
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

                {/* Honest recognition feedback + D01 independent toggles */}
                <div className="mt-3 flex flex-wrap items-center gap-2" aria-live="polite">
                  {gestureDone.has(step) ? (
                    <span className="flex items-center gap-1.5 rounded-full border border-success/40 bg-success-soft px-3 py-1 text-caption font-semibold text-success">
                      <Check className="size-3.5" aria-hidden />
                      {t("tutorial.recognized")}
                    </span>
                  ) : feedbackLine ? (
                    <span className="rounded-full border border-border bg-surface-raised px-3 py-1 text-caption text-text-secondary">
                      {feedbackLine}
                    </span>
                  ) : null}

                  {/* D01 toggle pair: camera (modes 1↔2) and tracking
                      (2↔3). Tracking OFF keeps the camera; camera OFF stops
                      tracking and releases media (armCamera handles both). */}
                  <button
                    onClick={() => setCameraOn(!cameraWarm)}
                    aria-pressed={cameraWarm}
                    className={`flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1 text-caption font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                      cameraWarm
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface-raised text-text-secondary"
                    }`}
                  >
                    {cameraWarm ? (
                      <Camera className="size-3.5" aria-hidden />
                    ) : (
                      <CameraOff className="size-3.5" aria-hidden />
                    )}
                    {cameraWarm ? t("tutorial.cameraOn") : t("tutorial.cameraOff")}
                  </button>
                  <button
                    onClick={() => setTrackingOn(!practiceLive)}
                    aria-pressed={practiceLive}
                    className={`flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1 text-caption font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-primary ${
                      practiceLive
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface-raised text-text-secondary"
                    }`}
                  >
                    <Hand className="size-3.5" aria-hidden />
                    {practiceLive
                      ? t("tutorial.practiceOn")
                      : t("tutorial.practiceStart")}
                  </button>
                  <button
                    onClick={repeat}
                    className="ml-auto flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1 text-caption font-semibold text-primary transition-colors hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <RefreshCw className="size-3.5" aria-hidden />
                    {t("tutorial.repeat")}
                  </button>
                </div>

                {/* D04 recovery: tracker failure keeps the camera but loses
                    gestures — honest camera-only notice with touch fallback. */}
                {practiceLive && !cameraFailed && phase === "camera-only" && trackingStatus === "unavailable" && (
                  <p role="status" className="mt-2 flex items-start gap-2 text-caption text-warning">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {t("tutorial.feedback.trackerFailed")}
                  </p>
                )}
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
              {!trackingLive && ` ${t("tutorial.touchNote")}`}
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

      {/* Camera/tracking lifecycle host (reuses the single app-wide session
          manager). D02: intents come from the shared store slice, so a warm
          camera from Page 03 is REUSED here and stays warm into the
          workspace; the user's toggles are the only activation path. */}
      <HandInputBridge
        videoRef={videoRef}
        onFrame={(frame) => handFrameEmitterRef.current?.(frame)}
        cameraEnabled={intents.cameraEnabled}
        trackingEnabled={intents.trackingEnabled}
        onPhaseChange={setPhase}
        onHandInputCancel={cancelPractice}
      >
        <span aria-hidden />
      </HandInputBridge>
    </div>
  );
}

/* ---------- D03: the interactive practice stage ---------- */

/**
 * Renders the practice object + target ring from the controller's real
 * state. Pure presentation: positions come from `object.position`
 * (normalized stage coords), colors mirror the lab's placement feedback
 * (accent while dragging, success on valid release, warning on retry/lost).
 */
function PracticeStage({
  object,
  stepKey,
}: {
  object: PracticeObject;
  stepKey: string;
}) {
  const dragging = object.phase === "dragging" || object.phase === "hover";
  const done = object.phase === "success";
  const retry = object.phase === "retry" || object.phase === "lost";
  const color = done
    ? "var(--color-success, #4ADE80)"
    : retry
      ? "var(--color-warning, #FBBF24)"
      : "var(--color-primary, #27C5D9)";
  return (
    <div className="absolute inset-0" aria-hidden>
      {/* target ring */}
      <span
        className="absolute rounded-full border-2 border-dashed"
        style={{
          left: `${object.target.x * 100}%`,
          top: `${object.target.y * 100}%`,
          width: `${object.targetRadius * 200}%`,
          aspectRatio: "1",
          transform: "translate(-50%, -50%)",
          borderColor: color,
          opacity: done ? 0.9 : 0.5,
        }}
      />
      {/* practice object (stylized chip) */}
      <span
        className="absolute flex items-center justify-center rounded-md border-2 text-technical font-bold"
        style={{
          left: `${object.position.x * 100}%`,
          top: `${object.position.y * 100}%`,
          width: `${object.grabRadius * 180}%`,
          aspectRatio: "1",
          transform: "translate(-50%, -50%)",
          borderColor: color,
          background: "var(--color-surface, #151F30)",
          color,
          boxShadow: dragging ? "0 0 0 3px var(--color-primary-soft, rgba(39,197,217,0.25))" : "none",
          transition: "left 80ms linear, top 80ms linear",
        }}
      >
        {stepKey === "release" ? "Y" : stepKey === "drag" ? "G" : "A"}
      </span>
      {/* spawn marker (where the object returns on retry/cancel) */}
      <span
        className="absolute rounded-sm border border-dashed"
        style={{
          left: `${object.spawn.x * 100}%`,
          top: `${object.spawn.y * 100}%`,
          width: `${object.grabRadius * 180}%`,
          aspectRatio: "1",
          transform: "translate(-50%, -50%)",
          opacity: 0.35,
        }}
      />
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
