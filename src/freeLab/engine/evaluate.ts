/**
 * Batch I1 — deterministic Free Lab evaluator (owner: Member B).
 *
 * The single source of Free Lab output values. Pure and total: it never
 * throws, never reads positions, and gives the same result for any order of
 * components or connections.
 *
 * Unresolved rules (null is never treated as 0):
 * - An input with no driving connection is `null` / "unconnected-input".
 * - An input driven by a `null` output is `null`; reason "cycle" when the
 *   driver sits on a feedback loop, otherwise "upstream-unresolved".
 * - A gate with any `null` required input outputs `null`; reason "cycle"
 *   when the gate sits on a feedback loop, otherwise "upstream-unresolved".
 * - Gates on a feedback loop, or fed only through one, are never computed.
 */
import {
  PORTS,
  isGateType,
  portKey,
  type ComponentId,
  type ConnectionId,
  type FreeLabCircuit,
  type FreeLabComponent,
  type FreeLabEvaluation,
  type PortKey,
  type Signal,
  type UnresolvedReason,
} from "../contracts";
import { applyGate } from "./gates";
import { analyzeCircuit } from "./graph";

/** A record with no prototype, so any id is a safe own key. */
function emptyRecord<V>(): Record<string, V> {
  return Object.create(null) as Record<string, V>;
}

export function evaluateFreeLab(circuit: FreeLabCircuit): FreeLabEvaluation {
  const analysis = analyzeCircuit(circuit);
  const { components, driverOf, cyclic, order } = analysis;

  const ports = emptyRecord<Signal>();
  const unresolved = emptyRecord<UnresolvedReason>();
  const set = (key: PortKey, value: Signal, reason: UnresolvedReason) => {
    ports[key] = value;
    if (value === null) unresolved[key] = reason;
  };

  /** Resolve one input port from its driver (driver already evaluated or null). */
  const readInput = (c: FreeLabComponent, portId: "in1" | "in2"): Signal => {
    const key = portKey({ componentId: c.id, portId });
    const conn = driverOf.get(key);
    if (!conn) {
      set(key, null, "unconnected-input");
      return null;
    }
    const driverKey = portKey(conn.from);
    const value = Object.prototype.hasOwnProperty.call(ports, driverKey) ? ports[driverKey] : null;
    set(key, value, cyclic.has(conn.from.componentId) ? "cycle" : "upstream-unresolved");
    return value;
  };

  const evaluated = new Set<ComponentId>();
  for (const id of order) {
    const c = components.get(id)!;
    evaluated.add(id);
    if (c.type === "SWITCH") {
      const v: Signal = c.value === 1 ? 1 : c.value === 0 ? 0 : null;
      set(portKey({ componentId: id, portId: "out" }), v, "upstream-unresolved");
      continue;
    }
    const inputs = PORTS[c.type].inputs.map((p) => readInput(c, p));
    if (isGateType(c.type)) {
      set(portKey({ componentId: id, portId: "out" }), applyGate(c.type, inputs), "upstream-unresolved");
    }
  }

  // Components on, or downstream of, a feedback loop: every port is unresolved.
  for (const [id, c] of components) {
    if (evaluated.has(id)) continue;
    const reason: UnresolvedReason = cyclic.has(id) ? "cycle" : "upstream-unresolved";
    for (const p of PORTS[c.type].inputs) {
      const key = portKey({ componentId: id, portId: p });
      const conn = driverOf.get(key);
      if (!conn) set(key, null, "unconnected-input");
      else set(key, null, cyclic.has(conn.from.componentId) ? "cycle" : reason);
    }
    for (const p of PORTS[c.type].outputs) set(portKey({ componentId: id, portId: p }), null, reason);
  }

  const connections = emptyRecord<Signal>();
  for (const conn of analysis.validConnections) {
    const v = ports[portKey(conn.from)];
    connections[conn.id as ConnectionId] = v === 0 || v === 1 ? v : null;
  }

  const leds = emptyRecord<Signal>();
  for (const [id, c] of components) {
    if (c.type !== "LED") continue;
    const v = ports[portKey({ componentId: id, portId: "in1" })];
    leds[id] = v === 0 || v === 1 ? v : null;
  }

  return { ports, unresolved, connections, leds, errors: analysis.errors };
}
