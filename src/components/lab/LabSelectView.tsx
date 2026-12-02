import { ArrowLeft, Bot, CircuitBoard, Hand, Settings, Sparkles } from "lucide-react";
import { useT } from "../../i18n";
import { Button, IconButton } from "../ui";

/**
 * Laboratory selection (SDD §4.3, D019): title "Choose Your Laboratory",
 * ONE prominent Digital Logic Lab card with a preview, concise description,
 * feature tags (3D interaction, AI Tutor, hand tracking), and an Enter
 * Laboratory action. No fake locked labs or placeholder cards — the MVP
 * ships exactly one lab (SDD §1.3).
 */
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

  const tags = [
    { icon: CircuitBoard, label: t("labSelect.tags.interaction") },
    { icon: Bot, label: t("labSelect.tags.tutor") },
    { icon: Hand, label: t("labSelect.tags.tracking") },
  ] as const;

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

      <div className="flex flex-1 flex-col justify-center gap-4 px-4 pb-6 pt-2">
        {/* The one real lab */}
        <div className="rounded-lg border border-primary/40 bg-surface-overlay p-4 shadow-elevation-1">
          {/* Compact circuit preview — the actual target expression */}
          <div
            className="flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-3"
            aria-hidden
          >
            <CircuitBoard className="size-8 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wide text-text-secondary">
                {t("labSelect.circuitLab.previewLabel")}
              </p>
              <p className="mt-0.5 font-mono text-caption text-accent">
                Y = (A AND B) XOR B
              </p>
            </div>
          </div>

          <h2 className="mt-4 text-body-lg font-semibold text-text-primary">
            {t("labSelect.circuitLab.title")}
          </h2>
          <p className="mt-1.5 text-body leading-relaxed text-text-secondary">
            {t("labSelect.circuitLab.description")}
          </p>

          {/* Feature tags (SDD §4.3) */}
          <div className="mt-3 flex flex-wrap gap-2">
            {tags.map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-caption text-text-secondary"
              >
                <Icon className="size-3.5 text-primary" aria-hidden />
                {label}
              </span>
            ))}
          </div>

          <Button block className="mt-4" icon={<Sparkles className="size-4" aria-hidden />} onClick={onOpenLab}>
            {t("labSelect.circuitLab.enter")}
          </Button>
        </div>
      </div>
    </div>
  );
}
