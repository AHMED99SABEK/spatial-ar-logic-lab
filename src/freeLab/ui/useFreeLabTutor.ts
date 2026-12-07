/**
 * L2 — Free Lab tutor session (owner: Member B).
 *
 * One TutorClient per Free Lab visit: it is created with the screen and
 * cancelled when the learner leaves the lab, so no request outlives the
 * screen. Requests are sent ONLY when the learner asks (a typed question,
 * a suggestion or "Ask the tutor about this part"), never on circuit
 * changes or hand-tracking frames.
 *
 * Each ask snapshots the circuit from the authoritative store at that
 * moment. If the circuit changes while the request is pending, the answer
 * is still shown but marked as being about the circuit as it was when the
 * learner asked. The reply is shown as plain text; the tutor never changes
 * the circuit.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FreeLabTutorIntent, TutorResponse } from "../../types/tutor";
import { createTutorClient, isLocalFallback } from "../../services/TutorClient";
import { useAppStore } from "../../store/useAppStore";
import { useFreeLabStore } from "../state";
import { buildFreeLabTutorRequest, tutorCircuitSignature } from "../tutor/request";

export type TutorTurn =
  | { readonly id: number; readonly kind: "user"; readonly text: string }
  | { readonly id: number; readonly kind: "tutor"; readonly text: string; readonly local: boolean; readonly stale: boolean }
  | { readonly id: number; readonly kind: "error" };

export interface FreeLabTutorSession {
  readonly turns: readonly TutorTurn[];
  readonly busy: boolean;
  /** null until the first answer says whether live AI or the local library replied. */
  readonly live: boolean | null;
  /** Ask the tutor. `shown` is the learner-visible text of the question (if any). */
  ask(intent: FreeLabTutorIntent, question?: string): void;
}

/**
 * How a settled response appears in the conversation (pure, unit-tested):
 * cancelled/superseded → nothing; an empty reply → an "unavailable" turn;
 * otherwise a tutor turn marked local/live and stale when the circuit
 * changed after the question was asked.
 */
export function turnForResponse(
  response: TutorResponse,
  signatureAtAsk: string,
  signatureNow: string,
  id: number
): TutorTurn | null {
  if (response.error === "tutor-cancelled" || response.error === "tutor-superseded") return null;
  if (response.reply === "") return { id, kind: "error" };
  return { id, kind: "tutor", text: response.reply, local: isLocalFallback(response), stale: signatureNow !== signatureAtAsk };
}

export function useFreeLabTutor(): FreeLabTutorSession {
  const client = useMemo(() => createTutorClient(), []);
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<boolean | null>(null);
  const busyRef = useRef(false);
  const nextId = useRef(1);
  const mounted = useRef(true);

  // Leaving the lab cancels any request in flight (its result is dropped).
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      client.cancel();
    };
  }, [client]);

  const ask = useCallback(
    (intent: FreeLabTutorIntent, question?: string) => {
      if (busyRef.current) return; // one question at a time
      const s = useFreeLabStore.getState();
      const language = useAppStore.getState().settings.language;
      const signature = tutorCircuitSignature(s.model.circuit);
      const request = buildFreeLabTutorRequest(s.model.circuit, {
        language,
        intent,
        selectedId: s.selectedId,
        recentError: s.lastErrors[0]?.code ?? null,
        userMessage: question,
      });
      if (question?.trim()) setTurns((t) => [...t, { id: nextId.current++, kind: "user", text: question.trim() }]);
      busyRef.current = true;
      setBusy(true);
      void client.ask(request).then((response) => {
        busyRef.current = false;
        if (!mounted.current) return;
        setBusy(false);
        const turn = turnForResponse(response, signature, tutorCircuitSignature(useFreeLabStore.getState().model.circuit), nextId.current);
        if (!turn) return;
        nextId.current += 1;
        if (turn.kind === "tutor") setLive(!turn.local);
        setTurns((t) => [...t, turn]);
      });
    },
    [client]
  );

  return { turns, busy, live, ask };
}
