/**
 * G01: idempotent inventory → visual-layer reconciliation.
 *
 * The inventory sync effect in LabScene mirrors the controller's
 * authoritative component list into React state. Before G01 it always
 * produced a NEW array and listed that array as its own dependency, so every
 * commit re-ran the effect → continuous renders, "Maximum update depth
 * exceeded" and a full scene-graph traversal per commit.
 *
 * `reconcileInventoryVisuals` returns the PREVIOUS array (same reference)
 * when nothing meaningful changed, so React bails out of the update.
 * Visual-only fields (state, dragging) are preserved from the previous
 * visual entry; geometry and membership come from the controller.
 */
import type { GateVisualState } from "./GateModule";

export interface SceneVisualComponent {
  id: string;
  gateType: "AND" | "XOR" | "OR" | "NOT";
  position: [number, number, number];
  yaw: number;
  state: GateVisualState;
  /** Live drag follow (no smoothing) vs eased motion (placement/return). */
  dragging: boolean;
}

/** The subset of a controller component the visual layer mirrors. */
export interface AuthoritativeComponent {
  readonly id: string;
  readonly gateType: SceneVisualComponent["gateType"];
  readonly position: readonly [number, number, number];
  readonly yaw: number;
}

const EPSILON = 1e-9;

function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPSILON;
}

function sameGeometry(visual: SceneVisualComponent, auth: AuthoritativeComponent): boolean {
  return (
    visual.id === auth.id &&
    visual.gateType === auth.gateType &&
    sameNumber(visual.yaw, auth.yaw) &&
    sameNumber(visual.position[0], auth.position[0]) &&
    sameNumber(visual.position[1], auth.position[1]) &&
    sameNumber(visual.position[2], auth.position[2])
  );
}

export function reconcileInventoryVisuals(
  prev: readonly SceneVisualComponent[],
  authoritative: readonly AuthoritativeComponent[]
): readonly SceneVisualComponent[] {
  const unchanged =
    prev.length === authoritative.length &&
    authoritative.every((auth, i) => sameGeometry(prev[i], auth));
  if (unchanged) return prev;

  const byId = new Map(prev.map((c) => [c.id, c]));
  return authoritative.map((auth) => {
    const visual = byId.get(auth.id);
    if (visual && sameGeometry(visual, auth)) return visual;
    return {
      id: auth.id,
      gateType: auth.gateType,
      position: [auth.position[0], auth.position[1], auth.position[2]],
      yaw: auth.yaw,
      state: visual?.state ?? "idle",
      dragging: visual?.dragging ?? false,
    };
  });
}

/**
 * Key that changes only when the SET of mounted interactive components
 * changes (spawn / restore / stray removal). Moves, drags and visual-state
 * changes keep the same three.js groups (React keys by id), so they never
 * need an interactive-cache refresh.
 */
export function sceneGraphMembershipKey(components: readonly SceneVisualComponent[]): string {
  return components.map((c) => c.id).join("|");
}
