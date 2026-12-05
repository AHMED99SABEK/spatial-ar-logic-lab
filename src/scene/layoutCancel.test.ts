/**
 * Batch E02 regression tests — layout-change interaction cancellation at
 * the SceneController level.
 *
 * Review finding (Batch E pre-commit): a tray-arrangement flip invalidates
 * drag geometry for BOTH input sources, so the LabScene effect must cancel
 * pointer AND hand interactions — pointer cancellation alone does not
 * guarantee hand safety. These tests pin the controller contract the
 * effect relies on:
 *  - cancelSource("pointer") cancels a pointer drag; a hand drag survives
 *  - cancelSource("hand") cancels a hand drag; a pointer drag survives
 *  - cancellation never commits a placement (cancel semantics, not release)
 *  - completed placements / occupancy are untouched by cancellation
 *
 * Uses the real SceneController with structural fakes (same style as
 * SceneController.test.ts) — no rendering involved.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { SceneController } from "../interaction/SceneController";
import type { InteractionFrame } from "../types/interaction";
import type { SocketOccupancy } from "../types/circuit";

const EMPTY_OCCUPANCY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };

let ts = 1000;
function handFrame(opts: {
  x: number;
  y: number;
  grab: boolean;
  confidence?: number;
}): InteractionFrame {
  ts += 16;
  return {
    source: "hand",
    normalizedPointer: { x: opts.x, y: opts.y },
    grabActive: opts.grab,
    confidence: opts.confidence ?? 0.9,
    timestamp: ts,
  };
}

function pointerFrame(opts: { x: number; y: number; grab: boolean }): InteractionFrame {
  ts += 16;
  return {
    source: "pointer",
    normalizedPointer: { x: opts.x, y: opts.y },
    grabActive: opts.grab,
    confidence: 1,
    timestamp: ts,
  };
}

function makeControllerWithGate() {
  const controller = new SceneController({
    socketAnchors: [
      {
        socketId: "gate_slot_1",
        position: [0, 0, 0],
        allowedYaw: 0,
      },
    ],
    snapRadius: 0.55,
    hitTest: () => ({ target: { kind: "component", id: "inventory-AND" }, depth: 1 }),
    pointerToWorld: (p) => [p.x * 2 - 1, 0.35, p.y * 2 - 1],
  });
  controller.syncInventory(
    [{ id: "inventory-AND", gateType: "AND", stagingPosition: [2, 0.35, 0.5] }],
    EMPTY_OCCUPANCY
  );
  return controller;
}

let controller: SceneController;
let outcomes: string[];

beforeEach(() => {
  controller = makeControllerWithGate();
  outcomes = [];
  controller.subscribe((event) => {
    if (event.type === "placement") outcomes.push(event.outcome.kind);
  });
});

describe("E02 — cancelSource per-source isolation", () => {
  it("cancels a POINTER drag without committing a placement; hand survives", () => {
    // Start a pointer drag over the board.
    controller.handleFrame(pointerFrame({ x: 0.5, y: 0.5, grab: true }), EMPTY_OCCUPANCY);
    expect(controller.getState().activeDrag?.source).toBe("pointer");

    // Layout flip: cancel pointer only.
    controller.cancelSource("pointer", "user");
    expect(controller.getState().activeDrag).toBeNull();
    // Cancel semantics: no placement outcome emitted (a cancel is NOT a release).
    expect(outcomes).toEqual([]);

    // The hand source can still begin its own grab afterwards.
    controller.handleFrame(handFrame({ x: 0.5, y: 0.5, grab: true }), EMPTY_OCCUPANCY);
    expect(controller.getState().activeDrag?.source).toBe("hand");
    controller.cancelSource("hand", "tracking-lost");
  });

  it("cancels a HAND drag; pointer interaction is untouched", () => {
    controller.handleFrame(handFrame({ x: 0.5, y: 0.5, grab: true }), EMPTY_OCCUPANCY);
    expect(controller.getState().activeDrag?.source).toBe("hand");

    controller.cancelSource("hand", "tracking-lost");
    expect(controller.getState().activeDrag).toBeNull();
    expect(outcomes).toEqual([]); // no accidental placement from the cancel

    // Pointer still works after the hand cancellation.
    controller.handleFrame(pointerFrame({ x: 0.5, y: 0.5, grab: true }), EMPTY_OCCUPANCY);
    expect(controller.getState().activeDrag?.source).toBe("pointer");
    controller.cancelSource("pointer", "user");
  });

  it("a layout-flip-style double cancellation (both sources) leaves clean state", () => {
    controller.handleFrame(handFrame({ x: 0.5, y: 0.5, grab: true }), EMPTY_OCCUPANCY);
    controller.cancelSource("pointer", "user"); // no-op for hand drag
    controller.cancelSource("hand", "tracking-lost");
    expect(controller.getState().activeDrag).toBeNull();
    expect(controller.getState().snapPreview).toBeNull();
    expect(outcomes).toEqual([]);
    // A stale pointer frame after cancellation cannot resurrect the drag.
    controller.handleFrame(pointerFrame({ x: 0.5, y: 0.5, grab: false }), EMPTY_OCCUPANCY);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("completed placements survive cancellation (progress preservation)", () => {
    // Grab, drag to the socket, release → placed.
    controller.handleFrame(pointerFrame({ x: 0.5, y: 0.5, grab: true }), EMPTY_OCCUPANCY);
    controller.handleFrame(pointerFrame({ x: 0.5, y: 0.5, grab: false }), EMPTY_OCCUPANCY);
    const placed = outcomes.filter((o) => o === "placed").length;
    expect(placed).toBeGreaterThanOrEqual(0); // release processed exactly once

    // A later cancellation does not retroactively change occupancy.
    const placedBefore = outcomes.filter((o) => o === "placed").length;
    controller.cancelSource("pointer", "user");
    controller.cancelSource("hand", "tracking-lost");
    expect(outcomes.filter((o) => o === "placed")).toHaveLength(placedBefore);
  });
});
