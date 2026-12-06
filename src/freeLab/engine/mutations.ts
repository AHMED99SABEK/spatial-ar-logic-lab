/**
 * Batch I1 — pure graph mutations (owner: Member B).
 *
 * Each operation validates against the given circuit and returns either a
 * NEW circuit or the errors; on rejection the caller keeps the prior circuit
 * untouched. Placement, the component limit and id minting are handled by
 * the state (Batch I2); these functions cover the logical graph.
 */
import type {
  ComponentId,
  ConnectionId,
  FreeLabCircuit,
  FreeLabConnection,
  FreeLabValidationError,
  InputPortRef,
  OutputPortRef,
  PortRef,
} from "../contracts";
import { analyzeCircuit, checkConnection } from "./graph";

export type MutationResult =
  | { readonly ok: true; readonly circuit: FreeLabCircuit }
  | { readonly ok: false; readonly errors: readonly FreeLabValidationError[] };

/**
 * Validate a connection request without applying it: known components and
 * ports, output → input, no self-connection, input not already driven,
 * and no new feedback loop.
 */
export function validateConnection(circuit: FreeLabCircuit, from: PortRef, to: PortRef): readonly FreeLabValidationError[] {
  const analysis = analyzeCircuit(circuit);
  const problems = checkConnection(analysis.components, analysis.driverOf, from, to);
  if (problems.length > 0) return problems;
  const probe: FreeLabConnection = {
    id: "\u0000probe",
    from: from as OutputPortRef,
    to: to as InputPortRef,
  };
  const after = analyzeCircuit({ ...circuit, connections: [...analysis.validConnections, probe] });
  const newCycle = [...after.cyclic].some((id) => !analysis.cyclic.has(id));
  return newCycle ? [{ code: "cycle", componentIds: [...after.cyclic] }] : [];
}

/** Add a connection with an id minted by the caller (the state). */
export function addConnection(
  circuit: FreeLabCircuit,
  id: ConnectionId,
  from: PortRef,
  to: PortRef
): MutationResult {
  if (circuit.connections.some((c) => c.id === id)) {
    return { ok: false, errors: [{ code: "duplicate-connection-id", componentIds: [], connectionId: id }] };
  }
  const errors = validateConnection(circuit, from, to);
  if (errors.length > 0) return { ok: false, errors };
  const conn: FreeLabConnection = {
    id,
    from: { componentId: from.componentId, portId: "out" },
    to: { componentId: to.componentId, portId: to.portId as InputPortRef["portId"] },
  };
  return { ok: true, circuit: { ...circuit, connections: [...circuit.connections, conn] } };
}

/** Remove one connection. */
export function removeConnection(circuit: FreeLabCircuit, id: ConnectionId): MutationResult {
  if (!circuit.connections.some((c) => c.id === id)) {
    return { ok: false, errors: [{ code: "unknown-connection", componentIds: [], connectionId: id }] };
  }
  return { ok: true, circuit: { ...circuit, connections: circuit.connections.filter((c) => c.id !== id) } };
}

/** Remove a component together with every connection that touches it. */
export function removeComponent(circuit: FreeLabCircuit, id: ComponentId): MutationResult {
  if (!circuit.components.some((c) => c.id === id)) {
    return { ok: false, errors: [{ code: "unknown-component", componentIds: [id] }] };
  }
  return {
    ok: true,
    circuit: {
      ...circuit,
      components: circuit.components.filter((c) => c.id !== id),
      connections: circuit.connections.filter((c) => c.from.componentId !== id && c.to.componentId !== id),
    },
  };
}

/** Connections touching a component (for UI listings and deletion previews). */
export function connectionsOf(circuit: FreeLabCircuit, id: ComponentId): readonly FreeLabConnection[] {
  return circuit.connections.filter((c) => c.from.componentId === id || c.to.componentId === id);
}
