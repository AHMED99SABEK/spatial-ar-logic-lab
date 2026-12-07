/**
 * Batch I2 — pure view-model selectors for the Free Lab UI (owner: Member B).
 * Read-only: they never compute gate outputs, only read the evaluation.
 */
import {
  PORTS,
  portKey,
  type ComponentId,
  type FreeLabCircuit,
  type FreeLabComponent,
  type FreeLabConnection,
  type FreeLabEvaluation,
  type InputPortRef,
  type OutputPortRef,
  type PortId,
  type Signal,
} from "../contracts";

/** A signal read from the evaluation; a missing key is unresolved (null). */
export function signalAt(evaluation: FreeLabEvaluation, componentId: ComponentId, portId: PortId): Signal {
  const key = portKey({ componentId, portId });
  if (!Object.prototype.hasOwnProperty.call(evaluation.ports, key)) return null;
  const v = evaluation.ports[key];
  return v === 0 || v === 1 ? v : null;
}

export interface PortOption<R> {
  readonly ref: R;
  readonly componentLabel: string;
  readonly portId: PortId;
  /** For inputs: already driven by a connection (cannot take another). */
  readonly taken: boolean;
}

/** Every output port, in placement order (connect panel sources). */
export function sourceOptions(circuit: FreeLabCircuit): PortOption<OutputPortRef>[] {
  return circuit.components.flatMap((c) =>
    PORTS[c.type].outputs.map((portId) => ({
      ref: { componentId: c.id, portId },
      componentLabel: c.label,
      portId,
      taken: false,
    }))
  );
}

/** Every input port, flagged when already driven (connect panel destinations). */
export function destinationOptions(circuit: FreeLabCircuit, excludeComponentId?: ComponentId): PortOption<InputPortRef>[] {
  const driven = new Set(circuit.connections.map((c) => portKey(c.to)));
  return circuit.components
    .filter((c) => c.id !== excludeComponentId)
    .flatMap((c) =>
      PORTS[c.type].inputs.map((portId) => ({
        ref: { componentId: c.id, portId },
        componentLabel: c.label,
        portId,
        taken: driven.has(portKey({ componentId: c.id, portId })),
      }))
    );
}

export interface ConnectionRow {
  readonly id: string;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly toPort: PortId;
  readonly signal: Signal;
}

/** Existing connections with readable endpoints and their current signal. */
export function connectionRows(circuit: FreeLabCircuit, evaluation: FreeLabEvaluation): ConnectionRow[] {
  const labelOf = new Map(circuit.components.map((c) => [c.id, c.label] as const));
  return circuit.connections.map((c: FreeLabConnection) => {
    const v = Object.prototype.hasOwnProperty.call(evaluation.connections, c.id) ? evaluation.connections[c.id] : null;
    return {
      id: c.id,
      fromLabel: labelOf.get(c.from.componentId) ?? c.from.componentId,
      toLabel: labelOf.get(c.to.componentId) ?? c.to.componentId,
      toPort: c.to.portId,
      signal: v === 0 || v === 1 ? v : null,
    };
  });
}

/** The signal a component "shows": a switch's value, an LED's input, a gate's output. */
export function componentSignal(c: FreeLabComponent, evaluation: FreeLabEvaluation): Signal {
  if (c.type === "LED") return signalAt(evaluation, c.id, "in1");
  return signalAt(evaluation, c.id, "out");
}
