import { Check, ChevronDown, ChevronUp, Lightbulb } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import type { LessonPhase } from "../../store/useAppStore";
import { evaluateCircuit } from "../../types/circuit";

/**
 * Objective card derived from lessonPhase (Q001) — text only, never
 * recalculates circuit outputs; the LED preview reads evaluateCircuit, the
 * frozen single implementation.
 *
 * Progress steps map 1:1 onto the three LessonPhase objectives; "complete"
 * renders all steps done. This is presentation of the existing phase, not a
 * second progression state machine.
 */
const phaseKeys: Record<LessonPhase, string> = {
  "place-and": "workspace.objectives.place-and",
  "place-xor": "workspace.objectives.place-xor",
  "run-tests": "workspace.objectives.run-tests",
  complete: "workspace.objectives.complete",
};

const PHASE_ORDER: LessonPhase[] = ["place-and", "place-xor", "run-tests"];

export function ObjectiveCard() {
  const t = useT();
  const [collapsed, setCollapsed] = useState(false);
  const lessonPhase = useAppStore((s) => s.lessonPhase);
  const inputA = useAppStore((s) => s.inputA);
  const inputB = useAppStore((s) => s.inputB);
  const { finalOutput } = evaluateCircuit({ a: inputA, b: inputB });

  const currentIndex = PHASE_ORDER.indexOf(lessonPhase);
  // After completion every step is done; before it, the active phase is the
  // current step and later phases are upcoming.
  const stepState = (i: number): "done" | "current" | "upcoming" => {
    if (lessonPhase === "complete") return "done";
    if (i < currentIndex) return "done";
    if (i === currentIndex) return "current";
    return "upcoming";
  };

  return (
    <div className="hud-panel pointer-events-none p-3 shadow-elevation-2 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          aria-controls="objective-details"
          className="pointer-events-auto flex min-h-6 flex-1 items-center gap-1.5 rounded text-left
            focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          <p className="text-technical font-semibold uppercase tracking-wider text-overlay-text-secondary">
            {t("workspace.objectiveLabel")}
          </p>
          {collapsed && (
            <span className="text-caption font-semibold text-overlay-text">
              {t("workspace.objectiveStepShort", { current: currentIndex + 1, total: 3 })}
            </span>
          )}
          {collapsed ? (
            <ChevronDown className="size-3.5 shrink-0 text-overlay-text-secondary" aria-hidden />
          ) : (
            <ChevronUp className="size-3.5 shrink-0 text-overlay-text-secondary" aria-hidden />
          )}
        </button>
        {!collapsed && lessonPhase === "run-tests" && (
          <span className="flex items-center gap-1 font-mono text-caption text-overlay-text-secondary">
            <Lightbulb
              className={`size-4 ${finalOutput ? "text-accent" : "text-overlay-text-secondary"}`}
              aria-hidden
            />
            Y = {finalOutput}
          </span>
        )}
      </div>
      <div id="objective-details" className={collapsed ? "hidden" : ""}>

      {/* Step indicators: done = filled check, current = accent ring, upcoming = muted */}
      <ol className="mt-2 flex items-center gap-1" aria-label={t("workspace.objectiveLabel")}>
        {PHASE_ORDER.map((phase, i) => {
          const state = stepState(i);
          return (
            <li key={phase} className="flex flex-1 items-center gap-1">
              <span
                aria-current={state === "current" ? "step" : undefined}
                className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold ${
                  state === "done"
                    ? "border-success bg-success text-white"
                    : state === "current"
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-overlay-border bg-overlay-surface text-overlay-text-secondary"
                }`}
              >
                {state === "done" ? (
                  <Check className="size-3" aria-hidden />
                ) : (
                  i + 1
                )}
              </span>
              {i < PHASE_ORDER.length - 1 && (
                <span
                  aria-hidden
                  className={`h-0.5 flex-1 rounded ${state === "done" ? "bg-success" : "bg-overlay-border"}`}
                />
              )}
            </li>
          );
        })}
      </ol>

      <p className="mt-2 text-body font-medium leading-snug text-overlay-text">
        {lessonPhase === "complete" ? (
          <span className="flex items-center gap-1.5 text-success">
            <Check className="size-4 shrink-0" aria-hidden />
            {t(phaseKeys[lessonPhase])}
          </span>
        ) : (
          t(phaseKeys[lessonPhase])
        )}
      </p>
      </div>
    </div>
  );
}
