import { GraduationCap, Play, Settings } from "lucide-react";
import { useT } from "../../i18n";
import { Button, IconButton } from "../ui";

/**
 * Home screen (SDD §4.2, D019): app name, short tagline, and exactly three
 * primary actions — Start Lab (primary), Tutorial and Settings
 * (secondary). No login, profile, dashboard, analytics, or recent-labs
 * module. The language shortcut lives in Settings (frozen AppSettings).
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

  return (
    <div className="flex h-full flex-col px-5 pb-6 pt-10">
      <header className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <p className="text-caption font-medium uppercase tracking-wide text-text-secondary">
            {t("nav.appTitle")}
          </p>
          <p className="text-body text-accent">{t("home.tagline")}</p>
        </div>
        <IconButton
          aria-label={t("nav.settings")}
          onClick={onOpenSettings}
          variant="ghost"
          className="mt-1"
        >
          <Settings className="size-5" aria-hidden />
        </IconButton>
      </header>

      <h1 className="mt-10 text-display font-semibold text-text-primary">
        {t("home.heading")}
      </h1>
      <p className="mt-2 text-body-lg text-text-secondary">{t("home.intro")}</p>

      <div className="mt-auto flex flex-col gap-3">
        <Button size="lg" block icon={<Play className="size-5" aria-hidden />} onClick={onStart}>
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
      </div>
    </div>
  );
}
