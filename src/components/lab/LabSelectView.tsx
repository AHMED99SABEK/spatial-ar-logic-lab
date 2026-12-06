import { ArrowLeft, Bot, CircuitBoard, Hand, Settings, SignalHigh, Shapes } from "lucide-react";
import { useT } from "../../i18n";
import { Button, IconButton } from "../ui";
import { CircuitHero } from "./CircuitHero";

/**
 * Laboratory selection (SDD §4.3; Batch 3B §4 redesign) — ONE featured
 * laboratory presented as a product card, not a generic grid tile:
 * hero preview (CircuitHero), title + beginner difficulty, what you'll
 * learn, the target expression, the feature indicators, and the dominant
 * Enter action. No invented labs, no placeholder "coming soon" cards.
 * Two-column on ≥lg so the preview stays large without scrolling.
 */
export function LabSelectView({
  onBack,
  onOpenLab,
  onOpenFreeLab,
  onOpenSettings,
}: {
  onBack: () => void;
  onOpenLab: () => void;
  /** Free Lab (D033): a separate open-build laboratory. */
  onOpenFreeLab: () => void;
  onOpenSettings: () => void;
}) {
  const t = useT();

  const tags = [
    { icon: CircuitBoard, label: t("labSelect.tags.interaction") },
    { icon: Bot, label: t("labSelect.tags.tutor") },
    { icon: Hand, label: t("labSelect.tags.tracking") },
  ] as const;

  const objectives = [
    t("labSelect.circuitLab.objective1"),
    t("labSelect.circuitLab.objective2"),
    t("labSelect.circuitLab.objective3"),
  ];

  return (
    <div className="relative flex h-full flex-col overflow-y-auto overflow-x-hidden">
      {/* Blueprint grid backdrop (the spatial-technical signature) */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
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
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold tracking-tight text-text-primary">
          {t("labSelect.heading")}
        </h1>
        <IconButton aria-label={t("nav.settings")} onClick={onOpenSettings} variant="ghost">
          <Settings className="size-5" aria-hidden />
        </IconButton>
      </header>

      {/* The one real laboratory — featured presentation */}
      <div className="relative z-10 flex flex-1 justify-center px-4 pb-6 pt-3">
        <article
          className="flex w-full max-w-[56rem] flex-col overflow-hidden rounded-lg border border-primary/25
            bg-surface shadow-elevation-2 lg:flex-row"
        >
          {/* Preview — the same circuit language as the home hero */}
          <div className="relative h-[11.5rem] shrink-0 border-b border-border bg-surface-raised
            lg:h-auto lg:w-[46%] lg:border-b-0 lg:border-r" role="img"
            aria-label={t("labSelect.circuitLab.previewAria")}
          >
            <CircuitHero />
          </div>

          {/* Details */}
          <div className="flex flex-1 flex-col p-4 md:p-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-subtitle font-semibold tracking-tight text-text-primary md:text-title">
                {t("labSelect.circuitLab.title")}
              </h2>
              {/* Beginner difficulty indicator */}
              <span className="flex items-center gap-1.5 rounded-full border border-success/30
                bg-success-soft px-2.5 py-1 text-caption font-semibold text-success">
                <SignalHigh className="size-3.5" aria-hidden />
                {t("labSelect.circuitLab.difficulty")}
              </span>
            </div>
            <p className="mt-1.5 text-body leading-relaxed text-text-secondary">
              {t("labSelect.circuitLab.description")}
            </p>

            {/* Target expression — the circuit's identity, given prominence */}
            <p className="mt-3 w-fit rounded-sm border border-primary/25 bg-primary-soft px-3 py-1.5
              font-mono text-caption font-semibold tracking-wide text-primary">
              Y = (A AND B) XOR B
            </p>

            {/* Learning objectives */}
            <div className="mt-4">
              <p className="text-technical font-semibold uppercase tracking-[0.14em] text-text-secondary">
                {t("labSelect.circuitLab.objectives")}
              </p>
              <ul className="mt-2 flex flex-col gap-1.5">
                {objectives.map((o) => (
                  <li key={o} className="flex items-start gap-2 text-body text-text-primary">
                    <span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-primary" />
                    {o}
                  </li>
                ))}
              </ul>
            </div>

            {/* Feature indicators */}
            <div className="mt-4 flex flex-wrap gap-2">
              {tags.map(({ icon: Icon, label }) => (
                <span
                  key={label}
                  className="flex items-center gap-1.5 rounded-sm border border-border bg-surface-raised
                    px-2.5 py-1 text-caption text-text-secondary"
                >
                  <Icon className="size-3.5 text-primary" aria-hidden />
                  {label}
                </span>
              ))}
            </div>

            {/* Dominant enter action, pinned to the content flow bottom */}
            <div className="mt-5 flex-1" />
            <Button block size="lg" onClick={onOpenLab}>
              {t("labSelect.circuitLab.enter")}
            </Button>
          </div>
        </article>
      </div>

      {/* Free Lab (D033): separate open-build laboratory */}
      <div className="relative z-10 flex justify-center px-4 pb-6">
        <article
          className="flex w-full max-w-[56rem] flex-col gap-3 rounded-lg border border-border bg-surface p-4
            shadow-elevation-1 md:flex-row md:items-center md:p-5"
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-subtitle font-semibold tracking-tight text-text-primary">
                {t("labSelect.freeLab.title")}
              </h2>
              <span className="flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary-soft
                px-2.5 py-1 text-caption font-semibold text-primary">
                <Shapes className="size-3.5" aria-hidden />
                {t("labSelect.freeLab.badge")}
              </span>
            </div>
            <p className="mt-1.5 text-body leading-relaxed text-text-secondary">
              {t("labSelect.freeLab.description")}
            </p>
          </div>
          <Button size="lg" variant="secondary" onClick={onOpenFreeLab} className="md:shrink-0">
            {t("labSelect.freeLab.enter")}
          </Button>
        </article>
      </div>
    </div>
  );
}
