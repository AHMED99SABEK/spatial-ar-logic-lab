import { describe, expect, it } from "vitest";
import type {
  Bit,
  FreeLabCircuit,
  FreeLabComponent,
  FreeLabConnection,
  FreeLabGateType,
} from "../contracts";
import {
  GATE_FUNCTIONS,
  addConnection,
  analyzeCircuit,
  applyGate,
  evaluateFreeLab,
  removeComponent,
  removeConnection,
  validateConnection,
} from "./index";

// ── builders ─────────────────────────────────────────────────────────────
let n = 0;
const gate = (id: string, type: FreeLabGateType): FreeLabComponent => ({
  id, label: id, type, position: { x: (n++ % 5) * 0.1, z: 0 }, rotation: 0,
});
const sw = (id: string, value: Bit): FreeLabComponent => ({
  id, label: id, type: "SWITCH", position: { x: 0, z: 0 }, rotation: 0, value,
});
const led = (id: string): FreeLabComponent => ({ id, label: id, type: "LED", position: { x: 0, z: 0 }, rotation: 0 });
const wire = (id: string, from: string, to: string, port: "in1" | "in2" = "in1"): FreeLabConnection => ({
  id, from: { componentId: from, portId: "out" }, to: { componentId: to, portId: port },
});
const circuit = (components: FreeLabComponent[], connections: FreeLabConnection[] = []): FreeLabCircuit => ({
  version: 1, components, connections,
});

/** Half adder: A, B → XOR (Sum) and AND (Carry). */
function halfAdder(a: Bit, b: Bit): FreeLabCircuit {
  return circuit(
    [sw("A", a), sw("B", b), gate("xor", "XOR"), gate("and", "AND"), led("sum"), led("carry")],
    [
      wire("w1", "A", "xor", "in1"), wire("w2", "B", "xor", "in2"),
      wire("w3", "A", "and", "in1"), wire("w4", "B", "and", "in2"),
      wire("w5", "xor", "sum"), wire("w6", "and", "carry"),
    ]
  );
}

const TRUTH: Record<FreeLabGateType, (a: Bit, b: Bit) => Bit> = {
  AND: (a, b) => (a & b) as Bit,
  OR: (a, b) => (a | b) as Bit,
  NOT: (a) => (1 - a) as Bit,
  NAND: (a, b) => (1 - (a & b)) as Bit,
  NOR: (a, b) => (1 - (a | b)) as Bit,
  XOR: (a, b) => (a ^ b) as Bit,
  XNOR: (a, b) => (1 - (a ^ b)) as Bit,
};
const BITS: Bit[] = [0, 1];

describe("I1 gate truth tables (through the graph)", () => {
  for (const type of Object.keys(TRUTH) as FreeLabGateType[]) {
    it(`${type} matches its truth table`, () => {
      for (const a of BITS) {
        for (const b of type === "NOT" ? [0 as Bit] : BITS) {
          const parts = [sw("a", a), sw("b", b), gate("g", type), led("y")];
          const wires = [wire("wa", "a", "g", "in1"), wire("wy", "g", "y")];
          if (type !== "NOT") wires.push(wire("wb", "b", "g", "in2"));
          const ev = evaluateFreeLab(circuit(parts, wires));
          expect(ev.leds.y).toBe(TRUTH[type](a, b));
          expect(ev.errors).toEqual([]);
        }
      }
    });
  }

  it("GATE_FUNCTIONS and applyGate agree with the reference tables", () => {
    for (const type of Object.keys(TRUTH) as FreeLabGateType[]) {
      for (const a of BITS) for (const b of BITS) {
        expect(GATE_FUNCTIONS[type](a, b)).toBe(TRUTH[type](a, b));
        expect(applyGate(type, type === "NOT" ? [a] : [a, b])).toBe(TRUTH[type](a, b));
      }
    }
  });

  it("returns null when any required input is unresolved, never 0", () => {
    expect(applyGate("AND", [0, null])).toBeNull();
    expect(applyGate("OR", [1, null])).toBeNull();
    expect(applyGate("NOT", [null])).toBeNull();
    expect(applyGate("XOR", [])).toBeNull();
  });
});

describe("I1 half adder built from the graph", () => {
  const cases: Array<[Bit, Bit, Bit, Bit]> = [
    [0, 0, 0, 0],
    [0, 1, 1, 0],
    [1, 0, 1, 0],
    [1, 1, 0, 1],
  ];
  for (const [a, b, sum, carry] of cases) {
    it(`A=${a} B=${b} → Sum=${sum} Carry=${carry}`, () => {
      const ev = evaluateFreeLab(halfAdder(a, b));
      expect([ev.leds.sum, ev.leds.carry]).toEqual([sum, carry]);
      expect(ev.connections.w5).toBe(sum);
      expect(ev.connections.w6).toBe(carry);
      expect(ev.errors).toEqual([]);
    });
  }

  it("is independent of component and connection order and of geometry", () => {
    const base = halfAdder(1, 0);
    const shuffled: FreeLabCircuit = {
      ...base,
      components: [...base.components].reverse().map((c) => ({ ...c, position: { x: 1.1, z: -0.7 }, rotation: 3 })),
      connections: [...base.connections].reverse(),
    };
    const a = evaluateFreeLab(base);
    const b = evaluateFreeLab(shuffled);
    expect(b.leds).toEqual(a.leds);
    expect(b.ports).toEqual(a.ports);
  });
});

describe("I1 multi-stage, fan-out and multiple instances", () => {
  it("propagates NOT → NAND → OR across three stages", () => {
    // y = OR( NAND(NOT a, b), c )
    const build = (a: Bit, b: Bit, c: Bit) =>
      circuit(
        [sw("a", a), sw("b", b), sw("c", c), gate("n1", "NOT"), gate("g2", "NAND"), gate("g3", "OR"), led("y")],
        [
          wire("1", "a", "n1"), wire("2", "n1", "g2", "in1"), wire("3", "b", "g2", "in2"),
          wire("4", "g2", "g3", "in1"), wire("5", "c", "g3", "in2"), wire("6", "g3", "y"),
        ]
      );
    for (const a of BITS) for (const b of BITS) for (const c of BITS) {
      const expected = ((1 - ((1 - a) & b)) | c) as Bit;
      expect(evaluateFreeLab(build(a, b, c)).leds.y).toBe(expected);
    }
  });

  it("fans one output out to several inputs and LEDs", () => {
    const ev = evaluateFreeLab(
      circuit(
        [sw("s", 1), gate("x1", "XOR"), gate("x2", "XOR"), led("l1"), led("l2"), led("l3")],
        [
          wire("a", "s", "x1", "in1"), wire("b", "s", "x1", "in2"),
          wire("c", "s", "x2", "in1"), wire("d", "x1", "x2", "in2"),
          wire("e", "s", "l1"), wire("f", "x1", "l2"), wire("g", "x2", "l3"),
        ]
      )
    );
    expect(ev.leds).toEqual({ l1: 1, l2: 0, l3: 1 });
  });

  it("evaluates several copies of the same gate type independently", () => {
    const ev = evaluateFreeLab(
      circuit(
        [sw("s0", 0), sw("s1", 1), gate("n1", "NOT"), gate("n2", "NOT"), led("a"), led("b")],
        [wire("1", "s0", "n1"), wire("2", "s1", "n2"), wire("3", "n1", "a"), wire("4", "n2", "b")]
      )
    );
    expect([ev.leds.a, ev.leds.b]).toEqual([1, 0]);
  });
});

describe("I1 unresolved signals", () => {
  it("leaves floating inputs, their gates and LEDs null with reasons", () => {
    const ev = evaluateFreeLab(circuit([sw("s", 1), gate("g", "AND"), led("y"), led("lonely")], [
      wire("1", "s", "g", "in1"), wire("2", "g", "y"),
    ]));
    expect(ev.ports["g:in2"]).toBeNull();
    expect(ev.unresolved["g:in2"]).toBe("unconnected-input");
    expect(ev.ports["g:out"]).toBeNull();
    expect(ev.unresolved["g:out"]).toBe("upstream-unresolved");
    expect(ev.leds.y).toBeNull();
    expect(ev.leds.lonely).toBeNull();
    expect(ev.unresolved["lonely:in1"]).toBe("unconnected-input");
    expect(ev.connections["2"]).toBeNull();
    expect(ev.ports["s:out"]).toBe(1);
  });

  it("distinguishes LOW from unresolved", () => {
    const ev = evaluateFreeLab(circuit([sw("s", 0), led("y")], [wire("1", "s", "y")]));
    expect(ev.leds.y).toBe(0);
    expect(ev.unresolved["y:in1"]).toBeUndefined();
  });
});

describe("I1 structural validation", () => {
  it("reports duplicate component ids and unknown types without throwing", () => {
    const bad = circuit([sw("s", 1), sw("s", 0), { ...led("x"), type: "BUFFER" } as unknown as FreeLabComponent]);
    const codes = evaluateFreeLab(bad).errors.map((e) => e.code);
    expect(codes).toContain("duplicate-component-id");
    expect(codes).toContain("unknown-type");
  });

  it("rejects invalid ports, wrong direction, self-connection and a second driver", () => {
    const c = circuit([sw("s", 1), sw("t", 0), gate("g", "AND"), gate("n", "NOT"), led("y")], [wire("1", "s", "g", "in1")]);
    const code = (from: string, fp: "out" | "in1" | "in2", to: string, tp: "out" | "in1" | "in2") =>
      validateConnection(c, { componentId: from, portId: fp }, { componentId: to, portId: tp }).map((e) => e.code);
    expect(code("n", "out", "n", "in2")).toEqual(["unknown-port"]); // NOT has no in2
    expect(code("y", "out", "g", "in2")).toEqual(["unknown-port"]); // LED has no out
    expect(code("g", "in1", "y", "in1")).toEqual(["wrong-direction"]);
    expect(code("g", "out", "s", "out")).toEqual(["wrong-direction"]);
    expect(code("g", "out", "g", "in2")).toEqual(["self-connection"]);
    expect(code("t", "out", "g", "in1")).toEqual(["input-already-driven"]);
    expect(code("ghost", "out", "g", "in2")).toEqual(["unknown-component"]);
    expect(code("t", "out", "g", "in2")).toEqual([]);
  });

  it("rejects a connection that would close a feedback loop", () => {
    const c = circuit([sw("s", 1), gate("g1", "AND"), gate("g2", "OR")], [
      wire("1", "s", "g1", "in1"), wire("2", "g1", "g2", "in1"),
    ]);
    const r = addConnection(c, "3", { componentId: "g2", portId: "out" }, { componentId: "g1", portId: "in2" });
    expect(r).toMatchObject({ ok: false, errors: [{ code: "cycle" }] });
  });

  it("evaluates a circuit that already contains a cycle without throwing", () => {
    const ev = evaluateFreeLab(circuit([sw("s", 1), gate("g1", "AND"), gate("g2", "OR"), led("y")], [
      wire("1", "s", "g1", "in1"), wire("2", "g1", "g2", "in1"), wire("3", "g2", "g1", "in2"),
      wire("4", "s", "g2", "in2"), wire("5", "g2", "y"),
    ]));
    expect(ev.errors.find((e) => e.code === "cycle")?.componentIds).toEqual(expect.arrayContaining(["g1", "g2"]));
    expect(ev.ports["g1:out"]).toBeNull();
    expect(ev.unresolved["g1:out"]).toBe("cycle");
    expect(ev.leds.y).toBeNull();
    expect(ev.unresolved["y:in1"]).toBe("cycle");
  });

  it("keeps only the first driver of a doubly driven input and reports the rest", () => {
    const a = analyzeCircuit(circuit([sw("s", 1), sw("t", 0), led("y")], [wire("1", "s", "y"), wire("2", "t", "y")]));
    expect(a.validConnections.map((c) => c.id)).toEqual(["1"]);
    expect(a.errors).toMatchObject([{ code: "input-already-driven", connectionId: "2" }]);
  });

  it("handles ids that collide with Object.prototype keys", () => {
    const ev = evaluateFreeLab(circuit([sw("__proto__", 1), led("constructor")], [wire("toString", "__proto__", "constructor")]));
    expect(ev.leds.constructor).toBe(1);
    expect(ev.connections.toString).toBe(1);
    expect(Object.getPrototypeOf(ev.leds)).toBeNull();
  });

  it("stays total on malformed input", () => {
    expect(() => evaluateFreeLab({ version: 1, components: null, connections: undefined } as never)).not.toThrow();
    expect(() =>
      evaluateFreeLab(circuit([sw("s", 1)], [{ id: "x" } as unknown as FreeLabConnection]))
    ).not.toThrow();
  });
});

describe("I1 graph mutations", () => {
  it("adds a valid connection and changes the evaluation", () => {
    const c = circuit([sw("s", 1), led("y")]);
    const r = addConnection(c, "w", { componentId: "s", portId: "out" }, { componentId: "y", portId: "in1" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(evaluateFreeLab(r.circuit).leds.y).toBe(1);
    expect(c.connections).toEqual([]); // the input circuit is untouched
  });

  it("rejects a duplicate connection id and leaves the circuit unchanged", () => {
    const c = halfAdder(1, 1);
    const before = structuredClone(c);
    const r = addConnection(c, "w1", { componentId: "B", portId: "out" }, { componentId: "carry", portId: "in1" });
    expect(r).toMatchObject({ ok: false, errors: [{ code: "duplicate-connection-id" }] });
    expect(c).toEqual(before);
  });

  it("removing a connection immediately changes the evaluation", () => {
    const r = removeConnection(halfAdder(1, 1), "w6");
    expect(r.ok).toBe(true);
    if (r.ok) expect(evaluateFreeLab(r.circuit).leds.carry).toBeNull();
    expect(removeConnection(halfAdder(0, 0), "nope")).toMatchObject({ ok: false, errors: [{ code: "unknown-connection" }] });
  });

  it("deleting a component removes every incident connection", () => {
    const r = removeComponent(halfAdder(1, 0), "A");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.circuit.components.map((c) => c.id)).not.toContain("A");
    expect(r.circuit.connections.map((c) => c.id)).toEqual(["w2", "w4", "w5", "w6"]);
    const ev = evaluateFreeLab(r.circuit);
    expect(ev.errors).toEqual([]);
    expect(ev.leds.sum).toBeNull();
    expect(removeComponent(halfAdder(0, 0), "ghost")).toMatchObject({ ok: false });
  });
});
