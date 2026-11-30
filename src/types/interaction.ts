/**
 * Shared interaction types — FROZEN CONTRACT (see INTEGRATION_CONTRACTS.md).
 * Owners: Members 2 + 3. Member 3 emits normalized input frames;
 * Member 2's scene controller owns hit testing, transforms, snap and commit.
 */

export type InteractionTarget =
  | { kind: "component"; id: string }
  | { kind: "workspace-handle"; id: "workspace-perimeter" };

/** Source-agnostic input frame: hand tracking or pointer/touch. */
export interface InteractionFrame {
  source: "hand" | "pointer";
  /** Normalized pointer in [0,1] x [0,1], origin top-left of the viewport. */
  normalizedPointer: { x: number; y: number };
  /** Pinch (hand) or primary-button/pointer-down (pointer) engagement. */
  grabActive: boolean;
  /** Palm orientation estimate from hand landmarks, if stable. */
  palmQuaternion?: [number, number, number, number];
  confidence: number;
  timestamp: number;
}

export type TransformPhase = "start" | "move" | "release" | "cancel";

export interface TransformCommand {
  target: InteractionTarget;
  position?: [number, number, number];
  quaternion?: [number, number, number, number];
  phase: TransformPhase;
}

/** Result of a completed drop, decided only by the scene controller. */
export type PlacementOutcome =
  | { kind: "placed"; socketId: string; gateType: string }
  | { kind: "invalid"; socketId: string; gateType: string; reason: string }
  | { kind: "cancelled" };

/** Commands the UI/other members may issue to the scene. */
export type SceneCommand =
  | { type: "spawn-gate"; gateType: "AND" | "XOR" | "OR" | "NOT" }
  | { type: "reset-workspace" };
