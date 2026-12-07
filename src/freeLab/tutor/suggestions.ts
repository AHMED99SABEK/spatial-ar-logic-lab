/**
 * L2 — suggested tutor questions for the current Free Lab board (pure).
 * Each suggestion is an intent plus a translation key for its text; the
 * text is also sent as the learner's question so the live tutor and the
 * local fallback answer the same thing.
 */
import type { FreeLabTutorIntent } from "../../types/tutor";
import type { ComponentId, FreeLabCircuit, FreeLabEvaluation } from "../contracts/types";
import { describeCircuit } from "./facts";

export interface TutorSuggestion {
  readonly intent: FreeLabTutorIntent;
  readonly key: string;
}

export const MAX_TUTOR_SUGGESTIONS = 4;

export function tutorSuggestions(circuit: FreeLabCircuit, evaluation: FreeLabEvaluation, selectedId: ComponentId | null): TutorSuggestion[] {
  if (circuit.components.length === 0) {
    return [
      { intent: "explain-circuit", key: "freeLab.tutor.suggest.start" },
      { intent: "user-question", key: "freeLab.tutor.suggest.halfAdder" },
      { intent: "user-question", key: "freeLab.tutor.suggest.nandNor" },
    ];
  }
  const f = describeCircuit(circuit, evaluation, selectedId);
  const out: TutorSuggestion[] = [];
  if (f.selected) out.push({ intent: "explain-selected", key: "freeLab.tutor.suggest.selected" });
  out.push({ intent: "explain-circuit", key: "freeLab.tutor.suggest.circuit" });
  if (f.leds.some((l) => l.state !== "ON")) out.push({ intent: "find-problems", key: "freeLab.tutor.suggest.ledOff" });
  if (f.unconnectedInputs.length > 0) out.push({ intent: "find-problems", key: "freeLab.tutor.suggest.missing" });
  out.push({ intent: "user-question", key: f.patterns.length > 0 ? "freeLab.tutor.suggest.fullAdder" : "freeLab.tutor.suggest.halfAdder" });
  out.push({ intent: "user-question", key: "freeLab.tutor.suggest.simplify" });
  return out.slice(0, MAX_TUTOR_SUGGESTIONS);
}
