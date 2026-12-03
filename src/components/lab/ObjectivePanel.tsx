import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import type { LessonPhase } from "../../store/useAppStore";

/**
 * Compact instruction panel (Batch 3A §5) — the ObjectiveCard redesign.
 *
 * Collapsed (default): "STEP 1 OF 3 · objective text" plus a 3px progress
 * bar; ~60–85px tall, growing with text scaling. Expanded: the objective
 * text wraps freely and Y preview shows during tests. Progress maps 1:1
 * onto the engine's lessonPhase — pure presentation, no second state
 * machine. Expand/collapse stays manual (never auto-retracts).
 */
const objectiveKeys: Record<LessonPhase, string> = {
  "place-and": "workspace.objectives.place-and",
  "place-xor": "workspace.objectives.place-xor",
  "run-tests": "workspace.objectives.run-tests",
  complete: "workspace.objectives.complete",
};

const PHASE_ORDER: LessonPhase[] = ["place-and", "place-xor", "run-tests"];
const TOTAL_STEPS = 3;

export function ObjectivePanel({ preview }: { preview: React.ReactNode }) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const lessonPhase = useAppStore((s) => s.lessonPhase);

  const currentIndex = PHASE_ORDER.indexOf(lessonPhase);
  const done = lessonPhase === "complete" ? TOTAL_STEPS : Math.max(currentIndex, 0);
  const complete = lessonPhase === "complete";

  return (
    <div className="hud-panel pointer-events-auto max-w-[min(24rem,calc(100vw-1.5rem))] p-2
      shadow-elevation-1 backdrop-blur-md">
      {/* Header — STEP N OF 3 + current task (the tap target expands) */}
      <button
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        aria-controls="objective-body"
        aria-label={
          expanded
            ? t("workspace.hud.collapseInstruction")
            : t("workspace.hud.expandInstruction")
        }
        className="flex w-full flex-col items-start gap-0.5 rounded-sm text-left
          focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
      >
        <div className="flex w-full items-start justify-between gap-2">
          <p className="text-technical shrink-0 font-semibold uppercase tracking-[0.14em] text-accent">
            {t("workspace.hud.stepOf", { current: complete ? 3 : currentIndex + 1, total: 3 })}
          </p>
          {expanded ? (
            <ChevronUp className="mt-0.5 size-3.5 shrink-0 text-overlay-text-secondary" aria-hidden />
          ) : (
            <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-overlay-text-secondary" aria-hidden />
          )}
        </div>
        <p
          className={`min-w-0 flex-1 text-body font-medium leading-snug text-overlay-text ${
            expanded ? "whitespace-normal" : "line-clamp-2"
          }`}
        >
          {complete ? (
            <span className="flex items-center gap-1.5 text-success">
              <Check className="size-4 shrink-0" aria-hidden />
              {t(objectiveKeys[lessonPhase])}
            </span>
          ) : (
            t(objectiveKeys[lessonPhase])
          )}
        </p>
      </button>

      {/* Thin progress indicator — one hairline bar, no numbered circles */}
      <div
        role="progressbar"
        aria-label={t("workspace.hud.progress")}
        aria-valuemin={0}
        aria-valuemax={TOTAL_STEPS}
        aria-valuenow={done}
        aria-valuetext={t("workspace.objectiveStepShort", { current: done, total: TOTAL_STEPS })}
        className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-overlay-border"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${complete ? "bg-success" : "bg-accent"}`}
          style={{ width: `${(done / TOTAL_STEPS) * 100}%` }}
        />
      </div>

      {/* Expanded body — full task text + mode-specific preview (Y value) */}
      <div id="objective-body" className={expanded ? "mt-1.5" : "hidden"}>
        {preview}
      </div>
    </div>
  );
}
