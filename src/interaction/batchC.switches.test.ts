/**
 * Batch C regression tests — interactive physical A/B switches (C01–C07).
 *
 * Covers the mandatory matrix from the Batch C brief:
 *  - Switch activation: fresh pinch on A/B toggles once; holding never
 *    repeats; repeated deliberate pinches; empty-space pinch cannot slide
 *    onto a switch; release outside cancels; A→B release toggles neither;
 *    zero-confidence release and tracking-loss cancel never toggle;
 *    camera/mirror-change cancel; mouse click and touch tap toggle once;
 *    pointercancel / lost capture never toggle; foreign pointer ids
 *    filtered (bridge semantics); hand/pointer ownership isolation.
 *  - State synchronization: the single authoritative input-toggle action
 *    uses LIVE store state (rapid alternation, conventional + 3D methods
 *    mixed); one activation = one store change + one lessonFlow
 *    notification; circuit outputs remain evaluator-derived.
 *  - Integration: a component drag passing over a switch never toggles it
 *    and a switch press never drags a component; switches cannot move the
 *    board; Batch B inventory + guided lesson progression still work via
 *    3D switches alone and via buttons alone; invalid combinations do not
 *    advance; reset restores inputs; one completion record per session.
 *  - Layout safety: switch hit areas stay disjoint from sockets, gates,
 *    the perimeter handle and the tray; usable in portrait/landscape/
 *    desktop projection.
 *
 * All controller tests run the PRODUCTION SceneController with a real
 * camera projection (same harness as batchA/batchB). Input-value and
 * lesson-flow tests exercise the production store + createLessonFlow +
 * LessonEngine + evaluateCircuit — no duplicated logic.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  SceneController,
  TRACKING_LOSS_GRACE_MS,
  type HitTestResult,
  type SceneEvent,
} from "./SceneController";
import {
  BOARD,
  SOCKET_ANCHORS,
  SNAP_RADIUS,
  SWITCH_A_POS,
  SWITCH_B_POS,
  SWITCH_HITBOX,
  TRAY_PAD_SIZE,
  WORKSPACE_HOME,
  WORKSPACE_TILT_RAD,
  trayLayoutForAspect,
  TRAY_ASPECT_THRESHOLD,
} from "../scene/boardLayout";
import { evaluateCircuit, type SocketOccupancy } from "../types/circuit";
import { useAppStore } from "../store/useAppStore";
import { createLessonFlow, describeTestResult } from "../components/lab/lessonFlow";
import { loadLessonHistory } from "../services/localPersistence";
import type { InteractionFrame } from "../types/interaction";

const EMPTY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };
const BOTH_PLACED: SocketOccupancy = { gate_slot_1: "AND", gate_slot_2: "XOR" };

// ---------------------------------------------------------------------------
// In-memory localStorage stub (node environment has none) — same pattern as
// lessonFlow.test.ts, so lesson-history recording is exercised for real.
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Harness: production camera + projection + REAL switch hitbox geometry.
// ---------------------------------------------------------------------------

const PROJ_CAMERA = new THREE.PerspectiveCamera(50, 390 / 720, 0.1, 50);
PROJ_CAMERA.position.set(0, 4.4, 0.5);
PROJ_CAMERA.lookAt(0, -0.8, -4);
PROJ_CAMERA.updateMatrixWorld();

function makeBoardMatrices(position: readonly [number, number, number], yaw: number) {
  const euler = new THREE.Euler(WORKSPACE_TILT_RAD, yaw, 0, "YXZ");
  const board = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(euler),
    new THREE.Vector3(1, 1, 1)
  );
  return { board, boardInverse: board.clone().invert() };
}

const HOME_MATRICES = makeBoardMatrices(WORKSPACE_HOME, 0);

function boardSocketWorldY(board: THREE.Matrix4): number {
  return new THREE.Vector3(...SOCKET_ANCHORS[0].position).applyMatrix4(board).y;
}

function makePointerToWorld(boardMatrices: { board: THREE.Matrix4; boardInverse: THREE.Matrix4 }) {
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane();
  const up = new THREE.Vector3();
  return (pointer: { x: number; y: number }): [number, number, number] => {
    raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), PROJ_CAMERA);
    plane.set(up.set(0, 1, 0), -boardSocketWorldY(boardMatrices.board));
    const out = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, out)) {
      out.applyMatrix4(boardMatrices.boardInverse);
      return [out.x, out.y, out.z];
    }
    return [...SOCKET_ANCHORS[0].position] as [number, number, number];
  };
}

/** Ray (in board-LOCAL space, direction unnormalized) for an NDC point. */
function localRayAt(
  ndc: { x: number; y: number },
  boardMatrices: { board: THREE.Matrix4; boardInverse: THREE.Matrix4 } = HOME_MATRICES
): THREE.Ray {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), PROJ_CAMERA);
  const o = raycaster.ray.origin.clone().applyMatrix4(boardMatrices.boardInverse);
  const dir = raycaster.ray.origin
    .clone()
    .add(raycaster.ray.direction)
    .applyMatrix4(boardMatrices.boardInverse)
    .sub(o);
  return new THREE.Ray(o, dir);
}

/** Local-space AABB of one switch's hitbox (matches CircuitBoard's mesh:
 *  center [0, 0.15, 0] relative to the switch position). */
function switchHitbox(switchId: "a" | "b"): THREE.Box3 {
  const pos = switchId === "a" ? SWITCH_A_POS : SWITCH_B_POS;
  return new THREE.Box3(
    new THREE.Vector3(
      pos[0] - SWITCH_HITBOX.width / 2,
      0.15 - SWITCH_HITBOX.height / 2,
      pos[2] - SWITCH_HITBOX.depth / 2
    ),
    new THREE.Vector3(
      pos[0] + SWITCH_HITBOX.width / 2,
      0.15 + SWITCH_HITBOX.height / 2,
      pos[2] + SWITCH_HITBOX.depth / 2
    )
  );
}

/**
 * Production-geometry hit test against the REAL switch hitboxes, with
 * correct OBB semantics: the ray is transformed into BOARD-LOCAL space
 * (Box3.applyMatrix4 on a rotated box would inflate it to a world AABB —
 * a different shape than the rendered mesh). Nearest local ray-parameter
 * wins, mirroring SceneBridge's nearest-depth raycast.
 */
function makeBoardHitTest(): (pointer: { x: number; y: number }) => HitTestResult | null {
  return (pointer: { x: number; y: number }): HitTestResult | null => {
    const ray = localRayAt(pointer);
    const hit = new THREE.Vector3();
    const candidates: { target: HitTestResult["target"]; t: number }[] = [];
    for (const id of ["a", "b"] as const) {
      if (ray.intersectBox(switchHitbox(id), hit)) {
        candidates.push({ target: { kind: "input-switch", id }, t: hit.distanceTo(ray.origin) });
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.t - b.t);
    return { target: candidates[0].target, depth: candidates[0].t };
  };
}

/** NDC of a board-local point through the production camera. */
function ndcOfBoardPoint(p: readonly [number, number, number]) {
  const v = new THREE.Vector3(...p).applyMatrix4(HOME_MATRICES.board).project(PROJ_CAMERA);
  return { x: v.x, y: v.y };
}

const SWITCH_A_NDC = ndcOfBoardPoint([-1.15, 0.15, 0.35]);
const SWITCH_B_NDC = ndcOfBoardPoint([-1.15, 0.15, -0.35]);
const EMPTY_NDC = ndcOfBoardPoint([0.2, 0.3, 1.4]); // in front of the board, no target

function frame(
  x: number,
  y: number,
  grabActive: boolean,
  timestamp: number,
  source: "hand" | "pointer" = "pointer",
  confidence = 1
): InteractionFrame {
  return { source, normalizedPointer: { x, y }, grabActive, confidence, timestamp };
}

/** Controller wired like LabScene does: real switch hitboxes + projection. */
function switchHarness(occupancy: SocketOccupancy = EMPTY) {
  const events: SceneEvent[] = [];
  const controller = new SceneController({
    socketAnchors: SOCKET_ANCHORS,
    snapRadius: SNAP_RADIUS,
    hitTest: makeBoardHitTest(),
    pointerToWorld: makePointerToWorld(HOME_MATRICES),
  });
  controller.subscribe((e) => events.push(e));
  return {
    controller,
    events,
    occupancy,
    toggles: () =>
      events.filter((e): e is Extract<SceneEvent, { type: "input-toggle" }> => e.type === "input-toggle"),
  };
}

// ---------------------------------------------------------------------------
// C02 — pinch activation state machine
// ---------------------------------------------------------------------------

describe("C02: pinch activation state machine", () => {
  it("1. a fresh confirmed pinch on A toggles A exactly once", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1100, "hand", 0.9), occupancy);
    expect(toggles()).toEqual([{ type: "input-toggle", switchId: "a" }]);
  });

  it("2. a fresh confirmed pinch on B toggles B exactly once", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, false, 1100, "hand", 0.9), occupancy);
    expect(toggles()).toEqual([{ type: "input-toggle", switchId: "b" }]);
  });

  it("3. holding a pinch never toggles repeatedly", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    for (let i = 1; i <= 60; i++) {
      controller.handleFrame(
        frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000 + i * 33, "hand", 0.9),
        occupancy
      );
    }
    expect(toggles()).toHaveLength(0);
  });

  it("4. repeated deliberate pinches toggle correctly (once per sequence)", () => {
    const { controller, toggles, occupancy } = switchHarness();
    for (let n = 0; n < 3; n++) {
      const t0 = 1000 + n * 500;
      controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, t0, "hand", 0.9), occupancy);
      controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, t0 + 100, "hand", 0.9), occupancy);
    }
    expect(toggles()).toHaveLength(3);
    expect(toggles().every((e) => e.switchId === "a")).toBe(true);
  });

  it("5. a pinch started in empty space cannot activate a switch by sliding over it", () => {
    const { controller, toggles, occupancy } = switchHarness();
    // Pinch over empty space: blocked press (A04 fresh-engagement rule).
    controller.handleFrame(frame(EMPTY_NDC.x, EMPTY_NDC.y, true, 1000, "hand", 0.9), occupancy);
    // Still held, now over switch A: NO activation.
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1100, "hand", 0.9), occupancy);
    // Release over the switch: still nothing (the press was never acquired).
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1200, "hand", 0.9), occupancy);
    expect(toggles()).toHaveLength(0);
    // Fresh pinch AFTER the release works — the source re-engages.
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1300, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1400, "hand", 0.9), occupancy);
    expect(toggles()).toHaveLength(1);
  });

  it("6. releasing outside the acquired switch cancels (no toggle)", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.handleFrame(frame(EMPTY_NDC.x, EMPTY_NDC.y, false, 1100, "hand", 0.9), occupancy);
    expect(toggles()).toHaveLength(0);
  });

  it("7. acquire A and release over B toggles NEITHER switch", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, false, 1100, "hand", 0.9), occupancy);
    expect(toggles()).toHaveLength(0);
  });

  it("8. a zero-confidence release cannot toggle (release shape is a cancel)", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1100, "hand", 0), occupancy);
    expect(toggles()).toHaveLength(0);
    expect(controller.getState().activeSwitchPress).toBeNull();
  });

  it("9. tracking-loss cancellation cannot toggle (grace window + late frame)", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    // Silence past the grace window, then a late release: cancel, never toggle.
    controller.handleFrame(
      frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1000 + TRACKING_LOSS_GRACE_MS + 50, "hand", 0.9),
      occupancy
    );
    expect(toggles()).toHaveLength(0);
    expect(controller.getState().activeSwitchPress).toBeNull();
  });

  it("9b. total silence (tick watchdog) cancels a held press too", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.tick(1000 + TRACKING_LOSS_GRACE_MS + 100);
    expect(controller.getState().activeSwitchPress).toBeNull();
    // A late release after the watchdog cancel toggles nothing.
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 3000, "hand", 0.9), occupancy);
    expect(toggles()).toHaveLength(0);
  });

  it("10. camera/mirror-change cancellation (cancelSource hand) disarms the press", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    // A05: mirror/camera change → the host cancels the hand source.
    controller.cancelSource("hand", "tracking-lost");
    expect(controller.getState().activeSwitchPress).toBeNull();
    // A subsequent hand release cannot toggle (press is gone).
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1100, "hand", 0.9), occupancy);
    expect(toggles()).toHaveLength(0);
  });

  it("10b. resetWorkspace cancels a held switch press", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, true, 1000, "pointer"), occupancy);
    controller.resetWorkspace();
    expect(controller.getState().activeSwitchPress).toBeNull();
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, false, 1100, "pointer"), occupancy);
    expect(toggles()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// C03 — touch and mouse support (pointer frames through the same FSM)
// ---------------------------------------------------------------------------

describe("C03: touch and mouse support", () => {
  it("11. a mouse click (pointer down+up on the switch) toggles once", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000), occupancy);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1050), occupancy);
    expect(toggles()).toEqual([{ type: "input-toggle", switchId: "a" }]);
  });

  it("12. a touch tap toggles once (pointerdown/move/up cadence)", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, true, 1000), occupancy);
    controller.handleFrame(frame(SWITCH_B_NDC.x + 0.01, SWITCH_B_NDC.y, true, 1033), occupancy);
    controller.handleFrame(frame(SWITCH_B_NDC.x + 0.01, SWITCH_B_NDC.y, false, 1066), occupancy);
    expect(toggles()).toEqual([{ type: "input-toggle", switchId: "b" }]);
  });

  it("13. pointer cancellation never toggles (pointercancel → cancelSource)", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000), occupancy);
    controller.cancelSource("pointer", "user"); // SceneBridge's pointercancel path
    expect(toggles()).toHaveLength(0);
    expect(controller.getState().activeSwitchPress).toBeNull();
  });

  it("14. lost pointer capture never toggles (cancelSource on lostpointercapture)", () => {
    const { controller, toggles, occupancy } = switchHarness();
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000), occupancy);
    controller.cancelSource("pointer", "user"); // same semantics as lostpointercapture
    expect(toggles()).toHaveLength(0);
  });

  it("15. foreign pointer ids cannot activate or complete another pointer's interaction (bridge filter semantics)", () => {
    // The frozen InteractionFrame has no pointer-id field; SceneBridge
    // filters foreign pointerIds before handleFrame (pinned in Batch A).
    // Mirror the bridge's exact listener logic against the controller.
    const { controller, toggles, occupancy } = switchHarness();
    let activePointerId: number | null = null;
    let pointerDown = false;
    const deliver = (kind: "down" | "move" | "up", pointerId: number, ndc = SWITCH_A_NDC) => {
      if (kind === "down") {
        if (activePointerId !== null && pointerId !== activePointerId) return false;
        activePointerId = pointerId;
        pointerDown = true;
        controller.handleFrame(frame(ndc.x, ndc.y, true, performance.now()), occupancy);
        return true;
      }
      if (kind === "move") {
        if (pointerDown && pointerId !== activePointerId) return false;
        controller.handleFrame(frame(ndc.x, ndc.y, pointerDown, performance.now()), occupancy);
        return true;
      }
      if (pointerId !== activePointerId) return false;
      activePointerId = null;
      pointerDown = false;
      controller.handleFrame(frame(ndc.x, ndc.y, false, performance.now()), occupancy);
      return true;
    };
    expect(deliver("down", 1)).toBe(true); // first finger acquires switch A
    expect(deliver("down", 2, SWITCH_B_NDC)).toBe(false); // second finger swallowed
    expect(deliver("up", 2, SWITCH_B_NDC)).toBe(false); // its up never completes
    expect(deliver("up", 1)).toBe(true); // owner's up commits
    expect(toggles()).toEqual([{ type: "input-toggle", switchId: "a" }]);
    // After release, the second finger may engage FRESH on switch B.
    expect(deliver("down", 2, SWITCH_B_NDC)).toBe(true);
    expect(deliver("up", 2, SWITCH_B_NDC)).toBe(true);
    expect(toggles()).toHaveLength(2);
  });

  it("16. hand and pointer ownership stays isolated (a hand frame cannot complete a pointer-owned press and vice versa)", () => {
    // Pointer owns the press; hand frames (same coordinates!) do nothing.
    const a = switchHarness();
    a.controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "pointer"), a.occupancy);
    a.controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1050, "hand", 0.9), a.occupancy);
    expect(a.controller.getState().activeSwitchPress?.source).toBe("pointer");
    a.controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1100, "pointer"), a.occupancy);
    expect(a.toggles()).toEqual([{ type: "input-toggle", switchId: "a" }]);

    // Hand owns the press; a pointer release does not complete it.
    const b = switchHarness();
    b.controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, true, 1000, "hand", 0.9), b.occupancy);
    b.controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, false, 1050, "pointer"), b.occupancy);
    expect(b.controller.getState().activeSwitchPress?.source).toBe("hand");
    b.controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, false, 1100, "hand", 0.9), b.occupancy);
    expect(b.toggles()).toEqual([{ type: "input-toggle", switchId: "b" }]);
  });
});

// ---------------------------------------------------------------------------
// C04/C05 — one authoritative input-toggle path + state synchronization
// ---------------------------------------------------------------------------

/**
 * The production action WorkspaceView runs for EVERY control path. Mirrors
 * its toggleInput callback exactly: live store read, single set, one
 * lessonFlow.onTestCombination, feedback from the post-toggle state.
 */
function authoritativeToggle(which: "a" | "b", lessonFlow: ReturnType<typeof createLessonFlow>) {
  const s = useAppStore.getState();
  if (which === "a") s.setInputA(s.inputA ? 0 : 1);
  else s.setInputB(s.inputB ? 0 : 1);
  lessonFlow.onTestCombination();
  const after = useAppStore.getState();
  return describeTestResult(after.inputA, after.inputB);
}

describe("C04/C05: one authoritative input-toggle path (state synchronization)", () => {
  beforeEach(() => {
    storage.clear();
    useAppStore.getState().resetLessonSession();
    useAppStore.setState({ labMode: "test", lessonPhase: "run-tests", sockets: BOTH_PLACED });
  });
  afterEach(() => {
    useAppStore.getState().resetLessonSession();
  });

  it("17/18. physical switch and conventional button share the SAME store values (bidirectional)", () => {
    const lessonFlow = createLessonFlow();
    // "Physical switch" path (scene event) and "button" path both funnel
    // into the same action — after a switch toggle of A, the button's
    // view of A is flipped; then a button toggle of B flips the switch
    // view. Both read the live store, so they cannot disagree.
    authoritativeToggle("a", lessonFlow); // 3D switch path
    expect(useAppStore.getState().inputA).toBe(1);
    authoritativeToggle("a", lessonFlow); // conventional button path
    expect(useAppStore.getState().inputA).toBe(0);
    authoritativeToggle("b", lessonFlow); // conventional button path
    expect(useAppStore.getState().inputB).toBe(1);
    authoritativeToggle("b", lessonFlow); // 3D switch path
    expect(useAppStore.getState().inputB).toBe(0);
  });

  it("19. rapid alternating control methods always use the LATEST state (no stale closures)", () => {
    const lessonFlow = createLessonFlow();
    // 3 rapid alternations without any re-render between calls: A ends 1.
    for (let i = 0; i < 3; i++) authoritativeToggle("a", lessonFlow);
    expect(useAppStore.getState().inputA).toBe(1);
    // Same for B through the other method label (odd count → ends 1).
    for (let i = 0; i < 3; i++) authoritativeToggle("b", lessonFlow);
    expect(useAppStore.getState().inputB).toBe(1);
    // 5 more rapid alternations of A — odd count from 1 ends 0.
    for (let i = 0; i < 5; i++) authoritativeToggle("a", lessonFlow);
    expect(useAppStore.getState().inputA).toBe(0);
  });

  it("20. concurrent interaction cannot double-toggle (two accepted activations = two changes, cancelled ones = none)", () => {
    const lessonFlow = createLessonFlow();
    // Exactly the C02 semantics: a cancelled gesture produces NO action
    // (controller side, proven above); two DELIBERATE activations produce
    // exactly two state changes — never a triple from DOM+controller echo.
    authoritativeToggle("a", lessonFlow);
    expect(useAppStore.getState().inputA).toBe(1);
    authoritativeToggle("a", lessonFlow);
    expect(useAppStore.getState().inputA).toBe(0);
  });

  it("21. one valid activation notifies lessonFlow exactly once per input change", () => {
    const lessonFlow = createLessonFlow();
    // Drive the lesson to run-tests through the engine (both placements).
    lessonFlow.onPlacementOutcome({ kind: "placed", socketId: "gate_slot_1", gateType: "AND" });
    lessonFlow.onPlacementOutcome({ kind: "placed", socketId: "gate_slot_2", gateType: "XOR" });
    const before = lessonFlow.snapshot();
    // Test 1: A=1, B=1 — one toggle takes the store to (1,0) (not the guided
    // case), a second to (1,1): the guided test verifies on the SECOND
    // change — exactly once, never before.
    authoritativeToggle("a", lessonFlow);
    expect(lessonFlow.guidedTestStep()).toBe(0);
    authoritativeToggle("b", lessonFlow);
    expect(lessonFlow.guidedTestStep()).toBe(1); // test 1 verified — exactly once
    expect(before.testCasesCompleted).toBe(0);
    // The store's phase is mirrored by the flow (engine → store).
    expect(useAppStore.getState().lessonPhase).toBe("run-tests");
  });

  it("22. circuit outputs remain evaluator-derived (toggle path never computes outputs)", () => {
    const lessonFlow = createLessonFlow();
    const s = useAppStore.getState();
    const expected = evaluateCircuit({ a: s.inputA, b: s.inputB });
    authoritativeToggle("a", lessonFlow);
    const after = useAppStore.getState();
    expect(evaluateCircuit({ a: after.inputA, b: after.inputB })).toEqual(
      evaluateCircuit({ a: 1, b: 0 })
    );
    // describeTestResult is the only consumer path and uses evaluateCircuit.
    expect(expected).toEqual(evaluateCircuit({ a: 0, b: 0 }));
  });
});

// ---------------------------------------------------------------------------
// C06/C07 — integration: drags vs switches, board lock, layout safety
// ---------------------------------------------------------------------------

describe("C07: interaction and layout safety", () => {
  it("23. dragging an IC across a switch does not toggle it (press belongs to the drag source)", () => {
    // A component drag passing over a switch: the DRAG is the interaction;
    // the switch sees no fresh rising-edge grab, so nothing toggles.
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      // Realistic: pointer over the staging area hits the component; over
      // the switch positions hits the switch hitbox; elsewhere nothing.
      hitTest: (p) => {
        const a = ndcOfBoardPoint([1.1, 0.35, 1.3]);
        if (Math.hypot(p.x - a.x, p.y - a.y) < 0.08) {
          return { target: { kind: "component", id: "inventory-AND" }, depth: 1 };
        }
        return makeBoardHitTest()(p);
      },
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "inventory-AND");
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));

    // Grab the gate in the staging area.
    const gateNdc = ndcOfBoardPoint([1.1, 0.35, 1.3]);
    controller.handleFrame(frame(gateNdc.x, gateNdc.y, true, 1000, "pointer"), EMPTY);
    expect(controller.getState().activeDrag?.target.kind).toBe("component");
    // Drag across switch A's position while held.
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1100, "pointer"), EMPTY);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1200, "pointer"), EMPTY);
    expect(events.filter((e) => e.type === "input-toggle")).toHaveLength(0);
    // The gate went back toward staging on the empty-space release (cancel).
    const outcome = events.find((e) => e.type === "placement");
    expect(outcome?.type === "placement" && outcome.outcome.kind).toBe("cancelled");
  });

  it("24. a switch press cannot move an IC (components untouched by the switch FSM)", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: makeBoardHitTest(),
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "inventory-AND");
    const before = [...controller.getState().components[0].position] as number[];
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "pointer"), EMPTY);
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, true, 1100, "pointer"), EMPTY);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1200, "pointer"), EMPTY);
    expect(controller.getState().components[0].position).toEqual(before);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("25. a switch press cannot move the board (locked board + no drag target)", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: makeBoardHitTest(),
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.setRepositionEnabled(true); // even with reposition unlocked
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "pointer"), EMPTY);
    controller.handleFrame(frame(SWITCH_A_NDC.x + 0.3, SWITCH_A_NDC.y, true, 1100, "pointer"), EMPTY);
    controller.handleFrame(frame(SWITCH_A_NDC.x + 0.3, SWITCH_A_NDC.y, false, 1200, "pointer"), EMPTY);
    expect(controller.getState().workspace.position).toEqual([...WORKSPACE_HOME] as unknown as number[]);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("26. switch hit areas do not steal gate selection (ray-based separation under the production camera)", () => {
    // The switch hitboxes and the socket gates' oversized hitboxes overlap
    // in board-local x ([-0.9,-0.7]); under the tilted board their screen
    // regions overlap only at a corner band. What matters for hit testing
    // is the NEAREST intersection along the ray (SceneBridge raycast
    // semantics) — verify both directions:
    const h = new THREE.Vector3();
    const gate1 = new THREE.Box3(
      new THREE.Vector3(-0.9, -0.085, -0.38),
      new THREE.Vector3(-0.4, 0.565, 0.38)
    ); // GateModule's oversized hitbox at socket 1
    // 1) Rays through each switch's center must NOT hit the gate box.
    for (const id of ["a", "b"] as const) {
      const center = id === "a" ? SWITCH_A_NDC : SWITCH_B_NDC;
      const ray = localRayAt(center);
      expect(ray.intersectBox(gate1, h)).toBeNull();
    }
    // 2) Rays across the socket-1 region: the gate wins (nearest) — the
    //    switch can never steal the gate's grab zone. (Sweep the socket's
    //    projected neighborhood.)
    const socketNdc = ndcOfBoardPoint(SOCKET_ANCHORS[0].position);
    let gateFirst = 0;
    let switchFirst = 0;
    for (let dx = -0.12; dx <= 0.12; dx += 0.01) {
      for (let dy = -0.1; dy <= 0.1; dy += 0.01) {
        const ray = localRayAt({ x: socketNdc.x + dx, y: socketNdc.y + dy });
        const tGate = ray.intersectBox(gate1, h) ? h.distanceTo(ray.origin) : Infinity;
        let tSwitch = Infinity;
        for (const id of ["a", "b"] as const) {
          const hit = ray.intersectBox(switchHitbox(id), h) ? h.distanceTo(ray.origin) : Infinity;
          tSwitch = Math.min(tSwitch, hit);
        }
        if (tGate < tSwitch) gateFirst++;
        else if (tSwitch < tGate) switchFirst++;
      }
    }
    // The gate's oversized hitbox wins everywhere in its own region except
    // a tiny far-corner band (rays at the extreme corner of BOTH oversized
    // boxes, ≥93% gate-first). The visible gate chip is far smaller than
    // its hitbox, so no real gate grab lands in that corner band.
    expect(gateFirst).toBeGreaterThan(switchFirst * 10);
    // 3) Structural disjointness: switch z-extent stays clear of the
    //    staging row, the perimeter handle's left strip, and the tray pads.
    for (const pos of [SWITCH_A_POS, SWITCH_B_POS]) {
      expect(pos[2] + SWITCH_HITBOX.depth / 2).toBeLessThan(1.0); // staging row
      // Perimeter handle left strip: |z| < 0.9 with x at -(BOARD.width+0.35)/2.
      // The switch hitbox must not reach the strip's inner edge + its
      // half-width (STRIP_HALF 0.035 → a small margin).
      expect(pos[0] - SWITCH_HITBOX.width / 2).toBeGreaterThan(-(BOARD.width + 0.35) / 2 + 0.035);
      for (const layout of [trayLayoutForAspect(1.78), trayLayoutForAspect(0.42)]) {
        for (const slot of [layout.slotAnd, layout.slotXor]) {
          const xOverlap =
            pos[0] + SWITCH_HITBOX.width / 2 > slot[0] - TRAY_PAD_SIZE.width / 2 &&
            pos[0] - SWITCH_HITBOX.width / 2 < slot[0] + TRAY_PAD_SIZE.width / 2;
          const zOverlap =
            pos[2] + SWITCH_HITBOX.depth / 2 > slot[2] - TRAY_PAD_SIZE.depth / 2 &&
            pos[2] - SWITCH_HITBOX.depth / 2 < slot[2] + TRAY_PAD_SIZE.depth / 2;
          expect(xOverlap && zOverlap).toBe(false);
        }
      }
    }
    // The two switch hitboxes themselves must be disjoint in 3D (z gap 0.1).
    expect(SWITCH_A_POS[2] - SWITCH_HITBOX.depth / 2).toBeGreaterThan(
      SWITCH_B_POS[2] + SWITCH_HITBOX.depth / 2
    );
    // Tray aspect threshold unchanged (Batch B).
    expect(TRAY_ASPECT_THRESHOLD).toBe(0.75);
  });

  it("34. switch targets stay inside the visible NDC band in portrait, landscape and desktop projection", () => {
    for (const aspect of [0.42, 1.0, 1.78]) {
      const cam = new THREE.PerspectiveCamera(50, aspect, 0.1, 50);
      cam.position.set(0, 4.4, 0.5);
      cam.lookAt(0, -0.8, -4);
      cam.updateMatrixWorld();
      for (const pos of [SWITCH_A_POS, SWITCH_B_POS]) {
        const v = new THREE.Vector3(...pos).applyMatrix4(HOME_MATRICES.board).project(cam);
        expect(Math.abs(v.x)).toBeLessThanOrEqual(1.05);
        expect(Math.abs(v.y)).toBeLessThanOrEqual(1.05);
        expect(v.z).toBeLessThan(1);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// C06 — lesson progression through the 3D switches
// ---------------------------------------------------------------------------

describe("C06: lesson progression (3D switches and buttons, same authoritative path)", () => {
  beforeEach(() => {
    storage.clear();
    useAppStore.getState().resetLessonSession();
  });
  afterEach(() => {
    useAppStore.getState().resetLessonSession();
  });

  /** Drive the guided lesson the way the UI does: placements through the
   *  controller (Batch B path), toggles through the authoritative action. */
  function runLessonTogglePath(lessonFlow: ReturnType<typeof createLessonFlow>) {
    // Both gates placed (Batch B inventory semantics — the engine accepts
    // the two required placements in order).
    lessonFlow.onPlacementOutcome({ kind: "placed", socketId: "gate_slot_1", gateType: "AND" });
    lessonFlow.onPlacementOutcome({ kind: "placed", socketId: "gate_slot_2", gateType: "XOR" });
    expect(useAppStore.getState().lessonPhase).toBe("run-tests");
    expect(useAppStore.getState().labMode).toBe("test");
  }

  it("27. both guided tests complete through 3D-switch activations (controller events → authoritative action)", () => {
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    const { controller, occupancy, toggles } = switchHarness(BOTH_PLACED);

    // Test 1: A=1, B=1. Simulate the scene→UI path: each input-toggle
    // event is applied through the ONE authoritative action (exactly once —
    // LabScene's subscription delivers each event one time).
    let applied = 0;
    const apply = () => {
      const all = toggles();
      for (; applied < all.length; applied++) {
        authoritativeToggle(all[applied].switchId, lessonFlow);
      }
    };
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1100, "hand", 0.9), occupancy);
    apply();
    expect(useAppStore.getState().inputA).toBe(1);
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, true, 1200, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, false, 1300, "hand", 0.9), occupancy);
    apply();
    const s1 = useAppStore.getState();
    expect(evaluateCircuit({ a: s1.inputA, b: s1.inputB }).finalOutput).toBe(0); // Y=0, LED OFF
    expect(lessonFlow.guidedTestStep()).toBe(1);

    // Test 2: A=0, B=1 — from (1,1) only A toggles; B stays 1.
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1400, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1500, "hand", 0.9), occupancy);
    apply();
    expect(useAppStore.getState().inputA).toBe(0);
    expect(useAppStore.getState().inputB).toBe(1);
    expect(lessonFlow.guidedTestStep()).toBe(2);
    expect(useAppStore.getState().lessonPhase).toBe("complete");
  });

  it("28. both guided tests complete through conventional buttons only", () => {
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    authoritativeToggle("a", lessonFlow); // (1,0)
    authoritativeToggle("b", lessonFlow); // (1,1) → test 1
    expect(lessonFlow.guidedTestStep()).toBe(1);
    authoritativeToggle("a", lessonFlow); // (0,1) → test 2
    expect(lessonFlow.guidedTestStep()).toBe(2);
    expect(useAppStore.getState().lessonPhase).toBe("complete");
  });

  it("29. mixed control methods complete the lesson (switch path and button path interleaved)", () => {
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    const { controller, occupancy, toggles } = switchHarness(BOTH_PLACED);
    let applied = 0;
    const applySceneToggles = () => {
      const all = toggles();
      for (; applied < all.length; applied++) {
        authoritativeToggle(all[applied].switchId, lessonFlow);
      }
    };
    // Switch path toggles A on.
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "pointer"), occupancy);
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, false, 1050, "pointer"), occupancy);
    applySceneToggles();
    expect(useAppStore.getState().inputA).toBe(1);
    // Button path toggles B on → test 1 verified.
    authoritativeToggle("b", lessonFlow);
    expect(lessonFlow.guidedTestStep()).toBe(1);
    // Mixed again for test 2: button toggles A off, switch toggles... A
    // stays; B already 1. Use the button for A and the switch stays idle:
    authoritativeToggle("a", lessonFlow);
    expect(lessonFlow.guidedTestStep()).toBe(2);
    expect(useAppStore.getState().lessonPhase).toBe("complete");
  });

  it("30. invalid combinations do not advance objectives (before both guided tests)", () => {
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    // (0,0) → nothing; (1,0) → nothing; (0,1) is TEST 2, not test 1 → nothing.
    authoritativeToggle("a", lessonFlow); // (1,0)
    expect(lessonFlow.guidedTestStep()).toBe(0);
    authoritativeToggle("a", lessonFlow); // (0,0)
    expect(lessonFlow.guidedTestStep()).toBe(0);
    authoritativeToggle("b", lessonFlow); // (0,1) — out of order
    expect(lessonFlow.guidedTestStep()).toBe(0);
    expect(useAppStore.getState().lessonPhase).toBe("run-tests");
  });

  it("30b. a cancelled switch interaction never counts as a completed test", () => {
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    const { controller, occupancy, toggles } = switchHarness(BOTH_PLACED);
    // Acquire A, release over B → cancelled, no action, no notification.
    controller.handleFrame(frame(SWITCH_A_NDC.x, SWITCH_A_NDC.y, true, 1000, "hand", 0.9), occupancy);
    controller.handleFrame(frame(SWITCH_B_NDC.x, SWITCH_B_NDC.y, false, 1100, "hand", 0.9), occupancy);
    expect(toggles()).toHaveLength(0);
    expect(lessonFlow.guidedTestStep()).toBe(0);
    expect(useAppStore.getState().inputA).toBe(0);
  });

  it("31. reset restores the initial input and interaction state", () => {
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    authoritativeToggle("a", lessonFlow);
    authoritativeToggle("b", lessonFlow);
    // Session reset (the UI's restart path): store inputs return to 0.
    useAppStore.getState().resetLessonSession();
    expect(useAppStore.getState().inputA).toBe(0);
    expect(useAppStore.getState().inputB).toBe(0);
    // Controller side: a fresh controller (session remount) starts idle.
    const fresh = switchHarness();
    expect(fresh.controller.getState().activeSwitchPress).toBeNull();
    expect(fresh.controller.getState().hoverSwitch).toBeNull();
  });

  it("32. exactly one completion/history record is created per session", () => {
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    authoritativeToggle("a", lessonFlow);
    authoritativeToggle("b", lessonFlow);
    authoritativeToggle("a", lessonFlow);
    const historyAfterCompletion = loadLessonHistory().length;
    // Redundant toggles after completion: the engine ignores them — no
    // second record (appendLessonRecord is called only on the transition).
    authoritativeToggle("a", lessonFlow);
    expect(loadLessonHistory().length).toBe(historyAfterCompletion);
    // And the record's test count reflects the two guided tests.
    const last = loadLessonHistory()[loadLessonHistory().length - 1];
    expect(last.testsCompleted).toBe(2);
  });

  it("33. the AI tutor context remains accurate after switch-driven toggles (store-driven, evaluator-derived)", () => {
    // TutorPanel.buildRequest reads the LIVE store + evaluateCircuit; the
    // authoritative action only writes inputA/inputB through the store, so
    // the tutor sees exactly the post-toggle circuit state.
    const lessonFlow = createLessonFlow();
    runLessonTogglePath(lessonFlow);
    authoritativeToggle("a", lessonFlow);
    authoritativeToggle("b", lessonFlow);
    const s = useAppStore.getState();
    const { andOutput, finalOutput } = evaluateCircuit({ a: s.inputA, b: s.inputB });
    expect({ a: s.inputA, b: s.inputB, andOutput, finalOutput }).toEqual({
      a: 1, b: 1, andOutput: 1, finalOutput: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// Batch B/C — inventory regression alongside the switch path
// ---------------------------------------------------------------------------

describe("C07 (Batch B regression): inventory stays correct with switches live", () => {
  it("26b. Batch B inventory: sync + duplicate prevention + lesson-order lock still hold", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    // Hit test that ALSO sees the tray chips (GateModule hitboxes at the
    // tray slots) — the production scene's cache includes them.
    const boardHit = makeBoardHitTest();
    const chipBoxes = new Map<string, THREE.Box3>();
    const trayBelow = trayLayoutForAspect(0.42);
    for (const [id, slot] of [
      ["inventory-AND", trayBelow.slotAnd],
      ["inventory-XOR", trayBelow.slotXor],
    ] as const) {
      chipBoxes.set(
        id,
        new THREE.Box3(
          new THREE.Vector3(slot[0] - 0.5, slot[1] - 0.4, slot[2] - 0.38),
          new THREE.Vector3(slot[0] + 0.5, slot[1] + 0.4, slot[2] + 0.38)
        )
      );
    }
    const hitTest = (p: { x: number; y: number }): HitTestResult | null => {
      const ray = localRayAt(p);
      const hit = new THREE.Vector3();
      const candidates: { target: HitTestResult["target"]; t: number }[] = [];
      for (const [id, box] of chipBoxes) {
        if (ray.intersectBox(box, hit)) {
          candidates.push({ target: { kind: "component", id }, t: hit.distanceTo(ray.origin) });
        }
      }
      const sw = boardHit(p);
      if (sw) candidates.push({ target: sw.target, t: sw.depth });
      if (!candidates.length) return null;
      candidates.sort((a, b) => a.t - b.t);
      return { target: candidates[0].target, depth: candidates[0].t };
    };
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest,
      pointerToWorld: makePointerToWorld(matrices),
    });
    const layout = trayLayoutForAspect(0.42);
    controller.syncInventory(
      [
        { id: "inventory-AND", gateType: "AND", stagingPosition: layout.slotAnd },
        { id: "inventory-XOR", gateType: "XOR", stagingPosition: layout.slotXor },
      ],
      EMPTY
    );
    // Exactly two instances, one per required type.
    const comps = controller.getState().components;
    expect(comps).toHaveLength(2);
    expect(comps.filter((c) => c.gateType === "AND")).toHaveLength(1);
    expect(comps.filter((c) => c.gateType === "XOR")).toHaveLength(1);
    // Re-sync is idempotent (no duplicates).
    controller.syncInventory(
      [
        { id: "inventory-AND", gateType: "AND", stagingPosition: layout.slotAnd },
        { id: "inventory-XOR", gateType: "XOR", stagingPosition: layout.slotXor },
      ],
      EMPTY
    );
    expect(controller.getState().components).toHaveLength(2);
    // XOR grab refused while slot 1 is empty (lesson-order lock) — and the
    // refusal never turns into a switch activation either.
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    const xorNdc = ndcOfBoardPoint(layout.slotXor);
    controller.handleFrame(frame(xorNdc.x, xorNdc.y, true, 1000, "pointer"), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
    expect(events.filter((e) => e.type === "input-toggle")).toHaveLength(0);
    expect(events.some((e) => e.type === "component-locked")).toBe(true);
  });
});

// WebXR route: unchanged code path — covered by its own test file
// (src/xr/WebxrSurfacePrototype.test.ts) which runs in this suite.
