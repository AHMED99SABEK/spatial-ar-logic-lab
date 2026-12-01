import { Bot, Send } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { evaluateCircuit } from "../../types/circuit";
import { IconButton, Popover, PopoverContent, PopoverTrigger, Badge } from "../ui";

interface TutorMessage {
  role: "tutor" | "student";
  text: string;
}

/**
 * AI Tutor per ADR-009: floating button opens a compact floating panel
 * (Radix Popover). This component presents only — it composes the structured
 * TutorRequest facts (never computes outputs itself) and POSTs to /api/tutor
 * via fetch at call time; the Worker/provider implementation belongs to
 * Member 4 and currently 501s, which surfaces the unavailable state.
 */
export function TutorPanel() {
  const t = useT();
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [hintShown, setHintShown] = useState(false);

  const send = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setMessages((m) => [...m, { role: "student", text }]);
    setBusy(true);
    setUnavailable(false);
    try {
      // Structured facts only — TutorRequest contract (src/types/tutor.ts).
      // Context = what the UI already holds (phase, objective id, socket
      // occupancy, inputs, actual evaluator result). The tutor never
      // computes outputs or validates placement; it only explains facts.
      // recentMistake is omitted: LessonEngine (Member 4) is not yet
      // store-adopted, so no mistake data exists to send honestly.
      const s = useAppStore.getState();
      const { andOutput, finalOutput } = evaluateCircuit({ a: s.inputA, b: s.inputB });
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: s.settings.language,
          intent: "user-question",
          objectiveId: s.lessonPhase,
          gate1: s.sockets.gate_slot_1 === "AND" ? "AND" : null,
          gate2: s.sockets.gate_slot_2 === "XOR" ? "XOR" : null,
          inputA: s.inputA,
          inputB: s.inputB,
          // Actual evaluator result (sole source of truth) — the tutor
          // explains it; it never computes outputs itself.
          andOutput,
          finalOutput,
          userMessage: text,
          // recentMistake omitted: LessonEngine (Member 4) is not yet
          // store-adopted, so no mistake data exists to send honestly.
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        setUnavailable(true);
      } else {
        setMessages((m) => [...m, { role: "tutor", text: data.reply! }]);
      }
    } catch {
      setUnavailable(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pointer-events-auto absolute bottom-3 right-3 z-30 -translate-y-[4.75rem]">
      <Popover>
        <PopoverTrigger asChild>
          <button
            aria-label={t("tutor.open")}
            className="flex size-14 items-center justify-center rounded-full bg-primary text-on-primary
              shadow-elevation-2 transition-transform focus-visible:outline-2 focus-visible:outline-primary
              focus-visible:outline-offset-2 active:scale-95"
          >
            <Bot className="size-7" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent className="flex max-h-[50vh] flex-col gap-2 p-3">
          <div className="flex items-center justify-between">
            <p className="text-body-lg font-semibold text-text-primary">{t("tutor.title")}</p>
            <Badge tone="primary">AI</Badge>
          </div>

          <div className="flex min-h-24 flex-col gap-2 overflow-y-auto">
            {messages.length === 0 && !unavailable && (
              <p className="rounded-md bg-surface-raised p-2 text-caption text-text-secondary">
                {t("tutor.intro")}
              </p>
            )}
            {messages.map((m, i) => (
              <p
                key={i}
                className={`max-w-[85%] rounded-md p-2 text-caption ${
                  m.role === "student"
                    ? "self-end bg-primary-soft text-text-primary"
                    : "bg-surface-raised text-text-primary"
                }`}
              >
                {m.text}
              </p>
            ))}
            {busy && <p className="text-caption text-text-secondary">{t("tutor.thinking")}</p>}
            {unavailable && (
              <p role="alert" className="rounded-md bg-warning-soft p-2 text-caption text-warning">
                {t("tutor.unavailable")}
              </p>
            )}
          </div>

          {!hintShown && (
            <button
              className="self-start text-caption font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
              onClick={() => setHintShown(true)}
            >
              {t("tutor.hintTitle")}
            </button>
          )}
          {hintShown && (
            <p className="rounded-md bg-accent-soft p-2 text-caption text-accent">
              {t("tutor.hint")}
            </p>
          )}

          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t("tutor.placeholder")}
              aria-label={t("tutor.placeholder")}
              className="min-h-11 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 text-body text-text-primary placeholder:text-text-secondary focus-visible:outline-2 focus-visible:outline-primary"
            />
            <IconButton aria-label={t("tutor.send")} disabled={busy || !draft.trim()}>
              <Send className="size-5" aria-hidden />
            </IconButton>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  );
}
