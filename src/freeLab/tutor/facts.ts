/**
 * L2 — circuit facts for the Free Lab tutor (owner: Member B). Pure.
 *
 * Recomputes every signal of a validated tutor snapshot with the one
 * authoritative engine (`evaluateFreeLab`) and lays the result out as
 * plain facts: what each part receives and outputs, which inputs have no
 * wire, which LEDs are on, off or unresolved and why, and a Boolean
 * expression per LED. The Worker puts these facts in the live tutor's
 * prompt; the local fallback explains from the same facts. Signals are
 * words ("HIGH", "LOW", "UNRESOLVED"), so an unresolved value can never be
 * read as LOW.
 */
import type { FreeLabTutorRequest } from "../../types/tutor";
import { PORTS, isGateType, portKey } from "../contracts/ports";
import type {
  ComponentId,
  FreeLabCircuit,
  FreeLabComponent,
  FreeLabComponentType,
  FreeLabEvaluation,
  InputPortId,
  Signal,
  UnresolvedReason,
} from "../contracts/types";
import { evaluateFreeLab } from "../engine/evaluate";
import { fromTutorCircuit } from "./request";

export type SignalWord = "HIGH" | "LOW" | "UNRESOLVED";

export const signalWord = (s: Signal | undefined): SignalWord => (s === 1 ? "HIGH" : s === 0 ? "LOW" : "UNRESOLVED");

export interface InputFact {
  readonly port: InputPortId;
  /** Label of the driving part, or null when the input has no wire. */
  readonly from: string | null;
  readonly signal: SignalWord;
  readonly reason?: UnresolvedReason;
}

export interface PartFact {
  readonly id: ComponentId;
  readonly label: string;
  readonly type: FreeLabComponentType;
  /** Switch position (switches only). */
  readonly switchValue?: SignalWord;
  readonly inputs: readonly InputFact[];
  /** Output signal (absent for LEDs). */
  readonly output?: SignalWord;
  readonly outputReason?: UnresolvedReason;
  /** "LABEL input N" targets this part's output drives. */
  readonly feeds: readonly string[];
  /** LEDs only. */
  readonly led?: "ON" | "OFF" | "UNRESOLVED";
}

export interface LedFact {
  readonly label: string;
  readonly state: "ON" | "OFF" | "UNRESOLVED";
  readonly reason?: UnresolvedReason;
  /** Label of the part driving the LED, or null. */
  readonly drivenBy: string | null;
  /** Boolean expression of what the LED shows, e.g. "(SW 1 XOR SW 2)"; "?" marks a missing wire. */
  readonly expression: string;
}

export interface CircuitFacts {
  readonly empty: boolean;
  readonly counts: { readonly parts: number; readonly wires: number; readonly switches: number; readonly leds: number; readonly gates: number };
  readonly parts: readonly PartFact[];
  readonly leds: readonly LedFact[];
  /** e.g. "AND 1 input 2". */
  readonly unconnectedInputs: readonly string[];
  /** Gates and switches whose output drives nothing. */
  readonly unusedOutputs: readonly string[];
  /** Labels of parts whose output is unresolved. */
  readonly unresolvedOutputs: readonly string[];
  readonly selected: PartFact | null;
  /** Recognised textbook blocks (currently half adders). */
  readonly patterns: readonly HalfAdderPattern[];
}

/** An XOR and an AND fed by the same two signals: sum and carry of a half adder. */
export interface HalfAdderPattern {
  readonly kind: "half-adder";
  readonly sum: string;
  readonly carry: string;
  readonly inputs: readonly [string, string];
}

const portNumber = (p: InputPortId) => (p === "in1" ? 1 : 2);

/** Facts for a validated snapshot (the engine recomputes all signals). */
export function describeFreeLabCircuit(request: Pick<FreeLabTutorRequest, "circuit" | "selectedId">): CircuitFacts {
  const circuit = fromTutorCircuit(request.circuit);
  return describeCircuit(circuit, evaluateFreeLab(circuit), request.selectedId ?? null);
}

export function describeCircuit(circuit: FreeLabCircuit, evaluation: FreeLabEvaluation, selectedId: ComponentId | null): CircuitFacts {
  const byId = new Map(circuit.components.map((c) => [c.id, c] as const));
  const signal = (id: ComponentId, port: "in1" | "in2" | "out"): Signal => {
    const key = portKey({ componentId: id, portId: port });
    return Object.prototype.hasOwnProperty.call(evaluation.ports, key) ? (evaluation.ports[key] ?? null) : null;
  };
  const reason = (id: ComponentId, port: "in1" | "in2" | "out"): UnresolvedReason | undefined => {
    const key = portKey({ componentId: id, portId: port });
    return Object.prototype.hasOwnProperty.call(evaluation.unresolved, key) ? evaluation.unresolved[key] : undefined;
  };
  const driverOf = (id: ComponentId, port: InputPortId) =>
    circuit.connections.find((k) => k.to.componentId === id && k.to.portId === port);

  const parts: PartFact[] = circuit.components.map((c) => {
    const inputs: InputFact[] = PORTS[c.type].inputs.map((p) => {
      const k = driverOf(c.id, p);
      const s = signal(c.id, p);
      const r = s === null ? reason(c.id, p) : undefined;
      return { port: p, from: k ? (byId.get(k.from.componentId)?.label ?? null) : null, signal: signalWord(s), ...(r ? { reason: r } : {}) };
    });
    const hasOutput = PORTS[c.type].outputs.length > 0;
    const out = hasOutput ? signal(c.id, "out") : undefined;
    const outReason = hasOutput && out === null ? reason(c.id, "out") : undefined;
    const feeds = circuit.connections
      .filter((k) => k.from.componentId === c.id)
      .map((k) => `${byId.get(k.to.componentId)?.label ?? "?"} input ${portNumber(k.to.portId as InputPortId)}`);
    const ledSignal = c.type === "LED" ? signal(c.id, "in1") : undefined;
    return {
      id: c.id,
      label: c.label,
      type: c.type,
      ...(c.type === "SWITCH" ? { switchValue: signalWord(c.value) } : {}),
      inputs,
      ...(hasOutput ? { output: signalWord(out) } : {}),
      ...(outReason ? { outputReason: outReason } : {}),
      feeds,
      ...(c.type === "LED" ? { led: ledSignal === 1 ? "ON" : ledSignal === 0 ? "OFF" : "UNRESOLVED" } : {}),
    } as PartFact;
  });

  // Boolean expression of a part's output, traced back to switches.
  const expression = (id: ComponentId, depth = 0): string => {
    const c = byId.get(id);
    if (!c || depth > 16) return "?";
    if (c.type === "SWITCH") return c.label;
    const args = PORTS[c.type].inputs.map((p) => {
      const k = driverOf(id, p);
      return k ? expression(k.from.componentId, depth + 1) : "?";
    });
    if (c.type === "LED") return args[0] ?? "?";
    if (c.type === "NOT") return `NOT ${args[0]}`;
    return `(${args[0]} ${c.type} ${args[1]})`;
  };

  const leds: LedFact[] = parts
    .filter((p) => p.type === "LED")
    .map((p) => {
      const input = p.inputs[0];
      return {
        label: p.label,
        state: p.led ?? "UNRESOLVED",
        ...(input?.reason ? { reason: input.reason } : {}),
        drivenBy: input?.from ?? null,
        expression: expression(p.id),
      };
    });

  const unconnectedInputs = parts.flatMap((p) =>
    p.inputs.filter((i) => i.from === null).map((i) => (p.inputs.length === 1 ? `${p.label} input` : `${p.label} input ${portNumber(i.port)}`))
  );
  const unusedOutputs = parts.filter((p) => p.output !== undefined && p.feeds.length === 0).map((p) => p.label);
  const unresolvedOutputs = parts.filter((p) => p.output === "UNRESOLVED").map((p) => p.label);

  return {
    empty: circuit.components.length === 0,
    counts: {
      parts: circuit.components.length,
      wires: circuit.connections.length,
      switches: circuit.components.filter((c) => c.type === "SWITCH").length,
      leds: circuit.components.filter((c) => c.type === "LED").length,
      gates: circuit.components.filter((c) => isGateType(c.type)).length,
    },
    parts,
    leds,
    unconnectedInputs,
    unusedOutputs,
    unresolvedOutputs,
    selected: (selectedId && parts.find((p) => p.id === selectedId)) || null,
    patterns: findPatterns(circuit, driverOf),
  };
}

/** Recognise a half adder: an XOR and an AND fed by the same two signals. */
function findPatterns(
  circuit: FreeLabCircuit,
  driverOf: (id: ComponentId, port: InputPortId) => FreeLabCircuit["connections"][number] | undefined
): HalfAdderPattern[] {
  const sources = (c: FreeLabComponent) => {
    const a = driverOf(c.id, "in1")?.from.componentId;
    const b = driverOf(c.id, "in2")?.from.componentId;
    return a && b && a !== b ? [a, b].sort().join("+") : null;
  };
  const labelOf = (id: string) => circuit.components.find((c) => c.id === id)?.label ?? id;
  const out: HalfAdderPattern[] = [];
  for (const x of circuit.components.filter((c) => c.type === "XOR")) {
    const key = sources(x);
    if (!key) continue;
    const and = circuit.components.find((c) => c.type === "AND" && sources(c) === key);
    if (and) {
      const [a, b] = key.split("+").map(labelOf);
      out.push({ kind: "half-adder", sum: x.label, carry: and.label, inputs: [a, b] });
    }
  }
  return out;
}
