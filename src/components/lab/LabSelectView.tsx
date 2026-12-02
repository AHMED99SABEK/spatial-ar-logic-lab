import { ArrowLeft, Bot, CircuitBoard, Hand, Settings } from "lucide-react";
import { useT } from "../../i18n";
import { Button, IconButton } from "../ui";
import { LabPreview } from "./LabPreview";

/**
 * Laboratory selection (SDD §4.3, D021 redesign).
 *
 * "Choose Your Laboratory" with ONE prominent Digital Logic Lab card —
 * the exact structure §4.3 specifies: 3D circuit preview (LabPreview —
 * a miniature of the real lesson board), laboratory name, concise
 * description, the three feature tags (3D interaction, AI Tutor, hand
 * tracking), and the primary "Enter Laboratory" action. No fake locked
 * labs or placeholder cards. Visual direction matches the D020 Home
 * screen: SDD dark palette, subtle blueprint grid, cyan primary action.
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
    <div className="relative flex h-full flex-col overflow-y-auto overflow-x-hidden">
      {/* Blueprint grid backdrop (same 5% treatment as Home) */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-grid) 1px, transparent 1px), linear-gradient(90deg, var(--color-grid) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
        }}
        aria-hidden
      />

      {/* Header */}
      <header className="relative z-10 flex items-center gap-2 px-3 pt-3">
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

      <div className="relative z-10 flex flex-1 flex-col gap-4 px-4 pb-6 pt-3">
        {/* The one real lab — prominent featured card */}
        <article
          className="group overflow-hidden rounded-lg border border-primary/30 bg-surface-overlay shadow-elevation-1"
        >
          {/* 3D circuit preview */}
          <div className="h-[190px] w-full border-b border-border">
            <LabPreview />
          </div>

          <div className="p-4">
            <h2 className="text-body-lg font-semibold text-text-primary">
              {t("labSelect.circuitLab.title")}
            </h2>
            <p className="mt-1.5 text-body leading-relaxed text-text-secondary">
              {t("labSelect.circuitLab.description")}
            </p>
            <p
              className="mt-3 w-fit rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-caption text-primary"
            >
                Y = (A AND B) XOR B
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

            <Button block className="mt-4" onClick={onOpenLab}>
              {t("labSelect.circuitLab.enter")}
            </Button>
          </div>
        </article>
      </div>
    </div>
  );
}
