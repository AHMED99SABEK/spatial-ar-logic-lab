import { ArrowLeft, FlaskConical, Lock, Settings } from "lucide-react";
import { useT } from "../../i18n";
import { Button, Card, IconButton } from "../ui";

/** Laboratory selection. MVP ships a single lab; future labs are locked. */
export function LabSelectView({
  onBack,
  onOpenLab,
  onOpenSettings,
}: {
  onBack: () => void;
  onOpenLab: () => void;
  onOpenSettings: () => void;
}) {
  const t = useT();
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 px-3 pt-3">
        <IconButton aria-label={t("nav.back")} onClick={onBack}>
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold text-text-primary">
          {t("labSelect.heading")}
        </h1>
        <IconButton aria-label={t("nav.settings")} onClick={onOpenSettings} variant="ghost">
          <Settings className="size-5" aria-hidden />
        </IconButton>
      </header>

      <div className="flex flex-1 flex-col gap-3 px-4 pt-4">
        <Card raised className="p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
              <FlaskConical className="size-6" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className="text-body-lg font-semibold text-text-primary">
                {t("labSelect.circuitLab.title")}
              </h2>
              <p className="mt-1 text-body text-text-secondary">
                {t("labSelect.circuitLab.description")}
              </p>
              <p className="mt-2 font-mono text-caption text-accent">Y = (A AND B) XOR B</p>
            </div>
          </div>
          <Button block className="mt-4" onClick={onOpenLab}>
            {t("labSelect.circuitLab.open")}
          </Button>
        </Card>

        <Card className="flex items-center gap-3 p-4 opacity-60">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-surface-raised text-text-secondary">
            <Lock className="size-6" aria-hidden />
          </span>
          <span className="text-body text-text-secondary">{t("labSelect.comingSoon")}</span>
        </Card>
      </div>
    </div>
  );
}
