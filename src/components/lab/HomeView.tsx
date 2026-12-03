import { GraduationCap, Languages, Play, Settings } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { Button, IconButton } from "../ui";
import { HomeCenterpiece } from "./HomeCenterpiece";

/**
 * Home screen (SDD §4.2, D020 redesign).
 *
 * Four areas per the task spec: brand identity (cube logo mark + wordmark +
 * compact language shortcut), 3D centerpiece (HomeCenterpiece — glass cube
 * cluster with teal edges and orbit lines), concise product introduction
 * (name + tagline + one supporting line), and exactly three primary
 * actions (Start Lab primary/teal, Tutorial + Settings secondary).
 * No profile, notifications, or anything outside the MVP scope.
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

  return (
    <div className="relative flex h-full flex-col overflow-hidden px-5 pb-6 pt-10">
      {/* Subtle blueprint grid backdrop (SDD §4.1 "technical grid details
          only where they add context") */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.5]"
        style={{
          backgroundImage:
            "linear-gradient(var(--color-grid) 1px, transparent 1px), linear-gradient(90deg, var(--color-grid) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
        }}
        aria-hidden
      />

      {/* A. Brand identity */}
      <header className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <div className="flex flex-col">
            <p className="text-technical font-semibold leading-none tracking-wide text-primary">
              {t("home.brand")}
            </p>
            <p className="mt-1 text-caption leading-none text-text-secondary">
              {t("home.tagline")}
            </p>
          </div>
        </div>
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

      {/* B. Main visual centerpiece */}
      <div className="relative z-10 min-h-0 flex-1 py-4">
        <div className="h-full w-full">
          <HomeCenterpiece />
        </div>
      </div>

      {/* C. Product introduction */}
      <div className="relative z-10">
        <h1 className="text-display font-bold leading-tight tracking-tight text-text-primary">
          {t("home.productName")}
        </h1>
        <p className="mt-1 text-body-lg font-medium text-primary">{t("home.tagline")}</p>
        <p className="mt-2 max-w-[38ch] text-body leading-relaxed text-text-secondary">
          {t("home.taglineDescription")}
        </p>
      </div>

      {/* D. Primary navigation — exactly three actions */}
      <div className="relative z-10 mt-6 flex flex-col gap-2.5">
        <Button
          size="lg"
          block
          icon={<Play className="size-5" aria-hidden />}
          onClick={onStart}
        >
          {t("home.startLab")}
        </Button>
        <Button
          variant="secondary"
          size="lg"
          block
          icon={<GraduationCap className="size-5" aria-hidden />}
          onClick={onOpenTutorial}
        >
          {t("home.tutorial")}
        </Button>
        <Button
          variant="ghost"
          size="lg"
          block
          icon={<Settings className="size-5" aria-hidden />}
          onClick={onOpenSettings}
        >
          {t("home.settingsAction")}
        </Button>
      </div>
    </div>
  );
}

/** Geometric cube logo mark — teal-outlined cube (Batch 2 identity: technical
 *  teal primary, graphite structure). */
function LogoMark() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden className="shrink-0">
      <path
        d="M17 3 L30 10.5 V23.5 L17 31 L4 23.5 V10.5 Z"
        stroke="#087F8C"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="none"
      />
      <path
        d="M4 10.5 L17 18 L30 10.5 M17 18 V31"
        stroke="#246B45"
        strokeWidth="2"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}
