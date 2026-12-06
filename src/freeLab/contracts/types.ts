/**
 * Batch I0 — Free Lab shared domain types (owner: Member B).
 *
 * Pure type definitions shared by the Free Lab engine, state, UI (Member B)
 * and FreeLabScene (Member A). No runtime code, no React, no three.js.
 * Independent of the frozen Guided Lab contracts in src/types/ — nothing
 * here changes or extends GateType, SocketId, CircuitResult or TutorRequest.
 *
 * SIGNAL REPRESENTATION (one rule everywhere):
 *   0 | 1  → a resolved logic level
 *   null   → unresolved (floating input, upstream unresolved, or part of a
 *            cycle). null is NEVER shown or treated as LOW.
 * This matches the existing Batch H `Wire` model (`signal?: 0 | 1 | null`).
 */
import type { LogicModelType } from "../../scene/models/componentSpecs";

// ── Signals ──────────────────────────────────────────────────────────────

/** A resolved logic level. */
export type Bit = 0 | 1;

/** A signal as seen by the scene and UI: resolved bit or `null` = unresolved. */
export type Signal = Bit | null;

// ── Components ───────────────────────────────────────────────────────────

/**
 * The seven logic modules. Aliased to Batch H's `LogicModelType` so the
 * scene's procedural chip model and the engine can never disagree on the
 * list (a contract test asserts the two runtime lists are identical).
 */
export type FreeLabGateType = LogicModelType;

/** Every placeable Free Lab component type. */
export type FreeLabComponentType = FreeLabGateType | "SWITCH" | "LED";

/**
 * Stable component instance id, minted ONLY by the authoritative state
 * (Member B). The scene never invents ids; it receives them in props.
 */
export type ComponentId = string;

/** Stable connection id, minted only by the authoritative state. */
export type ConnectionId = string;

/**
 * Board-local position on the board plane (scene units). +X right,
 * +Z toward the viewer. Y is NOT stored: each model's height is derived
 * during rendering from the Batch H model constants.
 */
export interface BoardPosition {
  readonly x: number;
  readonly z: number;
}

/**
 * Rotation around +Y in quarter turns (0 = 0 rad, 1 = π/2, 2 = π, 3 = 3π/2),
 * counter-clockwise when viewed from above, matching three.js `rotation.y`.
 * Stored as an integer so equality and validation are exact; convert with
 * `quarterTurnsToRadians` (placement.ts) when rendering.
 */
export type QuarterTurns = 0 | 1 | 2 | 3;

interface ComponentBase {
  readonly id: ComponentId;
  /**
   * Stable human-readable label minted by the state with the id (e.g.
   * "XOR 1", "SW 2", "LED 1"). Unique within a circuit, never renumbered when
   * another component is deleted. Shown in the scene and in the UI.
   */
  readonly label: string;
  readonly position: BoardPosition;
  readonly rotation: QuarterTurns;
}

export interface GateComponent extends ComponentBase {
  readonly type: FreeLabGateType;
}

export interface SwitchComponent extends ComponentBase {
  readonly type: "SWITCH";
  /** The switch's current output level (always resolved). */
  readonly value: Bit;
}

export interface LedComponent extends ComponentBase {
  readonly type: "LED";
}

/** A placed component instance (discriminated on `type`). */
export type FreeLabComponent = GateComponent | SwitchComponent | LedComponent;

// ── Ports and connections ────────────────────────────────────────────────

/** Logical port names (see ports.ts for which component has which). */
export type InputPortId = "in1" | "in2";
export type OutputPortId = "out";
export type PortId = InputPortId | OutputPortId;

/** A port on a specific component instance. */
export interface PortRef {
  readonly componentId: ComponentId;
  readonly portId: PortId;
}

/** A port reference known to be an output (a connection's driver). */
export interface OutputPortRef extends PortRef {
  readonly portId: OutputPortId;
}

/** A port reference known to be an input (a connection's sink). */
export interface InputPortRef extends PortRef {
  readonly portId: InputPortId;
}

/**
 * A logical connection, always stored driver → sink: `from` is an output
 * port, `to` is an input port. An output may fan out to many inputs; each
 * input has at most one connection.
 */
export interface FreeLabConnection {
  readonly id: ConnectionId;
  readonly from: OutputPortRef;
  readonly to: InputPortRef;
}

/** String key for a port: `${componentId}:${portId}` (see `portKey`). */
export type PortKey = `${ComponentId}:${PortId}`;

// ── Circuit state ────────────────────────────────────────────────────────

/** The authoritative Free Lab circuit (owned by Member B's state). */
export interface FreeLabCircuit {
  /** Contract version, bumped on any breaking change to this shape. */
  readonly version: 1;
  readonly components: readonly FreeLabComponent[];
  readonly connections: readonly FreeLabConnection[];
}

// ── Validation ───────────────────────────────────────────────────────────

export type FreeLabErrorCode =
  // structure
  | "component-limit"
  | "duplicate-component-id"
  | "unknown-component"
  | "unknown-type"
  | "unknown-port"
  // placement
  | "board-full" // no legal free cell left for a new component
  | "invalid-position" // x or z is not a finite number
  | "off-grid"
  | "out-of-bounds"
  | "overlap"
  | "invalid-rotation"
  // connections
  | "duplicate-connection-id"
  | "unknown-connection"
  | "wrong-direction"
  | "self-connection"
  | "input-already-driven"
  | "cycle";

export interface FreeLabValidationError {
  readonly code: FreeLabErrorCode;
  /** Components involved (e.g. both parts of an overlap, every part of a cycle). */
  readonly componentIds: readonly ComponentId[];
  readonly connectionId?: ConnectionId;
  readonly port?: PortRef;
}

/** Result of validating an intent or a whole circuit. */
export type FreeLabValidation =
  | { readonly ok: true }
  | { readonly ok: false; readonly errors: readonly FreeLabValidationError[] };

// ── Evaluation ───────────────────────────────────────────────────────────

/** Why a port's signal is `null`. */
export type UnresolvedReason =
  | "unconnected-input" // an input with no driver
  | "upstream-unresolved" // depends on an unresolved signal
  | "cycle"; // part of (or fed only through) a feedback loop

/**
 * Output of the Free Lab engine (Batch I1). Total: evaluating never throws;
 * problems are reported in `errors` and as `null` signals.
 * Consumers treat a MISSING key in any of these maps exactly like `null`
 * (unresolved) — never as 0.
 */
export interface FreeLabEvaluation {
  /** Signal at every port of every component, keyed by `portKey`. */
  readonly ports: Readonly<Record<PortKey, Signal>>;
  /** Reason for every port whose signal is `null`. */
  readonly unresolved: Readonly<Partial<Record<PortKey, UnresolvedReason>>>;
  /** Signal carried by each connection (= its driver's output signal). */
  readonly connections: Readonly<Record<ConnectionId, Signal>>;
  /** Each LED's lit state (= its in1 signal); `null` must render unlit + "unresolved". */
  readonly leds: Readonly<Record<ComponentId, Signal>>;
  /** Circuit-level problems found during evaluation (e.g. cycles). */
  readonly errors: readonly FreeLabValidationError[];
}
