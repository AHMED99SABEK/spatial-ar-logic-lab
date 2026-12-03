import { Check, Home, RotateCcw, FlaskConical, Wrench, Hand } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LabScene } from "../../scene/LabScene";
import { HandInputBridge } from "../../scene/HandInputBridge";
import { useAppStore } from "../../store/useAppStore";
import { useT } from "../../i18n";
import { Dialog, DialogClose, DialogContent, DialogTrigger, IconButton, Tooltip, Button } from "../ui";
import { ObjectiveCard } from "./ObjectiveCard";
import { TrackingChip } from "./TrackingChip";
import { TutorPanel } from "./TutorPanel";
import { CompletionOverlay } from "./CompletionOverlay";
import { GateSelector } from "./GateSelector";
import { BottomSheet } from "./BottomSheet";
import { createLessonFlow, describeTestResult } from "./lessonFlow";
import { evaluateCircuit } from "../../types/circuit";
import type { InteractionFrame, PlacementOutcome } from "../../types/interaction";

type Feedback = "invalid" | "cancelled" | "trackingLost" | "cameraInterrupted" | null;

/**
 * Main AR Workspace (Page 05, SDD §4.5–4.8, D024). Owns UI only: mounts
 * Member 2's LabScene (transparent canvas over the camera feed, board +
 * gates + sockets + traces + LED + staging + perimeter handle all live in
 * the scene), emits SceneCommands over the frozen channel, and advances
 * the lesson through the shared store.
 *
 * Layers (spec §2): A top HUD (back, lab title, real camera/tracking
 * status, reset + hand-tracking controls); B collapsible objective card;
 * C the 3D viewport (camera-first, desk-style — camera-RELATIVE, not
 * world-anchored AR); D the floating AI assistant (TutorPanel, bottom-
 * right, clear of the circuit midsection); E the shared expandable
 * BottomSheet (collapsed/half/expanded) hosting Build and Test modes —
 * mode switches never reset circuit state or lesson progress (all state
 * lives in the store; the sheet is pure layout).
 *
 * Correction B (evaluator contract): evaluateCircuit is context-free, so
 * before both gates are placed its result is presented as a clearly-labeled
 * PREVIEW of the target circuit, never as the learner's output.
 */
export function WorkspaceView({ onExit }: { onExit: () => void }) {
  const t = useT();
  const inputA = useAppStore((s) => s.inputA);
  const inputB = useAppStore((s) => s.inputB);
  const setInputA = useAppStore((s) => s.setInputA);
  const setInputB = useAppStore((s) => s.setInputB);
  const lessonPhase = useAppStore((s) => s.lessonPhase);
  const labMode = useAppStore((s) => s.labMode);
  const trackingStatus = useAppStore((s) => s.trackingStatus);
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const sockets = useAppStore((s) => s.sockets);
  const cameraHostRef = useRef<HTMLDivElement>(null);
  // Hand-input re-host (Q001/Day-4 integration): the bridge owns the camera +
  // tracker lifecycle and forwards frames into LabScene's emitter slot.
  // Hand tracking is opt-in for the session; the touch fallback always works.
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handFrameEmitterRef = useRef<((frame: InteractionFrame) => void) | null>(null);
  const [handActive, setHandActive] = useState(false);
  // The bridge creates the <video> async (after camera permission); LabScene
  // must re-render to attach the backdrop. cameraStatus flips to "active"
  // when the stream starts, which re-renders us — this tick mirrors that.
  const [, setVideoTick] = useState(0);
  const [testFeedback, setTestFeedback] = useState<"case1" | "case2" | "other" | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  // Objective-completion success banner (spec §4): fires on engine-confirmed
  // phase transitions only — never optimistically.
  const [successBanner, setSuccessBanner] = useState<string | null>(null);
  const prevPhaseRef = useRef(lessonPhase);
  useEffect(() => {
    if (lessonPhase === prevPhaseRef.current) return;
    const from = prevPhaseRef.current;
    prevPhaseRef.current = lessonPhase;
    if (from === "place-and" && lessonPhase === "place-xor") {
      setSuccessBanner(t("workspace.objectiveDoneAnd"));
    } else if (from === "place-xor" && lessonPhase === "run-tests") {
      setSuccessBanner(t("workspace.objectiveDoneXor"));
    } else if (from === "run-tests" && lessonPhase === "complete") {
      setSuccessBanner(t("workspace.testDone2"));
    }
  }, [lessonPhase, t]);
  useEffect(() => {
    if (!successBanner) return;
    const id = window.setTimeout(() => setSuccessBanner(null), 4000);
    return () => window.clearTimeout(id);
  }, [successBanner]);

  const lessonFlow = useMemo(() => createLessonFlow(), []);

  // D021 Task B: session-scoped substate remount key. A retry/exit resets
  // the session, and bumping the key remounts LabScene + TutorPanel with
  // fresh engine flow, scene controller, components, spawn counter and
  // tutor chat — while preferences, tutorial flag and lesson history
  // (persisted) stay untouched. The frozen reset-workspace command keeps
  // its board-transform-only meaning.
  const [sessionKey, setSessionKey] = useState(0);
  const restartSession = useCallback(() => {
    lessonFlow.retry();
    useAppStore.getState().resetLessonSession();
    setTestFeedback(null);
    setFeedback(null);
    setSuccessBanner(null);
    setSessionKey((k) => k + 1);
    setCompletionDismissed(false);
    setTutorReviewPending(false);
  }, [lessonFlow]);
  const exitLesson = useCallback(() => {
    lessonFlow.retry();
    useAppStore.getState().resetLessonSession();
    onExit();
  }, [lessonFlow, onExit]);

  // SDD §3.5 completion actions (D021 Task D). "Review Circuit" dismisses
  // the overlay WITHOUT resetting the completed lesson (it must not
  // immediately reopen — only a new completion transition re-shows it);
  // "Ask AI to Review" opens TutorPanel with an explain-state request.
  // B2-03: the pending-review flag is forwarded to TutorPanel as a boolean
  // prop (not a counter), so the panel consumes it exactly once even when
  // a request is in flight — it defers until the current ask settles.
  const [completionDismissed, setCompletionDismissed] = useState(false);
  const [tutorReviewPending, setTutorReviewPending] = useState(false);
  const dismissCompletion = useCallback(() => setCompletionDismissed(true), []);
  const askTutorReview = useCallback(() => {
    setCompletionDismissed(true);
    setTutorReviewPending(true);
  }, []);
  const clearTutorReviewPending = useCallback(() => setTutorReviewPending(false), []);

  const circuitComplete = sockets.gate_slot_1 !== null && sockets.gate_slot_2 !== null;
  const { andOutput, finalOutput } = evaluateCircuit({ a: inputA, b: inputB });

  const onPlacementOutcome = useCallback(
    (outcome: PlacementOutcome) => {
      lessonFlow.onPlacementOutcome(outcome);
      // B2-01: the tutor's mistake context mirrors the AUTHORITATIVE engine
      // state after every outcome — a mistake sets it, a successful
      // placement clears it (the engine nulls lastMistake on success).
      window.dispatchEvent(
        new CustomEvent("tutor-mistake", {
          detail: { reason: lessonFlow.lastMistake() },
        })
      );
      if (outcome.kind === "invalid") {
        setFeedback("invalid");
        window.setTimeout(() => setFeedback((f) => (f === "invalid" ? null : f)), 4000);
      } else if (outcome.kind === "cancelled") {
        setFeedback("cancelled");
        window.setTimeout(() => setFeedback((f) => (f === "cancelled" ? null : f)), 4000);
      }
    },
    [lessonFlow]
  );

  // Ambient recovery feedback (Phase C): mirror status values only — no
  // camera ownership here.
  const recovery: Feedback =
    trackingStatus === "lost"
      ? "trackingLost"
      : cameraStatus === "interrupted" || cameraStatus === "busy"
        ? "cameraInterrupted"
        : null;

  const toggleInput = useCallback(
    (which: "a" | "b") => {
      if (which === "a") setInputA(inputA ? 0 : 1);
      else setInputB(inputB ? 0 : 1);
      lessonFlow.onTestCombination();
      // Read the store synchronously (zustand set is sync; props lag a render).
      const s = useAppStore.getState();
      setTestFeedback(describeTestResult(s.inputA, s.inputB));
    },
    [inputA, inputB, setInputA, setInputB, lessonFlow]
  );

  const inBuild = labMode === "build" && lessonPhase !== "complete";
  const showFeedback = feedback ?? recovery;

  // HIGH/LOW state labels (spec §4) — text, not color alone.
  const level = (v: 0 | 1) => (v ? t("workspace.levelHigh") : t("workspace.levelLow"));

  const inputSwitch = (which: "a" | "b") => {
    const value = which === "a" ? inputA : inputB;
    const toggle = () => toggleInput(which);
    return (
      <button
        aria-pressed={value === 1}
        aria-label={`${t("workspace.input")} ${which.toUpperCase()}`}
        onClick={toggle}
        className={`min-h-11 min-w-14 rounded-md border px-3 font-mono text-body font-semibold transition-colors
          focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
          ${
            value === 1
              ? "border-primary bg-primary text-on-primary"
              : "border-border-strong/60 bg-surface text-text-primary hover:border-border-strong"
          }`}
      >
        {which.toUpperCase()} = {value}
      </button>
    );
  };

  return (
    <div className="relative h-full w-full overflow-x-clip bg-page">
      {/* C. 3D viewport — LabScene renders the camera feed (videoElement)
          under a transparent canvas with the board, gates, sockets, traces,
          switches, LED, staging area and perimeter handle. Camera-RELATIVE
          desk view (not world-anchored AR). The bridge owns the camera/
          tracker lifecycle and the hand reticle; failures degrade to
          touch-only — the lesson stays playable (hard rule 3). */}
      <HandInputBridge
        videoRef={videoRef}
        onFrame={(frame) => handFrameEmitterRef.current?.(frame)}
        active={handActive}
        onPhaseChange={(phase) => {
          if (phase === "idle") setVideoTick((n) => n + 1);
        }}
      >
        <div ref={cameraHostRef} className="absolute inset-0" key={sessionKey}>
          <LabScene
            onPlacementOutcome={onPlacementOutcome}
            handFrameEmitterRef={handFrameEmitterRef}
            videoElement={videoRef.current}
          />
        </div>
      </HandInputBridge>

      {/* A. Top HUD */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col gap-2">
        {/* Lab title row (spec 2A) */}
        <div className="flex items-center gap-2">
          <div className="pointer-events-auto">
            <Dialog>
              <DialogTrigger asChild>
                <IconButton
                  aria-label={t("workspace.backToHome")}
                  className="hud-control shadow-elevation-2"
                >
                  <Home className="size-5" aria-hidden />
                </IconButton>
              </DialogTrigger>
              <DialogContent title={t("workspace.exitConfirmTitle")} closeLabel={t("workspace.cancel")}>
                <p>{t("workspace.exitConfirmBody")}</p>
                <div className="mt-4 flex gap-2">
                  <DialogClose asChild>
                    <Button variant="secondary" block>
                      {t("workspace.exitStay")}
                    </Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="danger" block onClick={exitLesson}>
                      {t("workspace.exitLeave")}
                    </Button>
                  </DialogClose>
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <span
            className="truncate rounded-full border border-overlay-border bg-overlay-surface px-3 py-1.5
              text-caption font-semibold text-overlay-text shadow-elevation-1 backdrop-blur-md"
          >
            {t("labSelect.circuitLab.title")}
          </span>
        </div>

        {/* B. Objective card (collapsible) */}
        <ObjectiveCard />

        {/* Status + controls */}
        <div className="flex items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <TrackingChip />
            <Tooltip
              content={handActive ? t("workspace.handTrackingOff") : t("workspace.handTrackingOn")}
              align="start"
            >
              <IconButton
                aria-label={handActive ? t("workspace.handTrackingOff") : t("workspace.handTrackingOn")}
                aria-pressed={handActive}
                onClick={() => setHandActive((on) => !on)}
                className="hud-control shadow-elevation-2"
              >
                <Hand
                  className={`size-5 ${handActive ? "text-primary" : "text-text-secondary"}`}
                  aria-hidden
                />
              </IconButton>
            </Tooltip>
          </div>
          <div className="pointer-events-auto flex items-center gap-1.5">
            <Tooltip content={t("workspace.reset")} align="end">
              <Dialog>
                <DialogTrigger asChild>
                  <IconButton
                    aria-label={t("workspace.reset")}
                    className="hud-control shadow-elevation-2"
                  >
                    <RotateCcw className="size-5" aria-hidden />
                  </IconButton>
                </DialogTrigger>
                <DialogContent
                  title={t("workspace.resetConfirmTitle")}
                  closeLabel={t("workspace.cancel")}
                >
                  <p>{t("workspace.resetConfirmBody")}</p>
                  <div className="mt-4 flex gap-2">
                    <DialogClose asChild>
                      <Button variant="secondary" block>
                        {t("workspace.cancel")}
                      </Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button variant="danger" block onClick={restartSession}>
                        {t("workspace.resetConfirm")}
                      </Button>
                    </DialogClose>
                  </div>
                </DialogContent>
              </Dialog>
            </Tooltip>
          </div>
        </div>
      </div>

      {/* Objective-completion success banner — engine-confirmed only. */}
      {successBanner && !showFeedback && (
        <div className="pointer-events-none absolute inset-x-3 top-[10.5rem] z-10">
          <p
            role="status"
            className="flex items-start gap-2 rounded-md border border-success/40 bg-success-soft/95 px-3 py-2
              text-caption font-medium text-success shadow-elevation-1 backdrop-blur-sm"
          >
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            {successBanner}
          </p>
        </div>
      )}

      {/* Non-blocking feedback banner (Phase C) — one surface at a time. */}
      {showFeedback && (
        <div className="pointer-events-none absolute inset-x-3 top-[10.5rem] z-10">
          <p
            role="status"
            className="rounded-md border border-warning/40 bg-warning-soft/95 px-3 py-2 text-caption text-warning
              shadow-elevation-1 backdrop-blur-sm"
          >
            {showFeedback === "invalid"
              ? t("workspace.invalidPlacement")
              : showFeedback === "cancelled"
                ? t("workspace.cancelledPlacement")
                : showFeedback === "trackingLost"
                  ? t("workspace.trackingLostBanner")
                  : t("workspace.cameraInterruptedBanner")}
          </p>
        </div>
      )}

      {/* E. Shared expandable bottom sheet — Build/Test modes live here;
          sheet position and mode switches never touch circuit state. */}
      <BottomSheet
        modeLabel={inBuild ? t("workspace.buildMode") : t("workspace.testMode")}
        modeIcon={
          inBuild ? <Wrench className="size-4 text-primary" aria-hidden /> : (
            <FlaskConical className="size-4 text-accent" aria-hidden />
          )
        }
        half={
          inBuild ? (
            <div className="flex flex-col gap-3">
              {/* Input exploration (correction B): preview is clearly labeled;
                  it shows the target circuit's response, not learner output. */}
              <div className="rounded-md border border-border bg-surface-raised p-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-caption font-semibold text-text-primary">
                    {t("workspace.exploreTitle")}
                  </span>
                  <span className="ml-auto font-mono text-caption font-semibold text-accent">Y = {finalOutput}</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  {inputSwitch("a")}
                  {inputSwitch("b")}
                  <span className="ml-auto text-[11px] leading-tight text-text-secondary">
                    {circuitComplete ? t("workspace.circuitReady") : t("workspace.explorePreview")}
                  </span>
                </div>
              </div>
              <GateSelector canvasHostRef={cameraHostRef} />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {inputSwitch("a")}
                {inputSwitch("b")}
                {/* Intermediate AND output (G1) + final output, with HIGH/LOW labels */}
                <span className="ml-auto flex items-center gap-1.5 font-mono text-caption text-text-secondary">
                  G1 {level(andOutput)}
                </span>
                <span className="flex items-center gap-1.5 font-mono text-body font-semibold text-accent">
                  Y {level(finalOutput)}
                </span>
              </div>
              <p className="text-caption text-text-secondary">
                {t("workspace.testProgress", { done: lessonFlow.guidedTestStep() })}
              </p>
              {testFeedback && lessonPhase === "run-tests" && (
                <p
                  role="status"
                  className={`rounded-md border px-3 py-2 text-caption ${
                    testFeedback === "other"
                      ? "border-warning/40 bg-warning-soft text-warning"
                      : "border-success/40 bg-success-soft text-success"
                  }`}
                >
                  {testFeedback === "case1"
                    ? t("workspace.testPassed")
                    : testFeedback === "case2"
                      ? t("workspace.testPassed2")
                      : t("workspace.testWrong")}
                </p>
              )}
            </div>
          )
        }
        expanded={
          inBuild ? (
            <p className="text-caption leading-relaxed text-text-secondary">
              {t("workspace.explorePreview")}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {/* Truth-table exploration: all four combos via the evaluator;
                  guided cases stay the checkpoints. */}
              <table className="w-full overflow-hidden rounded-md border border-border bg-surface text-caption">
                <caption className="sr-only">{t("workspace.guidedNote")}</caption>
                <thead>
                  <tr className="border-b border-border text-text-secondary">
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderA")}</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderB")}</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">G1</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderY")}</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-text-primary">
                  {([0, 1] as const).flatMap((a) =>
                    ([0, 1] as const).map((b) => {
                      const r = evaluateCircuit({ a, b });
                      const guided = (a === 1 && b === 1) || (a === 0 && b === 1);
                      return (
                        <tr key={`${a}${b}`} className={guided ? "bg-success-soft/60" : ""}>
                          <td className="px-2 py-1.5">{a}</td>
                          <td className="px-2 py-1.5">{b}</td>
                          <td className="px-2 py-1.5">{r.andOutput}</td>
                          <td className="px-2 py-1.5 font-semibold text-accent">{r.finalOutput}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              {lessonPhase === "run-tests" && (
                <p className="text-[11px] leading-tight text-text-secondary">{t("workspace.guidedNote")}</p>
              )}
            </div>
          )
        }
      />

      {/* D. Floating AI assistant (bottom-right, clear of the circuit).
          sessionKey: remounts with a fresh chat + cancelled in-flight
          request on every session reset (D021 Tasks B/C).
          reviewPending: "Ask AI to Review" from the completion overlay
          (D021 Task D); TutorPanel consumes it once (B2-03). */}
      <TutorPanel key={sessionKey} reviewPending={tutorReviewPending} onReviewConsumed={clearTutorReviewPending} />

      {lessonPhase === "complete" && !completionDismissed && (
        <CompletionOverlay
          onRestart={restartSession}
          onExit={exitLesson}
          onReviewCircuit={dismissCompletion}
          onAskAiReview={askTutorReview}
          metrics={lessonFlow.snapshot()}
        />
      )}
    </div>
  );
}
