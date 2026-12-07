// AppShell — theme/font-size application, safe areas, and view switching.
// View state is component-local (not in the shared store): navigation is
// Member 1 UI concern, lesson progress lives in the shared store.
//
// D019 scope alignment: the auth journey (login/signup/verification/
// profile/onboarding pages, dashboards, session handling from D011–D017)
// is OUT of the seven-day MVP per SDD §1.3 and has been removed. The
// journey is the SDD §4 one: Home → (Start Lab →) Laboratory Selection →
// intro/tutorial → workspace, with Settings. No auth, no accounts — the
// SDD's localStorage persistence handles preferences/tutorial/lesson
// history.
import { useEffect, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { LanguageProvider } from "../i18n";
import { HomeView } from "../components/lab/HomeView";
import { LabSelectView } from "../components/lab/LabSelectView";
import { LessonIntroView } from "../components/lab/LessonIntroView";
import { CameraSetupView } from "../components/lab/CameraSetupView";
import { GestureTutorialView } from "../components/lab/GestureTutorialView";
import { WorkspaceView } from "../components/lab/WorkspaceView";
import { SettingsView } from "../components/lab/SettingsView";
import { FreeLabView } from "../freeLab/ui/FreeLabView";
import { FreeLabScene } from "../freeLab/scene/FreeLabScene";

export type AppView =
  | "home"
  | "lab-select"
  | "intro"
  | "camera-setup"
  | "tutorial"
  | "workspace"
  | "free-lab"
  | "settings";

/** Explicit theme choice; module-scoped so it survives view changes (the
 *  frozen AppSettings contract has no theme field). "system" = follow OS.
 *  Batch 2: the choice persists in localStorage; NEW users default to
 *  LIGHT (the premium-lab identity's primary mode). A previously saved
 *  choice — including "system" — is always honored. */
const THEME_STORAGE_KEY = "sarl.theme";
type ThemeChoice = "system" | "light" | "dark";

function readStoredThemeChoice(): ThemeChoice {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "system" || saved === "light" || saved === "dark") return saved;
  } catch {
    // localStorage unavailable (private mode etc.) — fall through to default.
  }
  return "light";
}

let themeChoice: ThemeChoice = readStoredThemeChoice();
export function getThemeChoice() {
  return themeChoice;
}
export function setThemeChoice(choice: ThemeChoice) {
  themeChoice = choice;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Preference stays session-only when storage is unavailable.
  }
}

/**
 * Theme source: the shared AppSettings contract (frozen) has no theme field,
 * so the shell resolves the stored choice (light default for new users)
 * and exposes a local override via CustomEvent("app-theme", { detail:
 * { theme } }) from the settings UI.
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

  if (override) return override;
  return themeChoice === "system" ? (systemDark ? "dark" : "light") : themeChoice;
}

export function AppShell() {
  const settings = useAppStore((s) => s.settings);
  const [view, setView] = useState<AppView>("home");
  // Remember where settings was opened from so Back returns there.
  const [settingsReturn, setSettingsReturn] = useState<AppView>("home");
  // Whether the next "open lab" goes through the intro/tutorial flow
  // (first entry) or straight into the workspace (returning user). The
  // tutorial-seen flag persists per SDD §10.2, so a returning user on a
  // fresh load skips the tutorial (task §6: "direct entry for returning
  // users"). D021 Task E: once the tutorial is completed, the in-session
  // flag also flips — completing the tutorial and re-entering the lab in
  // the SAME browser session skips it too (matching the fresh-load
  // behavior).
  const [firstLabEntry, setFirstLabEntry] = useState(() => !useAppStore.getState().tutorialSeen);
  const syncFirstLabEntry = () => setFirstLabEntry(!useAppStore.getState().tutorialSeen);
  // Scene state (placed gates/positions) is component-local to LabScene and
  // does NOT survive leaving the workspace. Only lessonPhase persists in
  // the store. Honest UX: re-entry always goes through intro → setup →
  // fresh workspace, and the lab card never says "Resume".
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
      <div className="flex min-h-dvh w-full justify-center bg-page">
        {/* Centered application shell (D028, spec §4): full-bleed on phones,
            centered column on desktop, on the app background — the outer
            page stays the deeper warm-white/graphite of the theme.
            Batch 3A §3: the WORKSPACE uses the full viewport (the scene is
            the content). Batch 3B §3/§9: Home and Lab-select use a wider
            composition column (two-column landing / featured card); the
            remaining flow screens keep the focused 640px reading column. */}
        <div
          className={`relative flex min-h-dvh w-full flex-col bg-app pt-[env(safe-area-inset-top)]
            pb-[env(safe-area-inset-bottom)] ${
              view === "workspace" || view === "free-lab"
                ? "max-w-none"
                : view === "home" || view === "lab-select"
                  ? "max-w-none md:max-w-[64rem] md:my-6 md:min-h-0 md:rounded-xl md:shadow-elevation-3 md:border md:border-border"
                  : "max-w-[640px]"
            }`}
        >
          {view === "home" && (
            <HomeView
              onStart={() => {
                setView("lab-select");
              }}
              // SDD §4.2: Tutorial opens the gesture tutorial flow (the
              // lesson intro + camera/gesture onboarding) without entering
              // the lab itself.
              onOpenTutorial={() => {
                setFirstLabEntry(true);
                setView("intro");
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
              onOpenFreeLab={() => setView("free-lab")}
              onOpenSettings={() => {
                setSettingsReturn("lab-select");
                setView("settings");
              }}
            />
          )}
          {view === "intro" && (
            <LessonIntroView
              onBack={() => setView("lab-select")}
              onContinue={() => setView("camera-setup")}
            />
          )}
          {view === "camera-setup" && (
            <CameraSetupView
              onBack={() => setView("intro")}
              onContinue={() => setView("tutorial")}
            />
          )}
          {view === "tutorial" && (
            <GestureTutorialView
              onBack={() => setView("camera-setup")}
              onContinueToLab={() => {
                // The tutorial was completed (or skipped via finish):
                // sync the in-session first-entry flag so re-entering the
                // lab in this same browser session skips it (D021 Task E).
                syncFirstLabEntry();
                setView("workspace");
              }}
            />
          )}
          {view === "workspace" && (
            <WorkspaceView
              // "Return to Laboratories" (SDD §3.5): exiting the completed
              // lesson routes to lab selection, not home (D021 Task D).
              onExit={() => setView("lab-select")}
            />
          )}
          {view === "free-lab" && <FreeLabView Scene={FreeLabScene} sceneHostsCamera onExit={() => setView("lab-select")} />}
          {view === "settings" && (
            <SettingsView onBack={() => setView(settingsReturn)} />
          )}
        </div>
      </div>
    </LanguageProvider>
  );
}
