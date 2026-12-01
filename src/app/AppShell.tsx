// AppShell — theme/font-size application, safe areas, and view switching.
// View state is component-local (not in the shared store): navigation is
// Member 1 UI concern, lesson progress lives in the shared store.
import { useEffect, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { LanguageProvider } from "../i18n";
import { HomeView } from "../components/lab/HomeView";
import { LabSelectView } from "../components/lab/LabSelectView";
import { LessonIntroView } from "../components/lab/LessonIntroView";
import { OnboardingView } from "../components/lab/OnboardingView";
import { WorkspaceView } from "../components/lab/WorkspaceView";
import { SettingsView } from "../components/lab/SettingsView";

export type AppView = "home" | "lab-select" | "intro" | "onboarding" | "workspace" | "settings";

/** Explicit theme choice; module-scoped so it survives view changes (the
 *  frozen AppSettings contract has no theme field). "system" = follow OS. */
let themeChoice: "system" | "light" | "dark" = "system";
export function getThemeChoice() {
  return themeChoice;
}
export function setThemeChoice(choice: "system" | "light" | "dark") {
  themeChoice = choice;
}

/**
 * Theme source: the shared AppSettings contract (frozen) has no theme field,
 * so the shell follows the OS preference and exposes a local override via
 * CustomEvent("app-theme", { detail: { theme } }) from the (P1) settings UI.
 * A `theme` field in AppSettings is the proper home — pending integration-lead
 * approval (see Phase 3 report).
 */
export function useResolvedTheme(): "light" | "dark" {
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches
  );
  const [override, setOverride] = useState<"light" | "dark" | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    const onOverride = (e: Event) => {
      const detail = (e as CustomEvent<{ theme: "light" | "dark" }>).detail;
      setOverride(detail.theme);
    };
    window.addEventListener("app-theme", onOverride);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("app-theme", onOverride);
    };
  }, []);

  return override ?? (systemDark ? "dark" : "light");
}

export function AppShell() {
  const settings = useAppStore((s) => s.settings);
  const [view, setView] = useState<AppView>("home");
  // Remember where settings was opened from so Back returns there.
  const [settingsReturn, setSettingsReturn] = useState<AppView>("home");
  // Whether the next "open lab" goes through onboarding (first entry) or
  // straight into the workspace (re-entry).
  const [firstLabEntry, setFirstLabEntry] = useState(true);
  // Scene state (placed gates/positions) is component-local to LabScene and
  // does NOT survive leaving the workspace (verified: LabScene keeps
  // components in useState/useRef). Only lessonPhase persists in the store.
  // Honest UX: re-entry always goes through intro → setup → fresh workspace,
  // and the lab card says "Start lesson", never "Resume" — correction C.
  const theme = useResolvedTheme();

  // Apply theme + font-size preference to <html> (tokens read data-theme /
  // data-font-size).
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.setAttribute("data-font-size", settings.fontSize);
  }, [settings.fontSize]);

  return (
    <LanguageProvider>
      <div className="flex h-dvh w-full justify-center bg-surface">
        {/* Phone-width app column on wider screens; full-bleed on mobile. */}
        <div className="relative flex h-full w-full max-w-md flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          {view === "home" && (
            <HomeView
              onStart={() => {
                setFirstLabEntry(true);
                setView("lab-select");
              }}
              onOpenSettings={() => {
                setSettingsReturn("home");
                setView("settings");
              }}
            />
          )}
          {view === "lab-select" && (
            <LabSelectView
              onBack={() => setView("home")}
              onOpenLab={() => setView(firstLabEntry ? "intro" : "workspace")}
              onOpenSettings={() => {
                setSettingsReturn("lab-select");
                setView("settings");
              }}
            />
          )}
          {view === "intro" && (
            <LessonIntroView
              onBack={() => setView("lab-select")}
              onContinue={() => setView("onboarding")}
            />
          )}
          {view === "onboarding" && <OnboardingView onDone={() => setView("workspace")} />}
          {view === "workspace" && <WorkspaceView onExit={() => setView("home")} />}
          {view === "settings" && (
            <SettingsView onBack={() => setView(settingsReturn)} />
          )}
        </div>
      </div>
    </LanguageProvider>
  );
}
