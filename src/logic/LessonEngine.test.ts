import { describe, expect, it, vi } from "vitest";
import {
  GUIDED_TESTS,
  TOTAL_OBJECTIVES,
  createLessonState,
  reduceLesson,
  isTestModeEnabled,
  completedObjectives,
  testCasesCompleted,
  currentObjectiveId,
  nextRequiredTest,
  placementAccuracy,
  completionRate,
  type LessonEvent,
  type LessonState,
} from "./LessonEngine";
import { evaluateCircuit } from "../types/circuit";

/**
 * Expected values are derived independently from the SDD text (8.2/8.4),
 * never from the code under test — no circular verification.
 */
const SDD_TRUTH_TABLE = [
  { a: 0, b: 0, andOutput: 0, finalOutput: 0 },
  { a: 0, b: 1, andOutput: 0, finalOutput: 1 },
  { a: 1, b: 0, andOutput: 0, finalOutput: 0 },
  { a: 1, b: 1, andOutput: 1, finalOutput: 0 },
] as const;

const SDD_GUIDED_TESTS: readonly { a: 0 | 1; b: 0 | 1; expected: 0 | 1 }[] = [
  { a: 1, b: 1, expected: 0 },
  { a: 0, b: 1, expected: 1 },
];

const placed = (socketId: string, gateType: string): LessonEvent => ({
  type: "placement",
  outcome: { kind: "placed", socketId, gateType },
});
const invalid = (socketId: string, gateType: string, reason: string): LessonEvent => ({
  type: "placement",
  outcome: { kind: "invalid", socketId, gateType, reason },
});
const cancelled = (): LessonEvent => ({
  type: "placement",
  outcome: { kind: "cancelled" },
});
const input = (a: 0 | 1, b: 0 | 1, testModeActive = true): LessonEvent => ({
  type: "input-change",
  a,
  b,
  testModeActive,
});

const T0 = 1_000;
const T1 = 5_000;
const T2 = 9_000;
const T3 = 20_000;

/** The canonical successful run, reused by several suites. */
function runFullLesson(): LessonState {
  let s = createLessonState(T0);
  s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
  s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
  s = reduceLesson(s, input(1, 1), T2);
  s = reduceLesson(s, input(0, 1), T3);
  return s;
}

// --- GUIDED_TESTS and evaluator alignment -----------------------------------

describe("GUIDED_TESTS vs independently asserted SDD values", () => {
  it("matches the SDD's two guided tests in order", () => {
    expect(GUIDED_TESTS).toHaveLength(SDD_GUIDED_TESTS.length);
    SDD_GUIDED_TESTS.forEach((sdd, i) => {
      expect(GUIDED_TESTS[i].a).toBe(sdd.a);
      expect(GUIDED_TESTS[i].b).toBe(sdd.b);
      expect(GUIDED_TESTS[i].expectedFinalOutput).toBe(sdd.expected);
    });
  });

  it("the authoritative evaluator produces the SDD's expected outputs for the guided tests", () => {
    // Cross-implementation check: GUIDED_TESTS carries the SDD's fixed
    // acceptance values; the evaluator computes actuals. Both must agree.
    for (const t of GUIDED_TESTS) {
      expect(evaluateCircuit({ a: t.a, b: t.b }).finalOutput).toBe(t.expectedFinalOutput);
    }
  });

  it("the evaluator matches the full SDD truth table (independent check)", () => {
    for (const row of SDD_TRUTH_TABLE) {
      expect(evaluateCircuit({ a: row.a, b: row.b })).toEqual({
        andOutput: row.andOutput,
        finalOutput: row.finalOutput,
      });
    }
  });
});

// --- Initial state -----------------------------------------------------------

describe("createLessonState", () => {
  it("starts at the AND objective with zeroed metrics and fresh timestamp", () => {
    const s = createLessonState(T0);
    expect(s).toEqual({
      phase: "place-and",
      requiredTestIndex: 0,
      metrics: { placementAttempts: 0, correctPlacements: 0, invalidPlacements: 0 },
      lastMistake: null,
      startedAt: T0,
      completedAt: null,
    });
  });

  it("uses the injected clock, not the wall clock", () => {
    expect(createLessonState(12345).startedAt).toBe(12345);
  });
});

// --- Full successful sequence -------------------------------------------------

describe("complete successful lesson sequence", () => {
  it("advances place-and → place-xor → run-tests → complete", () => {
    const s = runFullLesson();
    expect(s.phase).toBe("complete");
    expect(s.requiredTestIndex).toBe(2);
    expect(s.completedAt).toBe(T3);
    expect(s.metrics).toEqual({
      placementAttempts: 2,
      correctPlacements: 2,
      invalidPlacements: 0,
    });
    expect(completedObjectives(s)).toBe(3);
    expect(testCasesCompleted(s)).toBe(2);
  });

  it("objective order and test expectations along the way", () => {
    let s = createLessonState(T0);
    expect(currentObjectiveId(s)).toBe("place-and");
    expect(nextRequiredTest(s)).toBeNull();

    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    expect(currentObjectiveId(s)).toBe("place-xor");
    expect(nextRequiredTest(s)).toBeNull();
    expect(isTestModeEnabled(s)).toBe(false);

    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
    expect(currentObjectiveId(s)).toBe("run-tests");
    expect(nextRequiredTest(s)).toEqual({
      a: SDD_GUIDED_TESTS[0].a,
      b: SDD_GUIDED_TESTS[0].b,
      expectedFinalOutput: SDD_GUIDED_TESTS[0].expected,
    });
    expect(isTestModeEnabled(s)).toBe(true);

    s = reduceLesson(s, input(1, 1), T2);
    expect(currentObjectiveId(s)).toBe("run-tests");
    expect(nextRequiredTest(s)).toEqual({
      a: SDD_GUIDED_TESTS[1].a,
      b: SDD_GUIDED_TESTS[1].b,
      expectedFinalOutput: SDD_GUIDED_TESTS[1].expected,
    });
    expect(s.phase).not.toBe("complete");

    s = reduceLesson(s, input(0, 1), T3);
    expect(currentObjectiveId(s)).toBeNull();
    expect(nextRequiredTest(s)).toBeNull();
  });
});

// --- Placement correctness ----------------------------------------------------

describe("placement outcomes", () => {
  it("valid AND placement advances to place-xor", () => {
    const s = reduceLesson(createLessonState(T0), placed("gate_slot_1", "AND"), T1);
    expect(s.phase).toBe("place-xor");
    expect(s.metrics.correctPlacements).toBe(1);
  });

  it("valid XOR placement advances to run-tests", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T1);
    expect(s.phase).toBe("run-tests");
    expect(s.metrics.correctPlacements).toBe(2);
  });

  it("invalid placement increments attempts and invalidPlacements without advancing", () => {
    const s0 = createLessonState(T0);
    const s = reduceLesson(s0, invalid("gate_slot_1", "XOR", "wrong-gate"), T1);
    expect(s.phase).toBe("place-and");
    expect(s.metrics.placementAttempts).toBe(1);
    expect(s.metrics.invalidPlacements).toBe(1);
    expect(s.metrics.correctPlacements).toBe(0);
    expect(s.lastMistake).toBe("wrong-gate");
  });

  it("cancelled placement changes nothing", () => {
    const s0 = createLessonState(T0);
    const s = reduceLesson(s0, cancelled(), T1);
    expect(s).toEqual(s0);
    expect(s).toBe(s0); // same reference: a true no-op
  });

  it("wrong gate for the current objective is ignored (XOR on slot 1)", () => {
    const s0 = createLessonState(T0);
    const s = reduceLesson(s0, placed("gate_slot_1", "XOR"), T1);
    expect(s).toBe(s0);
  });

  it("wrong socket for the current objective is ignored (AND on slot 2)", () => {
    const s0 = createLessonState(T0);
    const s = reduceLesson(s0, placed("gate_slot_2", "AND"), T1);
    expect(s).toBe(s0);
  });

  it("out-of-order success (XOR placed before AND) does not advance or count", () => {
    // Scene-level blocker documented in the engine header; the reducer must
    // still fail closed rather than advance the wrong objective.
    const s0 = createLessonState(T0);
    const s = reduceLesson(s0, placed("gate_slot_2", "XOR"), T1);
    expect(s).toBe(s0);
    expect(s.phase).toBe("place-and");
  });

  it("out-of-order AND after XOR already placed advances normally", () => {
    // If the scene allowed XOR first, AND afterwards still satisfies the
    // current objective (place-and) and is counted.
    let s = createLessonState(T0);
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T1);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    expect(s.phase).toBe("place-xor");
    expect(s.metrics.correctPlacements).toBe(1);
  });

  it("duplicate successful placement of the same socket is ignored", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    const s1 = s;
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    expect(s).toBe(s1);
    expect(s.metrics.correctPlacements).toBe(1);
    expect(s.metrics.placementAttempts).toBe(1);
  });

  it("successful placement during run-tests (no active placement objective) is ignored", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
    const s2 = s;
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
    expect(s).toBe(s2);
    expect(s.metrics.placementAttempts).toBe(2);
  });

  it("lastMistake is cleared by the next successful placement", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, invalid("gate_slot_1", "XOR", "wrong-gate"), T1);
    expect(s.lastMistake).toBe("wrong-gate");
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    expect(s.lastMistake).toBeNull();
  });
});

// --- Metric invariants --------------------------------------------------------

describe("metric invariants", () => {
  it("placementAttempts = correct + invalid across a mixed sequence", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, invalid("gate_slot_1", "XOR", "wrong-gate"), T1);
    s = reduceLesson(s, cancelled(), T1);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    s = reduceLesson(s, invalid("gate_slot_2", "AND", "wrong-gate"), T2);
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
    expect(s.metrics.placementAttempts).toBe(
      s.metrics.correctPlacements + s.metrics.invalidPlacements
    );
    expect(s.metrics).toEqual({
      placementAttempts: 4,
      correctPlacements: 2,
      invalidPlacements: 2,
    });
  });

  it("correctPlacements never exceeds the number of required gates", () => {
    expect(runFullLesson().metrics.correctPlacements).toBeLessThanOrEqual(2);
  });
});

// --- Test mode availability and guided tests ---------------------------------

describe("test mode availability", () => {
  it("is disabled before both gates are placed", () => {
    expect(isTestModeEnabled(createLessonState(T0))).toBe(false);
    const s = reduceLesson(createLessonState(T0), placed("gate_slot_1", "AND"), T1);
    expect(isTestModeEnabled(s)).toBe(false);
  });

  it("is enabled after both gates and after completion", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
    expect(isTestModeEnabled(s)).toBe(true);
    const done = runFullLesson();
    expect(isTestModeEnabled(done)).toBe(true);
  });
});

describe("guided input tests", () => {
  function assembled(): LessonState {
    let s = createLessonState(T0);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
    return s;
  }

  it("both required combinations advance in order", () => {
    let s = assembled();
    s = reduceLesson(s, input(1, 1), T2);
    expect(testCasesCompleted(s)).toBe(1);
    expect(s.phase).toBe("run-tests");
    s = reduceLesson(s, input(0, 1), T3);
    expect(testCasesCompleted(s)).toBe(2);
    expect(s.phase).toBe("complete");
  });

  it("inputs before assembly never advance tests", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, input(1, 1), T1);
    s = reduceLesson(s, input(0, 1), T1);
    expect(s.requiredTestIndex).toBe(0);
    expect(s.phase).toBe("place-and");
  });

  it("inputs in Test mode but before assembly do not advance", () => {
    const s = reduceLesson(createLessonState(T0), input(1, 1, true), T1);
    expect(s.requiredTestIndex).toBe(0);
  });

  it("matching inputs while NOT in Test mode do not advance", () => {
    let s = assembled();
    s = reduceLesson(s, input(1, 1, false), T2);
    expect(s.requiredTestIndex).toBe(0);
  });

  it("wrong combination does not advance", () => {
    const s = assembled();
    expect(reduceLesson(s, input(0, 0), T2).requiredTestIndex).toBe(0);
    expect(reduceLesson(s, input(1, 0), T2).requiredTestIndex).toBe(0);
    expect(reduceLesson(s, input(0, 1), T2).requiredTestIndex).toBe(0); // right combo, wrong order
  });

  it("repeating the already-completed combination does not recount", () => {
    let s = assembled();
    s = reduceLesson(s, input(1, 1), T2);
    const s1 = s;
    s = reduceLesson(s, input(1, 1), T3);
    expect(s).toBe(s1);
    expect(testCasesCompleted(s)).toBe(1);
  });

  it("the second combination alone (skipping the first) does not complete", () => {
    const s = assembled();
    const after = reduceLesson(s, input(0, 1), T3);
    expect(after.requiredTestIndex).toBe(0);
    expect(after.phase).toBe("run-tests");
  });

  it("third and further input events after completion are ignored", () => {
    const done = runFullLesson();
    const after = reduceLesson(done, input(1, 0), T3 + 1);
    expect(after).toBe(done);
    expect(after.requiredTestIndex).toBe(2);
  });

  it("an incorrect evaluator output prevents guided test progression (fail-closed guard)", async () => {
    // Mock the evaluator to return a consistently WRONG final output. The
    // engine must refuse to advance: acceptance values come from the SDD,
    // not from the same implementation under test. Mock is restored in the
    // finally-block so no other test sees it.
    const evaluator = await import("../types/circuit");
    const spy = vi.spyOn(evaluator, "evaluateCircuit").mockReturnValue({
      andOutput: 0,
      finalOutput: 1,
    });
    try {
      let s = assembled();
      s = reduceLesson(s, input(1, 1), T2); // expected final output 0, mocked 1
      expect(s.requiredTestIndex).toBe(0);
      expect(s.phase).toBe("run-tests");
    } finally {
      spy.mockRestore();
    }
    // Sanity after restore: the real evaluator is back and progression works.
    let s = assembled();
    s = reduceLesson(s, input(1, 1), T2);
    expect(s.requiredTestIndex).toBe(1);
  });
});

// --- Post-completion immutability ---------------------------------------------

describe("post-completion behavior", () => {
  it("the completed session record is frozen for input exploration", () => {
    const done = runFullLesson();
    const after = reduceLesson(done, input(0, 0), T3 + 5);
    expect(after).toBe(done);
  });

  it("post-completion invalid placements do not alter frozen metrics", () => {
    const done = runFullLesson();
    const after = reduceLesson(done, invalid("gate_slot_1", "XOR", "socket-occupied"), T3 + 5);
    expect(after).toBe(done);
    expect(after.metrics.placementAttempts).toBe(2);
  });
});

// --- Retry ---------------------------------------------------------------------

describe("retry", () => {
  it("resets phase, metrics, tests and timestamps with a fresh startedAt", () => {
    let s = runFullLesson();
    const retried = reduceLesson(s, { type: "retry" }, T3 + 100);
    expect(retried).toEqual(createLessonState(T3 + 100));
    expect(retried.startedAt).toBe(T3 + 100);
    expect(retried.completedAt).toBeNull();
    expect(retried.metrics).toEqual({
      placementAttempts: 0,
      correctPlacements: 0,
      invalidPlacements: 0,
    });
  });

  it("retry mid-lesson also resets everything", () => {
    let s = createLessonState(T0);
    s = reduceLesson(s, invalid("gate_slot_1", "XOR", "wrong-gate"), T1);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    const retried = reduceLesson(s, { type: "retry" }, 99_999);
    expect(retried.phase).toBe("place-and");
    expect(retried.lastMistake).toBeNull();
  });

  it("a fresh lesson after retry is fully replayable", () => {
    let s = reduceLesson(runFullLesson(), { type: "retry" }, T0);
    s = reduceLesson(s, placed("gate_slot_1", "AND"), T1);
    s = reduceLesson(s, placed("gate_slot_2", "XOR"), T2);
    s = reduceLesson(s, input(1, 1), T2);
    s = reduceLesson(s, input(0, 1), T3);
    expect(s.phase).toBe("complete");
    expect(s.metrics.placementAttempts).toBe(2);
  });
});

// --- Accuracy, completion rate, determinism, immutability ----------------------

describe("placementAccuracy", () => {
  it("returns null with zero attempts (no fabricated denominator)", () => {
    expect(placementAccuracy({ placementAttempts: 0, correctPlacements: 0, invalidPlacements: 0 })).toBeNull();
  });

  it("computes percent from real attempts", () => {
    expect(
      placementAccuracy({ placementAttempts: 4, correctPlacements: 2, invalidPlacements: 2 })
    ).toBe(50);
    expect(
      placementAccuracy({ placementAttempts: 2, correctPlacements: 2, invalidPlacements: 0 })
    ).toBe(100);
  });
});

describe("completionRate", () => {
  it("is objectives/total and independent of placement accuracy", () => {
    const s = runFullLesson();
    expect(completionRate(s)).toBe(1);
    expect(TOTAL_OBJECTIVES).toBe(3);

    let mixed = createLessonState(T0);
    mixed = reduceLesson(mixed, invalid("gate_slot_1", "XOR", "wrong-gate"), T1);
    mixed = reduceLesson(mixed, placed("gate_slot_1", "AND"), T1);
    // completionRate 1/3 while accuracy is 50% — distinct concepts.
    expect(completionRate(mixed)).toBeCloseTo(1 / 3);
    expect(placementAccuracy(mixed.metrics)).toBe(50);
  });

  it("is 0 at the start", () => {
    expect(completionRate(createLessonState(T0))).toBe(0);
  });
});

describe("deterministic timestamps", () => {
  it("completedAt is exactly the injected time of the final test", () => {
    expect(runFullLesson().completedAt).toBe(T3);
  });

  it("identical event sequences produce identical states", () => {
    const runA = runFullLesson();
    const runB = runFullLesson();
    expect(runA).toEqual(runB);
  });
});

describe("reducer immutability", () => {
  it("state objects are never mutated; no-op events return the same reference", () => {
    const s0 = createLessonState(T0);
    const snapshot = structuredClone(s0);

    reduceLesson(s0, cancelled(), T1);
    reduceLesson(s0, input(0, 0), T1);
    reduceLesson(s0, placed("gate_slot_2", "XOR"), T1);
    expect(s0).toEqual(snapshot);

    const s1 = reduceLesson(s0, placed("gate_slot_1", "AND"), T1);
    expect(s0).toEqual(snapshot); // input state untouched
    expect(s1).not.toBe(s0);
    expect(s1.metrics).not.toBe(s0.metrics);

    const s2 = reduceLesson(s1, invalid("gate_slot_2", "AND", "wrong-gate"), T1);
    expect(s1.metrics).toEqual({
      placementAttempts: 1,
      correctPlacements: 1,
      invalidPlacements: 0,
    });
    expect(s2.metrics).not.toBe(s1.metrics);
  });

  it("a full lesson run leaves GUIDED_TESTS equal to an independent deep snapshot", () => {
    // Deep snapshot via structuredClone (no shared nested references, unlike
    // a shallow array copy). This verifies the reducer did not mutate the
    // test definitions; it does NOT prove runtime immutability against
    // external mutation or compile-time readonly enforcement.
    const snapshot = structuredClone(GUIDED_TESTS);
    const s = runFullLesson();
    void s;
    expect(GUIDED_TESTS).toEqual(snapshot);
  });
});
