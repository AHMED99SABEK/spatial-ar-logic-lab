/**
 * Batch I0 — proposed FreeLabScene contract (Member B defines, Member A consumes).
 *
 * The scene is a VIEW + INTENT SOURCE. It renders the authoritative circuit
 * and evaluation it receives, and reports what the learner tried to do.
 * It must not keep a competing circuit store or evaluate gate outputs.
 * Transient drag-preview state inside the scene is fine; final changes go
 * through these intents, which the authoritative state validates.
 */
import type {
  BoardPosition,
  ComponentId,
  FreeLabCircuit,
  FreeLabComponentType,
  FreeLabEvaluation,
  FreeLabValidationError,
  QuarterTurns,
} from "./types";

/**
 * Synchronous answer to an intent, so the scene can snap a rejected drag
 * back (or play its invalid-placement feedback) in the same frame.
 * Accepted changes arrive through new props on the next render.
 */
export type FreeLabIntentResult =
  | { readonly accepted: true; readonly componentId?: ComponentId }
  | { readonly accepted: false; readonly errors: readonly FreeLabValidationError[] };

/** Learner intents emitted by FreeLabScene. */
export interface FreeLabSceneIntents {
  /** Select a placed component, or clear the selection with `null`. */
  onSelect(componentId: ComponentId | null): void;
  /**
   * Place a new component (e.g. dropped from the palette). The state mints
   * the id and returns it on success. `position` is board-local and is
   * snapped to the grid by the state.
   */
  onPlace(request: {
    readonly type: FreeLabComponentType;
    readonly position: BoardPosition;
    readonly rotation: QuarterTurns;
  }): FreeLabIntentResult;
  /** Move a placed component to a new board-local position (end of drag). */
  onMove(componentId: ComponentId, position: BoardPosition): FreeLabIntentResult;
  /** Set a placed component's rotation (absolute quarter turns). */
  onRotate(componentId: ComponentId, rotation: QuarterTurns): FreeLabIntentResult;
  /** Flip a SWITCH component's value. */
  onToggleSwitch(componentId: ComponentId): FreeLabIntentResult;
  /** Ask for an explanation of a component (Batch J3, optional). */
  onInspect(componentId: ComponentId): void;
}

/** Interaction settings the scene needs from the app. */
export interface FreeLabSceneInteraction {
  /** False while a modal UI owns input (e.g. a dialog) — the scene ignores input. */
  readonly enabled: boolean;
  /** Active input source, for hit-target sizing and feedback. */
  readonly input: "pointer" | "hand";
  /** Respect the user's reduced-motion preference in scene animations. */
  readonly reducedMotion: boolean;
}

/** Read-only props for Member A's FreeLabScene. */
export interface FreeLabSceneProps extends FreeLabSceneIntents {
  /** Authoritative circuit (components + logical connections). */
  readonly circuit: FreeLabCircuit;
  /** Evaluation of `circuit`; wires and LEDs take their signals from here only. */
  readonly evaluation: FreeLabEvaluation;
  readonly selectedComponentId: ComponentId | null;
  readonly interaction: FreeLabSceneInteraction;
}
