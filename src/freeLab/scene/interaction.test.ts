import { describe, expect, it } from "vitest";
import type { FreeLabComponent, FreeLabComponentType } from "../contracts/types";
import { BREADBOARD_TOP_Y } from "../../scene/models/componentSpecs";
import { IDLE, stepGesture, type GestureEvent, type GestureState } from "./gestureMachine";
import { pickAlongRay, pickHeight, rayAtHeight, withPreview, wireSpecs } from "./sceneLayout";

function part(id: string, type: FreeLabComponentType, x: number, z: number): FreeLabComponent {
  const base = { id, label: id, position: { x, z }, rotation: 0 as const };
  if (type === "SWITCH") return { ...base, type, value: 0 };
  if (type === "LED") return { ...base, type };
  return { ...base, type };
}

const chip = part("chip", "AND", 0, 0);
const sw = part("sw", "SWITCH", -1.0, 0.5);
const other = part("other", "XOR", 1.0, 0);
const parts = [chip, sw, other];

function ev(kind: GestureEvent["kind"], x: number, y: number, board: { x: number; z: number } | null, hitId: string | null = null, source: GestureEvent["source"] = "pointer"): GestureEvent {
  return { kind, source, screen: { x, y }, board, hitId };
}

function run(events: GestureEvent[], components = parts) {
  let state: GestureState = IDLE;
  const effects = [];
  for (const e of events) {
    const step = stepGesture(state, e, components);
    state = step.state;
    effects.push(...step.effects);
  }
  return { state, effects };
}

describe("gesture machine", () => {
  it("selects a part on tap without moving it", () => {
    const { state, effects } = run([ev("down", 100, 100, { x: 0, z: 0 }, "chip"), ev("move", 103, 102, { x: 0.01, z: 0 }), ev("up", 103, 102, { x: 0.01, z: 0 })]);
    expect(effects).toEqual([{ type: "select", id: "chip" }]);
    expect(state).toBe(IDLE);
  });

  it("toggles a switch on tap, distinguishing it from a drag", () => {
    const tap = run([ev("down", 50, 50, { x: -1, z: 0.5 }, "sw"), ev("up", 50, 50, { x: -1, z: 0.5 })]);
    expect(tap.effects).toEqual([{ type: "select", id: "sw" }, { type: "toggle", id: "sw" }]);
    const drag = run([ev("down", 50, 50, { x: -1, z: 0.5 }, "sw"), ev("move", 90, 50, { x: -0.8, z: 0.5 }), ev("up", 90, 50, { x: -0.8, z: 0.5 })]);
    expect(drag.effects.some((e) => e.type === "toggle")).toBe(false);
    expect(drag.effects).toContainEqual({ type: "move", id: "sw", position: { x: -0.8, z: 0.5 } });
  });

  it("clears the selection on a tap on empty board", () => {
    expect(run([ev("down", 10, 10, { x: 1.2, z: 0.8 }), ev("up", 10, 10, { x: 1.2, z: 0.8 })]).effects).toEqual([{ type: "select", id: null }]);
  });

  it("previews a snapped, validated position while dragging and reports the raw drop", () => {
    const { effects } = run([
      ev("down", 100, 100, { x: 0, z: 0 }, "chip"),
      ev("move", 140, 100, { x: 0.33, z: 0.04 }),
      ev("up", 140, 100, { x: 0.33, z: 0.04 }),
    ]);
    expect(effects[0]).toEqual({ type: "select", id: "chip" });
    expect(effects[1]).toEqual({ type: "preview", preview: { id: "chip", position: { x: 0.3, z: 0 }, valid: true } });
    expect(effects).toContainEqual({ type: "move", id: "chip", position: { x: 0.33, z: 0.04 } });
    expect(effects[effects.length - 1]).toEqual({ type: "clearPreview" });
  });

  it("marks an overlapping or off-board preview invalid", () => {
    const overlap = run([ev("down", 100, 100, { x: 0, z: 0 }, "chip"), ev("move", 200, 100, { x: 0.7, z: 0 })]);
    expect(overlap.effects).toContainEqual({ type: "preview", preview: { id: "chip", position: { x: 0.7, z: 0 }, valid: false } });
    const offBoard = run([ev("down", 100, 100, { x: 0, z: 0 }, "chip"), ev("move", 100, 300, { x: 0, z: 0.9 })]);
    expect(offBoard.effects).toContainEqual({ type: "preview", preview: { id: "chip", position: { x: 0, z: 0.9 }, valid: false } });
  });

  it("uses the drag offset from the press point, not the part centre", () => {
    const { effects } = run([ev("down", 100, 100, { x: 0.2, z: 0.1 }, "chip"), ev("move", 160, 100, { x: 0.4, z: 0.1 })]);
    expect(effects[1]).toMatchObject({ preview: { position: { x: 0.2, z: 0 } } });
  });

  it("cancels a drag without sending a move", () => {
    const { state, effects } = run([ev("down", 100, 100, { x: 0, z: 0 }, "chip"), ev("move", 160, 100, { x: 0.3, z: 0 }), ev("cancel", 0, 0, null)]);
    expect(effects.some((e) => e.type === "move")).toBe(false);
    expect(effects[effects.length - 1]).toEqual({ type: "clearPreview" });
    expect(state).toBe(IDLE);
  });

  it("needs a larger travel for hand pinches before dragging", () => {
    const hand = run([ev("down", 100, 100, { x: 0, z: 0 }, "chip", "hand"), ev("move", 110, 100, { x: 0.05, z: 0 }, null, "hand"), ev("up", 110, 100, { x: 0.05, z: 0 }, null, "hand")]);
    expect(hand.effects).toEqual([{ type: "select", id: "chip" }]);
  });

  it("ignores a second input source while a gesture is active", () => {
    const { effects } = run([ev("down", 100, 100, { x: 0, z: 0 }, "chip"), ev("up", 0, 0, null, null, "hand"), ev("up", 100, 100, { x: 0, z: 0 })]);
    expect(effects).toEqual([{ type: "select", id: "chip" }]);
  });

  it("drops a drag whose part was deleted meanwhile", () => {
    let state: GestureState = IDLE;
    state = stepGesture(state, ev("down", 100, 100, { x: 0, z: 0 }, "chip"), parts).state;
    state = stepGesture(state, ev("move", 160, 100, { x: 0.3, z: 0 }), parts).state;
    const step = stepGesture(state, ev("up", 160, 100, { x: 0.3, z: 0 }), [sw]);
    expect(step.effects).toEqual([{ type: "clearPreview" }]);
  });
});

describe("ray picking", () => {
  it("intersects a plane at the given height", () => {
    expect(rayAtHeight([0, 2, 1], [0, -1, -0.5], 0)).toEqual({ x: 0, z: 0 });
    expect(rayAtHeight([0, 2, 0], [1, 0, 0], 0)).toBeNull();
    expect(rayAtHeight([0, 2, 0], [0, 1, 0], 0)).toBeNull();
  });

  it("hits a tall part tapped on its top under a slanted ray", () => {
    // Ray aimed at the chip's package top centre, coming from the viewer side.
    const top = pickHeight("AND");
    const origin: [number, number, number] = [0, top + 1, 0.8];
    const dir: [number, number, number] = [0, -1, -0.8];
    expect(pickAlongRay(origin, dir, [chip])?.id).toBe("chip");
    // The same ray tested only at the board surface would land 0.8 * (top - board) behind.
    const surface = rayAtHeight(origin, dir, BREADBOARD_TOP_Y)!;
    expect(surface.z).toBeLessThan(-0.1);
  });

  it("returns null when the ray misses every target", () => {
    expect(pickAlongRay([1.3, 2, 0.8], [0, -1, 0], parts)).toBeNull();
  });
});

describe("drag preview rendering", () => {
  it("draws only the dragged part (and its wires) at the preview position, without mutating props", () => {
    const circuit = {
      version: 1 as const,
      components: [chip, sw],
      connections: [{ id: "c1", from: { componentId: "sw", portId: "out" as const }, to: { componentId: "chip", portId: "in1" as const } }],
    };
    const shown = withPreview(circuit, { id: "chip", position: { x: 0.3, z: 0.2 } });
    expect(shown.components[0].position).toEqual({ x: 0.3, z: 0.2 });
    expect(shown.components[1]).toBe(sw);
    expect(circuit.components[0].position).toEqual({ x: 0, z: 0 });
    const empty = { ports: {}, unresolved: {}, connections: {}, leds: {}, errors: [] };
    expect(wireSpecs(shown, empty)[0].end).not.toEqual(wireSpecs(circuit, empty)[0].end);
    expect(withPreview(circuit, null)).toBe(circuit);
  });
});
