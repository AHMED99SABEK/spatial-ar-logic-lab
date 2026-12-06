import { Check, Hand } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LabScene } from "../../scene/LabScene";
import { HandInputBridge } from "../../scene/HandInputBridge";
import { useAppStore } from "../../store/useAppStore";
import { useT } from "../../i18n";
import { TutorPanel } from "./TutorPanel";
import { CompletionOverlay } from "./CompletionOverlay";
import { WorkspaceToolbar } from "./WorkspaceToolbar";
import { ObjectivePanel } from "./ObjectivePanel";
import { StatusPills } from "./StatusPills";
import { ComponentTray } from "./ComponentTray";
import { createLessonFlow, describeTestResult } from "./lessonFlow";
import { useSessionIntents } from "./useSessionIntents";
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
 * Batch 3A layout — the scene is the primary content, the HUD is a thin
 * floating layer: a compact toolbar (back + title + status pills + hand
 * toggle + reset), a compact objective panel under it, one-line recovery
 * notices, and the collapsible component tray with the mode switch and
 * gate tiles; the AI tutor sits to the LEFT of the tray's control column
 * (bottom-left), never overlapping it in either tray state. Build/Test
 * mode switches never reset circuit state or lesson progress (all state
 * lives in the store; the tray is pure layout).
 *
 * Correction B (evaluator contract): evaluateCircuit is context-free, so
 * before both gates are placed its result is presented as a clearly-labeled
 * PREVIEW of the target circuit, never as the learner's output.
 */
export function WorkspaceView({ onExit }: { onExit: () => void }) {
  const t = useT();
  const inputA = useAppStore((s) => s.inputA);
  const inputB = useAppStore((s) => s.inputB);
  const lessonPhase = useAppStore((s) => s.lessonPhase);
  const labMode = useAppStore((s) => s.labMode);
  const trackingStatus = useAppStore((s) => s.trackingStatus);
  const cameraStatus = useAppStore((s) => s.cameraStatus);
  const sockets = useAppStore((s) => s.sockets);
  const cameraHostRef = useRef<HTMLDivElement>(null);
  // Hand-input re-host (Q001/Day-4 integration): the bridge owns the camera +
  // tracker lifecycle and forwards frames into LabScene's emitter slot.
  // Batch D01/D02: the hand toggle binds to the SHARED store intents —
  // tracking OFF keeps the live camera (camera-only mode), camera OFF
  // releases media, and intents that survived navigation from setup/
  // tutorial REUSE the warm camera via the manager's deferred-release
  // lease instead of reacquiring.
  const { intents, setCameraOn, setTrackingOn } = useSessionIntents(true);
  const handActive = intents.cameraEnabled && intents.trackingEnabled;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handFrameEmitterRef = useRef<((frame: InteractionFrame) => void) | null>(null);
  // Batch A A02: board reposition mode — locked by default during normal
  // Build/Test interaction; enabled only through the explicit toolbar
  // Reposition/Lock control. Re-enabling the lock cancels an active
  // handle drag safely (controller-side).
  const [repositionMode, setRepositionMode] = useState(false);
  // Batch A A01: the bridge's authoritative resolved mirror flag (actual
  // camera facing + user override) — the video presentation AND the hand
  // viewport mapping consume the same value.
  const [mirrored, setMirrored] = useState(false);
  // Batch A A05: hand-source input cancellation (mirror change, camera
  // interruption, tracking toggle-off, unmount). Pointer/touch input is
  // untouched — the bridge forwards hand frames into the emitter slot,
  // which routes to the controller; we disarm the hand side here.
  const handCancelRef = useRef<(() => void) | null>(null);
  // P0-2: the bridge publishes the manager's live <video> element the
  // moment it exists or is replaced; this tick re-renders LabScene so
  // VideoBackdrop adopts it — reactive, never status-driven.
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
    setCameraOn(false);
    onExit();
  }, [lessonFlow, onExit, setCameraOn]);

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

  /**
   * C04: ONE authoritative input-toggle action. Every control path — the
   * conventional A/B screen buttons (onClick below) and the 3D switches
   * through LabScene's onInputToggle — lands here. State is read from the
   * store LIVE at commit time (zustand set is synchronous; a stale
   * `inputA` closure could double-toggle when methods alternate rapidly),
   * then the lesson flow is notified exactly once and the test feedback
   * reflects the post-toggle state. No circuit evaluation is duplicated:
   * outputs, traces, LED, tutor context and lesson progression all derive
   * from the store + evaluateCircuit + LessonEngine as before.
   */
  const toggleInput = useCallback(
    (which: "a" | "b") => {
      const s = useAppStore.getState();
      if (which === "a") s.setInputA(s.inputA ? 0 : 1);
      else s.setInputB(s.inputB ? 0 : 1);
      lessonFlow.onTestCombination();
      // Read the store synchronously (zustand set is sync; props lag a render).
      const after = useAppStore.getState();
      setTestFeedback(describeTestResult(after.inputA, after.inputB));
    },
    [lessonFlow]
  );

  const inTest = labMode === "test" && lessonPhase !== "complete";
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
        className={`flex min-h-11 min-w-16 items-center gap-1.5 rounded-md border px-2.5
          font-mono text-body font-semibold transition-all duration-150 active:scale-95
          focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
          ${
            value === 1
              ? "border-primary bg-primary text-on-primary hover:bg-primary-strong"
              : "border-overlay-border bg-overlay-surface text-overlay-text hover:border-border-strong hover:bg-overlay-surface-strong"
          }`}
      >
        <span aria-hidden className="opacity-80">{which.toUpperCase()}</span>
        <span>=</span>
        <span>{value}</span>
      </button>
    );
  };

  // Objective-panel expanded preview: the Y readout relevant to the mode —
  // a clearly-labeled TARGET preview while building (correction B), the
  // real circuit's levels once assembled.
  const objectivePreview = (
    <div className="flex items-center gap-2 rounded-md border border-overlay-border bg-overlay-surface/60
      px-2 py-1.5">
      {inTest || circuitComplete ? (
        <>
          {inputSwitch("a")}
          {inputSwitch("b")}
          <span className="ml-auto flex items-center gap-1.5 font-mono text-caption text-overlay-text-secondary">
            G1 {level(andOutput)}
          </span>
          <span className="flex items-center gap-1.5 font-mono text-body font-semibold text-accent">
            Y {level(finalOutput)}
          </span>
        </>
      ) : (
        <>
          <span className="font-mono text-body font-semibold text-accent">Y = {finalOutput}</span>
          <span className="text-[11px] leading-tight text-overlay-text-secondary">
            {t("workspace.explorePreview")}
          </span>
        </>
      )}
    </div>
  );

  return (
    <div className="relative h-full w-full overflow-x-clip bg-page">
      {/* Scene layer — LabScene renders the camera feed (videoElement) under
          a transparent canvas with the board, gates, sockets, traces,
          switches, LED, staging area and perimeter handle. Camera-RELATIVE
          desk view (not world-anchored AR). The bridge owns the camera/
          tracker lifecycle and the hand reticle; failures degrade to
          touch-only — the lesson stays playable (hard rule 3). */}
      <HandInputBridge
        videoRef={videoRef}
        onFrame={(frame) => handFrameEmitterRef.current?.(frame)}
        cameraEnabled={intents.cameraEnabled}
        trackingEnabled={intents.trackingEnabled}
        onMirrorChange={setMirrored}
        onHandInputCancel={() => handCancelRef.current?.()}
        onVideoElementChange={() => setVideoTick((n) => n + 1)}
        onPhaseChange={(phase) => {
          if (phase === "idle") setVideoTick((n) => n + 1);
        }}
      >
        <div ref={cameraHostRef} className="absolute inset-0" key={sessionKey}>
          <LabScene
            onPlacementOutcome={onPlacementOutcome}
            onInputToggle={toggleInput}
            handFrameEmitterRef={handFrameEmitterRef}
            videoElement={videoRef.current}
            mirrored={mirrored}
            repositionMode={repositionMode}
            onHandCancelRegister={(cancel) => {
              handCancelRef.current = cancel;
            }}
          />
        </div>
      </HandInputBridge>

      {/* Compact floating toolbar: back + title + status pills + hand + reposition + reset */}
      <WorkspaceToolbar
        onExit={exitLesson}
        onReset={restartSession}
        cameraActive={intents.cameraEnabled}
        onToggleCamera={() => setCameraOn(!intents.cameraEnabled)}
        handActive={handActive}
        onToggleHand={() => setTrackingOn(!handActive)}
        repositionMode={repositionMode}
        onToggleReposition={() => setRepositionMode((on) => !on)}
        statusPills={<StatusPills />}
      />

      {/* Compact objective panel under the toolbar — the one instruction
          surface (STEP N OF 3 + task + hairline progress). Below the pills
          row on phones (status pills wrap to a second row at <sm), with the
          same gap-2 rhythm the toolbar uses between its clusters. */}
      <div className="pointer-events-none absolute inset-x-2
        top-[calc(5.25rem+env(safe-area-inset-top))] z-10 flex flex-col gap-2
        sm:top-[calc(3.25rem+env(safe-area-inset-top))]">
        <ObjectivePanel preview={objectivePreview} />
      </div>

      {/* Objective-completion success notice — engine-confirmed only.
          Sits below the objective panel; one surface at a time. */}
      {successBanner && !showFeedback && (
        <div
          className="pointer-events-none absolute inset-x-2
            top-[calc(9.75rem+env(safe-area-inset-top))] z-10
            sm:top-[calc(7.75rem+env(safe-area-inset-top))]"
        >
          <p
            role="status"
            className="inline-flex items-start gap-2 rounded-md border border-success/40 bg-success-soft/95
              px-3 py-1.5 text-caption font-medium text-success shadow-elevation-1 backdrop-blur-sm"
          >
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            {successBanner}
          </p>
        </div>
      )}

      {/* Compact recovery / placement feedback — one surface at a time; a
          single action line, not a full-width banner. */}
      {showFeedback && (
        <div
          className="pointer-events-none absolute inset-x-2
            top-[calc(9.75rem+env(safe-area-inset-top))] z-10
            sm:top-[calc(7.75rem+env(safe-area-inset-top))]"
        >
          <p
            role="status"
            className="inline-flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft/95
              px-3 py-1.5 text-caption text-warning shadow-elevation-1 backdrop-blur-sm"
          >
            <Hand className="mt-0.5 size-4 shrink-0" aria-hidden />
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

      {/* D. AI Tutor + E. component tray — one shared bottom dock (Batch 3A
          §9): the tutor button lives in a column directly ABOVE the tray
          (left-aligned, beside the tray's expand control), so it can never
          overlap the tray or the scene center in either tray state; when the
          tray expands, the whole dock moves down together and the tutor
          stays visible above it. On ≥lg the tray moves to a right-hand rail
          and the tutor keeps the bottom-left corner of the scene.
          sessionKey: remounts with a fresh chat + cancelled in-flight
          request on every session reset (D021 Tasks B/C).
          reviewPending: "Ask AI to Review" from the completion overlay
          (D021 Task D); TutorPanel consumes it once (B2-03). */}
      <div className="pointer-events-none absolute inset-x-2
        bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-10 flex w-auto flex-col-reverse items-start
        gap-2 lg:inset-x-auto lg:left-3 lg:bottom-3 lg:max-w-[22rem]
        landscape:inset-x-auto landscape:left-3 landscape:max-w-[22rem]">
        <ComponentTray
          canvasHostRef={cameraHostRef}
          expandedContent={
          inTest ? (
            <div className="flex flex-col gap-2">
              {/* Truth-table exploration: all four combos via the evaluator;
                  guided cases stay the checkpoints. Secondary content —
                  the primary A/B + G1/Y row stays visible while collapsed. */}
              <table className="w-full overflow-hidden rounded-md border border-overlay-border bg-overlay-surface/70
                font-mono text-caption text-overlay-text">
                <caption className="sr-only">{t("workspace.guidedNote")}</caption>
                <thead>
                  <tr className="border-b border-overlay-border text-overlay-text-secondary">
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderA")}</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderB")}</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">G1</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderY")}</th>
                  </tr>
                </thead>
                <tbody>
                  {([0, 1] as const).flatMap((a) =>
                    ([0, 1] as const).map((b) => {
                      const r = evaluateCircuit({ a, b });
                      const guided = (a === 1 && b === 1) || (a === 0 && b === 1);
                      return (
                        <tr key={`${a}${b}`} className={guided ? "bg-success-soft/50" : ""}>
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
                <p className="text-[11px] leading-tight text-overlay-text-secondary">{t("workspace.guidedNote")}</p>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {/* Gate explanations (tray expanded state, Batch 3A §7) */}
              <p className="text-[11px] leading-snug text-overlay-text-secondary">
                {t("workspace.hud.gateHint.and")} · {t("workspace.hud.gateHint.xor")}
              </p>
            </div>
          )
        }
      >
        {/* Always-visible mode controls. Test: the A/B toggles + G1/Y levels
            row so learners can drive inputs while watching the circuit, tray
            collapsed or not. Build: the target-preview line. */}
        {inTest ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {inputSwitch("a")}
              {inputSwitch("b")}
              <span className="ml-auto flex items-center gap-1.5 font-mono text-caption text-overlay-text-secondary">
                G1 {level(andOutput)}
              </span>
              <span className="flex items-center gap-1.5 font-mono text-body font-semibold text-accent">
                Y {level(finalOutput)}
              </span>
            </div>
            <p className="text-technical text-overlay-text-secondary">
              {t("workspace.testProgress", { done: lessonFlow.guidedTestStep() })}
            </p>
            {testFeedback && lessonPhase === "run-tests" && (
              <p
                role="status"
                className={`rounded-md border px-3 py-1.5 text-caption ${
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
        ) : (
          <p className="text-[11px] leading-tight text-overlay-text-secondary">
            {circuitComplete ? t("workspace.circuitReady") : t("workspace.explorePreview")}
          </p>
        )}
      </ComponentTray>

        {/* Tutor FAB rides the dock's flex-col-reverse: visually ABOVE the
            tray, left-aligned; pointer-events re-enabled per element. */}
        <div className="pointer-events-auto flex items-center gap-2">
          <TutorPanel key={sessionKey} reviewPending={tutorReviewPending} onReviewConsumed={clearTutorReviewPending} />
        </div>
      </div>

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
