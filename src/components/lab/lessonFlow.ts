// lessonFlow — guided-test progression recovered from the dev harness
// (GuidedLabScreen, Q001). Consumes the store + evaluateCircuit results only;
// never recalculates circuit outputs. Spawn channel is unchanged:
// CustomEvent("scene-command", { detail: { type: "spawn-gate", gateType } })
// on the canvas element.
import { useAppStore } from "../../store/useAppStore";
import { appendLessonRecord } from "../../services/localPersistence";
import { evaluateCircuit } from "../../types/circuit";
import type { GateType } from "../../types/circuit";
import type { PlacementOutcome } from "../../types/interaction";

export type GuidedTestStep = 0 | 1 | 2; // 0 = none, 1 = case 1 done, 2 = both done

/** Dispatch a spawn command over the frozen scene-command channel. */
export function spawnGate(canvasHost: HTMLElement | null, gateType: GateType): void {
  const canvas = canvasHost?.querySelector("canvas");
  if (!canvas) return;
  canvas.dispatchEvent(
    new CustomEvent("scene-command", { detail: { type: "spawn-gate", gateType } })
  );
}

export interface LessonFlow {
  /** Handle a placement outcome from LabScene: advances lessonPhase. */
  onPlacementOutcome: (outcome: PlacementOutcome) => void;
  /** Call after every input toggle; tracks the two guided cases in order. */
  onTestCombination: () => void;
  /** How many of the 2 guided cases are verified. */
  guidedTestStep: () => GuidedTestStep;
}

export function createLessonFlow(): LessonFlow {
  const completedTests: { current: GuidedTestStep } = { current: 0 };
  const startedAt = Date.now();

  return {
    onPlacementOutcome(outcome) {
      if (outcome.kind !== "placed") return;
      const { setLessonPhase, setLabMode } = useAppStore.getState();
      if (outcome.socketId === "gate_slot_1") {
        setLessonPhase("place-xor");
      } else if (outcome.socketId === "gate_slot_2") {
        setLessonPhase("run-tests");
        setLabMode("test");
      }
    },

    onTestCombination() {
      const state = useAppStore.getState();
      if (state.lessonPhase !== "run-tests") return;
      // Guided cases (SDD §8.4 objective 3), in order: A=1,B=1 then A=0,B=1.
      const isCaseOne = state.inputA === 1 && state.inputB === 1;
      const isCaseTwo = state.inputA === 0 && state.inputB === 1;
      if (completedTests.current === 0 && isCaseOne) {
        completedTests.current = 1;
      } else if (completedTests.current === 1 && isCaseTwo) {
        completedTests.current = 2;
        state.setLessonPhase("complete");
        state.setLabMode("build");
        // SDD §10.2: basic completed-lesson record (date, duration, tests).
        appendLessonRecord({
          completedAt: Date.now(),
          durationMs: Date.now() - startedAt,
          testsCompleted: 2,
        });
      }
    },

    guidedTestStep: () => completedTests.current,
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
