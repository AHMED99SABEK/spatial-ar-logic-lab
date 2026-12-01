import { CircuitBoard, Hand, MousePointerClick, GraduationCap, Settings } from "lucide-react";
import { useT } from "../../i18n";
import { Button, IconButton } from "../ui";

/** Entry screen: what this app is and one clear call to action. */
export function HomeView({
  onStart,
  onOpenSettings,
}: {
  onStart: () => void;
  onOpenSettings: () => void;
}) {
  const t = useT();
  const features = [
    { icon: CircuitBoard, key: "ar" },
    { icon: Hand, key: "gestures" },
    { icon: MousePointerClick, key: "fallback" },
    { icon: GraduationCap, key: "tutor" },
  ] as const;

  return (
    <div className="flex h-full flex-col px-5 pb-6 pt-10">
      <header className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-2">
          <p className="text-caption font-medium uppercase tracking-wide text-text-secondary">
            {t("nav.appTitle")}
          </p>
          <h1 className="text-display font-semibold text-text-primary">{t("home.heading")}</h1>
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
      <p className="mt-2 text-body-lg text-text-secondary">{t("home.intro")}</p>

      <div className="mt-6 flex flex-1 flex-col gap-3">
        {features.map(({ icon: Icon, key }) => (
          <div key={key} className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
              <Icon className="size-5" aria-hidden />
            </span>
            <span className="text-body text-text-primary">{t(`home.features.${key}`)}</span>
          </div>
        ))}
      </div>

      <Button size="lg" block onClick={onStart} className="mt-8">
        {t("nav.start")}
      </Button>
    </div>
  );
}
