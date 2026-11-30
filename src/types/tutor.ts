/**
 * Shared AI tutor types — FROZEN CONTRACT (see INTEGRATION_CONTRACTS.md).
 * Owner: Member 4 (API/Worker). UI presentation: Member 1.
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

export interface TutorResponse {
  reply: string;
  model?: string;
  error?: string;
}
