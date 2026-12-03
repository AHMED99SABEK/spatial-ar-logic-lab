import { Bot, Send, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { evaluateCircuit } from "../../types/circuit";
import type { TutorIntent, TutorRequest, TutorResponse } from "../../types/tutor";
import { createTutorClient, isLocalFallback, type TutorClientInstance } from "../../services/TutorClient";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../ui";

/**
 * Floating AI Tutor (Page 07, SDD §4.7 / §9, D027; D021 Task C).
 *
 * Presentation ONLY (the frozen contract: the tutor explains, never
 * computes, validates, or advances anything — all circuit values sent are
 * ALREADY computed by the deterministic evaluateCircuit; the AI's reply is
 * displayed as text and cannot touch store state).
 *
 * All networking goes through the tested TutorClient (timeout, cooldown,
 * in-flight dedup, cancellation/supersession, validation, local fallback
 * via LocalTutor) — this component owns no fetch/timeout/fallback logic.
 * The session-scoped instance is created per mount and cancelled on
 * unmount; the workspace remounts it on session reset (fresh chat, no
 * stale responses).
 *
 * Response handling per the client's handoff contract:
 *  - tutor-cancelled / tutor-superseded → silently ignored.
 *  - tutor-error → generic unavailable note, no empty tutor message.
 *  - local fallback (tutor-fallback-*) → reply + AI-unavailable indicator.
 *  - live → reply rendered as plain text only.
 */

type ChatTurn =
  | { kind: "user"; text: string }
  | { kind: "tutor"; text: string; local: boolean }
  | { kind: "error"; intent: TutorIntent; userMessage?: string };

export interface TutorPanelProps {
  /**
   * "Ask AI to Review" request (SDD §3.5 completion action, D021 Task D):
   * the workspace sets this when the learner taps the action. The panel
   * consumes it EXACTLY once via onReviewConsumed — including deferring
   * the ask until an in-flight request settles (B2-03).
   */
  reviewPending?: boolean;
  /** Called once the panel has actually issued (or started) the review ask. */
  onReviewConsumed?: () => void;
}

export function TutorPanel({ reviewPending, onReviewConsumed }: TutorPanelProps) {
  const t = useT();
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [hintAvailable, setHintAvailable] = useState(false);
  const [hintShown, setHintShown] = useState(false);
  const [open, setOpen] = useState(false);
  const lastMistake = useAppStore((s) => s.lessonPhase); // re-render hook
  void lastMistake;
  const mistakeRef = useRef<string | null>(null);

  // Session-scoped client: cancelled on unmount (and thus on the
  // workspace's session-reset remount — no stale chat or responses).
  const client: TutorClientInstance = useMemo(() => createTutorClient(), []);
  useEffect(() => () => client.cancel(), [client]);

  // B2-01: the mistake context mirrors the engine's lastMistake after EVERY
  // placement outcome (the workspace dispatches on each). A null reason
  // clears both the context and the hint badge — the engine nulls
  // lastMistake on successful placement, so resolving the mistake clears
  // the indicator. The engine remains the sole lesson-state authority.
  useEffect(() => {
    const onMistake = (ev: Event) => {
      const detail = (ev as CustomEvent<{ reason: string | null }>).detail;
      const reason = detail?.reason ?? null;
      mistakeRef.current = reason;
      if (reason !== null) {
        setHintAvailable(true);
        setHintShown(false);
      } else {
        setHintAvailable(false);
        setHintShown(false);
      }
    };
    window.addEventListener("tutor-mistake", onMistake);
    return () => window.removeEventListener("tutor-mistake", onMistake);
  }, []);

  const buildRequest = useCallback(
    (intent: TutorIntent, userMessage?: string): TutorRequest => {
      const s = useAppStore.getState();
      const { andOutput, finalOutput } = evaluateCircuit({ a: s.inputA, b: s.inputB });
      const recentMistake = mistakeRef.current ?? undefined;
      return {
        language: s.settings.language,
        intent,
        objectiveId: s.lessonPhase,
        gate1: s.sockets.gate_slot_1 === "AND" ? "AND" : null,
        gate2: s.sockets.gate_slot_2 === "XOR" ? "XOR" : null,
        inputA: s.inputA,
        inputB: s.inputB,
        andOutput,
        finalOutput,
        ...(recentMistake !== undefined ? { recentMistake } : {}),
        userMessage,
      };
    },
    []
  );

  const ask = useCallback(
    async (intent: TutorIntent, userMessage?: string) => {
      if (busy) return; // duplicate-send prevention (client also dedups)
      setBusy(true);
      let response: TutorResponse;
      try {
        response = await client.ask(buildRequest(intent, userMessage));
      } finally {
        setBusy(false);
      }
      // Cancelled / superseded / client-level errors: show nothing.
      if (
        response.error === "tutor-cancelled" ||
        response.error === "tutor-superseded" ||
        response.error === "tutor-error" ||
        response.error === "tutor-invalid-request" ||
        response.reply === ""
      ) {
        if (response.error === "tutor-error" || response.error === "tutor-invalid-request") {
          setMessages((m) => [...m, { kind: "error", intent, userMessage }]);
        }
        return;
      }
      setMessages((m) => [
        ...m,
        { kind: "tutor", text: response.reply, local: isLocalFallback(response) },
      ]);
    },
    [busy, buildRequest, client]
  );

  /** Send a learner-initiated question (adds the user chat bubble). */
  const sendAsk = useCallback(
    (intent: TutorIntent, userMessage?: string) => {
      if (busy) return;
      if (userMessage !== undefined) {
        setMessages((m) => [...m, { kind: "user", text: userMessage }]);
      }
      void ask(intent, userMessage);
    },
    [busy, ask]
  );

  /**
   * B2-02: retry re-issues the ORIGINAL request (intent + userMessage),
   * rebuilding the circuit context fresh — with NO duplicate user bubble
   * (the user message is already in the chat). Loading guards, cooldown,
   * cancellation and fallback all come from the client's ask() path.
   */
  const retryAsk = useCallback(
    (intent: TutorIntent, userMessage?: string) => {
      if (busy) return;
      // Replace the error turn with the new attempt (single retry affordance).
      setMessages((m) => (m.at(-1)?.kind === "error" ? m.slice(0, -1) : m));
      void ask(intent, userMessage);
    },
    [busy, ask]
  );

  // "Ask AI to Review" (SDD §3.5): the completion overlay sets
  // reviewPending; the panel opens and issues ONE explain-state ask.
  // B2-03: the request is handled exactly once — if another request is in
  // flight, the pending flag is kept and the effect re-fires when busy
  // settles (busy is a dependency), so the review is never silently
  // dropped. Consumption is a single onReviewConsumed() call issued only
  // when the ask actually starts. The ref guard prevents double-asking if
  // the effect re-runs between the busy check and the ask call.
  const askRef = useRef(ask);
  askRef.current = ask;
  const reviewHandledRef = useRef(false);
  useEffect(() => {
    if (!reviewPending) {
      reviewHandledRef.current = false;
      return;
    }
    if (reviewHandledRef.current) return;
    setOpen(true);
    if (busy) return; // deferred: re-fires when busy changes
    reviewHandledRef.current = true;
    onReviewConsumed?.();
    void askRef.current("explain-state");
  }, [reviewPending, busy, onReviewConsumed]);

  const suggestions: { intent: TutorIntent; label: string }[] = [
    { intent: "explain-state", label: t("tutor.suggest.state") },
    { intent: "step-help", label: t("tutor.suggest.step") },
    { intent: "placement-hint", label: t("tutor.suggest.placement") },
    { intent: "user-question", label: t("tutor.suggest.andGate") },
  ];

  const send = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    void sendAsk("user-question", text);
  };

  // Suggested questions as one-shot prompts (intent-bearing).
  const askSuggestion = (intent: TutorIntent, label: string) => {
    if (intent === "user-question") {
      void sendAsk(intent, label);
    } else {
      void sendAsk(intent);
    }
  };

  return (
    <div className="pointer-events-auto absolute bottom-3 right-3 z-30 -translate-y-[4.75rem]">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            aria-label={t("tutor.open")}
            aria-expanded={open}
            className="relative flex size-[52px] items-center justify-center rounded-full bg-primary text-on-primary
              shadow-elevation-3 transition-transform focus-visible:outline-2 focus-visible:outline-primary
              focus-visible:outline-offset-2 active:scale-95"
          >
            <Bot className="size-7" aria-hidden />
            {hintAvailable && !hintShown && (
              <span
                className="absolute right-1 top-1 size-3 rounded-full border-2 border-surface bg-accent-vivid"
                aria-hidden
              />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="flex max-h-[55vh] w-[min(20rem,calc(100vw-1.5rem))] flex-col gap-2 p-3"
          onOpenAutoFocus={(e) => {
            // Mark the hint as seen when the panel opens (badge clears).
            setHintShown(true);
            e.preventDefault();
          }}
        >
          {/* Header: identity + close */}
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-subtitle font-semibold text-text-primary">
              <Bot className="size-4 text-primary" aria-hidden />
              {t("tutor.title")}
            </p>
            <span className="flex items-center gap-1 rounded-full border border-primary/25 bg-primary-soft px-2 py-0.5 text-caption font-semibold text-primary">
              <Sparkles className="size-3" aria-hidden />
              {t("tutor.badge")}
            </span>
          </div>

          {/* Explanation area */}
          <div className="flex min-h-20 flex-col gap-2 overflow-y-auto">
            {messages.length === 0 && (
              <p className="rounded-md bg-surface-raised p-2 text-caption text-text-secondary">
                {t("tutor.intro")}
              </p>
            )}
            {messages.map((m, i) =>
              m.kind === "user" ? (
                <p
                  key={i}
                  className="max-w-[85%] self-end rounded-md bg-primary-soft p-2 text-caption text-text-primary"
                >
                  {m.text}
                </p>
              ) : m.kind === "tutor" ? (
                <div key={i} className="flex max-w-[90%] flex-col gap-1">
                  <p className="rounded-md bg-surface-raised p-2 text-caption text-text-primary">
                    {m.text}
                  </p>
                  {m.local && (
                    <p role="status" className="text-[11px] text-warning">
                      {t("tutor.localFallbackNote")}
                    </p>
                  )}
                </div>
              ) : (
                <div key={i} className="flex items-center gap-2">
                  <p role="alert" className="flex-1 rounded-md border border-warning/40 bg-warning-soft p-2 text-caption text-warning">
                    {t("tutor.unavailable")}
                  </p>
                  {/* B2-02: retries the ORIGINAL intent/message, fresh context. */}
                  <button
                    onClick={() => void retryAsk(m.intent, m.userMessage)}
                    disabled={busy}
                    className="shrink-0 rounded-full px-3 py-1.5 text-caption font-semibold text-primary
                      underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary
                      disabled:opacity-50"
                  >
                    {t("tutor.retry")}
                  </button>
                </div>
              )
            )}
            {busy && (
              <p className="text-caption text-text-secondary" role="status">
                {t("tutor.thinking")}
              </p>
            )}
          </div>

          {/* Suggested questions (all four frozen intents) */}
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map((s) => (
              <button
                key={s.intent}
                onClick={() => askSuggestion(s.intent, s.label)}
                disabled={busy}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-caption text-text-secondary
                  transition-colors hover:border-border-strong hover:text-text-primary disabled:opacity-50
                  focus-visible:outline-2 focus-visible:outline-primary"
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Text input + send */}
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t("tutor.placeholder")}
              aria-label={t("tutor.placeholder")}
              maxLength={300}
              className="min-h-11 min-w-0 flex-1 rounded-md border border-border-strong/60 bg-surface px-3 text-body text-text-primary
                shadow-elevation-1 placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-primary"
            />
            <button
              type="submit"
              aria-label={t("tutor.send")}
              disabled={busy || !draft.trim()}
              className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary text-on-primary
                transition-colors hover:bg-primary-strong disabled:opacity-50 focus-visible:outline-2
                focus-visible:outline-primary focus-visible:outline-offset-2"
            >
              <Send className="size-5" aria-hidden />
            </button>
          </form>

          {/* Close button: PopoverClose provides real close semantics. */}
          <PopoverClose asChild>
            <button
              aria-label={t("tutor.close")}
              className="flex items-center justify-center gap-1.5 rounded-md border border-border py-2 text-caption
                font-medium text-text-secondary transition-colors hover:bg-surface-raised focus-visible:outline-2
                focus-visible:outline-primary"
            >
              <X className="size-3.5" aria-hidden />
              {t("tutor.close")}
            </button>
          </PopoverClose>
        </PopoverContent>
      </Popover>
    </div>
  );
}
