import { PartyPopper, RotateCcw, Home, ArrowRight } from "lucide-react";
import { useT } from "../../i18n";
import { Button, Card, Badge } from "../ui";

/**
 * Shown when lessonPhase reaches "complete". Presents only facts supported
 * by existing state (the built expression + both guided cases verified); no
 * invented scores or achievements.
 */
export function CompletionOverlay({
  onRestart,
  onExit,
}: {
  onRestart: () => void;
  onExit: () => void;
}) {
  const t = useT();
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-scrim p-4">
      <Card raised className="w-full max-w-sm p-5">
        <div className="flex items-center gap-2">
          <span className="flex size-10 items-center justify-center rounded-md bg-success-soft text-success">
            <PartyPopper className="size-5" aria-hidden />
          </span>
          <h2 className="text-title font-semibold text-text-primary">
            {t("workspace.completionTitle")}
          </h2>
        </div>
        <p className="mt-3 text-body text-text-secondary">{t("workspace.completionBody")}</p>
        <p className="mt-3 rounded-md bg-surface-raised p-2 text-center font-mono text-caption text-accent">
          Y = (A AND B) XOR B
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge tone="success">{t("workspace.caseBadge1")}</Badge>
          <Badge tone="success">{t("workspace.caseBadge2")}</Badge>
        </div>
        <p className="mt-2 text-caption text-text-secondary">{t("workspace.guidedNote")}</p>
        <p className="mt-3 text-caption text-text-secondary">{t("workspace.completionNext")}</p>
        <div className="mt-4 flex flex-col gap-2">
          <Button block onClick={onRestart} icon={<RotateCcw className="size-4" aria-hidden />}>
            {t("workspace.restart")}
          </Button>
          <Button
            block
            variant="secondary"
            onClick={onExit}
            icon={<Home className="size-4" aria-hidden />}
          >
            {t("workspace.backToHome")}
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
