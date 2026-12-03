import { PartyPopper, RotateCcw, Home, ArrowRight, Bot, Search } from "lucide-react";
import { useT } from "../../i18n";
import { Button, Card, Badge } from "../ui";
import type { LessonSnapshot } from "./lessonFlow";

/**
 * Shown when lessonPhase reaches "complete" (SDD §3.5, D021 Task D).
 * Metrics come ONLY from the LessonEngine snapshot (authoritative
 * selectors — no invented scores or achievements). Accuracy shows its
 * denominator explicitly and only when there were placement attempts
 * (SDD §10.3).
 *
 * Actions (SDD §3.5): Review Circuit (dismiss overlay, lesson stays
 * complete), Ask AI to Review (TutorPanel explain-state request), Retry
 * Lab (full session reset), Return to Laboratories (exit to lab select).
 */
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

  const metricRow = (label: string, value: string) => (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-caption text-text-secondary">{label}</span>
      <span className="font-mono text-caption font-semibold text-text-primary">{value}</span>
    </div>
  );

  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-scrim p-4">
      <Card raised className="w-full max-w-sm overflow-y-auto p-5">
        <div className="flex items-center gap-2">
          <span className="flex size-10 items-center justify-center rounded-md bg-success-soft text-success">
            <PartyPopper className="size-5" aria-hidden />
          </span>
          <h2 className="text-title font-semibold text-text-primary">
            {t("workspace.completionTitle")}
          </h2>
        </div>
        <p className="mt-3 text-body text-text-secondary">{t("workspace.completionBody")}</p>
        <p className="mt-3 rounded-md border border-accent/25 bg-accent-soft p-2 text-center font-mono text-caption font-semibold text-accent">
          Y = (A AND B) XOR B
        </p>

        {/* Authoritative engine metrics (SDD §3.5 / §10.3) */}
        <div className="mt-3 flex flex-col gap-1.5 rounded-md border border-border bg-surface-raised p-3">
          {metricRow(
            t("workspace.completion.objectives"),
            t("workspace.completion.objectivesValue", {
              done: metrics.completedObjectives,
              total: metrics.totalObjectives,
            })
          )}
          {metricRow(t("workspace.completion.placementAttempts"), String(metrics.placementAttempts))}
          {metricRow(
            t("workspace.completion.correctPlacements"),
            String(metrics.correctPlacements)
          )}
          {metrics.placementAccuracy !== null &&
            metricRow(
              t("workspace.completion.placementAccuracy"),
              t("workspace.completion.accuracyValue", {
                value: Math.round(metrics.placementAccuracy),
                correct: metrics.correctPlacements,
                attempts: metrics.placementAttempts,
              })
            )}
          {metricRow(
            t("workspace.completion.testsCompleted"),
            t("workspace.completion.testsValue", {
              done: metrics.testCasesCompleted,
              total: metrics.totalTestCases,
            })
          )}
          {metrics.durationMs !== null &&
            metricRow(t("workspace.completion.duration"), formatDuration(metrics.durationMs))}
        </div>

        {/* Deterministic learning summary */}
        <p className="mt-3 text-caption leading-relaxed text-text-secondary">
          {t("workspace.completion.summary")}
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge tone="success">{t("workspace.caseBadge1")}</Badge>
          <Badge tone="success">{t("workspace.caseBadge2")}</Badge>
        </div>
        <p className="mt-2 text-caption text-text-secondary">{t("workspace.guidedNote")}</p>

        {/* SDD §3.5 actions */}
        <div className="mt-4 flex flex-col gap-2">
          <Button
            block
            variant="secondary"
            onClick={onReviewCircuit}
            icon={<Search className="size-4" aria-hidden />}
          >
            {t("workspace.reviewCircuit")}
          </Button>
          <Button
            block
            variant="secondary"
            onClick={onAskAiReview}
            icon={<Bot className="size-4" aria-hidden />}
          >
            {t("workspace.askAiReview")}
          </Button>
          <Button block onClick={onRestart} icon={<RotateCcw className="size-4" aria-hidden />}>
            {t("workspace.restart")}
          </Button>
          <Button
            block
            variant="secondary"
            onClick={onExit}
            icon={<Home className="size-4" aria-hidden />}
          >
            {t("workspace.returnToLabs")}
          </Button>
          <span className="flex items-center justify-center gap-1 text-caption text-text-secondary">
            <ArrowRight className="size-3.5" aria-hidden />
            {t("labSelect.comingSoon")}
          </span>
        </div>
      </Card>
    </div>
  );
}
