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
    // Batch A: grab offsets are preserved, so the drag position follows the
    // GRAB-TIME offset between pointer and component. Map the grab pointer
    // straight onto socket 1 (what a real on-screen grab does).
    deps.pointerToWorld = vi.fn(
      (): [number, number, number] => [0, 0, 0]
    );
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [0, 0, 0], "gate-AND-0");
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
    // Batch B03: XOR cannot be GRABBED before AND is placed (lesson order),
    // so the wrong-gate path is exercised with an AND over slot 2.
    deps.hitTest = vi.fn((): HitTestResult => ({ target: { kind: "component", id: "gate-AND-0" }, depth: 3 }));
    // Drag the AND gate to the exact position of gate_slot_2 before release.
    deps.pointerToWorld = vi.fn(
      (p: { x: number; y: number }, planeY: number): [number, number, number] => {
        if (p.x < 0.4) return [2, planeY, 0]; // slot 2 anchor
        return [3, planeY, 1];
      }
    );
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.9, 0.5, true, 100), EMPTY); // grab at staging
    controller.handleFrame(frame(0.2, 0.5, true, 110), EMPTY); // drag onto slot 2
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

  it("workspace handle drag moves and clamps the board root (reposition mode)", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.setRepositionEnabled(true); // Batch A: locked by default
    const { events } = collect(controller);

    controller.handleFrame(frame(0.7, 0.7, true, 100), EMPTY); // grab handle
    controller.handleFrame(frame(0.9, 0.5, true, 110), EMPTY); // drag right

    const transform = events.filter((e) => e.type === "transform").pop();
    expect(transform).toBeDefined();
    const ws = controller.getState().workspace;
    expect(ws.position[0]).toBeGreaterThan(0);
    // Clamped into the usable range (tighter Batch A projection bounds)
    expect(ws.position[0]).toBeLessThanOrEqual(0.15);
  });

  it("Batch A: the handle drag is refused while the board is locked (default)", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.handleFrame(frame(0.7, 0.7, true, 100), EMPTY); // grab handle
    controller.handleFrame(frame(0.9, 0.5, true, 110), EMPTY); // drag right
    expect(controller.getState().activeDrag).toBeNull();
    expect(controller.getState().workspace.position).toEqual([0, -0.8, -4]);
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

  it("emits snap-preview events with compatibility during a drag", () => {
    const deps = makeDeps();
    deps.hitTest = vi.fn((): HitTestResult => ({ target: { kind: "component", id: "gate-AND-0" }, depth: 3 }));
    // Pointer at x<0.4 maps near slot 1 (in snap range); x>=0.4 is far away.
    deps.pointerToWorld = vi.fn(
      (p: { x: number; y: number }, planeY: number): [number, number, number] => {
        if (p.x < 0.4) return [0.1, planeY, 0];
        return [5, planeY, 5];
      }
    );
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [5, 0, 5], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.9, 0.5, true, 100), EMPTY); // grab far from sockets
    controller.handleFrame(frame(0.2, 0.5, true, 110), EMPTY); // drag into slot 1 range
    controller.handleFrame(frame(0.9, 0.5, true, 120), EMPTY); // drag out again

    const previews = events.filter((e) => e.type === "snap-preview");
    // Grab emits no preview; each drag move emits exactly one.
    expect(previews).toHaveLength(2);
    const inRange = previews[0];
    expect(inRange.type === "snap-preview" && inRange.preview?.socketId).toBe("gate_slot_1");
    expect(inRange.type === "snap-preview" && inRange.preview?.compatible).toBe(true);
    const outOfRange = previews[1];
    expect(outOfRange.type === "snap-preview" && outOfRange.preview).toBeNull();
  });

  it("emits snap-preview with compatible=false for a wrong gate over a socket", () => {
    const deps = makeDeps();
    deps.hitTest = vi.fn((): HitTestResult => ({ target: { kind: "component", id: "gate-XOR-0" }, depth: 3 }));
    deps.pointerToWorld = vi.fn(
      (_p: { x: number; y: number }, planeY: number): [number, number, number] => [0.1, planeY, 0]
    );
    const controller = new SceneController(deps);
    controller.spawnGate("XOR", [5, 0, 5], "gate-XOR-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.5, 0.5, true, 100), EMPTY);
    controller.handleFrame(frame(0.2, 0.5, true, 110), EMPTY);

    const preview = events.find((e) => e.type === "snap-preview" && e.preview !== null);
    expect(preview?.type === "snap-preview" && preview.preview?.compatible).toBe(false);
  });

  it("emits invalid-flash on a rejected drop before the placement event", () => {
    const deps = makeDeps();
    // Batch B03: lesson order blocks grabbing XOR before AND — exercise the
    // wrong-gate flash with AND over slot 2 instead.
    deps.hitTest = vi.fn((): HitTestResult => ({ target: { kind: "component", id: "gate-AND-0" }, depth: 3 }));
    deps.pointerToWorld = vi.fn(
      (p: { x: number; y: number }, planeY: number): [number, number, number] => {
        if (p.x < 0.4) return [2, planeY, 0]; // slot 2 anchor
        return [3, planeY, 1];
      }
    );
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.9, 0.5, true, 100), EMPTY);
    controller.handleFrame(frame(0.2, 0.5, true, 110), EMPTY);
    controller.handleFrame(frame(0.2, 0.5, false, 120), EMPTY);

    const flash = events.find((e) => e.type === "invalid-flash");
    expect(flash?.type === "invalid-flash" && flash.reason).toBe("wrong-gate");
    // Flash precedes the placement outcome so the renderer can sequence them.
    const flashIndex = events.findIndex((e) => e.type === "invalid-flash");
    const placementIndex = events.findIndex((e) => e.type === "placement");
    expect(flashIndex).toBeLessThan(placementIndex);
  });

  it("clears the snap preview when the drag is cancelled by tracking loss", () => {
    vi.useFakeTimers();
    const deps = makeDeps();
    deps.hitTest = vi.fn((): HitTestResult => ({ target: { kind: "component", id: "gate-AND-0" }, depth: 3 }));
    deps.pointerToWorld = vi.fn(
      (_p: { x: number; y: number }, planeY: number): [number, number, number] => [0.1, planeY, 0]
    );
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [5, 0, 5], "gate-AND-0");
    const { events } = collect(controller);

    controller.handleFrame(frame(0.5, 0.5, true, 1000), EMPTY);
    controller.handleFrame(
      frame(0.5, 0.5, true, 1000 + TRACKING_LOSS_GRACE_MS + 50),
      EMPTY
    );

    const previews = events.filter((e) => e.type === "snap-preview");
    const last = previews.at(-1);
    expect(last?.type === "snap-preview" && last.preview).toBeNull();
    vi.useRealTimers();
  });

  it("Batch A: wrist (palm quaternion) yaw does NOT rotate a held component (A03)", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");

    const palmStart = yawToQuaternion(0);
    const palmRotated = yawToQuaternion(Math.PI / 6);

    controller.handleFrame(frame(0.5, 0.5, true, 100, palmStart), EMPTY);
    controller.handleFrame(frame(0.5, 0.5, true, 110, palmRotated), EMPTY);

    const component = controller.getState().components[0];
    // Ordinary drags preserve the socket-compatible grabbed orientation;
    // rotation is deliberate (rotateHeldComponent), never wrist-driven.
    expect(component.yaw).toBe(0);
  });

  it("Batch A: explicit bounded rotation rotates a held component around the grabbed pose", () => {
    const deps = makeDeps();
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [3, 0, 1], "gate-AND-0");

    controller.handleFrame(frame(0.5, 0.5, true, 100), EMPTY);
    controller.rotateHeldComponent(Math.PI / 6, EMPTY);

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
