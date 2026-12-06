/**
 * Batch J3 — local, state-aware component explanations (owner: Member B).
 *
 * Pure: builds translation keys + values from the circuit and the engine's
 * evaluation. It NEVER computes a gate output — it reads the evaluated
 * signal and picks the sentence that matches it. Offline, no tutor/Worker
 * call; the text lives in src/i18n (EN + BM).
 */
import {
  PORTS,
  isGateType,
  portKey,
  type ComponentId,
  type FreeLabCircuit,
  type FreeLabEvaluation,
  type InputPortId,
  type Signal,
} from "../contracts";
import { signalAt } from "../state";

/** A value that is itself a translation key (resolved before interpolation). */
export interface KeyRef {
  readonly key: string;
}
export type LineValue = string | number | KeyRef;

export interface Line {
  readonly key: string;
  readonly values?: Readonly<Record<string, LineValue>>;
}

export interface Explanation {
  readonly componentId: ComponentId;
  readonly label: string;
  readonly typeKey: string;
  readonly what: Line;
  readonly rule: Line;
  /** What the part is doing right now, from the evaluation. */
  readonly now: Line;
  /** Where each input comes from (empty for switches). */
  readonly inputs: readonly Line[];
  /** Where the output goes (empty for LEDs). */
  readonly feeds: readonly Line[];
}

const shortSignal = (s: Signal): KeyRef => ({
  key: s === 1 ? "freeLab.signal.short.high" : s === 0 ? "freeLab.signal.short.low" : "freeLab.signal.short.unresolved",
});
const portRef = (p: string): KeyRef => ({ key: `freeLab.ports.${p}` });

/** Explanation for one component, or null if it is not on the board. */
export function explainComponent(
  circuit: FreeLabCircuit,
  evaluation: FreeLabEvaluation,
  id: ComponentId
): Explanation | null {
  const c = circuit.components.find((x) => x.id === id);
  if (!c) return null;
  const labelOf = new Map(circuit.components.map((x) => [x.id, x.label] as const));
  const inputs = PORTS[c.type].inputs;
  const single = inputs.length === 1;

  const inputLines: Line[] = inputs.map((p, i): Line => {
    const conn = circuit.connections.find((k) => k.to.componentId === id && k.to.portId === p);
    if (!conn) return { key: single ? "freeLab.explain.inputNoneSingle" : "freeLab.explain.inputNone", values: { n: i + 1 } };
    return {
      key: single ? "freeLab.explain.inputFromSingle" : "freeLab.explain.inputFrom",
      values: {
        n: i + 1,
        source: labelOf.get(conn.from.componentId) ?? conn.from.componentId,
        signal: shortSignal(signalAt(evaluation, conn.from.componentId, "out")),
      },
    };
  });

  const feedLines: Line[] = [];
  if (PORTS[c.type].outputs.length > 0) {
    const outgoing = circuit.connections.filter((k) => k.from.componentId === id);
    if (outgoing.length === 0) feedLines.push({ key: "freeLab.explain.feedsNone" });
    for (const k of outgoing) {
      feedLines.push({
        key: "freeLab.explain.feeds",
        values: { target: labelOf.get(k.to.componentId) ?? k.to.componentId, port: portRef(k.to.portId) },
      });
    }
  }

  return {
    componentId: id,
    label: c.label,
    typeKey: `freeLab.types.${c.type}`,
    what: { key: `freeLab.explain.what.${c.type}` },
    rule: { key: `freeLab.explain.rule.${c.type}` },
    now: nowLine(evaluation, id, c.type, inputs),
    inputs: inputLines,
    feeds: feedLines,
  };
}

function nowLine(
  evaluation: FreeLabEvaluation,
  id: ComponentId,
  type: FreeLabCircuit["components"][number]["type"],
  inputs: readonly InputPortId[]
): Line {
  if (type === "SWITCH") {
    return { key: "freeLab.explain.now.switch", values: { signal: shortSignal(signalAt(evaluation, id, "out")) } };
  }
  const reasonOf = (p: InputPortId) =>
    Object.prototype.hasOwnProperty.call(evaluation.unresolved, portKey({ componentId: id, portId: p }))
      ? evaluation.unresolved[portKey({ componentId: id, portId: p })]
      : undefined;

  if (type === "LED") {
    const s = signalAt(evaluation, id, "in1");
    if (s === 1) return { key: "freeLab.explain.now.ledOn" };
    if (s === 0) return { key: "freeLab.explain.now.ledOff" };
    return { key: reasonOf("in1") === "unconnected-input" ? "freeLab.explain.now.ledUnconnected" : "freeLab.explain.now.ledUpstream" };
  }

  const out = signalAt(evaluation, id, "out");
  if (out === 0 || out === 1) {
    if (!isGateType(type)) return { key: "freeLab.explain.now.upstream" };
    return {
      key: "freeLab.explain.now.gate",
      values: { signal: shortSignal(out), reason: { key: `freeLab.explain.why.${type}.${out === 1 ? "high" : "low"}` } },
    };
  }
  const floating = inputs.find((p) => reasonOf(p) === "unconnected-input");
  if (floating) {
    return { key: "freeLab.explain.now.unconnected", values: { port: portRef(floating) } };
  }
  const inLoop =
    evaluation.unresolved[portKey({ componentId: id, portId: "out" })] === "cycle" ||
    inputs.some((p) => reasonOf(p) === "cycle");
  return { key: inLoop ? "freeLab.explain.now.cycle" : "freeLab.explain.now.upstream" };
}
