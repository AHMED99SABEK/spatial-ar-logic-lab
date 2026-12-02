import { Home, RotateCcw, FlaskConical, Wrench, Lightbulb, Hand } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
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
import { createLessonFlow, describeTestResult } from "./lessonFlow";
import { evaluateCircuit } from "../../types/circuit";
import type { InteractionFrame, PlacementOutcome } from "../../types/interaction";

type Feedback = "invalid" | "cancelled" | "trackingLost" | "cameraInterrupted" | null;

/**
 * Main AR workspace (the product). Owns UI only: mounts Member 2's LabScene,
 * emits SceneCommands over the frozen scene-command channel, and advances the
 * lesson through the shared store. Circuit interaction lives in the scene.
 *
 * Correction B (evaluator contract): evaluateCircuit is context-free, so
 * before both gates are placed its result is presented as a clearly-labeled
 * PREVIEW of the target circuit, never as the learner's circuit output. The
 * real output is shown only in test mode once sockets show both gates placed.
 */
export function WorkspaceView({ onExit }: { onExit: () => void }) {
  const t = useT();
  const inputA = useAppStore((s) => s.inputA);
  const inputB = useAppStore((s) => s.inputB);
  const setInputA = useAppStore((s) => s.setInputA);
  const setInputB = useAppStore((s) => s.setInputB);
  const lessonPhase = useAppStore((s) => s.lessonPhase);
  const labMode = useAppStore((s) => s.labMode);
  const setLessonPhase = useAppStore((s) => s.setLessonPhase);
  const setLabMode = useAppStore((s) => s.setLabMode);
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
  const [showTruthTable, setShowTruthTable] = useState(false);

  const lessonFlow = useMemo(() => createLessonFlow(), []);

  const circuitComplete = sockets.gate_slot_1 !== null && sockets.gate_slot_2 !== null;
  const { finalOutput } = evaluateCircuit({ a: inputA, b: inputB });

  const onPlacementOutcome = useCallback(
    (outcome: PlacementOutcome) => {
      if (outcome.kind === "invalid") {
        setFeedback("invalid");
        window.setTimeout(() => setFeedback((f) => (f === "invalid" ? null : f)), 4000);
      } else if (outcome.kind === "cancelled") {
        setFeedback("cancelled");
        window.setTimeout(() => setFeedback((f) => (f === "cancelled" ? null : f)), 4000);
      }
      lessonFlow.onPlacementOutcome(outcome);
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

  const restartLesson = useCallback(() => {
    const canvas = cameraHostRef.current?.querySelector("canvas");
    canvas?.dispatchEvent(
      new CustomEvent("scene-command", { detail: { type: "reset-workspace" } })
    );
    setLessonPhase("place-and");
    setLabMode("build");
    setTestFeedback(null);
    setFeedback(null);
  }, [setLabMode, setLessonPhase]);

  const inBuild = labMode === "build" && lessonPhase !== "complete";
  const showFeedback = feedback ?? recovery;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#0B1220]">
      {/* Scene host: LabScene renders its own dark fallback when no camera
          feed is attached. Full-height keeps the board central; HUD hugs the
          edges so the socket midsection stays clear. HandInputBridge owns the
          camera/tracker lifecycle and the hand reticle; any failure inside it
          degrades to touch-only — the lesson stays playable (hard rule 3). */}
      <HandInputBridge
        videoRef={videoRef}
        onFrame={(frame) => handFrameEmitterRef.current?.(frame)}
        active={handActive}
        onPhaseChange={(phase) => {
          if (phase === "idle") setVideoTick((n) => n + 1);
        }}
      >
        <div ref={cameraHostRef} className="absolute inset-0">
          <LabScene
            onPlacementOutcome={onPlacementOutcome}
            handFrameEmitterRef={handFrameEmitterRef}
            videoElement={videoRef.current}
          />
        </div>
      </HandInputBridge>

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col gap-2">
        <ObjectiveCard />
        <div className="flex items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <TrackingChip />
            <Tooltip content={handActive ? t("workspace.handTrackingOff") : t("workspace.handTrackingOn")}>
              <IconButton
                aria-label={handActive ? t("workspace.handTrackingOff") : t("workspace.handTrackingOn")}
                aria-pressed={handActive}
                onClick={() => setHandActive((on) => !on)}
                className="bg-surface-overlay/90 shadow-elevation-2"
              >
                <Hand
                  className={`size-5 ${handActive ? "text-primary" : "text-text-secondary"}`}
                  aria-hidden
                />
              </IconButton>
            </Tooltip>
          </div>
          <div className="pointer-events-auto flex items-center gap-1.5">
            <span
              className="flex items-center gap-1.5 rounded-full border border-border bg-surface-overlay/90 px-2.5 py-1.5
                text-caption font-medium text-text-primary shadow-elevation-1"
            >
              {inBuild ? (
                <Wrench className="size-3.5 text-primary" aria-hidden />
              ) : (
                <FlaskConical className="size-3.5 text-accent" aria-hidden />
              )}
              {inBuild ? t("workspace.buildMode") : t("workspace.testMode")}
            </span>
            <Tooltip content={t("workspace.reset")}>
              <Dialog>
                <DialogTrigger asChild>
                  <IconButton
                    aria-label={t("workspace.reset")}
                    className="bg-surface-overlay/90 shadow-elevation-2"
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
                    <Button variant="secondary" block onClick={() => undefined /* Radix close handles it */}>
                      {t("workspace.cancel")}
                    </Button>
                    <Button variant="danger" block onClick={restartLesson}>
                      {t("workspace.resetConfirm")}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </Tooltip>
            {/* Exit confirmation (Phase E): leaving resets scene-local state. */}
            <Dialog>
              <DialogTrigger asChild>
                <IconButton
                  aria-label={t("workspace.backToHome")}
                  className="bg-surface-overlay/90 shadow-elevation-2"
                >
                  <Home className="size-5" aria-hidden />
                </IconButton>
              </DialogTrigger>
              <DialogContent
                title={t("workspace.exitConfirmTitle")}
                closeLabel={t("workspace.cancel")}
              >
                <p>{t("workspace.exitConfirmBody")}</p>
                <div className="mt-4 flex gap-2">
                  <DialogClose asChild>
                    <Button variant="secondary" block>
                      {t("workspace.exitStay")}
                    </Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button variant="danger" block onClick={onExit}>
                      {t("workspace.exitLeave")}
                    </Button>
                  </DialogClose>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>

      {/* Non-blocking feedback banner (Phase C) — one surface at a time. */}
      {showFeedback && (
        <div className="pointer-events-none absolute inset-x-3 top-[8.5rem] z-10">
          <p
            role="status"
            className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-caption text-warning shadow-elevation-1"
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

      {/* Bottom panel */}
      <div className="absolute inset-x-3 bottom-3 z-10 rounded-lg border border-border bg-surface-overlay/95 p-3 shadow-elevation-2">
        {inBuild ? (
          <div className="flex flex-col gap-3">
            {/* Input exploration (correction B): preview is clearly labeled;
                it shows the target circuit's response, not learner output. */}
            <div className="rounded-md border border-border bg-surface-raised p-2.5">
              <div className="flex items-center gap-2">
                <Lightbulb className="size-4 shrink-0 text-accent" aria-hidden />
                <span className="text-caption font-semibold text-text-primary">
                  {t("workspace.exploreTitle")}
                </span>
                <span className="ml-auto font-mono text-caption text-accent">
                  Y = {finalOutput}
                </span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <button
                  aria-pressed={inputA === 1}
                  aria-label={`${t("workspace.input")} A`}
                  onClick={() => toggleInput("a")}
                  className={`min-h-11 min-w-14 rounded-md border px-3 font-mono text-body font-semibold transition-colors
                    focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
                    ${
                      inputA === 1
                        ? "border-primary bg-primary text-on-primary"
                        : "border-border bg-surface text-text-primary hover:border-border-strong"
                    }`}
                >
                  A = {inputA}
                </button>
                <button
                  aria-pressed={inputB === 1}
                  aria-label={`${t("workspace.input")} B`}
                  onClick={() => toggleInput("b")}
                  className={`min-h-11 min-w-14 rounded-md border px-3 font-mono text-body font-semibold transition-colors
                    focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
                    ${
                      inputB === 1
                        ? "border-primary bg-primary text-on-primary"
                        : "border-border bg-surface text-text-primary hover:border-border-strong"
                    }`}
                >
                  B = {inputB}
                </button>
                <span className="ml-auto text-[11px] leading-tight text-text-secondary">
                  {circuitComplete ? t("workspace.circuitReady") : t("workspace.explorePreview")}
                </span>
              </div>
            </div>
            <GateSelector canvasHostRef={cameraHostRef} />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-caption font-medium text-text-secondary">{t("workspace.testHeading")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-body text-text-primary">{t("workspace.input")}</span>
              <button
                aria-pressed={inputA === 1}
                onClick={() => toggleInput("a")}
                className={`min-h-11 min-w-14 rounded-md border px-3 font-mono text-body font-semibold
                  transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
                  ${
                    inputA === 1
                      ? "border-primary bg-primary text-on-primary"
                      : "border-border bg-surface-raised text-text-primary hover:border-border-strong"
                  }`}
              >
                A = {inputA}
              </button>
              <button
                aria-pressed={inputB === 1}
                onClick={() => toggleInput("b")}
                className={`min-h-11 min-w-14 rounded-md border px-3 font-mono text-body font-semibold
                  transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
                  ${
                    inputB === 1
                      ? "border-primary bg-primary text-on-primary"
                      : "border-border bg-surface-raised text-text-primary hover:border-border-strong"
                  }`}
              >
                B = {inputB}
              </button>
              <span className="ml-auto font-mono text-caption text-accent">Y = {finalOutput}</span>
              <p className="w-full text-caption text-text-secondary">
                {t("workspace.testProgress", { done: lessonFlow.guidedTestStep() })}
              </p>
            </div>
            {testFeedback && lessonPhase === "run-tests" && (
              <p
                role="status"
                className={`rounded-md px-3 py-2 text-caption ${
                  testFeedback === "other"
                    ? "bg-warning-soft text-warning"
                    : "bg-success-soft text-success"
                }`}
              >
                {testFeedback === "case1"
                  ? t("workspace.testPassed")
                  : testFeedback === "case2"
                    ? t("workspace.testPassed2")
                    : t("workspace.testWrong")}
              </p>
            )}
            {/* Truth-table exploration (correction A): all four combos via
                the evaluator; guided cases stay the checkpoints. */}
            <button
              className="self-start text-caption font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
              onClick={() => setShowTruthTable((v) => !v)}
              aria-expanded={showTruthTable}
            >
              {t("workspace.truthTableTitle")}
            </button>
            {showTruthTable && (
              <table className="w-full rounded-md border border-border bg-surface-raised text-caption">
                <caption className="sr-only">{t("workspace.guidedNote")}</caption>
                <thead>
                  <tr className="text-text-secondary">
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderA")}</th>
                    <th scope="col" className="px-2 py-1.5 text-left font-medium">{t("workspace.truthTableHeaderB")}</th>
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
                          <td className="px-2 py-1.5">{r.finalOutput}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
            {lessonPhase === "run-tests" && (
              <p className="text-[11px] leading-tight text-text-secondary">{t("workspace.guidedNote")}</p>
            )}
          </div>
        )}
      </div>

      {/* AI Tutor — floating button + compact panel (ADR-009). */}
      <TutorPanel />

      {lessonPhase === "complete" && (
        <CompletionOverlay onRestart={restartLesson} onExit={onExit} />
      )}
    </div>
  );
}
