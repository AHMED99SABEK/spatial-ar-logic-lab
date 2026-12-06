/**
 * G01 regression tests — inventory synchronization must be idempotent.
 *
 * The original defect: LabScene's inventory sync effect produced a fresh
 * visual array every run AND depended on that array, so each commit
 * re-ran it (≈1 500 commits/s on an idle workspace, "Maximum update depth
 * exceeded"). These tests drive the PRODUCTION SceneController.syncInventory
 * + reconcileInventoryVisuals exactly as the effect does, and model React's
 * bail-out rule (an updater returning the same reference does not commit).
 */
import { describe, expect, it } from "vitest";
import { SceneController } from "../interaction/SceneController";
import { INVENTORY_IDS, SOCKET_ANCHORS, SNAP_RADIUS, trayLayoutForAspect } from "./boardLayout";
import type { SocketOccupancy } from "../types/circuit";
import {
  reconcileInventoryVisuals,
  sceneGraphMembershipKey,
  type SceneVisualComponent,
} from "./inventoryVisuals";

const EMPTY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };

function makeController(): SceneController {
  return new SceneController({
    socketAnchors: SOCKET_ANCHORS,
    snapRadius: SNAP_RADIUS,
    hitTest: () => null,
    pointerToWorld: () => [0, 0, 0],
  });
}

function placementsFor(aspect: number) {
  const layout = trayLayoutForAspect(aspect);
  return [
    { id: INVENTORY_IDS.and, gateType: "AND" as const, stagingPosition: layout.slotAnd },
    { id: INVENTORY_IDS.xor, gateType: "XOR" as const, stagingPosition: layout.slotXor },
  ];
}

/** Mirrors the LabScene effect body; returns [nextState, committed?]. */
function runSyncEffect(
  controller: SceneController,
  prev: readonly SceneVisualComponent[],
  aspect: number,
  occupancy: SocketOccupancy
): [readonly SceneVisualComponent[], boolean] {
  controller.syncInventory(placementsFor(aspect), occupancy);
  const next = reconcileInventoryVisuals(prev, controller.getState().components);
  return [next, next !== prev];
}

describe("G01 inventory sync idempotence", () => {
  it("seeds once, then repeated syncs with unchanged inputs never commit", () => {
    const controller = makeController();
    let state: readonly SceneVisualComponent[] = [];
    let commits = 0;
    for (let i = 0; i < 50; i++) {
      const [next, committed] = runSyncEffect(controller, state, 1.78, EMPTY);
      if (committed) commits++;
      state = next;
    }
    expect(commits).toBe(1);
    expect(state.map((c) => c.id)).toEqual([INVENTORY_IDS.and, INVENTORY_IDS.xor]);
  });

  it("a responsive re-home commits exactly once and keeps the same membership key", () => {
    const controller = makeController();
    let [state] = runSyncEffect(controller, [], 1.78, EMPTY);
    const keyBefore = sceneGraphMembershipKey(state);
    const [rehomed, committed] = runSyncEffect(controller, state, 0.42, EMPTY);
    expect(committed).toBe(true);
    expect(sceneGraphMembershipKey(rehomed)).toBe(keyBefore);
    const [again, committedAgain] = runSyncEffect(controller, rehomed, 0.42, EMPTY);
    expect(committedAgain).toBe(false);
    expect(again).toBe(rehomed);
    state = again;
    expect(state).toHaveLength(2);
  });

  it("preserves visual-only state (locked/dragging) across a no-op sync", () => {
    const controller = makeController();
    const [seeded] = runSyncEffect(controller, [], 1.78, EMPTY);
    const withVisual = seeded.map((c) =>
      c.id === INVENTORY_IDS.and ? { ...c, state: "grabbed" as const, dragging: true } : c
    );
    const [next, committed] = runSyncEffect(controller, withVisual, 1.78, EMPTY);
    expect(committed).toBe(false);
    expect(next.find((c) => c.id === INVENTORY_IDS.and)).toMatchObject({ state: "grabbed", dragging: true });
  });

  it("placement occupancy moves the instance to its socket once, then settles", () => {
    const controller = makeController();
    const [seeded] = runSyncEffect(controller, [], 1.78, EMPTY);
    const placed: SocketOccupancy = { gate_slot_1: "AND", gate_slot_2: null };
    const [afterPlace, committed] = runSyncEffect(controller, seeded, 1.78, placed);
    expect(committed).toBe(true);
    const anchor = SOCKET_ANCHORS.find((a) => a.socketId === "gate_slot_1");
    expect(afterPlace.find((c) => c.id === INVENTORY_IDS.and)?.position).toEqual(anchor?.position);
    const [, committedAgain] = runSyncEffect(controller, afterPlace, 1.78, placed);
    expect(committedAgain).toBe(false);
  });

  it("restores a missing instance and drops strays (membership key changes)", () => {
    const controller = makeController();
    const [seeded] = runSyncEffect(controller, [], 1.78, EMPTY);
    const keyBefore = sceneGraphMembershipKey(seeded);
    controller.removeComponent(INVENTORY_IDS.xor);
    const missing = reconcileInventoryVisuals(seeded, controller.getState().components);
    expect(sceneGraphMembershipKey(missing)).not.toBe(keyBefore);
    const [restored] = runSyncEffect(controller, missing, 1.78, EMPTY);
    expect(sceneGraphMembershipKey(restored)).toBe(keyBefore);
  });
});

describe("reconcileInventoryVisuals", () => {
  const base: SceneVisualComponent = {
    id: "x", gateType: "AND", position: [1, 2, 3], yaw: 0, state: "idle", dragging: false,
  };

  it("returns the same reference for equal geometry", () => {
    const prev = [base];
    expect(reconcileInventoryVisuals(prev, [{ id: "x", gateType: "AND", position: [1, 2, 3], yaw: 0 }])).toBe(prev);
  });

  it("reuses unchanged entries when another entry moves", () => {
    const other = { ...base, id: "y" };
    const prev = [base, other];
    const next = reconcileInventoryVisuals(prev, [
      { id: "x", gateType: "AND", position: [1, 2, 3], yaw: 0 },
      { id: "y", gateType: "AND", position: [9, 2, 3], yaw: 0 },
    ]);
    expect(next).not.toBe(prev);
    expect(next[0]).toBe(base);
    expect(next[1].position).toEqual([9, 2, 3]);
  });

  it("does not alias the controller's position array", () => {
    const pos: [number, number, number] = [4, 5, 6];
    const [entry] = reconcileInventoryVisuals([], [{ id: "z", gateType: "XOR", position: pos, yaw: 1 }]);
    expect(entry.position).not.toBe(pos);
    expect(entry).toMatchObject({ state: "idle", dragging: false });
  });
});
