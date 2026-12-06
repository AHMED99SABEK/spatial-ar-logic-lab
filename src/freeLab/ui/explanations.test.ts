import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { en } from "../../i18n/en";
import { ms } from "../../i18n/ms";
import {
  FREE_LAB_COMPONENT_TYPES,
  FREE_LAB_GATE_TYPES,
  type Bit,
  type FreeLabCircuit,
  type FreeLabComponent,
  type FreeLabConnection,
  type FreeLabGateType,
} from "../contracts";
import { evaluateFreeLab } from "../engine";
import { useFreeLabStore } from "../state";
import { explainComponent, type Explanation, type Line } from "./explanations";

const sw = (id: string, value: Bit): FreeLabComponent => ({ id, label: id.toUpperCase(), type: "SWITCH", position: { x: 0, z: 0 }, rotation: 0, value });
const part = (id: string, type: FreeLabComponent["type"]): FreeLabComponent =>
  ({ id, label: id.toUpperCase(), type, position: { x: 0, z: 0 }, rotation: 0 }) as FreeLabComponent;
const wire = (id: string, from: string, to: string, port: "in1" | "in2" = "in1"): FreeLabConnection => ({
  id, from: { componentId: from, portId: "out" }, to: { componentId: to, portId: port },
});
const circuit = (components: FreeLabComponent[], connections: FreeLabConnection[] = []): FreeLabCircuit => ({
  version: 1, components, connections,
});
const explain = (c: FreeLabCircuit, id: string) => explainComponent(c, evaluateFreeLab(c), id)!;

function resolve(dict: unknown, path: string): unknown {
  let node: unknown = dict;
  for (const seg of path.split(".")) {
    if (typeof node !== "object" || node === null || !(seg in node)) return undefined;
    node = (node as Record<string, unknown>)[seg];
  }
  return node;
}
function allKeys(e: Explanation): string[] {
  const lines: Line[] = [e.what, e.rule, e.now, ...e.inputs, ...e.feeds];
  const keys = [e.typeKey, ...lines.map((l) => l.key)];
  for (const l of lines) {
    for (const v of Object.values(l.values ?? {})) if (typeof v === "object") keys.push(v.key);
  }
  return keys;
}

describe("J3 explanation for every part type", () => {
  for (const type of FREE_LAB_COMPONENT_TYPES) {
    it(`${type}: what, rule and current state resolve in EN and BM`, () => {
      const e = explain(circuit([part("p", type)]), "p");
      expect(e.what.key).toBe(`freeLab.explain.what.${type}`);
      expect(e.rule.key).toBe(`freeLab.explain.rule.${type}`);
      for (const key of allKeys(e)) {
        expect(typeof resolve(en, key), `en ${key}`).toBe("string");
        expect(typeof resolve(ms, key), `ms ${key}`).toBe("string");
      }
    });
  }

  it("returns null for a part that is not on the board", () => {
    expect(explainComponent(circuit([]), evaluateFreeLab(circuit([])), "ghost")).toBeNull();
  });
});

describe("J3 state-aware sentence follows the evaluated output", () => {
  for (const type of FREE_LAB_GATE_TYPES) {
    it(`${type}: the reason matches the engine's output for every input row`, () => {
      for (const a of [0, 1] as Bit[]) {
        for (const b of (type === "NOT" ? [0] : [0, 1]) as Bit[]) {
          const wires = [wire("1", "a", "g", "in1")];
          if (type !== "NOT") wires.push(wire("2", "b", "g", "in2"));
          const c = circuit([sw("a", a), sw("b", b), part("g", type as FreeLabGateType)], wires);
          const out = evaluateFreeLab(c).ports["g:out"];
          const e = explain(c, "g");
          const level = out === 1 ? "high" : "low";
          expect(e.now).toEqual({
            key: "freeLab.explain.now.gate",
            values: { signal: { key: `freeLab.signal.short.${level}` }, reason: { key: `freeLab.explain.why.${type}.${level}` } },
          });
        }
      }
    });
  }

  it("names the floating input when a gate is unresolved", () => {
    const e = explain(circuit([sw("a", 1), part("g", "AND")], [wire("1", "a", "g", "in1")]), "g");
    expect(e.now).toEqual({ key: "freeLab.explain.now.unconnected", values: { port: { key: "freeLab.ports.in2" } } });
    expect(e.inputs.map((l) => l.key)).toEqual(["freeLab.explain.inputFrom", "freeLab.explain.inputNone"]);
  });

  it("says when a gate is unresolved because an upstream part is", () => {
    const c = circuit([part("n1", "NOT"), part("n2", "NOT")], [wire("1", "n1", "n2")]);
    expect(explain(c, "n2").now.key).toBe("freeLab.explain.now.upstream");
    expect(explain(c, "n1").now.key).toBe("freeLab.explain.now.unconnected");
  });

  it("says when a gate is in a loop", () => {
    const c = circuit([sw("s", 1), part("g1", "AND"), part("g2", "OR")], [
      wire("1", "s", "g1", "in1"), wire("2", "g1", "g2", "in1"), wire("3", "g2", "g1", "in2"), wire("4", "s", "g2", "in2"),
    ]);
    expect(explain(c, "g1").now.key).toBe("freeLab.explain.now.cycle");
  });

  it("describes switches and every LED state", () => {
    const on = circuit([sw("s", 1), part("l", "LED")], [wire("1", "s", "l")]);
    expect(explain(on, "s").now).toEqual({ key: "freeLab.explain.now.switch", values: { signal: { key: "freeLab.signal.short.high" } } });
    expect(explain(on, "l").now.key).toBe("freeLab.explain.now.ledOn");
    const off = circuit([sw("s", 0), part("l", "LED")], [wire("1", "s", "l")]);
    expect(explain(off, "l").now.key).toBe("freeLab.explain.now.ledOff");
    expect(explain(circuit([part("l", "LED")]), "l").now.key).toBe("freeLab.explain.now.ledUnconnected");
    const upstream = circuit([part("n", "NOT"), part("l", "LED")], [wire("1", "n", "l")]);
    expect(explain(upstream, "l").now.key).toBe("freeLab.explain.now.ledUpstream");
  });

  it("lists where inputs come from and every place the output feeds", () => {
    const c = circuit([sw("a", 1), part("x", "XOR"), part("l1", "LED"), part("l2", "LED")], [
      wire("1", "a", "x", "in1"), wire("2", "a", "l1"), wire("3", "a", "l2"),
    ]);
    const s = explain(c, "a");
    expect(s.inputs).toEqual([]);
    expect(s.feeds.map((l) => l.values?.target)).toEqual(["X", "L1", "L2"]);
    expect(explain(c, "l1").feeds).toEqual([]);
    expect(explain(c, "l1").inputs).toEqual([
      { key: "freeLab.explain.inputFromSingle", values: { n: 1, source: "A", signal: { key: "freeLab.signal.short.high" } } },
    ]);
    expect(explain(circuit([part("x", "XOR")]), "x").feeds).toEqual([{ key: "freeLab.explain.feedsNone" }]);
  });
});

describe("J3 stale explanations", () => {
  const S = () => useFreeLabStore.getState();
  beforeEach(() => S().reset());

  it("closes when the explained part is deleted or the board is reset", () => {
    const r = S().addComponent("AND");
    const id = r.accepted && "componentId" in r ? r.componentId! : "";
    S().inspect(id);
    expect(S().inspectedId).toBe(id);
    S().deleteComponent(id);
    expect(S().inspectedId).toBeNull();
    const r2 = S().addComponent("OR");
    S().inspect(r2.accepted && "componentId" in r2 ? r2.componentId! : "");
    S().reset();
    expect(S().inspectedId).toBeNull();
  });

  it("closes when a different part is selected, stays open for the same part", () => {
    const a = S().addComponent("AND");
    const b = S().addComponent("LED");
    const ida = a.accepted && "componentId" in a ? a.componentId! : "";
    const idb = b.accepted && "componentId" in b ? b.componentId! : "";
    S().select(ida);
    S().inspect(ida);
    S().select(ida);
    expect(S().inspectedId).toBe(ida);
    S().select(idb);
    expect(S().inspectedId).toBeNull();
  });

  it("ignores an inspect request for a part that does not exist", () => {
    S().inspect("ghost");
    expect(S().inspectedId).toBeNull();
  });
});

describe("J3 stays local", () => {
  it("does not import the AI tutor, its client or the Worker", () => {
    for (const f of ["explanations.ts", "ExplanationCard.tsx"]) {
      const src = readFileSync(join(__dirname, f), "utf8");
      expect(src).not.toMatch(/services\/|TutorClient|tutorValidation|worker\/|fetch\(/);
    }
  });
});
