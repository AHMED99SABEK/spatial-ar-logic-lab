/**
 * Batch I2 — authoritative Free Lab model (owner: Member B).
 *
 * Pure functions over one immutable model. Every mutation validates against
 * the model it is given and returns either a new model or the errors; a
 * rejected change leaves the prior model untouched. Ids and labels are
 * minted here and nowhere else. The store (store.ts) applies these to its
 * latest state, so intent results never come from a stale React closure.
 */
import {
  FREE_LAB_COMPONENT_TYPES,
  FREE_LAB_MAX_COMPONENTS,
  PLACEMENT_BOUNDS,
  PLACEMENT_GRID,
  footprintRect,
  isInsideBounds,
  isQuarterTurns,
  rectsOverlap,
  snapToGrid,
  validatePlacement,
  type BoardPosition,
  type ComponentId,
  type ConnectionId,
  type FreeLabCircuit,
  type FreeLabComponent,
  type FreeLabComponentType,
  type FreeLabEvaluation,
  type FreeLabValidationError,
  type PortRef,
  type QuarterTurns,
} from "../contracts";
import { addConnection, evaluateFreeLab, removeComponent, removeConnection } from "../engine";

export interface FreeLabModel {
  readonly circuit: FreeLabCircuit;
  /** Evaluation of `circuit`, recomputed only when the circuit changes. */
  readonly evaluation: FreeLabEvaluation;
  /** Monotonic counters: ids and labels are never reused within a session. */
  readonly nextComponent: number;
  readonly nextConnection: number;
  readonly labelCounts: Readonly<Partial<Record<FreeLabComponentType, number>>>;
}

export type ModelResult =
  | { readonly ok: true; readonly model: FreeLabModel; readonly componentId?: ComponentId; readonly connectionId?: ConnectionId }
  | { readonly ok: false; readonly errors: readonly FreeLabValidationError[] };

/** Short label prefix per type, combined with a per-type number ("XOR 2"). */
export const LABEL_PREFIX: Readonly<Record<FreeLabComponentType, string>> = {
  AND: "AND", OR: "OR", NOT: "NOT", NAND: "NAND", NOR: "NOR", XOR: "XOR", XNOR: "XNOR",
  SWITCH: "SW", LED: "LED",
};

const EMPTY_CIRCUIT: FreeLabCircuit = { version: 1, components: [], connections: [] };

export function createModel(): FreeLabModel {
  return {
    circuit: EMPTY_CIRCUIT,
    evaluation: evaluateFreeLab(EMPTY_CIRCUIT),
    nextComponent: 1,
    nextConnection: 1,
    labelCounts: {},
  };
}

function withCircuit(model: FreeLabModel, circuit: FreeLabCircuit, patch: Partial<FreeLabModel> = {}): FreeLabModel {
  return { ...model, ...patch, circuit, evaluation: evaluateFreeLab(circuit) };
}

const fail = (errors: readonly FreeLabValidationError[]): ModelResult => ({ ok: false, errors });

function findComponent(model: FreeLabModel, id: ComponentId): FreeLabComponent | undefined {
  return model.circuit.components.find((c) => c.id === id);
}

// ── Auto-placement ───────────────────────────────────────────────────────

/** Extra spacing auto-placement tries to keep around new parts (falls back to touching). */
const AUTO_PLACE_GAP = 0.1;

/** Preferred column order per type: switches from the left, LEDs from the right, gates from the centre. */
function columnOrder(type: FreeLabComponentType): number[] {
  const steps = Math.floor(PLACEMENT_BOUNDS.maxX / PLACEMENT_GRID);
  const xs = Array.from({ length: steps * 2 + 1 }, (_, i) => (i - steps) * PLACEMENT_GRID);
  if (type === "SWITCH") return xs;
  if (type === "LED") return [...xs].reverse();
  return [...xs].sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
}

/** Rows from the centre outward (0, −0.1, 0.1, −0.2, …) so new parts keep room to rotate. */
function rowOrder(): number[] {
  const steps = Math.floor(PLACEMENT_BOUNDS.maxZ / PLACEMENT_GRID);
  const zs = Array.from({ length: steps * 2 + 1 }, (_, i) => (i - steps) * PLACEMENT_GRID);
  return zs.sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
}

/**
 * Preferred layout slots (board-local, rotation 0), tried in order before
 * the general scan, so a typical circuit reads left to right with room for
 * wires: switches in a left lane, chips in two middle columns, LEDs in a
 * right lane. Rows ±0.4 line up across lanes, so a half adder's wires run
 * mostly straight. Every slot leaves room to rotate the part in place.
 */
const SWITCH_LANE_X = -1.2;
const LED_LANE_X = 1.2;
const LANE_ROWS = [-0.4, 0.4, 0, -0.7, 0.7];
const GATE_SLOTS: readonly BoardPosition[] = [
  { x: -0.4, z: -0.4 }, { x: -0.4, z: 0.4 },
  { x: 0.5, z: -0.4 }, { x: 0.5, z: 0.4 },
  { x: -0.4, z: 0 }, { x: 0.5, z: 0 },
];

export function preferredSlots(type: FreeLabComponentType): readonly BoardPosition[] {
  if (type === "SWITCH") return LANE_ROWS.map((z) => ({ x: SWITCH_LANE_X, z }));
  if (type === "LED") return LANE_ROWS.map((z) => ({ x: LED_LANE_X, z }));
  return GATE_SLOTS;
}

/**
 * Deterministic first legal free grid cell for a new component at rotation 0,
 * or null when the board is full. Order: the type's preferred layout slots;
 * then a scan keeping a gap around the part and room to rotate it; then any
 * legal cell.
 */
export interface FreeCell {
  readonly position: BoardPosition;
  readonly rotation: QuarterTurns;
}

export function findFreeCell(
  type: FreeLabComponentType,
  components: readonly FreeLabComponent[]
): FreeCell | null {
  const fits = (position: BoardPosition, rotation: QuarterTurns) =>
    validatePlacement({ id: "\u0000new", type, position, rotation }, components).ok;
  for (const slot of preferredSlots(type)) {
    const position = snapToGrid(slot);
    if (fits(position, 0)) return { position, rotation: 0 };
  }
  const rows = rowOrder();
  const cols = columnOrder(type);
  // Roomy pass: a gap around the part and room to rotate it in place.
  for (const x of cols) {
    for (const z of rows) {
      const position = snapToGrid({ x, z });
      if (!fits(position, 0) || !isInsideBounds(footprintRect(type, position, 1))) continue;
      const r = footprintRect(type, position, 0);
      const g = AUTO_PLACE_GAP;
      const padded = { minX: r.minX - g, maxX: r.maxX + g, minZ: r.minZ - g, maxZ: r.maxZ + g };
      if (components.some((c) => rectsOverlap(padded, footprintRect(c.type, c.position, c.rotation)))) continue;
      return { position, rotation: 0 };
    }
  }
  // Tight passes: any legal cell, flat first, then turned a quarter.
  for (const rotation of [0, 1] as const) {
    for (const x of cols) {
      for (const z of rows) {
        const position = snapToGrid({ x, z });
        if (fits(position, rotation)) return { position, rotation };
      }
    }
  }
  return null;
}

// ── Component mutations ──────────────────────────────────────────────────

/** Add a component of any type at the first legal free cell. */
export function addComponent(model: FreeLabModel, type: FreeLabComponentType): ModelResult {
  if (!FREE_LAB_COMPONENT_TYPES.includes(type)) {
    return fail([{ code: "unknown-type", componentIds: [] }]);
  }
  if (model.circuit.components.length >= FREE_LAB_MAX_COMPONENTS) {
    return fail([{ code: "component-limit", componentIds: [] }]);
  }
  const cell = findFreeCell(type, model.circuit.components);
  if (!cell) return fail([{ code: "board-full", componentIds: [] }]);
  const { position, rotation } = cell;
  const id = `c${model.nextComponent}`;
  const n = (model.labelCounts[type] ?? 0) + 1;
  const label = `${LABEL_PREFIX[type]} ${n}`;
  const component: FreeLabComponent =
    type === "SWITCH"
      ? { id, label, type, position, rotation, value: 0 }
      : type === "LED"
        ? { id, label, type, position, rotation }
        : { id, label, type, position, rotation };
  const circuit = { ...model.circuit, components: [...model.circuit.components, component] };
  return {
    ok: true,
    componentId: id,
    model: withCircuit(model, circuit, {
      nextComponent: model.nextComponent + 1,
      labelCounts: { ...model.labelCounts, [type]: n },
    }),
  };
}

function replaceComponent(model: FreeLabModel, next: FreeLabComponent): FreeLabCircuit {
  return { ...model.circuit, components: model.circuit.components.map((c) => (c.id === next.id ? next : c)) };
}

/** Move a component to a board-local point (snapped and validated). */
export function moveComponent(model: FreeLabModel, id: ComponentId, position: BoardPosition): ModelResult {
  const current = findComponent(model, id);
  if (!current) return fail([{ code: "unknown-component", componentIds: [id] }]);
  if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.z)) {
    return fail([{ code: "invalid-position", componentIds: [id] }]);
  }
  const next = { ...current, position: snapToGrid(position) } as FreeLabComponent;
  const check = validatePlacement(next, model.circuit.components);
  if (!check.ok) return fail(check.errors);
  if (next.position.x === current.position.x && next.position.z === current.position.z) {
    return { ok: true, model };
  }
  // Geometry never changes outputs: keep the same evaluation object.
  return { ok: true, model: { ...model, circuit: replaceComponent(model, next) } };
}

/** Set a component's rotation (absolute quarter turns). */
export function rotateComponent(model: FreeLabModel, id: ComponentId, rotation: QuarterTurns): ModelResult {
  const current = findComponent(model, id);
  if (!current) return fail([{ code: "unknown-component", componentIds: [id] }]);
  if (!isQuarterTurns(rotation)) return fail([{ code: "invalid-rotation", componentIds: [id] }]);
  const next = { ...current, rotation } as FreeLabComponent;
  const check = validatePlacement(next, model.circuit.components);
  if (!check.ok) return fail(check.errors);
  if (rotation === current.rotation) return { ok: true, model };
  return { ok: true, model: { ...model, circuit: replaceComponent(model, next) } };
}

/** Flip a switch's value. */
export function toggleSwitch(model: FreeLabModel, id: ComponentId): ModelResult {
  const current = findComponent(model, id);
  if (!current || current.type !== "SWITCH") return fail([{ code: "unknown-component", componentIds: [id] }]);
  const next: FreeLabComponent = { ...current, value: current.value === 1 ? 0 : 1 };
  return { ok: true, model: withCircuit(model, replaceComponent(model, next)) };
}

/** Delete a component and every connection that touches it. */
export function deleteComponent(model: FreeLabModel, id: ComponentId): ModelResult {
  const r = removeComponent(model.circuit, id);
  return r.ok ? { ok: true, model: withCircuit(model, r.circuit) } : fail(r.errors);
}

// ── Connection mutations ─────────────────────────────────────────────────

/** Connect a source output to a destination input (validated by the engine). */
export function connect(model: FreeLabModel, from: PortRef, to: PortRef): ModelResult {
  const id = `w${model.nextConnection}`;
  const r = addConnection(model.circuit, id, from, to);
  if (!r.ok) return fail(r.errors);
  return {
    ok: true,
    connectionId: id,
    model: withCircuit(model, r.circuit, { nextConnection: model.nextConnection + 1 }),
  };
}

export function disconnect(model: FreeLabModel, id: ConnectionId): ModelResult {
  const r = removeConnection(model.circuit, id);
  return r.ok ? { ok: true, model: withCircuit(model, r.circuit) } : fail(r.errors);
}
