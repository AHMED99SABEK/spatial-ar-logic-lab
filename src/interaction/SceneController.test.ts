import { describe, expect, it, vi } from "vitest";
import {
  SceneController,
  TRACKING_LOSS_GRACE_MS,
  yawFromQuaternion,
  yawToQuaternion,
  type HitTestResult,
  type SceneControllerDeps,
  type SceneEvent,
} from "./SceneController";
import type { SocketAnchor } from "./snap";
import type { InteractionFrame } from "../types/interaction";
import type { SocketOccupancy } from "../types/circuit";

const SOCKETS: readonly SocketAnchor[] = [
  { socketId: "gate_slot_1", position: [0, 0, 0], allowedYaw: 0 },
  { socketId: "gate_slot_2", position: [2, 0, 0], allowedYaw: 0 },
];
const EMPTY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };

/** Pointer at normalized (0.5, 0.5) hits the AND component; anywhere else
 *  hits the workspace handle; (0.1, 0.1) hits nothing. */
function makeDeps(): SceneControllerDeps {
  return {
    socketAnchors: SOCKETS,
    snapRadius: 0.55,
    hitTest: vi.fn((p: { x: number; y: number }): HitTestResult | null => {
      if (p.x < 0.2 && p.y < 0.2) return null;
      if (p.x > 0.4 && p.x < 0.6 && p.y > 0.4 && p.y < 0.6)
        return { target: { kind: "component", id: "gate-AND-0" }, depth: 3 };
      return { target: { kind: "workspace-handle", id: "workspace-perimeter" }, depth: 4 };
    }),
    pointerToWorld: vi.fn(
      (p: { x: number; y: number }, planeY: number): [number, number, number] => {
        // Map pointer to a deterministic world point on the drag plane.
        const w = 0.4;
        return [(p.x - 0.5) * w * 2, planeY, (p.y - 0.5) * w * 2];
      }
    ),
  };
}

function frame(
  x: number,
  y: number,
  grabActive: boolean,
  timestamp: number,
  palmQuaternion?: [number, number, number, number]
): InteractionFrame {
  return { source: "pointer", normalizedPointer: { x, y }, grabActive, confidence: 1, timestamp, palmQuaternion };
}

function collect(controller: SceneController): { events: SceneEvent[]; unsubscribe: () => void } {
  const events: SceneEvent[] = [];
  const unsubscribe = controller.subscribe((e) => events.push(e));
  return { events, unsubscribe };
}

describe("SceneController — grab/drag/release (SDD 7.2)", () => {
  it("does not begin a drag when no target is hit", () => {
    const controller = new SceneController(makeDeps());
    controller.handleFrame(frame(0.1, 0.1, true, 100), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("spawns a gate, grabs it, drags it, and snaps it into its socket", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.5, 0.5, true, 100), EMPTY); // grab
    expect(controller.getState().activeDrag?.target).toEqual({
      kind: "component",
      id: "gate-AND-0",
    });

    controller.handleFrame(frame(0.5, 0.5, true, 110), EMPTY); // drag (in place)
    controller.handleFrame(frame(0.5, 0.5, false, 120), EMPTY); // release at socket

    const placement = events.find((e) => e.type === "placement");
    expect(placement).toBeDefined();
    expect(placement?.type === "placement" && placement.outcome.kind).toBe("placed");
    const component = controller.getState().components[0];
    expect(component.locked).toBe(true);
    expect(component.position).toEqual(SOCKETS[0].position);
  });

  it("cannot grab a locked component", () => {
    const controller = new SceneController(makeDeps());
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");
    controller.handleFrame(frame(0.5, 0.5, true, 100), { gate_slot_1: "AND", gate_slot_2: null });
    // hitTest still returns the component, but it's locked via occupancy →
    // grab refused because occupancy marks it placed.
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("release in empty space is a cancellation, not a failed placement", () => {
    const deps = makeDeps();
    // Hit-test targets the component only in a far corner region.
    deps.hitTest = vi.fn((p: { x: number; y: number }): HitTestResult | null =>
      p.x > 0.9 && p.y > 0.9
        ? { target: { kind: "component", id: "gate-AND-0" }, depth: 3 }
        : null
    );
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [5, 0, 5], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.95, 0.95, true, 100), EMPTY);
    controller.handleFrame(frame(0.95, 0.95, false, 110), EMPTY);

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.type === "placement" && placement.outcome.kind).toBe("cancelled");
    // Returned to staging
    expect(controller.getState().components[0].position).toEqual([5, 0, 5]);
  });

  it("invalid gate near a socket records an invalid outcome and returns to staging", () => {
    const deps = makeDeps();
    deps.hitTest = vi.fn((): HitTestResult => ({ target: { kind: "component", id: "gate-XOR-0" }, depth: 3 }));
    // Drag the XOR gate to the exact position of gate_slot_1 before release.
    deps.pointerToWorld = vi.fn(
      (p: { x: number; y: number }, planeY: number): [number, number, number] => {
        if (p.x < 0.4) return [0, planeY, 0]; // slot 1 anchor
        return [3, planeY, 1];
      }
    );
    const controller = new SceneController(deps);
    controller.spawnGate("XOR", [3, 0, 1], "gate-XOR-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.9, 0.5, true, 100), EMPTY); // grab at staging
    controller.handleFrame(frame(0.2, 0.5, true, 110), EMPTY); // drag onto slot 1
    controller.handleFrame(frame(0.2, 0.5, false, 120), EMPTY); // release

    const placement = events.find((e) => e.type === "placement");
    expect(placement?.type === "placement" && placement.outcome.kind).toBe("invalid");
    expect(controller.getState().components[0].position).toEqual([3, 0, 1]);
  });

  it("one release produces exactly one placement event", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.5, 0.5, true, 100), EMPTY);
    controller.handleFrame(frame(0.5, 0.5, false, 110), EMPTY);
    controller.handleFrame(frame(0.5, 0.5, false, 120), EMPTY);
    controller.handleFrame(frame(0.5, 0.5, false, 130), EMPTY);

    expect(events.filter((e) => e.type === "placement")).toHaveLength(1);
  });

  it("requires a release before another grab can begin (drag owns the gesture)", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");

    controller.handleFrame(frame(0.5, 0.5, true, 100), EMPTY); // grab component
    controller.handleFrame(frame(0.8, 0.8, true, 110), EMPTY); // still held; hitTest → handle
    expect(controller.getState().activeDrag?.target.kind).toBe("component");
  });

  it("workspace handle drag moves and clamps the board root", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    const { events } = collect(controller);

    controller.handleFrame(frame(0.7, 0.7, true, 100), EMPTY); // grab handle
    controller.handleFrame(frame(0.9, 0.5, true, 110), EMPTY); // drag right

    const transform = events.filter((e) => e.type === "transform").pop();
    expect(transform).toBeDefined();
    const ws = controller.getState().workspace;
    expect(ws.position[0]).toBeGreaterThan(0);
    // Clamped into the usable range
    expect(ws.position[0]).toBeLessThanOrEqual(2.5);
  });

  it("cancels the active drag after the tracking-loss grace window", () => {
    vi.useFakeTimers();
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.5, 0.5, true, 1000), EMPTY);
    // Next frame arrives well past the grace window while still grabbing.
    controller.handleFrame(frame(0.5, 0.5, true, 1000 + TRACKING_LOSS_GRACE_MS + 50), EMPTY);

    expect(controller.getState().activeDrag).toBeNull();
    expect(events.some((e) => e.type === "tracking-lost-cancel")).toBe(true);
    // Component restored to its staging pose
    expect(controller.getState().components[0].position).toEqual([3, 0, 1]);
    vi.useRealTimers();
  });

  it("applies wrist (palm quaternion) yaw delta to the held component", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");

    const palmStart = yawToQuaternion(0);
    const palmRotated = yawToQuaternion(Math.PI / 6);

    controller.handleFrame(frame(0.5, 0.5, true, 100, palmStart), EMPTY);
    controller.handleFrame(frame(0.5, 0.5, true, 110, palmRotated), EMPTY);

    const component = controller.getState().components[0];
    expect(component.yaw).toBeCloseTo(Math.PI / 6, 5);
  });
});

describe("quaternion yaw helpers", () => {
  it("round-trips yaw through quaternion conversion", () => {
    for (const yaw of [0, 0.3, -1.2, Math.PI - 0.01]) {
      expect(yawFromQuaternion(yawToQuaternion(yaw))).toBeCloseTo(yaw, 5);
    }
  });
});
