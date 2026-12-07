/**
 * Shared AI tutor types — FROZEN CONTRACT (see INTEGRATION_CONTRACTS.md).
 * Owner: Member 4 (API/Worker). UI presentation: Member 1.
 *
 * D039 (L2) extended the contract WITHOUT changing the Guided Lab request:
 * `TutorRequest` is unchanged and still has no `lab` field. The Free Lab
 * sends the separate `FreeLabTutorRequest` variant, discriminated by
 * `lab: "free-lab"`; `/api/tutor` accepts `AnyTutorRequest`.
 */

import type { Language } from "./app";

export type TutorIntent =
  | "explain-state"
  | "placement-hint"
  | "step-help"
  | "user-question";

export interface TutorRequest {
  language: Language;
  intent: TutorIntent;
  objectiveId: string;
  gate1: "AND" | null;
  gate2: "XOR" | null;
  inputA: 0 | 1;
  inputB: 0 | 1;
  andOutput: 0 | 1;
  finalOutput: 0 | 1;
  recentMistake?: string;
  userMessage?: string;
}

// ── Free Lab variant (D039) ─────────────────────────────────────────────

/** What the learner asked the Free Lab tutor for. */
export type FreeLabTutorIntent =
  | "explain-circuit" // what does my circuit do?
  | "explain-selected" // what does the selected part do?
  | "find-problems" // why is my LED off / unresolved, what is missing?
  | "user-question"; // free text

export type FreeLabTutorComponentType = "AND" | "OR" | "NOT" | "NAND" | "NOR" | "XOR" | "XNOR" | "SWITCH" | "LED";

/**
 * One placed part. Positions and rotations are deliberately NOT sent: logic
 * does not depend on them. `value` is present for (and only for) switches.
 */
export interface FreeLabTutorComponent {
  id: string;
  type: FreeLabTutorComponentType;
  label: string;
  value?: 0 | 1;
}

/** One wire: the `from` part's output drives input `port` of the `to` part. */
export interface FreeLabTutorConnection {
  from: string;
  to: string;
  port: "in1" | "in2";
}

/**
 * Bounded snapshot of the learner's Free Lab circuit. It carries STRUCTURE
 * only (parts, switch values, wires): every signal, LED state and
 * unresolved reason is recomputed from it with the pure Free Lab engine,
 * on the server for the live tutor and in the browser for the fallback.
 */
export interface FreeLabTutorRequest {
  lab: "free-lab";
  language: Language;
  intent: FreeLabTutorIntent;
  circuit: {
    components: FreeLabTutorComponent[];
    connections: FreeLabTutorConnection[];
  };
  /** Selected part id (must exist in `circuit.components`). */
  selectedId?: string;
  /** Code of the learner's most recent rejected action (FreeLabErrorCode). */
  recentError?: string;
  userMessage?: string;
}

/** Every request `/api/tutor` accepts. */
export type AnyTutorRequest = TutorRequest | FreeLabTutorRequest;

export function isFreeLabTutorRequest(request: AnyTutorRequest): request is FreeLabTutorRequest {
  return (request as Partial<FreeLabTutorRequest>).lab === "free-lab";
}

export interface TutorResponse {
  reply: string;
  model?: string;
  error?: string;
}
