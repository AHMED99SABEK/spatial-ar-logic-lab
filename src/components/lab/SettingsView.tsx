import { ArrowLeft, Camera, Moon, Sun, Type } from "lucide-react";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { getThemeChoice, setThemeChoice } from "../../app/AppShell";
import type { FontSizePreference, Language, MirrorMode } from "../../types/app";
import { IconButton } from "../ui";
import { BrandMark } from "./brand";

type ThemeChoice = "system" | "light" | "dark";

function SettingRow({
  icon,
  label,
  description,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4 shadow-elevation-1">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-primary-soft text-primary">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-text-primary">{label}</p>
          <p className="mt-0.5 text-caption text-text-secondary">{description}</p>
          <div className="mt-3">{children}</div>
        </div>
      </div>
    </div>
  );
}

function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" className="flex w-full gap-1 rounded-md border border-border bg-surface-raised p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 flex-1 rounded-sm px-2 text-caption font-medium transition-colors
            focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
            ${
              value === o.value
                ? "bg-surface text-primary shadow-elevation-1"
                : "text-text-secondary hover:text-text-primary"
            }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Settings and preferences. Language, font size and video mirroring
 * persist through the shared store's setSettings; theme uses the
 * AppShell's app-theme CustomEvent because the frozen AppSettings
 * contract has no theme field.
 */
export function SettingsView({ onBack }: { onBack: () => void }) {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  // Theme choice lives in AppShell module scope so it survives navigation.
  const themeChoice = getThemeChoice();

  const applyTheme = (c: "system" | "light" | "dark") => {
    setThemeChoice(c);
    if (c !== "system") {
      window.dispatchEvent(new CustomEvent("app-theme", { detail: { theme: c } }));
    } else {
      // Back to system: re-announce the OS-resolved value so AppShell's
      // override clears and the media query listener takes over again.
      const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      window.dispatchEvent(
        new CustomEvent("app-theme", { detail: { theme: systemDark ? "dark" : "light" } })
      );
    }
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 px-3 pt-3">
        <IconButton aria-label={t("nav.back")} onClick={onBack}>
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <h1 className="text-title font-semibold tracking-tight text-text-primary">{t("nav.settings")}</h1>
        <span className="ml-auto opacity-60">
          <BrandMark size={26} />
        </span>
      </header>

      <div className="mx-auto flex w-full max-w-[34rem] flex-1 flex-col gap-5 overflow-y-auto px-4 pt-5 pb-6">
        {/* Group: Appearance */}
        <section aria-label={t("settings.groups.appearance")}>
          <p className="mb-2 px-1 text-technical font-semibold uppercase tracking-[0.14em]
            text-text-secondary">
            {t("settings.groups.appearance")}
          </p>
          <div className="flex flex-col gap-3">
            <SettingRow
              icon={<Sun className="size-5" aria-hidden />}
              label={t("settings.theme.label")}
              description={t("settings.theme.description")}
            >
              <SegmentedControl<ThemeChoice>
                value={themeChoice}
                options={[
                  { value: "system", label: t("settings.theme.system") },
                  { value: "light", label: t("settings.theme.light") },
                  { value: "dark", label: t("settings.theme.dark") },
                ]}
                onChange={applyTheme}
              />
            </SettingRow>
            <SettingRow
              icon={<Type className="size-5" aria-hidden />}
              label={t("settings.fontSize.label")}
              description={t("settings.fontSize.description")}
            >
              <SegmentedControl<FontSizePreference>
                value={settings.fontSize}
                options={[
                  { value: "small", label: t("settings.fontSize.small") },
                  { value: "default", label: t("settings.fontSize.default") },
                  { value: "large", label: t("settings.fontSize.large") },
                ]}
                onChange={(fontSize) => setSettings({ fontSize })}
              />
            </SettingRow>
          </div>
        </section>

        {/* Group: Language & accessibility */}
        <section aria-label={t("settings.groups.language")}>
          <p className="mb-2 px-1 text-technical font-semibold uppercase tracking-[0.14em]
            text-text-secondary">
            {t("settings.groups.language")}
          </p>
          <div className="flex flex-col gap-3">
            <SettingRow
              icon={<Moon className="size-5" aria-hidden />}
              label={t("settings.language.label")}
              description={t("settings.language.description")}
            >
              <SegmentedControl<Language>
                value={settings.language}
                options={[
                  { value: "en", label: "English" },
                  { value: "ms", label: "Bahasa Melayu" },
                ]}
                onChange={(language) => setSettings({ language })}
              />
            </SettingRow>
          </div>
        </section>

        {/* Group: Camera */}
        <section aria-label={t("settings.groups.camera")}>
          <p className="mb-2 px-1 text-technical font-semibold uppercase tracking-[0.14em]
            text-text-secondary">
            {t("settings.groups.camera")}
          </p>
          <div className="flex flex-col gap-3">
            <SettingRow
              icon={<Camera className="size-5" aria-hidden />}
              label={t("settings.mirror.label")}
              description={t("settings.mirror.description")}
            >
              <SegmentedControl<MirrorMode>
                value={settings.mirrorMode}
                options={[
                  { value: "auto", label: t("settings.mirror.auto") },
                  { value: "mirrored", label: t("settings.mirror.mirrored") },
                  { value: "unmirrored", label: t("settings.mirror.unmirrored") },
                ]}
                onChange={(mirrorMode) => setSettings({ mirrorMode })}
              />
            </SettingRow>
          </div>
        </section>
      </div>
    </div>
  );
}
