/**
 * Q014 regression tests — cancellation cannot commit a placement.
 *
 * Member 4's acceptance item 6: "regression tests for … cancellation
 * before release can place a gate". Two scenarios pin the rule:
 *
 *  1. TRACKING LOSS mid-drag: frames stop, then ANY late frame (either
 *     grabActive true or a synthetic release like the recognizer's
 *     loss-release at (0.5, 0.5)) arriving after the grace window must
 *     CANCEL (return the gate to staging), never commit.
 *  2. RELEASE-BEFORE-TIMEOUT with an off-snap pointer: releasing outside
 *     every socket zone is a cancellation (staging return), not a
 *     placement — the synthetic (0.5, 0.5) loss-release position must
 *     never accidentally sit inside a snap zone.
 */

import { describe, expect, it } from "vitest";
import {
  SceneController,
  TRACKING_LOSS_GRACE_MS,
  type HitTestResult,
} from "./SceneController";
import { SOCKET_ANCHORS, SNAP_RADIUS } from "../scene/boardLayout";
import type { SocketOccupancy } from "../types/circuit";
import type { InteractionFrame } from "../types/interaction";

const EMPTY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };

function controllerFor(component: { id: string; position: [number, number, number] }) {
  return new SceneController({
    socketAnchors: SOCKET_ANCHORS,
    snapRadius: SNAP_RADIUS,
    hitTest: (): HitTestResult | null => ({
      target: { kind: "component", id: component.id },
      depth: 1,
    }),
    // Pointers map to the given fixed world/board-local point (drag plane
    // behavior abstracted — the placement math is covered in snap tests).
    pointerToWorld: () => [...component.position] as [number, number, number],
  });
}

function frame(
  grabActive: boolean,
  timestamp: number,
  pointer: { x: number; y: number } = { x: 0.1, y: 0.1 }
): InteractionFrame {
  return {
    source: "hand",
    normalizedPointer: pointer,
    grabActive,
    confidence: 0.9,
    timestamp,
  };
}

describe("Q014: cancellation cannot commit a placement", () => {
  it("tracking loss: late grabActive frame after the grace window cancels to staging, never places", () => {
    const staging: [number, number, number] = [1.1, 0.35, 1.3];
    const controller = controllerFor({ id: "g1", position: [...staging] });
    controller.spawnGate("AND", staging, "g1");
    const events: { type: string; outcome?: { kind: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    // Grab near a socket (drag plane maps the pointer to the anchor).
    const anchor = SOCKET_ANCHORS[0].position;
    controller.handleFrame(frame(true, 1000), EMPTY);
    expect(controller.getState().activeDrag?.target.id).toBe("g1");
    // Move held.
    controller.handleFrame(
      { ...frame(true, 1100), normalizedPointer: { x: anchor[0], y: anchor[1] } },
      EMPTY
    );

    // Hand lost: frames stop. Next contact arrives AFTER the grace window.
    const lateTs = 1100 + TRACKING_LOSS_GRACE_MS + 50;
    controller.handleFrame(frame(true, lateTs), EMPTY);

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.outcome?.kind).toBeUndefined(); // nothing committed
    const gate = controller.getState().components[0];
    expect(gate.position).toEqual([...staging]); // back to staging
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("synthetic loss-release frame (grabActive=false after grace) cancels, never places", () => {
    const staging: [number, number, number] = [1.1, 0.35, 1.3];
    const controller = controllerFor({ id: "g1", position: [...staging] });
    controller.spawnGate("AND", staging, "g1");
    const events: { type: string; outcome?: { kind: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    controller.handleFrame(frame(true, 1000), EMPTY);
    const anchor = SOCKET_ANCHORS[0].position;
    controller.handleFrame(
      { ...frame(true, 1100), normalizedPointer: { x: anchor[0], y: anchor[1] } },
      EMPTY
    );

    // The recognizer's beyond-grace synthetic release arrives late.
    const lateTs = 1100 + TRACKING_LOSS_GRACE_MS + 10;
    controller.handleFrame(
      frame(false, lateTs, { x: 0.5, y: 0.5 }), // synthetic center pointer
      EMPTY
    );

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.outcome?.kind).toBeUndefined();
    expect(controller.getState().components[0].position).toEqual([...staging]);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("release-before-timeout off-snap: gate returns to staging with outcome 'cancelled', not placed", () => {
    const staging: [number, number, number] = [1.1, 0.35, 1.3];
    // pointerToWorld maps every pointer far from any socket.
    const farPoint: [number, number, number] = [40, 0.35, 40];
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: (): HitTestResult | null => ({
        target: { kind: "component", id: "g1" },
        depth: 1,
      }),
      pointerToWorld: () => farPoint,
    });
    controller.spawnGate("AND", staging, "g1");
    const events: { type: string; outcome?: { kind: string; socketId?: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    controller.handleFrame(frame(true, 1000), EMPTY);
    controller.handleFrame(frame(true, 1100), EMPTY);
    controller.handleFrame(frame(false, 1200), EMPTY); // quick release, far away

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.outcome?.kind).toBe("cancelled");
    expect(controller.getState().components[0].position).toEqual([...staging]);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("release within grace but AT the socket with the correct gate DOES place (control case)", () => {
    // Batch A grab-offset semantics: the release position is the grab-time
    // mapping minus the preserved offset — spawn the gate AT the anchor so
    // the stub's fixed mapping (always the anchor) keeps it on the socket.
    const anchor = SOCKET_ANCHORS[0].position;
    const atSocket: [number, number, number] = [...anchor] as [number, number, number];
    const controller = controllerFor({ id: "g1", position: atSocket });
    controller.spawnGate("AND", atSocket, "g1");
    const events: { type: string; outcome?: { kind: string; socketId?: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    controller.handleFrame(frame(true, 1000), EMPTY);
    controller.handleFrame(frame(true, 1100), EMPTY);
    controller.handleFrame(frame(false, 1200), EMPTY); // released in time

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.outcome?.kind).toBe("placed");
    expect(placement?.outcome?.socketId).toBe("gate_slot_1");
  });
});

describe("Q017 round 3: loss-release and frames-stop cancellation", () => {
  it("synthetic loss-release (confidence 0) BEFORE the timeout, over a valid socket, CANCELS — never places", () => {
    // The recognizer's beyond-grace release frame (grabActive=false,
    // pointer 0.5,0.5, confidence 0) is SYNTHETIC — a genuine release
    // always passes the recognizer's minConfidence gate. Q017 P0-3: even
    // when the pointer maps over a socket, a confidence-0 hand release
    // must CANCEL, never commit.
    const staging: [number, number, number] = [1.1, 0.35, 1.3];
    const anchor = SOCKET_ANCHORS[0].position;
    // pointerToWorld maps the release pointer AT the socket.
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: (): HitTestResult | null => ({
        target: { kind: "component", id: "g1" },
        depth: 1,
      }),
      pointerToWorld: () => [...anchor] as [number, number, number],
    });
    controller.spawnGate("AND", staging, "g1");
    const events: { type: string; outcome?: { kind: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    controller.handleFrame(frame(true, 1000), EMPTY);
    controller.handleFrame(
      { ...frame(true, 1100), normalizedPointer: { x: anchor[0], y: anchor[1] } },
      EMPTY
    );
    // Synthetic release frame (confidence 0) arrives BEFORE the grace
    // deadline, with its pointer mapping over the socket.
    const releaseTs = 1100 + TRACKING_LOSS_GRACE_MS - 10;
    controller.handleFrame(
      { ...frame(false, releaseTs, { x: 0.5, y: 0.5 }), confidence: 0 },
      EMPTY
    );
    const releaseOutcome = events.find((e) => e.type === "placement")?.outcome?.kind;
    expect(releaseOutcome).toBeUndefined(); // cancelled, nothing committed
    expect(controller.getState().components[0].position).toEqual([...staging]);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("genuine release (confidence > 0) within grace over a socket DOES place (control case)", () => {
    // The confidence-0 guard must not break real releases: a confident
    // release over the socket places normally. Batch A grab-offset
    // semantics: the gate is grabbed AT the anchor (offset 0), so the
    // fixed mapping keeps it on the socket through the release.
    const anchor = SOCKET_ANCHORS[0].position;
    const atSocket: [number, number, number] = [...anchor] as [number, number, number];
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: (): HitTestResult | null => ({
        target: { kind: "component", id: "g1" },
        depth: 1,
      }),
      pointerToWorld: () => [...anchor] as [number, number, number],
    });
    controller.spawnGate("AND", atSocket, "g1");
    const events: { type: string; outcome?: { kind: string; socketId?: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    controller.handleFrame(frame(true, 1000), EMPTY);
    controller.handleFrame(frame(true, 1100), EMPTY);
    // Genuine release: confidence 0.9 (as every real release carries).
    controller.handleFrame(
      { ...frame(false, 1200, { x: 0.5, y: 0.5 }), confidence: 0.9 },
      EMPTY
    );
    const releaseOutcome = events.find((e) => e.type === "placement")?.outcome;
    expect(releaseOutcome?.kind).toBe("placed");
    expect(releaseOutcome?.socketId).toBe("gate_slot_1");
  });

  it("frames stop completely: the next contact after the grace window cancels to staging with no placement event", () => {
    const staging: [number, number, number] = [1.1, 0.35, 1.3];
    const controller = controllerFor({ id: "g1", position: [...staging] });
    controller.spawnGate("AND", staging, "g1");
    const events: { type: string; outcome?: { kind: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    controller.handleFrame(frame(true, 1000), EMPTY);
    controller.handleFrame(frame(true, 1050), EMPTY);
    // Total silence well beyond the grace window…
    const resumeTs = 1050 + TRACKING_LOSS_GRACE_MS * 3;
    // …then the hand reappears (grabActive=true) — the drag is dead.
    controller.handleFrame(frame(true, resumeTs), EMPTY);

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.outcome?.kind).toBeUndefined();
    expect(controller.getState().components[0].position).toEqual([...staging]);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("total silence with NO further frame: tick() alone cancels the abandoned drag (Q017 P0-3)", () => {
    // Frames stop ALTOGETHER (covered camera, throttled tab) — no next
    // frame ever arrives, so handleFrame's grace check never runs. The
    // host's render loop drives controller.tick(now); the drag cancels.
    const staging: [number, number, number] = [1.1, 0.35, 1.3];
    const controller = controllerFor({ id: "g1", position: [...staging] });
    controller.spawnGate("AND", staging, "g1");
    const events: { type: string; outcome?: { kind: string } }[] = [];
    controller.subscribe((e) => events.push(e as never));

    controller.handleFrame(frame(true, 1000), EMPTY);
    controller.handleFrame(frame(true, 1050), EMPTY);
    // No frames at all. Time passes via tick() only.
    controller.tick(1050 + TRACKING_LOSS_GRACE_MS + 100);

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.outcome?.kind).toBeUndefined(); // nothing committed
    expect(controller.getState().components[0].position).toEqual([...staging]);
    expect(controller.getState().activeDrag).toBeNull();
    // A tracking-lost-cancel event was emitted (the renderer clears the
    // snap preview from it).
    expect(events.some((e) => e.type === "tracking-lost-cancel")).toBe(true);
  });

  it("tick() within the grace window does NOT cancel a live drag", () => {
    const staging: [number, number, number] = [1.1, 0.35, 1.3];
    const controller = controllerFor({ id: "g1", position: [...staging] });
    controller.spawnGate("AND", staging, "g1");

    controller.handleFrame(frame(true, 1000), EMPTY);
    // R3F render ticks between recognizer frames must not cancel.
    controller.tick(1000 + 200);
    controller.tick(1000 + 400);
    controller.tick(1000 + 800);
    expect(controller.getState().activeDrag).not.toBeNull();
  });
});
