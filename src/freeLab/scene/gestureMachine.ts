/**
 * Batch I4 — Free Lab gesture state machine (owner: Member A).
 *
 * Pure and source-agnostic: pointer/touch and hand-pinch frames feed the
 * same reducer, which turns press / move / release into the contract's
 * intents. It never mutates the circuit and never validates a final change
 * itself: a drag ends in `onMove`, whose synchronous result decides whether
 * the part stays (new props) or snaps back. Live preview uses the
 * contract's `snapToGrid` + `validatePlacement` against the latest
 * components, the same validator the state uses.
 *
 *  - press on nothing + release        → select(null)
 *  - press on a part + release (no drag) → select(id); a SWITCH also toggles
 *  - press on a part + move past the threshold → select it + drag preview
 *  - release while dragging            → move(id, raw drop point)
 *  - cancel (UI took input, hand lost, unmount) → preview cleared, nothing sent
 */
import { snapToGrid, validatePlacement } from "../contracts/placement";
import type { BoardPosition, ComponentId, FreeLabComponent } from "../contracts/types";

export type InputSource = "pointer" | "hand";

/** Screen distance (CSS px) a press must travel before it becomes a drag. */
export const DRAG_THRESHOLD_PX: Readonly<Record<InputSource, number>> = { pointer: 8, hand: 18 };

export interface GestureEvent {
  readonly kind: "down" | "move" | "up" | "cancel";
  readonly source: InputSource;
  /** Pointer position in CSS px relative to the canvas. */
  readonly screen: { readonly x: number; readonly y: number };
  /** Ray hit on the board top plane (board-local), or null when it misses. */
  readonly board: BoardPosition | null;
  /** Component under the pointer (pick result), only read on "down". */
  readonly hitId: ComponentId | null;
}

export type GestureState =
  | { readonly phase: "idle" }
  | {
      readonly phase: "pressed";
      readonly source: InputSource;
      readonly id: ComponentId | null;
      readonly startScreen: { readonly x: number; readonly y: number };
      readonly startBoard: BoardPosition | null;
    }
  | {
      readonly phase: "dragging";
      readonly source: InputSource;
      readonly id: ComponentId;
      readonly startBoard: BoardPosition;
      readonly origin: BoardPosition;
      /** Raw (unsnapped) drop point of the part's origin. */
      readonly raw: BoardPosition;
    };

export interface DragPreview {
  readonly id: ComponentId;
  /** Snapped position the part would occupy. */
  readonly position: BoardPosition;
  readonly valid: boolean;
}

export type GestureEffect =
  | { readonly type: "select"; readonly id: ComponentId | null }
  | { readonly type: "toggle"; readonly id: ComponentId }
  | { readonly type: "preview"; readonly preview: DragPreview }
  | { readonly type: "move"; readonly id: ComponentId; readonly position: BoardPosition }
  | { readonly type: "clearPreview" };

export interface GestureStep {
  readonly state: GestureState;
  readonly effects: readonly GestureEffect[];
}

export const IDLE: GestureState = { phase: "idle" };

const NONE: readonly GestureEffect[] = [];

function previewFor(component: FreeLabComponent, raw: BoardPosition, components: readonly FreeLabComponent[]): DragPreview {
  const position = snapToGrid(raw);
  const result = validatePlacement({ ...component, position }, components);
  return { id: component.id, position, valid: result.ok };
}

function startDrag(
  state: Extract<GestureState, { phase: "pressed" }>,
  event: GestureEvent,
  components: readonly FreeLabComponent[]
): GestureStep | null {
  if (!state.id || !state.startBoard || !event.board) return null;
  const moved = Math.hypot(event.screen.x - state.startScreen.x, event.screen.y - state.startScreen.y);
  if (moved < DRAG_THRESHOLD_PX[state.source]) return null;
  const component = components.find((c) => c.id === state.id);
  if (!component) return { state: IDLE, effects: NONE };
  const raw = {
    x: component.position.x + event.board.x - state.startBoard.x,
    z: component.position.z + event.board.z - state.startBoard.z,
  };
  return {
    state: { phase: "dragging", source: state.source, id: component.id, startBoard: state.startBoard, origin: component.position, raw },
    effects: [
      { type: "select", id: component.id },
      { type: "preview", preview: previewFor(component, raw, components) },
    ],
  };
}

/**
 * Advance the gesture. `components` must be the LATEST circuit components
 * (the caller reads them at event time, never from a stale closure).
 */
export function stepGesture(state: GestureState, event: GestureEvent, components: readonly FreeLabComponent[]): GestureStep {
  if (event.kind === "cancel") {
    return { state: IDLE, effects: state.phase === "dragging" ? [{ type: "clearPreview" }] : NONE };
  }
  // Only the source that started a gesture can continue or end it.
  if (state.phase !== "idle" && event.source !== state.source) return { state, effects: NONE };

  switch (state.phase) {
    case "idle":
      if (event.kind !== "down") return { state, effects: NONE };
      return {
        state: { phase: "pressed", source: event.source, id: event.hitId, startScreen: event.screen, startBoard: event.board },
        effects: NONE,
      };

    case "pressed": {
      if (event.kind === "move") return startDrag(state, event, components) ?? { state, effects: NONE };
      if (event.kind !== "up") return { state, effects: NONE };
      const target = state.id ? components.find((c) => c.id === state.id) : undefined;
      if (!target) return { state: IDLE, effects: [{ type: "select", id: null }] };
      const effects: GestureEffect[] = [{ type: "select", id: target.id }];
      if (target.type === "SWITCH") effects.push({ type: "toggle", id: target.id });
      return { state: IDLE, effects };
    }

    case "dragging": {
      const component = components.find((c) => c.id === state.id);
      if (!component) return { state: IDLE, effects: [{ type: "clearPreview" }] };
      if (event.kind === "move" || event.kind === "down") {
        if (!event.board) return { state, effects: NONE };
        const raw = {
          x: state.origin.x + event.board.x - state.startBoard.x,
          z: state.origin.z + event.board.z - state.startBoard.z,
        };
        return { state: { ...state, raw }, effects: [{ type: "preview", preview: previewFor(component, raw, components) }] };
      }
      // Release: the state snaps + validates the raw point; the scene clears
      // its preview either way (accepted → new props, rejected → snap back).
      return {
        state: IDLE,
        effects: [{ type: "move", id: state.id, position: state.raw }, { type: "clearPreview" }],
      };
    }
  }
}
