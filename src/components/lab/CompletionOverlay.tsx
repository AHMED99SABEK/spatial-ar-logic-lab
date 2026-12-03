import { RotateCcw, Home, Bot, Search } from "lucide-react";
import { useT } from "../../i18n";
import { Button } from "../ui";
import { evaluateCircuit } from "../../types/circuit";
import type { LessonSnapshot } from "./lessonFlow";
import { BrandMark } from "./brand";

/**
 * Lesson completion (SDD §3.5, D021 Task D; Batch 3C redesign).
 *
 * Metrics come ONLY from the LessonEngine snapshot (authoritative
 * selectors — no invented scores or achievements). The truth table and
 * signal flow are computed by the frozen evaluateCircuit — no duplicate
 * circuit logic. Visual vocabulary matches Batch 3B: the success mark is
 * the lab's own circuit — a lit LED at the end of the trace the learner
 * just built — not a generic trophy.
 *
 * Structure: (1) success illustration + "Laboratory complete" + summary;
 * (2) metrics with strong hierarchy (big numbers, quiet labels);
 * (3) educational review: signal-flow recap, gate rules, the truth table
 * with the guided cases marked; (4) actions in priority order.
 */

const TEAL = "var(--color-primary)";
const GREEN = "var(--color-secondary-accent)";
const AMBER = "var(--color-accent-vivid)";

/** Success illustration: the completed circuit with its LED lit — the
 *  learner's actual achievement, drawn in the shared circuit grammar. */
function SuccessCircuit() {
  return (
    <svg viewBox="0 0 200 80" className="h-16 w-40" fill="none" aria-hidden>
      <style>{`
        @keyframes completion-glow { 0%, 100% { opacity: 0.35 } 50% { opacity: 0.8 } }
        .completion-led-glow { animation: completion-glow 2.2s ease-in-out infinite }
        @media (prefers-reduced-motion: reduce) { .completion-led-glow { animation: none; opacity: 0.5 } }
      `}</style>
      {/* traces */}
      <path d="M8 40 H34" stroke={GREEN} strokeWidth="2" strokeLinecap="round" />
      <path d="M64 40 H86" stroke={GREEN} strokeWidth="2" strokeLinecap="round" />
      <path d="M116 40 H138" stroke={GREEN} strokeWidth="2" strokeLinecap="round" />
      {/* AND gate (placed, settled) */}
      <path d="M34 28 h 8 a 12 12 0 0 1 0 24 h -8 z" fill="var(--color-surface)" stroke={TEAL} strokeWidth="2" strokeLinejoin="round" />
      <text x="43" y="44" textAnchor="middle" fontSize="8" fontWeight="700" fill={TEAL} fontFamily="ui-monospace, monospace">AND</text>
      {/* XOR gate */}
      <path d="M86 28 h 8 a 12 12 0 0 1 0 24 h -8 z" fill="var(--color-surface)" stroke={GREEN} strokeWidth="2" strokeLinejoin="round" />
      <path d="M82 28 q 3.5 12 0 24" fill="none" stroke={GREEN} strokeWidth="1.5" />
      <text x="96" y="44" textAnchor="middle" fontSize="8" fontWeight="700" fill={GREEN} fontFamily="ui-monospace, monospace">XOR</text>
      {/* settled check between gates */}
      <circle cx="75" cy="40" r="7" fill={GREEN} stroke="none" opacity="0.15" />
      <path d="M71.5 40 l 2.5 2.5 l 4.5 -5" stroke={GREEN} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {/* lit LED + glow */}
      <circle cx="152" cy="40" r="12" fill={AMBER} opacity="0.2" className="completion-led-glow" />
      <circle cx="152" cy="40" r="6" fill={AMBER} stroke="none" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
        const r = (a * Math.PI) / 180;
        return (
          <line key={a}
            x1={152 + Math.cos(r) * 8.5} y1={40 + Math.sin(r) * 8.5}
            x2={152 + Math.cos(r) * 11.5} y2={40 + Math.sin(r) * 11.5}
            stroke={AMBER} strokeWidth="1.6" strokeLinecap="round" />
        );
      })}
      <text x="172" y="43" fontSize="9" fontWeight="700" fill={AMBER} fontFamily="ui-monospace, monospace">Y</text>
    </svg>
  );
}

/** Compact signal-flow recap for the educational review section. */
function FlowRecap() {
  return (
    <div
      role="img"
      aria-label="Signal flow: A and B enter the AND gate producing G1; G1 and B enter the XOR gate producing Y, which lights the LED"
      className="flex items-center justify-center gap-1.5 rounded-md border border-border bg-surface-raised
        px-3 py-3 font-mono text-caption"
    >
      {["A", "B"].map((k) => (
        <span key={k} className="rounded-sm border border-border bg-surface px-1.5 py-0.5 font-semibold text-text-primary">
          {k}
        </span>
      ))}
      <span aria-hidden className="text-text-secondary">→</span>
      <span className="rounded-sm bg-primary-soft px-1.5 py-0.5 font-semibold text-primary">AND</span>
      <span aria-hidden className="text-text-secondary">→</span>
      <span className="rounded-sm bg-secondary-accent-soft px-1.5 py-0.5 font-semibold text-secondary-accent">G1</span>
      <span aria-hidden className="text-text-secondary">→</span>
      <span className="rounded-sm bg-primary-soft px-1.5 py-0.5 font-semibold text-primary">XOR</span>
      <span aria-hidden className="text-text-secondary">→</span>
      <span className="rounded-sm bg-accent-soft px-1.5 py-0.5 font-semibold text-accent">Y</span>
    </div>
  );
}

export function CompletionOverlay({
  onRestart,
  onExit,
  onReviewCircuit,
  onAskAiReview,
  metrics,
}: {
  onRestart: () => void;
  /** Exits the workspace; routed to Laboratory Selection. */
  onExit: () => void;
  /** Dismisses the overlay without resetting the completed lesson. */
  onReviewCircuit: () => void;
  /** Opens the AI tutor with an explain-state request. */
  onAskAiReview: () => void;
  metrics: LessonSnapshot;
}) {
  const t = useT();

  const formatDuration = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
  };

  /** One large metric stat — strong hierarchy over the quiet rows. */
  const stat = (label: string, value: string) => (
    <div className="flex flex-col items-center gap-0.5">
      <span className="font-mono text-title font-bold text-text-primary">{value}</span>
      <span className="text-technical font-semibold uppercase tracking-[0.1em] text-text-secondary">
        {label}
      </span>
    </div>
  );
  const metricRow = (label: string, value: string) => (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-caption text-text-secondary">{label}</span>
      <span className="font-mono text-caption font-semibold text-text-primary">{value}</span>
    </div>
  );

  // Truth table from the authoritative evaluator; guided cases marked.
  const guided = (a: number, b: number) => (a === 1 && b === 1) || (a === 0 && b === 1);

  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-scrim p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="completion-heading"
        className="flex max-h-[min(88svh,44rem)] w-full max-w-md flex-col overflow-y-auto rounded-xl
          border border-border bg-surface p-5 shadow-elevation-3"
      >
        {/* 1. Success: the lab's own circuit, LED lit */}
        <div className="flex flex-col items-center text-center">
          <span aria-hidden className="mb-1 opacity-70">
            <BrandMark size={24} />
          </span>
          <SuccessCircuit />
          <h2 id="completion-heading" className="mt-2 text-title font-bold tracking-tight text-text-primary">
            {t("workspace.completion2.heading")}
          </h2>
          <p className="mt-1.5 max-w-[36ch] text-body leading-relaxed text-text-secondary">
            {t("workspace.completionBody")}
          </p>
          <p className="mt-2.5 rounded-md border border-primary/25 bg-primary-soft px-3 py-1.5
            font-mono text-body font-semibold tracking-wide text-primary">
            Y = (A AND B) XOR B
          </p>
        </div>

        {/* 2. Metrics — headline stats then the quiet rows */}
        <div className="mt-4 rounded-lg border border-border bg-surface-raised p-3">
          <p className="text-technical font-semibold uppercase tracking-[0.14em] text-text-secondary">
            {t("workspace.completion2.accomplished")}
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {stat(
              t("workspace.completion.objectives").split(" ")[0],
              `${metrics.completedObjectives}/${metrics.totalObjectives}`
            )}
            {stat(
              t("workspace.completion.testsCompleted").split(" ")[0],
              `${metrics.testCasesCompleted}/${metrics.totalTestCases}`
            )}
            {stat(
              t("workspace.completion.placementAccuracy").split(" ")[0],
              metrics.placementAccuracy !== null ? `${Math.round(metrics.placementAccuracy)}%` : "—"
            )}
          </div>
          <div className="mt-2.5 flex flex-col gap-1.5 border-t border-border pt-2.5">
            {metricRow(t("workspace.completion.placementAttempts"), String(metrics.placementAttempts))}
            {metricRow(t("workspace.completion.correctPlacements"), String(metrics.correctPlacements))}
            {metrics.placementAccuracy !== null &&
              metricRow(
                t("workspace.completion.placementAccuracy"),
                t("workspace.completion.accuracyValue", {
                  value: Math.round(metrics.placementAccuracy),
                  correct: metrics.correctPlacements,
                  attempts: metrics.placementAttempts,
                })
              )}
            {metrics.durationMs !== null &&
              metricRow(t("workspace.completion.duration"), formatDuration(metrics.durationMs))}
          </div>
        </div>

        {/* 3. Educational review — beginner-friendly recap */}
        <div className="mt-4 rounded-lg border border-border bg-surface p-3.5">
          <p className="text-technical font-semibold uppercase tracking-[0.14em] text-text-secondary">
            {t("workspace.completion2.reviewIntro")}
          </p>
          <div className="mt-2.5">
            <FlowRecap />
          </div>
          {/* Gate rules — the one-sentence versions used across the app */}
          <div className="mt-2.5 flex flex-col gap-1.5 text-caption leading-relaxed text-text-secondary">
            <p className="flex items-start gap-2">
              <span className="mt-1 size-1.5 shrink-0 rounded-full" style={{ background: TEAL }} aria-hidden />
              <span><strong className="font-semibold text-text-primary">AND</strong> — {t("intro.andNote")}</span>
            </p>
            <p className="flex items-start gap-2">
              <span className="mt-1 size-1.5 shrink-0 rounded-full" style={{ background: GREEN }} aria-hidden />
              <span><strong className="font-semibold text-text-primary">XOR</strong> — {t("intro.xorNote")}</span>
            </p>
          </div>

          {/* The truth table via the frozen evaluator; guided rows marked */}
          <p className="mt-3 text-caption font-semibold text-text-primary">
            {t("workspace.completion2.truthTableTitle")}
          </p>
          <table className="mt-1.5 w-full overflow-hidden rounded-md border border-border font-mono text-caption">
            <thead>
              <tr className="border-b border-border bg-surface-raised text-text-secondary">
                {["A", "B", "G1", "Y"].map((h) => (
                  <th key={h} scope="col" className="px-2 py-1 text-left font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {([0, 1] as const).flatMap((a) =>
                ([0, 1] as const).map((b) => {
                  const r = evaluateCircuit({ a, b });
                  const isGuided = guided(a, b);
                  return (
                    <tr key={`${a}${b}`} className={isGuided ? "bg-success-soft/60" : ""}>
                      <td className="px-2 py-1.5 text-text-primary">{a}</td>
                      <td className="px-2 py-1.5 text-text-primary">{b}</td>
                      <td className="px-2 py-1.5 text-text-primary">{r.andOutput}</td>
                      <td className={`px-2 py-1.5 font-semibold ${r.finalOutput ? "text-accent" : "text-text-secondary"}`}>
                        {r.finalOutput}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] leading-snug text-text-secondary">
            <span className="rounded-sm bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success">
              {t("workspace.completion2.guidedMark")}
            </span>
            {t("workspace.completion2.reviewNote")}
          </p>
        </div>

        {/* Deterministic learning summary */}
        <p className="mt-3 text-caption leading-relaxed text-text-secondary">
          {t("workspace.completion.summary")}
        </p>

        {/* 4. Actions — visual priority: retry (primary), review, AI, exit */}
        <div className="mt-4 flex flex-col gap-2">
          <Button block size="lg" onClick={onRestart} icon={<RotateCcw className="size-4" aria-hidden />}>
            {t("workspace.restart")}
          </Button>
          <div className="flex gap-2">
            <Button block variant="secondary" onClick={onReviewCircuit} icon={<Search className="size-4" aria-hidden />}>
              {t("workspace.reviewCircuit")}
            </Button>
            <Button block variant="secondary" onClick={onAskAiReview} icon={<Bot className="size-4" aria-hidden />}>
              {t("workspace.askAiReview")}
            </Button>
          </div>
          <Button block variant="ghost" onClick={onExit} icon={<Home className="size-4" aria-hidden />}>
            {t("workspace.returnToLabs")}
          </Button>
        </div>
      </div>
    </div>
  );
}
