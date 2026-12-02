import { ArrowLeft, FlaskConical, Lock, Settings, Clock, BarChart3, Sparkles } from "lucide-react";
import { useT } from "../../i18n";
import { IconButton } from "../ui";

/**
 * Laboratory discovery / selection (Member 1 redesign, D018).
 *
 * The app column is the product surface (phone-first, max-w-md centered);
 * within it this page now uses the full column width comfortably instead
 * of a cramped narrow list:
 * - Header row: back, title, settings — aligned with the app's icon sizes.
 * - Intro block: title + supporting description.
 * - Laboratory card: icon, title, description, the circuit expression in
 *   a mono chip, real meta (difficulty + estimated duration from the
 *   product's actual MVP lab), and a clear primary action. Hover/focus
 *   lift; the whole card is honest — one lab exists, everything else is
 *   a clearly-locked "coming soon" placeholder, never a fake listing.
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

  const meta = [
    { icon: BarChart3, label: t("labSelect.meta.difficulty") },
    { icon: Clock, label: t("labSelect.meta.duration") },
  ] as const;

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Header */}
      <header className="flex items-center gap-2 px-4 pt-4">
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

      {/* Intro */}
      <div className="px-5 pb-1 pt-6">
        <h2 className="text-display font-bold text-text-primary">
          {t("labSelect.heading")}
        </h2>
        <p className="mt-2 max-w-[46ch] text-body-lg leading-relaxed text-text-secondary">
          {t("labSelect.intro")}
        </p>
      </div>

      {/* Laboratory cards */}
      <div className="flex flex-col gap-4 px-5 pb-6 pt-5">
        {/* The one real lab */}
        <button
          onClick={onOpenLab}
          className="group flex flex-col gap-4 rounded-lg border border-border bg-surface p-5 text-left
            shadow-elevation-1 transition-all hover:border-border-strong hover:shadow-elevation-2
            focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          <div className="flex items-start gap-4">
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary
                transition-colors group-hover:bg-primary group-hover:text-on-primary"
            >
              <FlaskConical className="size-6" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-body-lg font-semibold text-text-primary">
                {t("labSelect.circuitLab.title")}
              </h3>
              <p className="mt-1 text-body leading-relaxed text-text-secondary">
                {t("labSelect.circuitLab.description")}
              </p>
            </div>
          </div>

          <p
            className="w-fit rounded-md border border-border bg-surface-raised px-3 py-1.5
              font-mono text-caption text-primary"
          >
            Y = (A AND B) XOR B
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {meta.map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1
                  text-caption text-text-secondary"
              >
                <Icon className="size-3.5 text-primary" aria-hidden />
                {label}
              </span>
            ))}
            <span className="ml-auto flex items-center gap-1.5 text-caption font-semibold text-primary">
              {t("labSelect.circuitLab.open")}
              <ArrowLeft className="size-4 rotate-180 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </div>
        </button>

        {/* Coming soon — honest placeholder, never a fake listing */}
        <div
          className="flex items-center gap-4 rounded-lg border border-dashed border-border-strong bg-surface-raised p-5 opacity-70"
          role="note"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-surface text-text-secondary">
            <Lock className="size-6" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-body font-semibold text-text-secondary">
              <Sparkles className="size-4 text-primary" aria-hidden />
              {t("labSelect.comingSoon")}
            </p>
            <p className="mt-0.5 text-caption text-text-secondary">
              {t("labSelect.comingSoonNote")}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
