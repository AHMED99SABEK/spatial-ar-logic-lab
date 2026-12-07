/**
 * Batch I0 — FreeLabScene contract (Member B defines, Member A implements).
 *
 * Agreed export: `export function FreeLabScene(props: FreeLabSceneProps)`
 * in `src/freeLab/scene/FreeLabScene.tsx`. Member B's Free Lab screen
 * (src/freeLab/ui/) composes it; Member A owns everything inside it.
 *
 * The scene is a VIEW + INTENT SOURCE. It renders the authoritative circuit
 * and evaluation it receives, and reports what the learner tried to do.
 * It must not keep a competing circuit store or evaluate gate outputs.
 * Transient drag-preview state inside the scene is fine; final changes go
 * through these intents, which the authoritative state validates against
 * its LATEST state (never a stale React closure).
 *
 * New components are placed by the authoritative state at the first legal
 * free grid cell: from Member B's palette, or (L1.1) from the scene's
 * gesture tray through `onAdd`. The scene moves, rotates, selects, toggles
 * and inspects components that already exist; it never chooses where a new
 * one goes or decides whether it fits.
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
 * Synchronous answer to an intent, computed from the state's latest value,
 * so the scene can snap a rejected drag back (or play its invalid feedback)
 * in the same frame. Accepted changes also arrive as new props.
 */
export type FreeLabIntentResult =
  | { readonly accepted: true }
  | { readonly accepted: false; readonly errors: readonly FreeLabValidationError[] };

/** Learner intents emitted by FreeLabScene. */
export interface FreeLabSceneIntents {
  /** Select a placed component, or clear the selection with `null`. */
  onSelect(componentId: ComponentId | null): void;
  /**
   * Move a placed component (end of drag). `position` is the raw board-local
   * drop point; the state snaps it to the grid and validates it. Previews
   * should use `snapToGrid` + `validatePlacement` against `circuit.components`.
   */
  onMove(componentId: ComponentId, position: BoardPosition): FreeLabIntentResult;
  /** Set a placed component's rotation (absolute quarter turns). */
  onRotate(componentId: ComponentId, rotation: QuarterTurns): FreeLabIntentResult;
  /** Flip a SWITCH component's value. */
  onToggleSwitch(componentId: ComponentId): FreeLabIntentResult;
  /** Ask for an explanation of a component (optional Batch J3). */
  onInspect(componentId: ComponentId): void;
  /**
   * L1.1: add a new part of `type` (the scene's gesture tray). The state
   * places it at the first legal free cell, enforces the component limit and
   * answers synchronously; an accepted part arrives as new props (selected).
   */
  onAdd(type: FreeLabComponentType): FreeLabIntentResult;
}

/**
 * Interaction and camera settings. Member B's screen owns the toggles (from
 * the shared session intents); FreeLabScene hosts the camera backdrop and
 * hand input through the existing single camera owner (Member A).
 */
export interface FreeLabSceneInteraction {
  /** False while a modal UI owns input (e.g. a dialog) — the scene ignores input. */
  readonly enabled: boolean;
  /** User wants the camera background on. */
  readonly cameraEnabled: boolean;
  /** User wants hand tracking on (implies cameraEnabled). */
  readonly trackingEnabled: boolean;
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
