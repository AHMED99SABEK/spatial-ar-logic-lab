// AppShell — theme/font-size application, safe areas, and view switching.
// View state is component-local (not in the shared store): navigation is
// Member 1 UI concern, lesson progress lives in the shared store.
import { useEffect, useState } from "react";
import { useAppStore } from "../store/useAppStore";
import { LanguageProvider } from "../i18n";
import { WelcomeView } from "../components/welcome/WelcomeView";
import { SignupView } from "../components/welcome/SignupView";
import { EmailVerificationView } from "../components/welcome/EmailVerificationView";
import { VerificationSuccessView } from "../components/welcome/VerificationSuccessView";
import { LoginPage } from "../components/welcome/SigninView";
import {
  restoreSession,
  signOut as authSignOut,
} from "../services/AuthService";
import { AdminDashboardView } from "../components/welcome/AdminDashboardView";
import { ProfileView } from "../components/welcome/ProfileView";
import { GetStartedView } from "../components/welcome/GetStartedView";
import { DashboardView } from "../components/welcome/DashboardView";
import { HomeView } from "../components/lab/HomeView";
import { LabSelectView } from "../components/lab/LabSelectView";
import { LessonIntroView } from "../components/lab/LessonIntroView";
import { OnboardingView } from "../components/lab/OnboardingView";
import { WorkspaceView } from "../components/lab/WorkspaceView";
import { SettingsView } from "../components/lab/SettingsView";

export type AppView = "home" | "login" | "signup" | "signin" | "verify" | "verify-success" | "profile" | "get-started" | "dashboard" | "admin-dashboard" | "lab-select" | "intro" | "onboarding" | "workspace" | "settings";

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
  // Entry point (Page 00, D013/D015): unauthenticated visitors land on the
  // login page. On load the stored token is RE-VERIFIED against the real
  // /api/auth/session (AuthService.restoreSession) — a stale/expired token
  // routes to login. Role-based destination: admin → admin dashboard,
  // user → user dashboard; the role always comes from the server response,
  // never client state. While the async check runs we show the login page
  // rather than flash a dashboard we can't confirm.
  const [view, setView] = useState<AppView>("login");
  useEffect(() => {
    let cancelled = false;
    void restoreSession().then((session) => {
      if (cancelled || !session) return;
      setPendingEmail(session.user.email);
      setView(session.user.roles.includes("admin") ? "admin-dashboard" : "dashboard");
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Remember where settings was opened from so Back returns there.
  const [settingsReturn, setSettingsReturn] = useState<AppView>("dashboard");
  // Whether the next "open lab" goes through onboarding (first entry) or
  // straight into the workspace (re-entry).
  const [firstLabEntry, setFirstLabEntry] = useState(true);
  // Desktop (≥lg) shows the wide journey pages; phone-width viewports go
  // straight into the app column (the product is phone-first).
  const [wide, setWide] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setWide(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const showWelcome = wide && view === "home";
  const showLogin = view === "login";
  // Journey per spec: Create Account → Email Verification → app. The email
  // typed at signup is carried to the verification page (never hardcoded).
  const [pendingEmail, setPendingEmail] = useState("");
  const [pendingName, setPendingName] = useState("");
  const showSignup = view === "signup";
  const showVerify = view === "verify";
  const showVerifySuccess = view === "verify-success";
  const showProfile = view === "profile";
  const showGetStarted = view === "get-started";
  const showDashboard = view === "dashboard";
  const showAdminDashboard = view === "admin-dashboard";
  // Greeting name: derived from the session email (journey state), never
  // hardcoded — there is no user-profile backend to ask.
  const displayName =
    pendingName || (pendingEmail ? pendingEmail.split("@")[0] : "");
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

  // Sign-out: notify the API, drop the local token (whichever store holds
  // it), and return to the login entry.
  const doSignOut = () => {
    void authSignOut();
    setPendingEmail("");
    setPendingName("");
    setFirstLabEntry(true);
    setView("login");
  };

  return (
    <LanguageProvider>
      {showLogin ? (
        <LoginPage
          onSuccess={(email, signedRole) => {
            // Real sign-in (D015): route by the SERVER-provided role.
            setPendingEmail(email);
            setFirstLabEntry(false);
            setView(signedRole === "admin" ? "admin-dashboard" : "dashboard");
          }}
          onCreateAccount={() => {
            setFirstLabEntry(true);
            setView("signup");
          }}
        />
      ) : showWelcome ? (
        <WelcomeView
          onStart={(mode) => {
            setFirstLabEntry(true);
            setView(mode === "signin" ? "login" : "signup");
          }}
        />
      ) : showSignup ? (
        <SignupView
          onBack={() => setView("home")}
          onSignIn={() => setView("login")}
          // REAL registration succeeded (D017): the user is signed in with
          // their server-issued token; continue to Email Verification with
          // the registered email.
          onRegistered={(email) => {
            setPendingEmail(email);
            setFirstLabEntry(true);
            setView("verify");
          }}
        />
      ) : showVerify ? (
        <EmailVerificationView
          email={pendingEmail}
          onBack={() => setView("signup")}
          // Demo-only bridge to the success page: real verification can't be
          // backend-confirmed (no auth service), so this is explicitly
          // labeled as a demo action, never a verified state.
          onDemoVerified={() => setView("verify-success")}
        />
      ) : showVerifySuccess ? (
        <VerificationSuccessView
          email={pendingEmail}
          onCompleteProfile={() => setView("profile")}
        />
      ) : showProfile ? (
        <ProfileView
          initialName={pendingName}
          onContinue={() => setView("get-started")}
          onSkip={() => setView("get-started")}
        />
      ) : showGetStarted ? (
        <GetStartedView onGoToDashboard={() => setView("dashboard")} />
      ) : showAdminDashboard ? (
        <AdminDashboardView
          userName={displayName}
          onOpenLabs={() => setView("lab-select")}
          onOpenWorkspace={() => setView("workspace")}
          onOpenSettings={() => {
            setSettingsReturn("admin-dashboard");
            setView("settings");
          }}
          onCompleteProfile={() => setView("profile")}
          onSignOut={doSignOut}
        />
      ) : showDashboard ? (
        <DashboardView
          userName={displayName}
          onOpenLabs={() => setView("lab-select")}
          onOpenWorkspace={() => setView("workspace")}
          onOpenSettings={() => {
            setSettingsReturn("dashboard");
            setView("settings");
          }}
          onCompleteProfile={() => setView("profile")}
          onSignOut={doSignOut}
        />
      ) : (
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
      )}
    </LanguageProvider>
  );
}
