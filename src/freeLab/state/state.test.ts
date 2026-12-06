import { beforeEach, describe, expect, it } from "vitest";
import { useAppStore } from "../../store/useAppStore";
import { FREE_LAB_COMPONENT_TYPES, validatePlacement, type FreeLabComponent } from "../contracts";
import {
  connectionRows,
  destinationOptions,
  findFreeCell,
  preferredSlots,
  sourceOptions,
  useFreeLabStore,
} from "./index";

const S = () => useFreeLabStore.getState();
const comp = (id: string) => S().model.circuit.components.find((c) => c.id === id)!;
const out = (componentId: string) => ({ componentId, portId: "out" as const });
const inp = (componentId: string, portId: "in1" | "in2" = "in1") => ({ componentId, portId });
const add = (type: FreeLabComponent["type"]) => {
  const r = S().addComponent(type);
  if (!r.accepted || !r.componentId) throw new Error(`add ${type} failed`);
  return r.componentId;
};

beforeEach(() => S().reset());

describe("I2 component creation", () => {
  it("adds every type, in any order, with multiple copies and stable labels", () => {
    const ids = [...FREE_LAB_COMPONENT_TYPES].reverse().map(add);
    const x2 = add("XOR");
    expect(S().model.circuit.components).toHaveLength(10);
    expect(comp(x2).label).toBe("XOR 2");
    expect(comp(ids[0]).label).toBe("LED 1");
    S().deleteComponent(ids[ids.length - 1]); // the first AND... (reversed order: last is AND)
    expect(comp(add("AND")).label).toBe("AND 2"); // never renumbered or reused
  });

  it("auto-places each new part on a legal, non-overlapping grid cell", () => {
    for (const t of ["XOR", "AND", "SWITCH", "SWITCH", "LED", "LED"] as const) add(t);
    const parts = S().model.circuit.components;
    for (const c of parts) expect(validatePlacement(c, parts)).toEqual({ ok: true });
    const sw = parts.filter((c) => c.type === "SWITCH");
    const led = parts.filter((c) => c.type === "LED");
    expect(Math.max(...sw.map((c) => c.position.x))).toBeLessThan(Math.min(...led.map((c) => c.position.x)));
  });

  it("lays a half adder out in readable lanes: switches left, chips in the middle, LEDs right", () => {
    const ids = (["XOR", "AND", "SWITCH", "SWITCH", "LED", "LED"] as const).map(add);
    expect(ids.map((id) => comp(id).position)).toEqual([
      { x: -0.4, z: -0.4 }, { x: -0.4, z: 0.4 },
      { x: -1.2, z: -0.4 }, { x: -1.2, z: 0.4 },
      { x: 1.2, z: -0.4 }, { x: 1.2, z: 0.4 },
    ]);
  });

  it("keeps every preferred slot legal together and rotatable in place", () => {
    const all: FreeLabComponent[] = [];
    for (const type of ["SWITCH", "AND", "LED"] as const) {
      for (const [i, position] of preferredSlots(type).entries()) {
        all.push({ id: `${type}${i}`, label: "x", type, position, rotation: 0 } as FreeLabComponent);
      }
    }
    for (const c of all) {
      expect(validatePlacement(c, all)).toEqual({ ok: true });
      expect(validatePlacement({ ...c, rotation: 1 }, [])).toEqual({ ok: true });
    }
  });

  it("falls back to scanning, turning chips if needed, once the preferred slots are taken", () => {
    for (let i = 0; i < 8; i++) add("NOT");
    const parts = S().model.circuit.components;
    expect(parts).toHaveLength(8);
    for (const c of parts) expect(validatePlacement(c, parts)).toEqual({ ok: true });
  });

  it("selects the new part", () => {
    const id = add("NOT");
    expect(S().selectedId).toBe(id);
  });

  it("enforces the 12-component limit without mutating", () => {
    for (let i = 0; i < 12; i++) add(i % 2 ? "LED" : "SWITCH");
    const before = S().model;
    expect(S().addComponent("AND")).toMatchObject({ accepted: false, errors: [{ code: "component-limit" }] });
    expect(S().model).toBe(before);
  });

  it("reports a full board when no legal cell remains", () => {
    const chips: FreeLabComponent[] = [];
    for (const z of [-0.6, -0.2, 0.2, 0.6]) {
      for (const x of [-1.0, -0.3, 0.4, 1.0]) {
        chips.push({ id: `${x},${z}`, label: "x", type: "AND", position: { x, z }, rotation: 0 });
      }
    }
    expect(findFreeCell("AND", chips)).toBeNull();
    expect(findFreeCell("AND", [])).not.toBeNull();
  });
});

describe("I2 move, rotate, toggle", () => {
  it("snaps moves to the grid and rejects overlaps against the LATEST state", () => {
    const a = add("AND");
    const b = add("OR");
    expect(S().moveComponent(a, { x: 0.54, z: 0.01 })).toEqual({ accepted: true });
    expect(comp(a).position).toEqual({ x: 0.5, z: 0 });
    // Two intents in the same tick: the second must see the first's result.
    const before = comp(b).position;
    expect(S().moveComponent(b, { x: 0.6, z: 0 })).toMatchObject({ accepted: false, errors: [{ code: "overlap" }] });
    expect(comp(b).position).toEqual(before);
    expect(S().lastErrors[0].code).toBe("overlap");
  });

  it("rejects off-board and non-finite moves", () => {
    const a = add("AND");
    expect(S().moveComponent(a, { x: 1.3, z: 0 })).toMatchObject({ accepted: false, errors: [{ code: "out-of-bounds" }] });
    expect(S().moveComponent(a, { x: Number.NaN, z: 0 })).toMatchObject({ accepted: false, errors: [{ code: "invalid-position" }] });
    expect(S().moveComponent("ghost", { x: 0, z: 0 })).toMatchObject({ accepted: false, errors: [{ code: "unknown-component" }] });
  });

  it("nudges and rotates with validation; geometry does not re-evaluate", () => {
    const a = add("XOR"); // alone at the centre: room to rotate
    const evaluation = S().model.evaluation;
    const p = comp(a).position;
    expect(S().nudgeComponent(a, 0.1, 0)).toEqual({ accepted: true });
    expect(comp(a).position.x).toBeCloseTo(p.x + 0.1);
    expect(S().rotateBy(a, 1)).toEqual({ accepted: true });
    expect(comp(a).rotation).toBe(1);
    expect(S().rotateBy(a, -1)).toEqual({ accepted: true });
    expect(comp(a).rotation).toBe(0);
    expect(S().rotateComponent(a, 5 as never)).toMatchObject({ accepted: false, errors: [{ code: "invalid-rotation" }] });
    expect(S().model.evaluation).toBe(evaluation);
  });

  it("toggles only switches", () => {
    const s = add("SWITCH");
    const l = add("LED");
    S().connect(out(s), inp(l));
    expect(S().model.evaluation.leds[l]).toBe(0);
    expect(S().toggleSwitch(s)).toEqual({ accepted: true });
    expect(S().model.evaluation.leds[l]).toBe(1);
    expect(S().toggleSwitch(l)).toMatchObject({ accepted: false });
  });
});

describe("I2 connections and deletion", () => {
  it("connects, lists and removes wires; invalid requests leave the circuit intact", () => {
    const s = add("SWITCH");
    const n = add("NOT");
    const l = add("LED");
    expect(S().connect(out(s), inp(n))).toEqual({ accepted: true });
    expect(S().connect(out(n), inp(l))).toEqual({ accepted: true });
    expect(S().model.evaluation.leds[l]).toBe(1);
    const before = S().model;
    expect(S().connect(out(s), inp(l))).toMatchObject({ accepted: false, errors: [{ code: "input-already-driven" }] });
    expect(S().connect(inp(n) as never, inp(l) as never)).toMatchObject({ accepted: false, errors: [{ code: "wrong-direction" }] });
    expect(S().connect(out(n), inp(n))).toMatchObject({ accepted: false, errors: [{ code: "self-connection" }] });
    expect(S().model).toBe(before);
    const rows = connectionRows(S().model.circuit, S().model.evaluation);
    expect(rows.map((r) => `${r.fromLabel}->${r.toLabel}:${r.signal}`)).toEqual(["SW 1->NOT 1:0", "NOT 1->LED 1:1"]);
    expect(S().disconnect(rows[1].id)).toEqual({ accepted: true });
    expect(S().model.evaluation.leds[l]).toBeNull();
  });

  it("deleting a part removes its wires and clears stale selection, inspection and connect source", () => {
    const s = add("SWITCH");
    const l = add("LED");
    S().connect(out(s), inp(l));
    S().select(s);
    S().inspect(s);
    S().setConnectSource(out(s));
    expect(S().deleteComponent(s)).toEqual({ accepted: true });
    expect(S().model.circuit.connections).toEqual([]);
    expect(S().selectedId).toBeNull();
    expect(S().inspectedId).toBeNull();
    expect(S().connectSource).toBeNull();
    expect(S().model.evaluation.leds[l]).toBeNull();
  });

  it("offers sources and destinations with taken inputs flagged", () => {
    const s = add("SWITCH");
    const g = add("AND");
    S().connect(out(s), inp(g, "in1"));
    expect(sourceOptions(S().model.circuit).map((o) => o.componentLabel)).toEqual(["SW 1", "AND 1"]);
    const dests = destinationOptions(S().model.circuit, g);
    expect(dests).toEqual([]);
    const all = destinationOptions(S().model.circuit);
    expect(all.map((o) => [o.portId, o.taken])).toEqual([["in1", true], ["in2", false]]);
  });

  it("reset clears everything and restarts numbering", () => {
    add("XOR");
    S().reset();
    expect(S().model.circuit.components).toEqual([]);
    expect(comp(add("XOR")).label).toBe("XOR 1");
  });
});

describe("I2 half adder built through the store (XOR first)", () => {
  it("produces Sum/Carry for all four input rows", () => {
    const xor = add("XOR");
    const and = add("AND");
    const a = add("SWITCH");
    const b = add("SWITCH");
    const sum = add("LED");
    const carry = add("LED");
    for (const [from, to] of [
      [out(a), inp(xor, "in1")], [out(b), inp(xor, "in2")],
      [out(a), inp(and, "in1")], [out(b), inp(and, "in2")],
      [out(xor), inp(sum)], [out(and), inp(carry)],
    ] as const) {
      expect(S().connect(from, to)).toEqual({ accepted: true });
    }
    const row = () => [S().model.evaluation.leds[sum], S().model.evaluation.leds[carry]];
    expect(row()).toEqual([0, 0]); // A=0 B=0
    S().toggleSwitch(b);
    expect(row()).toEqual([1, 0]); // A=0 B=1
    S().toggleSwitch(a);
    S().toggleSwitch(b);
    expect(row()).toEqual([1, 0]); // A=1 B=0
    S().toggleSwitch(b);
    expect(row()).toEqual([0, 1]); // A=1 B=1
    // Moving and rotating connected parts keeps the result.
    expect(S().moveComponent(xor, { x: 0.3, z: 0.5 })).toEqual({ accepted: true });
    expect(S().rotateBy(xor, 1)).toEqual({ accepted: true });
    expect(row()).toEqual([0, 1]);
    expect(connectionRows(S().model.circuit, S().model.evaluation).map((r) => r.signal)).toEqual([1, 1, 1, 1, 0, 1]);
  });
});

describe("I2 Guided Lab isolation", () => {
  it("never touches the guided store", () => {
    const guided = useAppStore.getState();
    const snapshot = {
      sockets: guided.sockets,
      inputA: guided.inputA,
      inputB: guided.inputB,
      lessonPhase: guided.lessonPhase,
      labMode: guided.labMode,
    };
    const s = add("SWITCH");
    const l = add("LED");
    S().connect(out(s), inp(l));
    S().toggleSwitch(s);
    S().reset();
    const after = useAppStore.getState();
    expect({
      sockets: after.sockets,
      inputA: after.inputA,
      inputB: after.inputB,
      lessonPhase: after.lessonPhase,
      labMode: after.labMode,
    }).toEqual(snapshot);
  });
});
