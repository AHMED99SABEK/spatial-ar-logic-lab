/**
 * Batch I1 — structural validation and graph analysis (owner: Member B).
 *
 * Works on the logical graph only (components + connections). Positions and
 * rotations are never read here; placement is validated by the state with
 * `validatePlacement`. All lookups use `Map`, so arbitrary ids such as
 * "__proto__" or "constructor" are safe.
 */
import {
  FREE_LAB_COMPONENT_TYPES,
  FREE_LAB_MAX_COMPONENTS,
  hasPort,
  isInputPort,
  isOutputPort,
  portKey,
  type ComponentId,
  type FreeLabCircuit,
  type FreeLabComponent,
  type FreeLabConnection,
  type FreeLabValidationError,
  type PortKey,
  type PortRef,
} from "../contracts";

/** Indexed view of a circuit plus every structural problem found. */
export interface CircuitAnalysis {
  /** Components with a known type and a unique id (first occurrence wins). */
  readonly components: ReadonlyMap<ComponentId, FreeLabComponent>;
  /** Connections that passed every per-connection check, in circuit order. */
  readonly validConnections: readonly FreeLabConnection[];
  /** Driving connection for each driven input port. */
  readonly driverOf: ReadonlyMap<PortKey, FreeLabConnection>;
  /** Components that are part of a feedback loop. */
  readonly cyclic: ReadonlySet<ComponentId>;
  /** Valid, acyclic components in a deterministic evaluation order. */
  readonly order: readonly ComponentId[];
  readonly errors: readonly FreeLabValidationError[];
}

const isKnownType = (t: unknown): t is FreeLabComponent["type"] =>
  (FREE_LAB_COMPONENT_TYPES as readonly unknown[]).includes(t);

/** Problems with one connection request, given the current components and drivers. */
export function checkConnection(
  components: ReadonlyMap<ComponentId, FreeLabComponent>,
  driverOf: ReadonlyMap<PortKey, FreeLabConnection>,
  from: PortRef,
  to: PortRef,
  connectionId?: string
): FreeLabValidationError[] {
  const errors: FreeLabValidationError[] = [];
  const base = connectionId === undefined ? {} : { connectionId };
  const a = components.get(from.componentId);
  const b = components.get(to.componentId);
  if (!a || !b) {
    const missing = [!a ? from.componentId : null, !b ? to.componentId : null].filter(
      (id): id is string => id !== null
    );
    return [{ code: "unknown-component", componentIds: missing, ...base }];
  }
  if (!hasPort(a.type, from.portId)) errors.push({ code: "unknown-port", componentIds: [a.id], port: from, ...base });
  if (!hasPort(b.type, to.portId)) errors.push({ code: "unknown-port", componentIds: [b.id], port: to, ...base });
  if (errors.length > 0) return errors;
  if (!isOutputPort(from.portId) || !isInputPort(to.portId)) {
    return [{ code: "wrong-direction", componentIds: [a.id, b.id], ...base }];
  }
  if (a.id === b.id) return [{ code: "self-connection", componentIds: [a.id], ...base }];
  if (driverOf.has(portKey(to))) {
    return [{ code: "input-already-driven", componentIds: [b.id], port: to, ...base }];
  }
  return errors;
}

/**
 * Index a circuit and find every structural problem: component limit,
 * duplicate ids, unknown types, invalid connections, multiple drivers and
 * cycles. Total: never throws, whatever the circuit contains.
 */
export function analyzeCircuit(circuit: FreeLabCircuit): CircuitAnalysis {
  const errors: FreeLabValidationError[] = [];
  const components = new Map<ComponentId, FreeLabComponent>();

  const list = Array.isArray(circuit?.components) ? circuit.components : [];
  const conns = Array.isArray(circuit?.connections) ? circuit.connections : [];

  if (list.length > FREE_LAB_MAX_COMPONENTS) {
    errors.push({ code: "component-limit", componentIds: [] });
  }
  for (const c of list) {
    if (!c || typeof c.id !== "string") {
      errors.push({ code: "unknown-component", componentIds: [] });
      continue;
    }
    if (components.has(c.id)) {
      errors.push({ code: "duplicate-component-id", componentIds: [c.id] });
      continue;
    }
    if (!isKnownType(c.type)) {
      errors.push({ code: "unknown-type", componentIds: [c.id] });
      continue;
    }
    components.set(c.id, c);
  }

  const seenConnectionIds = new Set<string>();
  const driverOf = new Map<PortKey, FreeLabConnection>();
  const validConnections: FreeLabConnection[] = [];
  for (const conn of conns) {
    if (!conn || !conn.from || !conn.to) {
      errors.push({ code: "unknown-component", componentIds: [], connectionId: conn?.id });
      continue;
    }
    if (seenConnectionIds.has(conn.id)) {
      errors.push({ code: "duplicate-connection-id", componentIds: [], connectionId: conn.id });
      continue;
    }
    seenConnectionIds.add(conn.id);
    const problems = checkConnection(components, driverOf, conn.from, conn.to, conn.id);
    if (problems.length > 0) {
      errors.push(...problems);
      continue;
    }
    driverOf.set(portKey(conn.to), conn);
    validConnections.push(conn);
  }

  const { order, cyclic } = topologicalOrder(components, validConnections);
  if (cyclic.size > 0) {
    errors.push({ code: "cycle", componentIds: [...cyclic] });
  }
  return { components, validConnections, driverOf, cyclic, order, errors };
}

/**
 * Kahn's algorithm over component dependencies. Ties are broken by circuit
 * order so the order is deterministic. Components left over are in, or only
 * reachable through, a cycle; `cyclic` keeps just those ON a cycle.
 */
function topologicalOrder(
  components: ReadonlyMap<ComponentId, FreeLabComponent>,
  connections: readonly FreeLabConnection[]
): { order: ComponentId[]; cyclic: Set<ComponentId> } {
  const indegree = new Map<ComponentId, number>();
  const next = new Map<ComponentId, ComponentId[]>();
  for (const id of components.keys()) {
    indegree.set(id, 0);
    next.set(id, []);
  }
  for (const c of connections) {
    next.get(c.from.componentId)!.push(c.to.componentId);
    indegree.set(c.to.componentId, indegree.get(c.to.componentId)! + 1);
  }
  const ids = [...components.keys()];
  const order: ComponentId[] = [];
  const ready = ids.filter((id) => indegree.get(id) === 0);
  while (ready.length > 0) {
    const id = ready.shift()!;
    order.push(id);
    for (const to of next.get(id)!) {
      const d = indegree.get(to)! - 1;
      indegree.set(to, d);
      if (d === 0) ready.push(to);
    }
  }
  const leftover = new Set(ids.filter((id) => !order.includes(id)));
  // Keep only components that lie ON a cycle: those that can reach themselves.
  const cyclic = new Set<ComponentId>();
  for (const start of leftover) {
    const stack = [...next.get(start)!];
    const seen = new Set<ComponentId>();
    while (stack.length > 0) {
      const id = stack.pop()!;
      if (id === start) {
        cyclic.add(start);
        break;
      }
      if (seen.has(id) || !leftover.has(id)) continue;
      seen.add(id);
      stack.push(...next.get(id)!);
    }
  }
  return { order, cyclic };
}
