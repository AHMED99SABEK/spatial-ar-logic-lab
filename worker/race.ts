/**
 * Race helpers shared by the tutor route and the LLM provider client —
 * Member 4 (Day 2 Review C corrections).
 *
 * Pattern (mirrors src/services/TutorClient.ts): an operation (fetch, stream
 * read) is raced against a "stop" promise driven by an explicit deadline
 * and/or caller cancellation. Rejections are absorbed into the outcome —
 * classification NEVER inspects exception types, because some fetch/stream
 * implementations ignore AbortSignal and an AbortError cannot be relied on.
 * Callers classify via explicit flags (e.g. timedOut) checked after every
 * await, and the stop promise never depends on the operation settling.
 */

export type StopOutcome<T> =
  | { kind: "ok"; value: T }
  | { kind: "error" }
  | { kind: "stop" };

/**
 * Races an operation against the stop signal. The operation's rejections are
 * absorbed here (so a never-settling or late-rejecting operation can never
 * produce an unhandled rejection or a hung caller); classification happens
 * via the caller's explicit flags, never by inspecting exception types.
 */
export function raceStop<T>(
  operation: Promise<T>,
  stop: Promise<"stop">
): Promise<StopOutcome<T>> {
  return Promise.race([
    operation.then(
      (value): StopOutcome<T> => ({ kind: "ok", value }),
      (): StopOutcome<T> => ({ kind: "error" })
    ),
    stop.then((): StopOutcome<T> => ({ kind: "stop" })),
  ]);
}

/**
 * Best-effort, fire-and-forget cancellation. Never throws synchronously,
 * never rejects, and never blocks the caller — a stream whose cancel()
 * itself hangs must not delay the error response (W-04).
 */
export function safeCancel(
  target: { cancel(reason?: unknown): Promise<void> } | null | undefined
): void {
  if (!target) return;
  try {
    void target.cancel().catch(() => undefined);
  } catch {
    // Synchronous cancellation failure — cleanup is best-effort by design.
  }
}
