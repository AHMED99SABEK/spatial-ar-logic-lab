// lessonFlow — Member 1 adapter over Member 4's LessonEngine (D025).
//
// History: this module originally re-implemented the guided progression
// (Q001 harness handoff, pre-LessonEngine). The LessonEngine is the
// authoritative, tested progression machine, so this adapter now delegates
// to it instead of duplicating the rules. It keeps the same call surface
// the workspace UI uses (onPlacementOutcome / onTestCombination /
// guidedTestStep) and adds lesson-history recording via localPersistence
// (SDD §10.2) on completion.
//
// Contract notes inherited from the engine:
//  - Circuit outputs come ONLY from evaluateCircuit (src/types/circuit.ts).
//  - Placement outcomes come from Member 2's SceneController (one per drop).
//  - Cancelled releases count nothing; out-of-order placements are ignored;
//    guided tests count only in Test mode with the circuit assembled.
import {
  createLessonState,
  reduceLesson,
  completedObjectives,
  placementAccuracy,
  testCasesCompleted,
  TOTAL_OBJECTIVES,
  type LessonState,
} from "../../logic/LessonEngine";
import { evaluateCircuit } from "../../types/circuit";
import { appendLessonRecord } from "../../services/localPersistence";
import { useAppStore } from "../../store/useAppStore";
import type { GateType } from "../../types/circuit";
import type { PlacementOutcome } from "../../types/interaction";

export type GuidedTestStep = 0 | 1 | 2; // 0 = none, 1 = test 1 done, 2 = both done

/**
 * Batch B05: dispatch the (frozen) spawn-gate command — the scene now
 * interprets it as "select/reveal the existing inventory instance"
 * (highlight; defensive restore of a missing unplaced instance). Never
 * creates a duplicate. Kept under the frozen SceneCommand contract.
 */
export function highlightInventoryGate(
  canvasHost: HTMLElement | null,
  gateType: GateType
): void {
  const canvas = canvasHost?.querySelector("canvas");
  if (!canvas) return;
  canvas.dispatchEvent(
    new CustomEvent("scene-command", { detail: { type: "spawn-gate", gateType } })
  );
}

/** Engine snapshot for the completion overlay (SDD §3.5 metrics). */
export interface LessonSnapshot {
  completedObjectives: number;
  totalObjectives: number;
  placementAttempts: number;
  correctPlacements: number;
  invalidPlacements: number;
  placementAccuracy: number | null;
  testCasesCompleted: number;
  totalTestCases: number;
  durationMs: number | null;
}

export interface LessonFlow {
  /** Handle a placement outcome from LabScene; advances the lesson. */
  onPlacementOutcome: (outcome: PlacementOutcome) => void;
  /** Call after every input toggle; guided tests count in Test mode only. */
  onTestCombination: () => void;
  /** How many of the 2 guided tests are verified. */
  guidedTestStep: () => GuidedTestStep;
  /** Reset the engine to a fresh session (D021 Task B; SDD §10.3 retry). */
  retry: () => void;
  /** The engine's most recent invalid-placement reason, or null. */
  lastMistake: () => string | null;
  /** Authoritative engine metrics for the completion overlay. */
  snapshot: () => LessonSnapshot;
}

export function createLessonFlow(): LessonFlow {
  let state: LessonState = createLessonState();

  return {
    onPlacementOutcome(outcome) {
      const next = reduceLesson(state, { type: "placement", outcome });
      if (next !== state) {
        state = next;
        // Mirror the engine's phase into the shared store (UI source).
        const { setLessonPhase, setLabMode, lessonPhase } = useAppStore.getState();
        if (lessonPhase !== state.phase) setLessonPhase(state.phase);
        // Test mode unlocks only when the engine reaches run-tests (both
        // required gates deterministically placed).
        if (state.phase === "run-tests" && lessonPhase !== "run-tests") setLabMode("test");
      }
    },

    onTestCombination() {
      const s = useAppStore.getState();
      const next = reduceLesson(
        state,
        {
          type: "input-change",
          a: s.inputA,
          b: s.inputB,
          // The engine requires explicit Test-mode context (guided tests
          // only count when the circuit is assembled AND the learner is in
          // Test mode).
          testModeActive: s.labMode === "test",
        },
        Date.now()
      );
      if (next !== state) {
        const justCompleted = next.phase === "complete" && state.phase !== "complete";
        state = next;
        if (justCompleted) {
          useAppStore.getState().setLessonPhase("complete");
          useAppStore.getState().setLabMode("build");
          // SDD §10.2: completed-lesson record — one per completed session.
          appendLessonRecord({
            completedAt: Date.now(),
            durationMs: state.completedAt !== null ? state.completedAt - state.startedAt : null,
            objectives: completedObjectives(state),
            placementAttempts: state.metrics.placementAttempts,
            testsCompleted: state.requiredTestIndex,
          });
        }
      }
    },

    guidedTestStep: () => state.requiredTestIndex,

    retry() {
      // Engine-level retry: fresh phase, metrics, mistake and timestamps
      // (SDD §10.3 — retry starts a new session record on re-completion).
      state = reduceLesson(state, { type: "retry" }, Date.now());
    },

    lastMistake: () => state.lastMistake,

    snapshot: () => ({
      completedObjectives: completedObjectives(state),
      totalObjectives: TOTAL_OBJECTIVES,
      placementAttempts: state.metrics.placementAttempts,
      correctPlacements: state.metrics.correctPlacements,
      invalidPlacements: state.metrics.invalidPlacements,
      placementAccuracy: placementAccuracy(state.metrics),
      testCasesCompleted: testCasesCompleted(state),
      totalTestCases: 2,
      durationMs:
        state.completedAt !== null ? state.completedAt - state.startedAt : null,
    }),
  };
}

/** Result text for the current toggle combination; uses evaluateCircuit only. */
export function describeTestResult(
  inputA: 0 | 1,
  inputB: 0 | 1
): "case1" | "case2" | "other" {
  const { finalOutput } = evaluateCircuit({ a: inputA, b: inputB });
  if (inputA === 1 && inputB === 1 && finalOutput === 0) return "case1";
  if (inputA === 0 && inputB === 1 && finalOutput === 1) return "case2";
  return "other";
}
