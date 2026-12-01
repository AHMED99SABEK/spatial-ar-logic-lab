/**
 * LessonEngine — Member 4. Pure, deterministic lesson progression state
 * machine for the guided Digital Logic Lab (SDD 3.4, 4.6, 6.5, 8.4, 10.3,
 * 14.1). React-, Zustand-, Three.js-, MediaPipe- and network-free by design;
 * the store will adopt it in a later coordinated task.
 *
 * Contract notes:
 *  - Circuit outputs come ONLY from the authoritative evaluateCircuit in
 *    src/types/circuit.ts. Never recalculated here (INTEGRATION_CONTRACTS.md).
 *  - Placement outcomes come from Member 2's SceneController, which emits
 *    exactly one outcome per completed drop. Invalid outcomes carry no unique
 *    event identity, so single-emission upstream is the correctness basis for
 *    attempt counting — the reducer does not claim to deduplicate them.
 *  - The reducer never mutates its input state and returns the SAME reference
 *    for no-op events, so consumers can cheaply skip re-renders.
 *
 * Known integration blocker (reported, not worked around here): the scene's
 * snap validation is per-socket, not per-lesson-order, so XOR can be locked
 * into gate_slot_2 before AND is placed. The engine deliberately ignores such
 * out-of-order successes (no metric change, no phase advance), which leaves
 * the scene and lesson state inconsistent — the fix belongs in the scene /
 * occupancy layer, not in this module.
 */

import {
  evaluateCircuit,
  REQUIRED_GATE_PLACEMENTS,
  type Bit,
  type SocketId,
} from "../types/circuit";
import type { PlacementOutcome } from "../types/interaction";
import type { LessonPhase } from "../store/useAppStore";

/** Objective ids that can still be worked on ("complete" is not an objective). */
export type ActiveObjectiveId = Exclude<LessonPhase, "complete">;

export interface GuidedTest {
  a: Bit;
  b: Bit;
  expectedFinalOutput: Bit;
}

/**
 * The two guided input tests, in required order (SDD 8.4). Expected final
 * outputs are the SDD's fixed acceptance values, defined independently of
 * the evaluator so a consistently incorrect evaluateCircuit is caught here
 * instead of silently advancing the lesson. These fixed criteria are not a
 * duplicate circuit calculation: actual outputs still come only from the
 * authoritative evaluateCircuit.
 */
export const GUIDED_TESTS: readonly GuidedTest[] = [
  { a: 1, b: 1, expectedFinalOutput: 0 },
  { a: 0, b: 1, expectedFinalOutput: 1 },
];

export const TOTAL_OBJECTIVES = 3;

export interface LessonMetrics {
  /** Completed drops released inside a socket zone, correct or incorrect. */
  placementAttempts: number;
  /** Required gates successfully placed (maximum 2). */
  correctPlacements: number;
  /** Socket-zone drops rejected for wrong gate/socket/orientation. */
  invalidPlacements: number;
}

export interface LessonState {
  phase: LessonPhase;
  /** How many of the ordered guided tests are done (0, 1 or 2). */
  requiredTestIndex: 0 | 1 | 2;
  metrics: LessonMetrics;
  /** Last invalid-placement reason; feeds TutorRequest.recentMistake. */
  lastMistake: string | null;
  /** Injected clock: set at lesson entry / retry, not at app startup. */
  startedAt: number;
  completedAt: number | null;
}

/**
 * Engine events. The input-change event carries the caller's Test-mode
 * context explicitly: guided tests only count when the circuit is assembled
 * (phase run-tests) AND the learner is actively in Test mode.
 */
export type LessonEvent =
  | { type: "placement"; outcome: PlacementOutcome }
  | { type: "input-change"; a: Bit; b: Bit; testModeActive: boolean }
  | { type: "retry" };

/** Which placement satisfies the current phase, or null when none does. */
const EXPECTED_PLACEMENT: Partial<
  Record<ActiveObjectiveId, { socketId: SocketId; gateType: "AND" | "XOR" }>
> = {
  "place-and": {
    socketId: "gate_slot_1",
    gateType: REQUIRED_GATE_PLACEMENTS.gate_slot_1,
  },
  "place-xor": {
    socketId: "gate_slot_2",
    gateType: REQUIRED_GATE_PLACEMENTS.gate_slot_2,
  },
};

export function createLessonState(now: number = Date.now()): LessonState {
  return {
    phase: "place-and",
    requiredTestIndex: 0,
    metrics: {
      placementAttempts: 0,
      correctPlacements: 0,
      invalidPlacements: 0,
    },
    lastMistake: null,
    startedAt: now,
    completedAt: null,
  };
}

export function reduceLesson(
  state: LessonState,
  event: LessonEvent,
  now: number = Date.now()
): LessonState {
  switch (event.type) {
    case "retry":
      return createLessonState(now);
    case "placement":
      return applyPlacement(state, event.outcome);
    case "input-change":
      return applyInputChange(state, event, now);
  }
}

function applyPlacement(
  state: LessonState,
  outcome: PlacementOutcome
): LessonState {
  // Completed-session record is frozen (approved decision 8).
  if (state.phase === "complete") return state;

  // Cancelled release: no metric, no phase change (SDD 6.5 / 10.3).
  if (outcome.kind === "cancelled") return state;

  if (outcome.kind === "invalid") {
    return {
      ...state,
      metrics: {
        ...state.metrics,
        placementAttempts: state.metrics.placementAttempts + 1,
        invalidPlacements: state.metrics.invalidPlacements + 1,
      },
      lastMistake: outcome.reason,
    };
  }

  // outcome.kind === "placed": only the placement the current objective
  // requires is accepted. Anything else — duplicate dispatch, a placement
  // while no objective is active, or an out-of-order success the scene
  // allowed (see file header) — is ignored without advancing or counting.
  const expected = EXPECTED_PLACEMENT[state.phase as ActiveObjectiveId];
  if (!expected) return state;
  if (outcome.socketId !== expected.socketId || outcome.gateType !== expected.gateType) {
    return state;
  }

  return {
    ...state,
    phase: state.phase === "place-and" ? "place-xor" : "run-tests",
    metrics: {
      ...state.metrics,
      placementAttempts: state.metrics.placementAttempts + 1,
      correctPlacements: state.metrics.correctPlacements + 1,
    },
    lastMistake: null,
  };
}

function applyInputChange(
  state: LessonState,
  event: { a: Bit; b: Bit; testModeActive: boolean },
  now: number
): LessonState {
  // Guided tests count only when the circuit is assembled (phase) AND the
  // learner is actively in Test mode (explicit event context).
  if (state.phase !== "run-tests" || !event.testModeActive) return state;

  const next = GUIDED_TESTS[state.requiredTestIndex];
  if (!next) return state;
  if (event.a !== next.a || event.b !== next.b) return state;

  // The test only counts when the ACTUAL circuit output (from the sole
  // authoritative evaluateCircuit) equals the SDD's fixed expected value.
  // Comparing against independently defined criteria — not against a value
  // derived from the same implementation — so a consistently incorrect
  // evaluator fails closed instead of advancing the lesson.
  const { finalOutput } = evaluateCircuit({ a: event.a, b: event.b });
  if (finalOutput !== next.expectedFinalOutput) return state;

  const requiredTestIndex = (state.requiredTestIndex + 1) as 0 | 1 | 2;
  if (requiredTestIndex >= GUIDED_TESTS.length) {
    return { ...state, phase: "complete", requiredTestIndex, completedAt: now };
  }
  return { ...state, requiredTestIndex };
}

// --- Pure selectors ---------------------------------------------------------

/** Test mode is available once both required gates are placed (SDD 4.6). */
export function isTestModeEnabled(state: LessonState): boolean {
  return state.phase === "run-tests" || state.phase === "complete";
}

export function completedObjectives(state: LessonState): 0 | 1 | 2 | 3 {
  switch (state.phase) {
    case "place-and":
      return 0;
    case "place-xor":
      return 1;
    case "run-tests":
      return 2;
    case "complete":
      return 3;
  }
}

export function testCasesCompleted(state: LessonState): 0 | 1 | 2 {
  return state.requiredTestIndex;
}

/** The objective the learner should work on now; null once complete. */
export function currentObjectiveId(state: LessonState): ActiveObjectiveId | null {
  return state.phase === "complete" ? null : state.phase;
}

/** The next guided input combination to perform; null when not applicable. */
export function nextRequiredTest(state: LessonState): GuidedTest | null {
  if (state.phase !== "run-tests") return null;
  return GUIDED_TESTS[state.requiredTestIndex] ?? null;
}

/** Accuracy in percent, or null when there were no placement attempts. */
export function placementAccuracy(metrics: LessonMetrics): number | null {
  if (metrics.placementAttempts === 0) return null;
  return (metrics.correctPlacements / metrics.placementAttempts) * 100;
}

/** Completed objectives / total — a separate concept from accuracy. */
export function completionRate(state: LessonState): number {
  return completedObjectives(state) / TOTAL_OBJECTIVES;
}
