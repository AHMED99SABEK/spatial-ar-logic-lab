/**
 * L2 — Free Lab AI tutor panel (owner: Member B).
 *
 * Lives in the Free Lab side panel's "Tutor" tab, so it never covers the
 * breadboard or the gesture parts tray, and hand gestures (which act only
 * on the 3D scene) cannot press its controls. Same visual language as the
 * Guided Lab tutor: learner bubbles on the right, tutor messages on the
 * left, a thinking indicator, and an honest LIVE AI / LOCAL GUIDANCE chip.
 * Replies are rendered as plain text only.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, Send, Sparkles, X, Zap } from "lucide-react";
import { useT } from "../../i18n";
import { useFreeLabStore } from "../state";
import { tutorSuggestions } from "../tutor/suggestions";
import { FREE_LAB_TUTOR_USER_MESSAGE_MAX_CHARS } from "../tutor/request";
import type { FreeLabTutorSession } from "./useFreeLabTutor";

export function FreeLabTutorPanel({ session, onClose }: { session: FreeLabTutorSession; onClose: () => void }) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const circuit = useFreeLabStore((s) => s.model.circuit);
  const evaluation = useFreeLabStore((s) => s.model.evaluation);
  const selectedId = useFreeLabStore((s) => s.selectedId);
  const suggestions = useMemo(() => tutorSuggestions(circuit, evaluation, selectedId), [circuit, evaluation, selectedId]);
  const { turns, busy, live, ask } = session;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, busy]);

  const send = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    ask("user-question", text);
  };

  return (
    <section className="flex h-full min-h-[18rem] flex-col" aria-labelledby="free-lab-tutor-title" data-free-lab-tutor>
      <div className="flex shrink-0 items-start gap-2 pb-2">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary" aria-hidden>
          <Bot className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="free-lab-tutor-title" className="flex flex-wrap items-center gap-2 text-body font-semibold text-text-primary">
            {t("freeLab.tutor.title")}
            {live !== null && (
              <span
                data-tutor-mode={live ? "live" : "local"}
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  live ? "bg-primary-soft text-primary" : "border border-warning/40 bg-warning-soft text-warning"
                }`}
              >
                {live ? <Zap className="size-3" aria-hidden /> : null}
                {live ? t("tutor.liveAi") : t("tutor.localMode")}
              </span>
            )}
          </h2>
          <p className="text-caption text-text-secondary">{t("freeLab.tutor.role")}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("freeLab.tutor.close")}
          className="flex size-9 shrink-0 items-center justify-center rounded-md text-text-secondary hover:bg-surface-raised hover:text-text-primary
            focus-visible:outline-2 focus-visible:outline-primary"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto rounded-md border border-border p-2.5" aria-live="polite" data-tutor-log>
        {turns.length === 0 && (
          <div className="flex items-start gap-2">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary" aria-hidden>
              <Sparkles className="size-4" />
            </span>
            <p className="rounded-md bg-surface-raised p-2.5 text-caption leading-relaxed text-text-primary">{t("freeLab.tutor.intro")}</p>
          </div>
        )}
        {turns.map((turn) =>
          turn.kind === "user" ? (
            <div key={turn.id} className="flex flex-col items-end gap-0.5" data-tutor-turn="user">
              <span className="pr-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">{t("tutor.you")}</span>
              <p className="max-w-[88%] whitespace-pre-wrap rounded-md rounded-br-sm bg-primary-soft p-2.5 text-caption font-medium leading-relaxed text-text-primary">
                {turn.text}
              </p>
            </div>
          ) : turn.kind === "tutor" ? (
            <div key={turn.id} className="flex flex-col items-start gap-0.5" data-tutor-turn={turn.local ? "local" : "live"}>
              <span className="pl-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">{t("freeLab.tutor.title")}</span>
              <p className="max-w-[94%] whitespace-pre-wrap rounded-md rounded-bl-sm bg-surface-raised p-2.5 text-caption leading-relaxed text-text-primary">
                {turn.text}
              </p>
              {turn.local && <p className="pl-1 text-[10px] font-medium text-warning">{t("freeLab.tutor.localNote")}</p>}
              {turn.stale && (
                <p className="pl-1 text-[10px] font-medium text-text-secondary" data-tutor-stale>
                  {t("freeLab.tutor.staleNote")}
                </p>
              )}
            </div>
          ) : (
            <p key={turn.id} role="alert" className="rounded-md border border-warning/40 bg-warning-soft p-2.5 text-caption text-warning">
              {t("tutor.unavailable")}
            </p>
          )
        )}
        {busy && (
          <p role="status" className="pl-1 text-caption text-text-secondary" data-tutor-busy>
            {t("tutor.thinking")}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap gap-1.5 pt-2" aria-label={t("freeLab.tutor.suggestionsAria")}>
        {suggestions.map((s) => (
          <button
            key={s.key}
            type="button"
            disabled={busy}
            data-tutor-suggestion={s.key.split(".").pop()}
            onClick={() => ask(s.intent, t(s.key))}
            className="min-h-9 rounded-full border border-border bg-surface px-2.5 text-caption text-text-secondary hover:border-primary/40
              hover:bg-primary-soft hover:text-primary disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary"
          >
            {t(s.key)}
          </button>
        ))}
      </div>

      <form
        className="flex shrink-0 items-center gap-1.5 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("freeLab.tutor.placeholder")}
          aria-label={t("freeLab.tutor.placeholder")}
          maxLength={FREE_LAB_TUTOR_USER_MESSAGE_MAX_CHARS}
          data-tutor-input
          className="min-h-11 min-w-0 flex-1 rounded-md border border-border-strong/60 bg-surface px-3 text-body text-text-primary
            placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-primary"
        />
        <button
          type="submit"
          aria-label={t("tutor.send")}
          disabled={busy || !draft.trim()}
          className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary text-on-primary hover:bg-primary-strong
            disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          <Send className="size-5" aria-hidden />
        </button>
      </form>
    </section>
  );
}
