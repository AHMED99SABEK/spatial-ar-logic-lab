import { Bot, GraduationCap, Hand, Languages, Play, Settings, Sparkles } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { Button, IconButton } from "../ui";
import { CircuitHero } from "./CircuitHero";
import { BrandLockup } from "./brand";

/**
 * Home screen (SDD §4.2; Batch 3B §3 redesign) — a product landing page,
 * not a settings of cards.
 *
 * Composition: brand lockup + quick controls (language, settings) on top;
 * then a bold statement. On mobile the flow is vertical and compact —
 * headline, hero, primary action visible without scrolling. On ≥md the
 * layout splits into two columns: narrative + actions on the left, the
 * circuit hero on the right. The blueprint grid backdrop stays (it is the
 * product's spatial-technical signature), with a radial glow that lifts
 * the hero off the page.
 */
export function HomeView({
  onStart,
  onOpenTutorial,
  onOpenSettings,
}: {
  onStart: () => void;
  onOpenTutorial: () => void;
  onOpenSettings: () => void;
}) {
  const t = useT();
  const language = useAppStore((s) => s.settings.language);
  const setSettings = useAppStore((s) => s.setSettings);

  const features = [
    { icon: Sparkles, label: t("home.features.interactive3d"), note: t("home.features.interactive3dNote") },
    { icon: Hand, label: t("home.features.gestures"), note: t("home.features.gesturesNote") },
    { icon: Bot, label: t("home.features.ai"), note: t("home.features.aiNote") },
  ] as const;

  return (
    <div className="relative flex h-full flex-col overflow-y-auto overflow-x-hidden">
      {/* Blueprint grid backdrop + radial hero glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.6]"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-grid) 1px, transparent 1px), linear-gradient(90deg, var(--color-grid) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
        }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute right-[-10%] top-[10%] hidden size-[34rem] rounded-full md:block"
        style={{ background: "radial-gradient(circle, var(--color-primary-soft) 0%, transparent 65%)" }}
        aria-hidden
      />

      {/* A. Brand bar */}
      <header className="relative z-10 flex items-center justify-between gap-2 px-4 pt-4
        md:px-8 md:pt-6">
        <BrandLockup compact />
        <div className="flex items-center gap-1.5">
          <IconButton
            aria-label={t("home.languageAria")}
            onClick={() => setSettings({ language: language === "en" ? "ms" : "en" })}
            variant="ghost"
          >
            <Languages className="size-5" aria-hidden />
          </IconButton>
          <IconButton aria-label={t("nav.settings")} onClick={onOpenSettings} variant="ghost">
            <Settings className="size-5" aria-hidden />
          </IconButton>
        </div>
      </header>

      {/* B. Main composition: narrative + actions | hero illustration.
          Mobile: single column, hero between headline and actions so the
          primary action stays reachable without scrolling. */}
      <main className="relative z-10 flex flex-1 flex-col md:grid md:grid-cols-2 md:items-center
        md:gap-8 md:px-8">
        {/* Left: narrative + actions */}
        <div className="flex flex-col px-5 pt-8 md:px-0 md:py-10 lg:max-w-[30rem]">
          <h1 className="text-[1.75rem] font-bold leading-[1.15] tracking-tight text-text-primary
            md:text-display">
            {t("home.heading")}
          </h1>
          <p className="mt-3 max-w-[42ch] text-body leading-relaxed text-text-secondary">
            {t("home.intro")}
          </p>

          {/* Primary actions — Start Lab dominant, Tutorial quiet */}
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row md:mt-8 md:flex-col">
            <Button
              size="lg"
              block
              icon={<Play className="size-5" aria-hidden />}
              onClick={onStart}
              className="sm:w-auto md:w-full"
            >
              {t("home.startLab")}
            </Button>
            <Button
              variant="secondary"
              block
              size="lg"
              icon={<GraduationCap className="size-5" aria-hidden />}
              onClick={onOpenTutorial}
              className="sm:w-auto md:w-full"
            >
              {t("home.tutorial")}
            </Button>
          </div>

          {/* Feature indicators — one quiet row, icon + label + note */}
          <ul className="mt-8 flex flex-col gap-2.5 md:mt-10" aria-label={t("home.features.heading")}>
            {features.map(({ icon: Icon, label, note }) => (
              <li key={label} className="flex items-center gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-sm
                  border border-primary/25 bg-primary-soft text-primary">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="text-body font-medium text-text-primary">{label}</span>
                <span className="hidden text-caption text-text-secondary sm:inline">— {note}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Right: the circuit hero (also shown on mobile, above the fold) */}
        <div className="relative mt-2 h-[13rem] px-4 pb-4 sm:h-[15rem] md:mt-0 md:h-[26rem]
          md:min-h-[22rem] md:px-0 md:pb-0 lg:h-[30rem]" role="img" aria-label={t("home.heroAria")}>
          <CircuitHero />
        </div>
      </main>
    </div>
  );
}
