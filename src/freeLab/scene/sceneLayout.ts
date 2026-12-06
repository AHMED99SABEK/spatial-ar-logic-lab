/**
 * Batch I3 — pure Free Lab scene layout (owner: Member A).
 *
 * Seating heights, hit targets, label anchors and wire specs derived from
 * the authoritative circuit + evaluation props. Nothing here validates
 * placement (the contract's `validatePlacement` does) or computes a signal
 * (the engine's evaluation does): wires and LEDs copy evaluator values.
 */
import { footprintRect, isQuarterTurns, type FootprintRect } from "../contracts/placement";
import { FREE_LAB_COMPONENT_TYPES, portKey } from "../contracts/ports";
import type {
  BoardPosition,
  ComponentId,
  FreeLabCircuit,
  FreeLabComponent,
  FreeLabComponentType,
  FreeLabEvaluation,
  Signal,
} from "../contracts/types";
import { BREADBOARD_TOP_Y, DIP, toggleTopY } from "../../scene/models/componentSpecs";
import type { Vec3 } from "../../scene/models/wireCurve";
import { boardPortAnchor } from "./portAnchors";

// ── Seating ──────────────────────────────────────────────────────────────

/** Gate origin height so the pin tips rest on the breadboard (0.24). */
export const GATE_SEAT_Y = BREADBOARD_TOP_Y - DIP.pinTipY;

/** Board-local Y of a component's model origin. Switch and LED sit at 0. */
export function seatY(type: FreeLabComponentType): number {
  return type === "SWITCH" || type === "LED" ? 0 : GATE_SEAT_Y;
}

/** Height above the model's top where its name label floats. */
export function labelY(type: FreeLabComponentType): number {
  if (type === "SWITCH") return toggleTopY() + 0.1;
  if (type === "LED") return 0.36;
  return GATE_SEAT_Y + 0.42;
}

// ── Defensive filtering (the state is the only validator) ────────────────

/** True when the scene can draw this component; malformed entries are skipped. */
export function isRenderable(c: FreeLabComponent): boolean {
  return (
    FREE_LAB_COMPONENT_TYPES.includes(c.type) &&
    Number.isFinite(c.position?.x) &&
    Number.isFinite(c.position?.z) &&
    isQuarterTurns(c.rotation)
  );
}

export function renderableComponents(circuit: FreeLabCircuit): readonly FreeLabComponent[] {
  return circuit.components.filter(isRenderable);
}

// ── Signals (missing key = unresolved, never 0) ──────────────────────────

export function ledSignal(evaluation: FreeLabEvaluation, id: ComponentId): Signal {
  return evaluation.leds[id] ?? null;
}

export function portSignal(evaluation: FreeLabEvaluation, componentId: ComponentId, port: "in1" | "in2" | "out"): Signal {
  return evaluation.ports[portKey({ componentId, portId: port })] ?? null;
}

// ── Wires ────────────────────────────────────────────────────────────────

/** Distinct jumper colours (stable per connection, never meaning signal). */
export const JUMPER_COLORS = ["#2f6fde", "#e8b400", "#1f9d55", "#ef6c1a", "#8e44ad", "#16a3b8", "#c0392b"] as const;

function hashString(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function jumperColor(connectionId: string): string {
  return JUMPER_COLORS[hashString(connectionId) % JUMPER_COLORS.length];
}

export interface FreeLabWireSpec {
  readonly id: string;
  readonly start: Vec3;
  readonly end: Vec3;
  readonly color: string;
  readonly signal: Signal;
}

/**
 * One wire per logical connection, endpoints from the port anchors. A
 * connection that references an unknown or unrenderable component or a
 * port that type does not have is skipped (no invented endpoints).
 */
export function wireSpecs(circuit: FreeLabCircuit, evaluation: FreeLabEvaluation): FreeLabWireSpec[] {
  const byId = new Map(renderableComponents(circuit).map((c) => [c.id, c]));
  const wires: FreeLabWireSpec[] = [];
  for (const conn of circuit.connections) {
    const from = byId.get(conn.from.componentId);
    const to = byId.get(conn.to.componentId);
    if (!from || !to) continue;
    const start = boardPortAnchor(from.type, from.position, from.rotation, conn.from.portId);
    const end = boardPortAnchor(to.type, to.position, to.rotation, conn.to.portId);
    if (!start || !end) continue;
    wires.push({
      id: conn.id,
      start,
      end,
      color: jumperColor(conn.id),
      signal: evaluation.connections[conn.id] ?? null,
    });
  }
  return wires;
}

// ── Hit targets (I0 README "Hit targets for dense layouts") ──────────────

/** Default padding around the visual footprint. */
export const HIT_PADDING = 0.02;
/** Scene-internal minimum target side for small parts (switch, LED). */
export const MIN_HIT_SIZE = 0.3;

/** Hit rectangle: footprint + padding, grown to the minimum for small parts. */
export function hitRect(type: FreeLabComponentType, position: BoardPosition, rotation: FreeLabComponent["rotation"]): FootprintRect {
  const f = footprintRect(type, position, rotation);
  const halfW = Math.max((f.maxX - f.minX) / 2 + HIT_PADDING, MIN_HIT_SIZE / 2);
  const halfD = Math.max((f.maxZ - f.minZ) / 2 + HIT_PADDING, MIN_HIT_SIZE / 2);
  return {
    minX: position.x - halfW,
    maxX: position.x + halfW,
    minZ: position.z - halfD,
    maxZ: position.z + halfD,
  };
}

/**
 * The component under a board-plane point: among targets that contain the
 * point, the one whose footprint centre is nearest wins (so overlapping
 * minimum targets of dense neighbours stay individually selectable).
 */
export function pickComponentAt(point: BoardPosition, components: readonly FreeLabComponent[]): FreeLabComponent | null {
  let best: FreeLabComponent | null = null;
  let bestDistance = Infinity;
  for (const c of components) {
    if (!isRenderable(c)) continue;
    const r = hitRect(c.type, c.position, c.rotation);
    if (point.x < r.minX || point.x > r.maxX || point.z < r.minZ || point.z > r.maxZ) continue;
    const d = Math.hypot(point.x - c.position.x, point.z - c.position.z);
    if (d < bestDistance) {
      best = c;
      bestDistance = d;
    }
  }
  return best;
}

// ── Ray picking (I4) ─────────────────────────────────────────────────────

/**
 * Height (board-local Y) at which a part is picked: roughly its visible
 * top, so a tap on a tall chip or a switch bat lands inside its target
 * despite the tilted, perspective view.
 */
export function pickHeight(type: FreeLabComponentType): number {
  if (type === "SWITCH") return 0.2;
  if (type === "LED") return 0.17;
  return GATE_SEAT_Y + DIP.bodyBottomY + DIP.body.height; // package top
}

export type Vec3Like = readonly [number, number, number];

/** Point where a board-local ray crosses the plane y = h (null if it never does). */
export function rayAtHeight(origin: Vec3Like, dir: Vec3Like, h: number): BoardPosition | null {
  if (Math.abs(dir[1]) < 1e-9) return null;
  const t = (h - origin[1]) / dir[1];
  if (!(t >= 0) || !Number.isFinite(t)) return null;
  return { x: origin[0] + dir[0] * t, z: origin[2] + dir[2] * t };
}

/**
 * The component a board-local ray points at. Each part is tested at its own
 * pick height against its hit target; among hits, the nearest footprint
 * centre wins (dense layouts stay individually selectable).
 */
export function pickAlongRay(origin: Vec3Like, dir: Vec3Like, components: readonly FreeLabComponent[]): FreeLabComponent | null {
  let best: FreeLabComponent | null = null;
  let bestDistance = Infinity;
  for (const c of components) {
    if (!isRenderable(c)) continue;
    const p = rayAtHeight(origin, dir, pickHeight(c.type));
    if (!p) continue;
    const r = hitRect(c.type, c.position, c.rotation);
    if (p.x < r.minX || p.x > r.maxX || p.z < r.minZ || p.z > r.maxZ) continue;
    const d = Math.hypot(p.x - c.position.x, p.z - c.position.z);
    if (d < bestDistance) {
      best = c;
      bestDistance = d;
    }
  }
  return best;
}

// ── Drag preview (I4) ────────────────────────────────────────────────────

/** The circuit as drawn: the dragged part sits at its snapped preview position. */
export function withPreview(
  circuit: FreeLabCircuit,
  preview: { readonly id: ComponentId; readonly position: BoardPosition } | null
): FreeLabCircuit {
  if (!preview) return circuit;
  return {
    ...circuit,
    components: circuit.components.map((c) => (c.id === preview.id ? { ...c, position: preview.position } : c)),
  };
}
