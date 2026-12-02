import { Bot, Send, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { evaluateCircuit } from "../../types/circuit";
import type { TutorIntent, TutorRequest, TutorResponse } from "../../types/tutor";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../ui";

/**
 * Floating AI Tutor (Page 07, SDD §4.7 / §9, D027).
 *
 * Presentation ONLY (the frozen contract: the tutor explains, never
 * computes, validates, or advances anything — all circuit values sent are
 * ALREADY computed by the deterministic evaluateCircuit; the AI's reply is
 * displayed as text and cannot touch store state).
 *
 * - Bubble: 52px cyan-accented, positioned above the bottom sheet, with a
 *   dot badge when a hint is available after a mistake (never auto-opens).
 * - Panel (Popover): ILMU Tutor identity, concise explanation area,
 *   suggested questions (one per supported intent), text input + send,
 *   close, loading / timeout / error states with retry, and a LOCAL
 *   fallback explanation when the AI is unavailable.
 * - Requests carry only structured lesson context (language, intent,
 *   objective, placements, inputs, evaluator outputs, mistake, message) —
 *   never camera frames, landmarks, or storage. 8s timeout via AbortController;
 *   requests never block the circuit or gestures (fire-and-forget async).
 */

type ChatTurn =
  | { kind: "user"; text: string }
  | { kind: "tutor"; text: string }
  | { kind: "error"; retry: () => void };

const REQUEST_TIMEOUT_MS = 8000;

// Local fallback explanations (SDD §9.5) — static, per intent, EN/MS.
const FALLBACK: Record<TutorIntent, { en: string; ms: string }> = {
  "explain-state": {
    en: "Right now the target circuit is Y = (A AND B) XOR B. When both A and B are 1, the AND gate outputs 1, and 1 XOR 1 = 0, so the LED is off.",
    ms: "Pada masa ini litar sasaran ialah Y = (A AND B) XOR B. Apabila A dan B kedua-duanya 1, gerbang AND mengeluarkan 1, dan 1 XOR 1 = 0, jadi LED tidak menyala.",
  },
  "placement-hint": {
    en: "Check the gate type and the socket: the AND gate belongs in the first socket, the XOR gate in the second. The wrong gate will never snap in.",
    ms: "Semak jenis gerbang dan soket: gerbang AND untuk soket pertama, gerbang XOR untuk soket kedua. Gerbang yang salah tidak akan terkunci.",
  },
  "step-help": {
    en: "Your current goal is shown in the objective card. Place the required gate into the highlighted socket, then test the guided input combinations.",
    ms: "Matlamat semasa anda ditunjukkan pada kad objektif. Letakkan gerbang yang diperlukan ke dalam soket yang diserlahkan, kemudian uji kombinasi input berpandukan.",
  },
  "user-question": {
    en: "I could not reach the tutor service, but the hint line above may help. You can also retry in a moment.",
    ms: "Saya tidak dapat menghubungi perkhidmatan penutor, tetapi garis petunjuk di atas mungkin membantu. Anda boleh cuba lagi sebentar lagi.",
  },
};

export function TutorPanel() {
  const t = useT();
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [hintAvailable, setHintAvailable] = useState(false);
  const [hintShown, setHintShown] = useState(false);
  const [fallback, setFallback] = useState(false);
  const lastMistake = useAppStore((s) => s.lessonPhase); // re-render hook
  void lastMistake;

  // Mistake detection: listen for placement outcomes? The store does not
  // carry mistakes (LessonEngine's lastMistake is engine-local). Simplest
  // truthful signal: the workspace shows an invalid-placement banner; here
  // we surface the static hint after the FIRST invalid placement is
  // reported through the shared channel. To stay honest without plumbing,
  // the badge appears once a mistake event is dispatched via the DOM event
  // the workspace already emits (CustomEvent "tutor-hint-available").
  useEffect(() => {
    const onHint = () => {
      setHintAvailable(true);
      setHintShown(false);
    };
    window.addEventListener("tutor-hint-available", onHint);
    return () => window.removeEventListener("tutor-hint-available", onHint);
  }, []);

  const buildRequest = useCallback(
    (intent: TutorIntent, userMessage?: string): TutorRequest => {
      const s = useAppStore.getState();
      const { andOutput, finalOutput } = evaluateCircuit({ a: s.inputA, b: s.inputB });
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
        userMessage,
      };
    },
    []
  );

  const ask = useCallback(
    async (intent: TutorIntent, userMessage?: string) => {
      if (busy) return;
      if (userMessage !== undefined) {
        setMessages((m) => [...m, { kind: "user", text: userMessage }]);
      }
      setBusy(true);
      setFallback(false);
      const retry = () => void ask(intent, userMessage);
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        const res = await fetch("/api/tutor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildRequest(intent, userMessage)),
          signal: controller.signal,
        });
        window.clearTimeout(timer);
        const data = (await res.json()) as TutorResponse;
        if (!res.ok || !data.reply) {
          // 501 stub / provider failure / rate limit → local fallback.
          setFallback(true);
          const lang = useAppStore.getState().settings.language;
          setMessages((m) => [...m, { kind: "tutor", text: FALLBACK[intent][lang] }]);
        } else {
          setMessages((m) => [...m, { kind: "tutor", text: data.reply }]);
        }
      } catch {
        // Timeout / network failure → local fallback + retry affordance.
        setFallback(true);
        const lang = useAppStore.getState().settings.language;
        setMessages((m) => [
          ...m,
          { kind: "tutor", text: FALLBACK[intent][lang] },
          { kind: "error", retry },
        ]);
      } finally {
        setBusy(false);
      }
    },
    [busy, buildRequest]
  );

  const suggestions: { intent: TutorIntent; label: string }[] = [
    { intent: "explain-state", label: t("tutor.suggest.state") },
    { intent: "step-help", label: t("tutor.suggest.step") },
    { intent: "user-question", label: t("tutor.suggest.andGate") },
  ];

  const send = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    void ask("user-question", text);
  };

  // Suggested questions as one-shot prompts (intent-bearing).
  const askSuggestion = (intent: TutorIntent, label: string) => {
    if (intent === "user-question") {
      void ask(intent, label);
    } else {
      void ask(intent);
    }
  };

  return (
    <div className="pointer-events-auto absolute bottom-3 right-3 z-30 -translate-y-[4.75rem]">
      <Popover>
        <PopoverTrigger asChild>
          <button
            aria-label={t("tutor.open")}
            className="relative flex size-[52px] items-center justify-center rounded-full bg-primary text-on-primary
              shadow-elevation-2 transition-transform focus-visible:outline-2 focus-visible:outline-primary
              focus-visible:outline-offset-2 active:scale-95"
          >
            <Bot className="size-7" aria-hidden />
            {hintAvailable && !hintShown && (
              <span
                className="absolute right-1 top-1 size-3 rounded-full border-2 border-surface bg-accent"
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
            <p className="flex items-center gap-1.5 text-body-lg font-semibold text-text-primary">
              <Bot className="size-4 text-primary" aria-hidden />
              {t("tutor.title")}
            </p>
            <span className="flex items-center gap-1 rounded-full border border-border bg-primary-soft px-2 py-0.5 text-caption font-semibold text-primary">
              <Sparkles className="size-3" aria-hidden />
              {t("tutor.badge")}
            </span>
          </div>

          {/* Explanation area */}
          <div className="flex min-h-20 flex-col gap-2 overflow-y-auto">
            {messages.length === 0 && !fallback && (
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
                <p key={i} className="max-w-[90%] rounded-md bg-surface-raised p-2 text-caption text-text-primary">
                  {m.text}
                </p>
              ) : (
                <div key={i} className="flex items-center gap-2">
                  <p role="alert" className="flex-1 rounded-md bg-warning-soft p-2 text-caption text-warning">
                    {t("tutor.unavailable")}
                  </p>
                  <button
                    onClick={m.retry}
                    className="shrink-0 rounded-full px-3 py-1.5 text-caption font-semibold text-primary
                      underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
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

          {/* Suggested questions (intents) */}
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
              className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 text-body text-text-primary
                placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-primary"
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
