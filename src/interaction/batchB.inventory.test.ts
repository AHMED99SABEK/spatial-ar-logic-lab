/**
 * Batch B regression tests — pre-populated virtual component inventory.
 *
 * Covers the mandatory matrix from the Batch B brief:
 *  - Inventory (B01/B04): fresh session seeds exactly one AND + one XOR;
 *    XOR is visible but not grabbable before AND is placed; successful AND
 *    placement unlocks XOR; repeated spawn commands / requests create no
 *    duplicates; rerender/StrictMode-style double sync does not duplicate;
 *    placed gates cannot be respawned or grabbed.
 *  - Interaction (B03/B05/B06): direct pinch + pointer acquisition without
 *    spawning; valid placement from the tray staging positions; invalid
 *    placement returns to the tray slot; tracking-loss cancellation returns
 *    to staging; a locked-refusal event carries the component identity;
 *    Batch A ownership isolation still holds with inventory present.
 *  - Session (B07): full restart semantics (resetLessonSession + fresh
 *    sync) restore exactly two instances; Build/Test mode switches and
 *    mirror/camera-driven resyncs preserve inventory.
 *
 * All controller tests run the PRODUCTION SceneController with the real
 * board geometry (SOCKET_ANCHORS, SNAP_RADIUS) and production-style drag
 * mapping (projection camera, board-local conversion) — same harness
 * conventions as boardSpace.test.ts.
 */

import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { SceneController, type SceneEvent, type HitTestResult } from "./SceneController";
import {
  INVENTORY_IDS,
  SOCKET_ANCHORS,
  SNAP_RADIUS,
  WORKSPACE_HOME,
  WORKSPACE_TILT_RAD,
  trayLayoutForAspect,
} from "../scene/boardLayout";
import type { SocketOccupancy } from "../types/circuit";
import type { InteractionFrame } from "../types/interaction";
import { useAppStore } from "../store/useAppStore";

// ---------------------------------------------------------------------------
// Harness: production camera + board-local drag mapping (see boardSpace.test.ts)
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

function makePointerToWorld(boardMatrices: { board: THREE.Matrix4; boardInverse: THREE.Matrix4 }) {
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane();
  const up = new THREE.Vector3();
  const socketWorldY = new THREE.Vector3(...SOCKET_ANCHORS[0].position).applyMatrix4(boardMatrices.board).y;
  return (pointer: { x: number; y: number }): [number, number, number] => {
    raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), PROJ_CAMERA);
    plane.set(up.set(0, 1, 0), -socketWorldY);
    const out = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, out)) {
      out.applyMatrix4(boardMatrices.boardInverse);
      return [out.x, out.y, out.z];
    }
    return [...SOCKET_ANCHORS[0].position] as [number, number, number];
  };
}

function pointer(
  x: number,
  y: number,
  grabActive: boolean,
  timestamp: number,
  source: "hand" | "pointer" = "pointer",
  confidence = 1
): InteractionFrame {
  return { source, normalizedPointer: { x, y }, grabActive, confidence, timestamp };
}

/** NDC of a board-local point through the production camera. */
function ndcOf(local: readonly [number, number, number]): { x: number; y: number } {
  const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
  const v = new THREE.Vector3(...local).applyMatrix4(matrices.board).project(PROJ_CAMERA);
  return { x: v.x, y: v.y };
}

/** Fresh controller with the inventory seeded (the LabScene sync contract). */
function seededController(occupancy: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null }) {
  const layout = trayLayoutForAspect(0.42);
  const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
  // hitTest maps NDC → target by proximity to the tray slots / sockets.
  const controller = new SceneController({
    socketAnchors: SOCKET_ANCHORS,
    snapRadius: SNAP_RADIUS,
    hitTest: (p: { x: number; y: number }): HitTestResult | null => {
      // Ray-based: which tray chip / socket is under this NDC?
      const world = makePointerToWorld(matrices)(p);
      const candidates: Array<{ id: string; pos: readonly [number, number, number] }> = [
        { id: INVENTORY_IDS.and, pos: layout.slotAnd },
        { id: INVENTORY_IDS.xor, pos: layout.slotXor },
      ];
      let best: { id: string; d: number } | null = null;
      for (const c of candidates) {
        const d = Math.hypot(world[0] - c.pos[0], world[2] - c.pos[2]);
        if (d < 0.6 && (!best || d < best.d)) best = { id: c.id, d };
      }
      if (best) return { target: { kind: "component", id: best.id }, depth: 2 };
      return null;
    },
    pointerToWorld: makePointerToWorld(matrices),
  });
  controller.syncInventory(
    [
      { id: INVENTORY_IDS.and, gateType: "AND", stagingPosition: layout.slotAnd },
      { id: INVENTORY_IDS.xor, gateType: "XOR", stagingPosition: layout.slotXor },
    ],
    occupancy
  );
  return { controller, layout };
}

const EMPTY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };
const AND_PLACED: SocketOccupancy = { gate_slot_1: "AND", gate_slot_2: null };

// ---------------------------------------------------------------------------
// B01 — initial inventory
// ---------------------------------------------------------------------------

describe("B01: initial inventory", () => {
  it("1. fresh session contains exactly one AND and one XOR", () => {
    const { controller } = seededController();
    const comps = controller.getState().components;
    expect(comps).toHaveLength(2);
    expect(comps.filter((c) => c.gateType === "AND")).toHaveLength(1);
    expect(comps.filter((c) => c.gateType === "XOR")).toHaveLength(1);
    expect(comps.map((c) => c.id).sort()).toEqual([INVENTORY_IDS.and, INVENTORY_IDS.xor].sort());
  });

  it("2. AND is initially available (grabbable, at its tray slot)", () => {
    const { controller, layout } = seededController();
    const and = controller.getState().components.find((c) => c.gateType === "AND")!;
    expect(and.locked).toBe(false);
    expect(and.position).toEqual([...layout.slotAnd] as unknown as number[]);
    // A grab over the AND tray slot acquires it (pinch, no button press).
    controller.handleFrame(pointer(ndcOf(layout.slotAnd).x, ndcOf(layout.slotAnd).y, true, 1000, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag?.target).toEqual({
      kind: "component",
      id: INVENTORY_IDS.and,
    });
  });

  it("3. XOR is visible but cannot be grabbed prematurely (locked refusal event)", () => {
    const { controller, layout } = seededController();
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    const xorNdc = ndcOf(layout.slotXor);
    controller.handleFrame(pointer(xorNdc.x, xorNdc.y, true, 1000, "hand", 0.9), EMPTY);
    // No drag began...
    expect(controller.getState().activeDrag).toBeNull();
    // ...the component stayed in the tray...
    const xor = controller.getState().components.find((c) => c.gateType === "XOR")!;
    expect(xor.position).toEqual([...layout.slotXor] as unknown as number[]);
    // ...and the refusal carries the identity for the explanation surface.
    const refusal = events.find((e) => e.type === "component-locked");
    expect(refusal?.type === "component-locked" && refusal.targetId).toBe(INVENTORY_IDS.xor);
    expect(refusal?.type === "component-locked" && refusal.gateType).toBe("XOR");
  });

  it("4. successful AND placement unlocks XOR immediately", () => {
    const { controller, layout } = seededController();
    const socket1 = ndcOf(SOCKET_ANCHORS[0].position);
    // Grab AND from the tray, drag to socket 1, release.
    controller.handleFrame(pointer(ndcOf(layout.slotAnd).x, ndcOf(layout.slotAnd).y, true, 1000), EMPTY);
    controller.handleFrame(pointer(socket1.x, socket1.y, true, 1100), EMPTY);
    controller.handleFrame(pointer(socket1.x, socket1.y, false, 1200), EMPTY);
    expect(controller.getState().components.find((c) => c.id === INVENTORY_IDS.and)?.locked).toBe(true);

    // XOR is now grabbable (occupancy reports AND placed).
    const xorNdc = ndcOf(layout.slotXor);
    controller.handleFrame(pointer(xorNdc.x, xorNdc.y, true, 1300, "hand", 0.9), AND_PLACED);
    expect(controller.getState().activeDrag?.target).toEqual({
      kind: "component",
      id: INVENTORY_IDS.xor,
    });
  });

  it("9. placed gates cannot be respawned or grabbed", () => {
    const { controller, layout } = seededController(AND_PLACED);
    // syncInventory with AND already in socket 1: the AND instance is the
    // placed one (kept), and it is NOT re-seeded into the tray.
    const and = controller.getState().components.find((c) => c.gateType === "AND")!;
    expect(and.locked).toBe(true);
    expect(and.position).toEqual([...SOCKET_ANCHORS[0].position] as unknown as number[]);
    // A spawn command for AND is refused (placed gates never respawn).
    expect(
      controller.requestInventorySpawn("AND", layout.slotAnd, INVENTORY_IDS.and, AND_PLACED)
    ).toBeNull();
    // And the placed AND cannot be grabbed (occupancy guard, Batch A).
    const andNdc = ndcOf(SOCKET_ANCHORS[0].position);
    controller.handleFrame(pointer(andNdc.x, andNdc.y, true, 1000, "hand", 0.9), AND_PLACED);
    expect(controller.getState().activeDrag).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// B04 — duplicate elimination
// ---------------------------------------------------------------------------

describe("B04: no duplicate components", () => {
  it("5. repeated AND/XOR button-equivalent requests create no duplicates", () => {
    const { controller, layout } = seededController();
    for (let i = 0; i < 5; i++) {
      controller.requestInventorySpawn("AND", layout.slotAnd, INVENTORY_IDS.and, EMPTY);
    }
    expect(controller.getState().components.filter((c) => c.gateType === "AND")).toHaveLength(1);
    // XOR blocked by lesson order (slot 1 empty) AND one-instance rule:
    for (let i = 0; i < 5; i++) {
      controller.requestInventorySpawn("XOR", layout.slotXor, INVENTORY_IDS.xor, EMPTY);
    }
    expect(controller.getState().components.filter((c) => c.gateType === "XOR")).toHaveLength(1);
  });

  it("6. repeated raw spawnGate calls (same id) create no duplicates", () => {
    const { controller, layout } = seededController();
    controller.spawnGate("AND", layout.slotAnd, INVENTORY_IDS.and);
    controller.spawnGate("AND", layout.slotAnd, INVENTORY_IDS.and);
    controller.spawnGate("XOR", layout.slotXor, INVENTORY_IDS.xor);
    controller.spawnGate("XOR", layout.slotXor, INVENTORY_IDS.xor);
    expect(controller.getState().components).toHaveLength(2);
  });

  it("7. rerender/StrictMode double sync does not duplicate inventory", () => {
    const { controller, layout } = seededController();
    // LabScene's effect runs twice under StrictMode — same contract call.
    controller.syncInventory(
      [
        { id: INVENTORY_IDS.and, gateType: "AND", stagingPosition: layout.slotAnd },
        { id: INVENTORY_IDS.xor, gateType: "XOR", stagingPosition: layout.slotXor },
      ],
      EMPTY
    );
    controller.syncInventory(
      [
        { id: INVENTORY_IDS.and, gateType: "AND", stagingPosition: layout.slotAnd },
        { id: INVENTORY_IDS.xor, gateType: "XOR", stagingPosition: layout.slotXor },
      ],
      EMPTY
    );
    expect(controller.getState().components).toHaveLength(2);
  });

  it("sync removes stray duplicate instances (the pre-existing defect)", () => {
    const { controller, layout } = seededController();
    // Simulate the OLD defect: a second AND minted by repeated presses.
    controller.spawnGate("AND", [2.5, 0.35, 1.0], "gate-AND-0");
    expect(controller.getState().components).toHaveLength(3);
    controller.syncInventory(
      [
        { id: INVENTORY_IDS.and, gateType: "AND", stagingPosition: layout.slotAnd },
        { id: INVENTORY_IDS.xor, gateType: "XOR", stagingPosition: layout.slotXor },
      ],
      EMPTY
    );
    const comps = controller.getState().components;
    expect(comps).toHaveLength(2);
    expect(comps.some((c) => c.id === "gate-AND-0")).toBe(false);
  });

  it("8. tray arrangement change re-homes unplaced chips without duplicating", () => {
    const { controller } = seededController();
    const wide = trayLayoutForAspect(1.78);
    controller.syncInventory(
      [
        { id: INVENTORY_IDS.and, gateType: "AND", stagingPosition: wide.slotAnd },
        { id: INVENTORY_IDS.xor, gateType: "XOR", stagingPosition: wide.slotXor },
      ],
      EMPTY
    );
    const comps = controller.getState().components;
    expect(comps).toHaveLength(2);
    expect(comps.find((c) => c.id === INVENTORY_IDS.and)?.stagingPosition).toEqual(
      [...wide.slotAnd] as unknown as number[]
    );
  });
});

// ---------------------------------------------------------------------------
// B03/B06 — direct interaction, placement, recovery
// ---------------------------------------------------------------------------

describe("B03/B06: direct interaction and recovery", () => {
  it("10. direct pinch acquisition without spawning (no command, no new instance)", () => {
    const { controller, layout } = seededController();
    const andNdc = ndcOf(layout.slotAnd);
    controller.handleFrame(pointer(andNdc.x, andNdc.y, true, 1000, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag?.target.id).toBe(INVENTORY_IDS.and);
    // Still exactly two instances — nothing spawned by grabbing.
    expect(controller.getState().components).toHaveLength(2);
  });

  it("11. direct mouse/touch acquisition without spawning", () => {
    const { controller, layout } = seededController();
    const andNdc = ndcOf(layout.slotAnd);
    controller.handleFrame(pointer(andNdc.x, andNdc.y, true, 1000, "pointer"), EMPTY);
    expect(controller.getState().activeDrag?.target.id).toBe(INVENTORY_IDS.and);
    expect(controller.getState().components).toHaveLength(2);
  });

  it("12. valid placement from the tray staging positions (AND then XOR)", () => {
    const { controller, layout } = seededController();
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));

    // AND → socket 1.
    const socket1 = ndcOf(SOCKET_ANCHORS[0].position);
    controller.handleFrame(pointer(ndcOf(layout.slotAnd).x, ndcOf(layout.slotAnd).y, true, 1000), EMPTY);
    controller.handleFrame(pointer(socket1.x, socket1.y, true, 1100), EMPTY);
    controller.handleFrame(pointer(socket1.x, socket1.y, false, 1200), EMPTY);
    let placed = events.find((e) => e.type === "placement");
    expect(placed?.type === "placement" && placed.outcome.kind).toBe("placed");

    // XOR → socket 2 (now unlocked).
    const socket2 = ndcOf(SOCKET_ANCHORS[1].position);
    controller.handleFrame(pointer(ndcOf(layout.slotXor).x, ndcOf(layout.slotXor).y, true, 1300), AND_PLACED);
    controller.handleFrame(pointer(socket2.x, socket2.y, true, 1400), AND_PLACED);
    controller.handleFrame(pointer(socket2.x, socket2.y, false, 1500), AND_PLACED);
    placed = events.filter((e) => e.type === "placement").at(-1);
    expect(placed?.type === "placement" && placed.outcome.kind).toBe("placed");
    expect(
      placed?.type === "placement" &&
        placed.outcome.kind === "placed" &&
        placed.outcome.socketId
    ).toBe("gate_slot_2");
  });

  it("13. invalid placement returns to the correct tray slot", () => {
    const { controller, layout } = seededController();
    // AND dragged over socket 2 (wrong gate for that socket): invalid.
    const socket2 = ndcOf(SOCKET_ANCHORS[1].position);
    controller.handleFrame(pointer(ndcOf(layout.slotAnd).x, ndcOf(layout.slotAnd).y, true, 1000), EMPTY);
    controller.handleFrame(pointer(socket2.x, socket2.y, true, 1100), EMPTY);
    controller.handleFrame(pointer(socket2.x, socket2.y, false, 1200), EMPTY);
    const and = controller.getState().components.find((c) => c.gateType === "AND")!;
    expect(and.locked).toBe(false);
    expect(and.position).toEqual([...layout.slotAnd] as unknown as number[]);
  });

  it("14. tracking-loss cancellation returns the chip to staging", () => {
    const { controller, layout } = seededController();
    const socket1 = ndcOf(SOCKET_ANCHORS[0].position);
    controller.handleFrame(pointer(ndcOf(layout.slotAnd).x, ndcOf(layout.slotAnd).y, true, 1000, "hand", 0.9), EMPTY);
    controller.handleFrame(pointer(socket1.x, socket1.y, true, 1100, "hand", 0.9), EMPTY);
    // Total silence past the grace window.
    controller.tick(1100 + 1300);
    expect(controller.getState().activeDrag).toBeNull();
    const and = controller.getState().components.find((c) => c.gateType === "AND")!;
    expect(and.position).toEqual([...layout.slotAnd] as unknown as number[]);
    expect(and.locked).toBe(false);
  });

  it("15. a refused locked grab does not move the chip or start a drag", () => {
    const { controller, layout } = seededController();
    const xorNdc = ndcOf(layout.slotXor);
    controller.handleFrame(pointer(xorNdc.x, xorNdc.y, true, 1000, "hand", 0.9), EMPTY);
    // The blocked press cannot acquire by moving over the AND either.
    const andNdc = ndcOf(layout.slotAnd);
    controller.handleFrame(pointer(andNdc.x, andNdc.y, true, 1100, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
    const xor = controller.getState().components.find((c) => c.gateType === "XOR")!;
    expect(xor.position).toEqual([...layout.slotXor] as unknown as number[]);
  });

  it("17. hand and pointer ownership remains isolated with inventory present", () => {
    const { controller, layout } = seededController();
    const andNdc = ndcOf(layout.slotAnd);
    // Pointer grabs the AND...
    controller.handleFrame(pointer(andNdc.x, andNdc.y, true, 1000, "pointer"), EMPTY);
    // ...hand frames (would-be release) cannot finish it.
    controller.handleFrame(pointer(andNdc.x, andNdc.y, true, 1100, "hand", 0.9), EMPTY);
    controller.handleFrame(pointer(andNdc.x, andNdc.y, false, 1150, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag?.source).toBe("pointer");
    expect(controller.getState().activeDrag?.target.id).toBe(INVENTORY_IDS.and);
  });
});

// ---------------------------------------------------------------------------
// B07 — session reset and mode changes
// ---------------------------------------------------------------------------

describe("B07: reset and session consistency", () => {
  beforeEach(() => {
    useAppStore.getState().resetLessonSession();
  });

  it("18. full restart restores exactly two inventory instances (AND free, XOR locked)", () => {
    // Complete the lesson partially: AND placed.
    const { controller, layout } = seededController();
    const socket1 = ndcOf(SOCKET_ANCHORS[0].position);
    controller.handleFrame(pointer(ndcOf(layout.slotAnd).x, ndcOf(layout.slotAnd).y, true, 1000), EMPTY);
    controller.handleFrame(pointer(socket1.x, socket1.y, true, 1100), EMPTY);
    controller.handleFrame(pointer(socket1.x, socket1.y, false, 1200), EMPTY);
    expect(controller.getState().components.find((c) => c.id === INVENTORY_IDS.and)?.locked).toBe(true);

    // Restart: store reset + fresh controller (sessionKey remount contract).
    useAppStore.getState().resetLessonSession();
    const fresh = seededController();
    const comps = fresh.controller.getState().components;
    expect(comps).toHaveLength(2);
    expect(comps.find((c) => c.id === INVENTORY_IDS.and)?.locked).toBe(false);
    expect(comps.find((c) => c.id === INVENTORY_IDS.xor)?.position).toEqual(
      [...fresh.layout.slotXor] as unknown as number[]
    );
    expect(useAppStore.getState().sockets).toEqual(EMPTY);
    expect(useAppStore.getState().lessonPhase).toBe("place-and");
  });

  it("19. camera/mirror-driven resync (same occupancy) preserves inventory exactly", () => {
    const { controller, layout } = seededController();
    // Rerender with AND placed: sync must NOT respawn AND in the tray.
    useAppStore.getState().setSocketGate("gate_slot_1", "AND");
    controller.syncInventory(
      [
        { id: INVENTORY_IDS.and, gateType: "AND", stagingPosition: layout.slotAnd },
        { id: INVENTORY_IDS.xor, gateType: "XOR", stagingPosition: layout.slotXor },
      ],
      { gate_slot_1: "AND", gate_slot_2: null }
    );
    const comps = controller.getState().components;
    expect(comps).toHaveLength(2);
    expect(comps.find((c) => c.id === INVENTORY_IDS.and)?.locked).toBe(true);
    expect(comps.find((c) => c.id === INVENTORY_IDS.xor)).toBeDefined();
    useAppStore.getState().resetLessonSession();
  });

  it("20. Build/Test mode switch is pure presentation — inventory untouched", () => {
    const { controller } = seededController();
    useAppStore.getState().setLabMode("test");
    const comps = controller.getState().components;
    expect(comps).toHaveLength(2);
    useAppStore.getState().setLabMode("build");
    expect(controller.getState().components).toBe(comps); // same reference
    useAppStore.getState().resetLessonSession();
  });
});
