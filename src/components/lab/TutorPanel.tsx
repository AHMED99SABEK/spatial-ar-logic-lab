import { Bot, Send, Sparkles, X, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { evaluateCircuit } from "../../types/circuit";
import type { TutorIntent, TutorRequest, TutorResponse } from "../../types/tutor";
import { createTutorClient, isLocalFallback, type TutorClientInstance } from "../../services/TutorClient";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../ui";
import { BrandMark } from "./brand";

/**
 * AI Lab Tutor (Page 07, SDD §4.7 / §9, D027; D021 Task C; Batch 3C
 * redesign).
 *
 * Presentation ONLY (the frozen contract: the tutor explains, never
 * computes, validates, or advances anything — all circuit values sent are
 * ALREADY computed by the deterministic evaluateCircuit; the AI's reply is
 * displayed as plain text and cannot touch store state).
 *
 * All networking goes through the tested TutorClient (timeout, cooldown,
 * in-flight dedup, cancellation/supersession, validation, local fallback
 * via LocalTutor) — this component owns no fetch/timeout/fallback logic.
 *
 * Batch 3C presentation layer:
 *  - Branded header: mark + "AI Lab Tutor" + role line + honest
 *    LIVE-AI / LOCAL-GUIDANCE mode chip (driven by the last response's
 *    isLocalFallback) + close control.
 *  - Conversation: learner bubbles (teal, right) vs tutor messages
 *    (neutral surface, left) with a small "You"/tutor label row; loading
 *    (thinking dots), error (retry affordance) and local-fallback
 *    states all styled distinctly.
 *  - Quick actions: the four frozen intents, contextualized per lesson
 *    phase — placement hints while placing, test explanations while
 *    testing, a state recap once complete.
 *  - Auto-scroll: only follows the tail when the user is already near the
 *    bottom; reading older messages pins the view (scroll listener
 *    threshold), so history is never yanked away.
 *  - Virtual keyboard: the panel caps at 60svh (small-viewport units
 *    shrink with the on-screen keyboard) and the input row is a sticky
 *    footer inside the scroll container, so focus + keyboard never hide
 *    the composer.
 *  - Remains anchored in the workspace's bottom-left dock (never overlaps
 *    the tray); the popover opens above the FAB, capped to fit short
 *    screens via the shared Popover viewport cap.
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
  // Honest mode indicator: unknown until a response classifies itself.
  const [liveMode, setLiveMode] = useState<boolean | null>(null);
  const lessonPhase = useAppStore((s) => s.lessonPhase); // re-render hook
  const labMode = useAppStore((s) => s.labMode);
  void lessonPhase;
  void labMode;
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

  // Auto-scroll: follow the tail only while the learner is at (or near) the
  // bottom — reading history pins the view.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [open]);
  useEffect(() => {
    if (!open || !atBottomRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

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
      setLiveMode(!isLocalFallback(response));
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

  // Quick actions (the four frozen intents), contextualized by lesson
  // stage: placement guidance while gates are missing, testing help once
  // the circuit runs, and a state recap after completion. The intents and
  // the TutorClient API are unchanged.
  const suggestions: { intent: TutorIntent; label: string }[] = useMemo(() => {
    const phase = useAppStore.getState().lessonPhase;
    if (phase === "complete") {
      return [
        { intent: "explain-state", label: t("tutor.suggest.state") },
        { intent: "user-question", label: t("tutor.suggest.andGate") },
      ];
    }
    if (phase === "run-tests") {
      return [
        { intent: "explain-state", label: t("tutor.suggest.state") },
        { intent: "step-help", label: t("tutor.suggest.step") },
      ];
    }
    // Build phase: placement first, then the gate question.
    return [
      { intent: "placement-hint", label: t("tutor.suggest.placement") },
      { intent: "step-help", label: t("tutor.suggest.step") },
      { intent: "user-question", label: t("tutor.suggest.andGate") },
    ];
  }, [t, lessonPhase, labMode]);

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

  const modeChip = liveMode === null ? null : (
    <span
      className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase
        tracking-wider ${liveMode ? "bg-primary-soft text-primary" : "border border-warning/40 bg-warning-soft text-warning"}`}
    >
      {liveMode ? <Zap className="size-3" aria-hidden /> : null}
      {liveMode ? t("tutor.liveAi") : t("tutor.localMode")}
    </span>
  );

  return (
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
        side="top"
        align="start"
        className="flex h-[min(60svh,24rem)] max-h-[min(60svh,24rem)] w-[min(20rem,calc(100vw-1.5rem))]
          flex-col gap-0 overflow-hidden p-0 lg:w-[22rem]"
        onOpenAutoFocus={(e) => {
          // Mark the hint as seen when the panel opens (badge clears).
          setHintShown(true);
          e.preventDefault();
        }}
      >
        {/* Header: branding + honest mode + close */}
        <div className="flex shrink-0 items-start gap-2.5 border-b border-border p-3">
          <span className="mt-0.5 shrink-0" aria-hidden>
            <BrandMark size={26} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="flex items-center gap-2 text-body font-semibold text-text-primary">
              {t("tutor.title")}
              {modeChip}
            </p>
            <p className="truncate text-caption text-text-secondary">{t("tutor.role")}</p>
          </div>
          <PopoverClose asChild>
            <button
              aria-label={t("tutor.close")}
              className="flex size-9 shrink-0 items-center justify-center rounded-md text-text-secondary
                transition-colors hover:bg-surface-raised hover:text-text-primary
                focus-visible:outline-2 focus-visible:outline-primary"
            >
              <X className="size-5" aria-hidden />
            </button>
          </PopoverClose>
        </div>

        {/* Conversation — the only scrollable region */}
        <div
          ref={scrollRef}
          className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3"
          aria-live="polite"
        >
          {messages.length === 0 && (
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md
                bg-primary-soft text-primary">
                <Sparkles className="size-4" aria-hidden />
              </span>
              <p className="rounded-md bg-surface-raised p-2.5 text-caption leading-relaxed
                text-text-primary">
                {t("tutor.intro")}
              </p>
            </div>
          )}
          {messages.map((m, i) =>
            m.kind === "user" ? (
              <div key={i} className="flex flex-col items-end gap-0.5">
                <span className="pr-1 text-[10px] font-semibold uppercase tracking-wider
                  text-text-muted">{t("tutor.you")}</span>
                <p className="max-w-[85%] rounded-md rounded-br-sm bg-primary-soft p-2.5
                  text-caption font-medium leading-relaxed text-text-primary">
                  {m.text}
                </p>
              </div>
            ) : m.kind === "tutor" ? (
              <div key={i} className="flex flex-col items-start gap-0.5">
                <span className="pl-1 text-[10px] font-semibold uppercase tracking-wider
                  text-text-muted">{t("tutor.title")}</span>
                <p className="max-w-[90%] whitespace-pre-wrap rounded-md rounded-bl-sm bg-surface-raised
                  p-2.5 font-mono text-caption leading-relaxed text-text-primary">
                  {m.text}
                </p>
                {m.local && (
                  <p role="status" className="pl-1 text-[10px] font-medium text-warning">
                    {t("tutor.localFallbackNote")}
                  </p>
                )}
              </div>
            ) : (
              <div key={i} className="flex items-center gap-2">
                <p role="alert" className="flex-1 rounded-md border border-warning/40 bg-warning-soft
                  p-2.5 text-caption leading-relaxed text-warning">
                  {t("tutor.unavailable")}
                </p>
                {/* B2-02: retries the ORIGINAL intent/message, fresh context. */}
                <button
                  onClick={() => void retryAsk(m.intent, m.userMessage)}
                  disabled={busy}
                  className="flex min-h-11 shrink-0 items-center rounded-md px-3 text-caption font-semibold
                    text-primary transition-colors hover:bg-primary-soft
                    focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
                >
                  {t("tutor.retry")}
                </button>
              </div>
            )
          )}
          {busy && (
            <div className="flex items-center gap-2 pl-1" role="status">
              <span className="tutor-thinking flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-primary" />
                <span className="size-1.5 rounded-full bg-primary" />
                <span className="size-1.5 rounded-full bg-primary" />
              </span>
              <span className="text-caption text-text-secondary">{t("tutor.thinking")}</span>
              <style>{`
                @keyframes tutor-think { 0%, 100% { opacity: 0.25 } 50% { opacity: 1 } }
                .tutor-thinking span { animation: tutor-think 1.1s ease-in-out infinite }
                .tutor-thinking span:nth-child(2) { animation-delay: 0.18s }
                .tutor-thinking span:nth-child(3) { animation-delay: 0.36s }
                @media (prefers-reduced-motion: reduce) {
                  .tutor-thinking span { animation: none; opacity: 0.7 }
                }
              `}</style>
            </div>
          )}
        </div>

        {/* Quick actions — the frozen intents, stage-contextualized */}
        <div className="flex shrink-0 flex-wrap gap-1.5 border-t border-border px-3 pt-2.5">
          {suggestions.map((s) => (
            <button
              key={s.intent}
              onClick={() => askSuggestion(s.intent, s.label)}
              disabled={busy}
              className="min-h-9 rounded-full border border-border bg-surface px-2.5 text-caption
                text-text-secondary transition-colors hover:border-primary/40 hover:bg-primary-soft
                hover:text-primary disabled:opacity-50
                focus-visible:outline-2 focus-visible:outline-primary"
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Composer — sticky at the panel foot; svh caps keep it visible
            above the mobile virtual keyboard */}
        <form
          className="flex shrink-0 items-center gap-1.5 p-3 pt-2"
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
            className="min-h-11 min-w-0 flex-1 rounded-md border border-border-strong/60 bg-surface px-3 text-body
              text-text-primary shadow-elevation-1 placeholder:text-text-muted
              focus-visible:outline-2 focus-visible:outline-primary"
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
      </PopoverContent>
    </Popover>
  );
}
