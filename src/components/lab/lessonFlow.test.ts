/**
 * lessonFlow regression tests — D021 Task F.
 *
 * Integration boundaries of the Member-1 adapter over the LessonEngine:
 *  - ordered placement progression (AND before XOR)
 *  - out-of-order placement ignored (no phase advance, no metrics)
 *  - wrong-gate rejection and valid/invalid/cancelled attempt counting
 *  - complete guided lesson → record content
 *  - complete → retry → complete (fresh session, second record)
 *  - snapshot metrics for the completion overlay
 *  - store mirror (lessonPhase/labMode) consistency
 *
 * The store is the real zustand store (reset between tests); persistence
 * is backed by an in-memory localStorage stub so lesson-history recording
 * is observable without a DOM.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLessonFlow, type LessonFlow } from "./lessonFlow";
import { useAppStore } from "../../store/useAppStore";
import {
  loadLessonHistory,
  saveTutorialSeen,
  loadTutorialSeen,
} from "../../services/localPersistence";
import type { PlacementOutcome } from "../../types/interaction";

// --- In-memory localStorage stub (node environment has none) ---------------

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const storage = new MemoryStorage();
vi.stubGlobal("window", { localStorage: storage });

// --- Shared fixtures ---------------------------------------------------------

const placedAND: PlacementOutcome = {
  kind: "placed",
  socketId: "gate_slot_1",
  gateType: "AND",
};
const placedXOR: PlacementOutcome = {
  kind: "placed",
  socketId: "gate_slot_2",
  gateType: "XOR",
};
const placedXOREarly: PlacementOutcome = {
  kind: "placed",
  socketId: "gate_slot_2",
  gateType: "XOR",
};
const invalidWrongGate: PlacementOutcome = {
  kind: "invalid",
  socketId: "gate_slot_2",
  gateType: "AND",
  reason: "wrong-gate",
};
const cancelled: PlacementOutcome = { kind: "cancelled" };

function freshWorkspace(flow: LessonFlow): void {
  // Realistic store mirror of a successful build phase: the scene sets
  // socket occupancy as gates lock in.
  useAppStore.getState().setSocketGate("gate_slot_1", "AND");
  flow.onPlacementOutcome(placedAND);
  useAppStore.getState().setSocketGate("gate_slot_2", "XOR");
  flow.onPlacementOutcome(placedXOR);
}

function runGuidedTests(flow: LessonFlow): void {
  useAppStore.getState().setLabMode("test");
  // Test 1: A=1, B=1 (toggle B then A from the 0/0 default).
  useAppStore.getState().setInputB(1);
  useAppStore.getState().setInputA(1);
  flow.onTestCombination();
  // Test 2: A=0, B=1.
  useAppStore.getState().setInputA(0);
  flow.onTestCombination();
}

beforeEach(() => {
  storage.clear();
  useAppStore.getState().resetLessonSession();
});

afterEach(() => {
  useAppStore.getState().resetLessonSession();
});

describe("ordered placement progression", () => {
  it("advances place-and → place-xor → run-tests in order and unlocks Test mode", () => {
    const flow = createLessonFlow();
    expect(useAppStore.getState().lessonPhase).toBe("place-and");

    useAppStore.getState().setSocketGate("gate_slot_1", "AND");
    flow.onPlacementOutcome(placedAND);
    expect(useAppStore.getState().lessonPhase).toBe("place-xor");

    useAppStore.getState().setSocketGate("gate_slot_2", "XOR");
    flow.onPlacementOutcome(placedXOR);
    expect(useAppStore.getState().lessonPhase).toBe("run-tests");
    expect(useAppStore.getState().labMode).toBe("test");
    expect(flow.guidedTestStep()).toBe(0);
  });

  it("out-of-order XOR placement is ignored: no phase advance, no metrics", () => {
    const flow = createLessonFlow();
    // The scene (D021 Task A guard) should never emit this anymore; the
    // adapter still must not advance if it ever does.
    flow.onPlacementOutcome(placedXOREarly);
    expect(useAppStore.getState().lessonPhase).toBe("place-and");
    expect(flow.snapshot().placementAttempts).toBe(0);
    expect(flow.snapshot().correctPlacements).toBe(0);
  });
});

describe("attempt counting", () => {
  it("counts valid, invalid and cancelled per SDD 10.3", () => {
    const flow = createLessonFlow();
    flow.onPlacementOutcome(cancelled);
    flow.onPlacementOutcome(invalidWrongGate);
    useAppStore.getState().setSocketGate("gate_slot_1", "AND");
    flow.onPlacementOutcome(placedAND);
    const snap = flow.snapshot();
    expect(snap.placementAttempts).toBe(2); // cancelled counts nothing
    expect(snap.correctPlacements).toBe(1);
    expect(snap.invalidPlacements).toBe(1);
  });

  it("wrong-gate rejection sets the recent-mistake context", () => {
    const flow = createLessonFlow();
    expect(flow.lastMistake()).toBeNull();
    flow.onPlacementOutcome(invalidWrongGate);
    expect(flow.lastMistake()).toBe("wrong-gate");
  });
});

describe("complete guided lesson", () => {
  it("reaches complete, records history with full fields, snapshot metrics", () => {
    const flow = createLessonFlow();
    flow.onPlacementOutcome(invalidWrongGate); // one mistake for accuracy
    freshWorkspace(flow);
    runGuidedTests(flow);

    const s = useAppStore.getState();
    expect(s.lessonPhase).toBe("complete");
    expect(flow.guidedTestStep()).toBe(2);

    const history = loadLessonHistory();
    expect(history).toHaveLength(1);
    expect(history[0].objectives).toBe(3);
    expect(history[0].placementAttempts).toBe(3);
    expect(history[0].testsCompleted).toBe(2);
    expect(history[0].durationMs).toBeTypeOf("number");

    const snap = flow.snapshot();
    expect(snap.completedObjectives).toBe(3);
    expect(snap.totalObjectives).toBe(3);
    expect(snap.correctPlacements).toBe(2);
    expect(snap.placementAccuracy).toBeCloseTo((2 / 3) * 100);
    expect(snap.testCasesCompleted).toBe(2);
    expect(snap.totalTestCases).toBe(2);
  });

  it("records no history before completion", () => {
    const flow = createLessonFlow();
    freshWorkspace(flow); // both gates placed, tests not run
    expect(useAppStore.getState().lessonPhase).toBe("run-tests");
    expect(loadLessonHistory()).toHaveLength(0);
  });
});

describe("complete → retry → complete", () => {
  it("retry resets engine, store and metrics; re-completion appends a second record", () => {
    const flow = createLessonFlow();
    flow.onPlacementOutcome(invalidWrongGate);
    freshWorkspace(flow);
    runGuidedTests(flow);
    expect(loadLessonHistory()).toHaveLength(1);

    // Full session reset (WorkspaceView.restartSession semantics).
    flow.retry();
    useAppStore.getState().resetLessonSession();

    const s = useAppStore.getState();
    expect(s.lessonPhase).toBe("place-and");
    expect(s.labMode).toBe("build");
    expect(s.sockets.gate_slot_1).toBeNull();
    expect(s.sockets.gate_slot_2).toBeNull();
    expect(s.inputA).toBe(0);
    expect(s.inputB).toBe(0);

    const snap = flow.snapshot();
    expect(snap.completedObjectives).toBe(0);
    expect(snap.placementAttempts).toBe(0);
    expect(snap.placementAccuracy).toBeNull();
    expect(snap.testCasesCompleted).toBe(0);
    expect(flow.lastMistake()).toBeNull();

    // Re-complete without any browser refresh.
    freshWorkspace(flow);
    runGuidedTests(flow);
    const history = loadLessonHistory();
    expect(history).toHaveLength(2);
    expect(history[1].objectives).toBe(3);
    expect(history[1].placementAttempts).toBe(2); // no invalid drop this time
  });
});

describe("exit and re-entry", () => {
  it("store reset after exit leaves a fresh session; tutorial flag survives", () => {
    saveTutorialSeen(true);
    const flow = createLessonFlow();
    freshWorkspace(flow);
    flow.retry(); // exitLesson semantics
    useAppStore.getState().resetLessonSession();

    const s = useAppStore.getState();
    expect(s.lessonPhase).toBe("place-and");
    expect(s.sockets.gate_slot_1).toBeNull();
    expect(s.sockets.gate_slot_2).toBeNull();
    // Tutorial completion is preserved (not session state).
    expect(loadTutorialSeen()).toBe(true);
  });
});

describe("persistence isolation", () => {
  it("session reset does not clear lesson history (completed records persist)", () => {
    const flow = createLessonFlow();
    freshWorkspace(flow);
    runGuidedTests(flow);
    flow.retry();
    useAppStore.getState().resetLessonSession();
    expect(loadLessonHistory()).toHaveLength(1);
  });
});
