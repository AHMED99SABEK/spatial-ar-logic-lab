/**
 * Batch E01 — gate hover state mapping (pure, projection-free).
 *
 * The SceneController publishes `hoverTarget` (InteractionTarget | null)
 * from its idle-frame hit tests; until Batch E only the A/B switches
 * consumed hover feedback. This helper maps the hover target onto the
 * visual component list WITHOUT touching interaction semantics: hover is
 * presentation-only and never overrides a live interaction state
 * (grabbed, snap-ok/snap-bad, invalid-flash: always win — same rule as gateLocked in
 * LabScene).
 */

import type { GateVisualState } from "./GateModule";
import type { InteractionTarget } from "../types/interaction";

export interface HoverableComponent {
  id: string;
  state: GateVisualState;
}

/** Interaction states that must always win over hover (live feedback). */
const LIVE_STATES: ReadonlySet<GateVisualState> = new Set([
  "grabbed",
  "snap-ok",
  "snap-bad",
  "invalid-flash",
]);

/**
 * @param hoverTarget the controller's current hover target (null = none)
 * @param components the current visual component list
 * @returns the id of the hovered idle gate, or null
 */
export function hoveredGateId(
  hoverTarget: InteractionTarget | null,
  components: readonly HoverableComponent[]
): string | null {
  if (!hoverTarget || hoverTarget.kind !== "component") return null;
  const c = components.find((comp) => comp.id === hoverTarget.id);
  if (!c) return null;
  // Only IDLE components show hover (inventory-locked chips are NOT
  // grabbable — hovering them must not promise interaction).
  if (c.state !== "idle") return null;
  return c.id;
}

/**
 * Full state resolution for one gate: hover applies only to idle gates
 * and never overrides live interaction states.
 */
export function gateStateWithHover(
  componentId: string,
  currentState: GateVisualState,
  hoverId: string | null
): GateVisualState {
  if (LIVE_STATES.has(currentState)) return currentState;
  if (hoverId !== null && hoverId === componentId && currentState === "idle") {
    return "hover";
  }
  return currentState;
}

/**
 * Batch E02 — layout-change interaction cancellation (pure predicate).
 * A tray arrangement flip (portrait ↔ landscape threshold) invalidates the
 * board-local geometry a pointer drag was mapped through; an active
 * pointer-source interaction must be canceled so a stale drag cannot grab
 * at a moved target. Hand-source interaction is canceled by the existing
 * mirror/camera-change paths; this predicate covers the LAYOUT trigger.
 */
export function aspectCrossesTrayThreshold(
  prevAspect: number,
  nextAspect: number,
  threshold: number
): boolean {
  if (prevAspect <= 0 || nextAspect <= 0) return false;
  return prevAspect < threshold !== nextAspect < threshold;
}
