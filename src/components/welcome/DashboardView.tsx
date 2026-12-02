import { useEffect, useState } from "react";
import {
  Bell,
  Check,
  BookOpen,
  Boxes,
  CircleUserRound,
  FlaskConical,
  Folder,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings,
  X,
} from "lucide-react";
import {
  getMyProfile,
  type OnboardingState,
  type StoredProfile,
} from "../../services/AuthService";
import { useT } from "../../i18n";
import { CubeLogo } from "./WelcomeView";

/**
 * Main Dashboard (Page 07) — the app's post-onboarding home (desktop
 * layout ≥1024px; the phone-first app column remains the mobile product).
 *
 * HONEST DATA RULES (D012): there is no user/project/progress backend.
 * - The greeting uses the session email's local part (journey state), never
 *   a hardcoded name.
 * - Quick-access cards navigate ONLY to real destinations: Laboratories →
 *   lab-select, 3D Workspace → workspace (the real lab), Settings → the
 *   existing settings screen. Resources/Projects have no implementation —
 *   they are rendered as clearly-labeled coming-soon cards, not links.
 * - Learning progress, recent activity, and notifications show true empty
 *   states (no invented numbers/events).
 * - Sign Out returns to the welcome page (session state is in-memory only).
 */

export function DashboardView({
  userName,
  onOpenLabs,
  onOpenWorkspace,
  onOpenSettings,
  onSignOut,
  onCompleteProfile,
}: {
  userName: string;
  onOpenLabs: () => void;
  onOpenWorkspace: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
  /** Navigate to the profile page (shown when the profile is incomplete). */
  onCompleteProfile?: () => void;
}) {
  const t = useT();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  // Real profile/onboarding data (D016): loaded once for the signed-in user.
  const [profile, setProfile] = useState<StoredProfile | null>(null);
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getMyProfile()
      .then((data) => {
        if (cancelled) return;
        setProfile(data.profile);
        setOnboarding(data.onboarding);
      })
      .catch(() => {
        /* unauthenticated or transient failure: fall back to the session
           name; the reminder simply doesn't render */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Greeting prefers the stored profile's full name (real data), falling
  // back to the session email's local part.
  const displayName = profile?.full_name || userName;

  const navMain = [
    { icon: LayoutDashboard, label: t("dash.nav.dashboard"), active: true },
    { icon: Boxes, label: t("dash.nav.labs"), action: onOpenLabs },
    { icon: FlaskConical, label: t("dash.nav.workspace"), action: onOpenWorkspace },
    { icon: BookOpen, label: t("dash.nav.resources"), planned: true },
    { icon: Folder, label: t("dash.nav.projects"), planned: true },
    { icon: Settings, label: t("nav.settings"), action: onOpenSettings },
  ] as const;

  const quickAccess = [
    {
      icon: Boxes,
      title: t("dash.quick.labs.title"),
      description: t("dash.quick.labs.description"),
      cta: t("dash.quick.labs.cta"),
      action: onOpenLabs,
    },
    {
      icon: FlaskConical,
      title: t("dash.quick.workspace.title"),
      description: t("dash.quick.workspace.description"),
      cta: t("dash.quick.workspace.cta"),
      action: onOpenWorkspace,
    },
    {
      icon: BookOpen,
      title: t("dash.quick.resources.title"),
      description: t("dash.quick.resources.description"),
      cta: t("dash.quick.planned"),
      action: null,
    },
    {
      icon: Folder,
      title: t("dash.quick.projects.title"),
      description: t("dash.quick.projects.description"),
      cta: t("dash.quick.planned"),
      action: null,
    },
  ] as const;

  return (
    <div className="flex h-dvh w-full overflow-hidden" style={{ background: "var(--welcome-bg)" }}>
      {/* ---------- Sidebar ---------- */}
      <aside
        className="hidden w-[260px] shrink-0 flex-col border-r lg:flex"
        style={{ background: "#FFFFFF", borderColor: "var(--welcome-border-light)" }}
      >
        <div className="flex items-center gap-3 px-6 py-6">
          <CubeLogo size={36} />
          <span
            className="text-[18px] font-bold leading-tight"
            style={{ color: "var(--welcome-text-primary)" }}
          >
            {t("welcome.brand")}
          </span>
        </div>
        <div className="mx-6 border-t" style={{ borderColor: "var(--welcome-border-light)" }} />

        <nav aria-label={t("dash.nav.aria")} className="flex flex-1 flex-col gap-1 px-4 py-5">
          {navMain.map((item) => (
            <button
              key={item.label}
              onClick={"action" in item && item.action ? item.action : undefined}
              className={`flex items-center gap-3 rounded-xl px-4 py-3 text-left text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2 ${
                "active" in item && item.active ? "" : "hover:bg-[#F0F3FC]"
              }`}
              style={{
                background: "active" in item && item.active ? "#EEEBFF" : "transparent",
                color: "active" in item && item.active ? "var(--welcome-brand)" : "var(--welcome-text-primary)",
              }}
              aria-current={"active" in item && item.active ? "page" : undefined}
            >
              <item.icon className="size-5 shrink-0" aria-hidden />
              <span className="flex-1">{item.label}</span>
              {"planned" in item && item.planned && (
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={{ background: "#F0F3FC", color: "var(--welcome-text-muted)" }}
                >
                  {t("dash.soon")}
                </span>
              )}
            </button>
          ))}

          <div className="mt-auto flex items-center gap-3 border-t px-4 py-5" style={{ borderColor: "var(--welcome-border-light)" }}>
            <span
              className="flex size-10 shrink-0 items-center justify-center rounded-full"
              style={{ background: "#EEEBFF", color: "var(--welcome-brand)" }}
              aria-hidden
            >
              <CircleUserRound className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <p
                className="truncate text-[15px] font-semibold"
                style={{ color: "var(--welcome-text-primary)" }}
              >
                {displayName}
              </p>
              <p className="truncate text-[12px]" style={{ color: "var(--welcome-text-muted)" }}>
                {t("dash.demoAccount")}
              </p>
            </div>
            <button
              onClick={onSignOut}
              aria-label={t("dash.signOut")}
              title={t("dash.signOut")}
              className="flex size-9 items-center justify-center rounded-lg transition-colors hover:bg-[#F0F3FC] focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              <LogOut className="size-4" aria-hidden />
            </button>
          </div>
        </nav>
      </aside>

      {/* ---------- Main area ---------- */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header
          className="flex h-[80px] shrink-0 items-center gap-4 border-b px-6 lg:px-8"
          style={{ background: "#FFFFFF", borderColor: "var(--welcome-border-light)" }}
        >
          <button
            onClick={() => setMenuOpen(true)}
            aria-label={t("dash.nav.aria")}
            className="flex size-10 items-center justify-center rounded-lg lg:hidden focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)]"
            style={{ color: "var(--welcome-text-primary)" }}
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <h1
            className="text-[24px] font-bold"
            style={{ color: "var(--welcome-text-primary)" }}
          >
            {t("dash.nav.dashboard")}
          </h1>
          <div className="ml-auto flex items-center gap-2">
            {/* Search: no searchable data exists — documented placeholder,
                not a fake search control. */}
            <div
              className="hidden items-center gap-2 rounded-full border px-4 py-2.5 md:flex"
              style={{ borderColor: "var(--welcome-border-light)", background: "#F8F9FF" }}
              role="note"
            >
              <Search className="size-4" style={{ color: "var(--welcome-text-muted)" }} aria-hidden />
              <span className="text-[14px]" style={{ color: "var(--welcome-text-muted)" }}>
                {t("dash.searchUnavailable")}
              </span>
            </div>
            <button
              aria-label={t("dash.notifications.aria")}
              className="relative flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-[#F0F3FC] focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)]"
              style={{ color: "var(--welcome-text-secondary)" }}
              onClick={() => setAccountOpen(false)}
            >
              <Bell className="size-5" aria-hidden />
            </button>
            <button
              aria-label={t("dash.help")}
              className="flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-[#F0F3FC] focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)]"
              style={{ color: "var(--welcome-text-secondary)" }}
              onClick={onOpenSettings}
            >
              <HelpCircle className="size-5" aria-hidden />
            </button>
            <button
              onClick={() => setAccountOpen((v) => !v)}
              aria-label={t("dash.account")}
              aria-expanded={accountOpen}
              className="flex size-10 items-center justify-center rounded-full transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)]"
              style={{ background: "#EEEBFF", color: "var(--welcome-brand)" }}
            >
              <CircleUserRound className="size-6" aria-hidden />
            </button>
            {accountOpen && (
              <div
                className="absolute right-6 top-[70px] z-20 flex w-56 flex-col gap-1 rounded-xl border p-2 shadow-lg"
                style={{ background: "#FFFFFF", borderColor: "var(--welcome-border-light)" }}
                role="menu"
              >
                <button
                  onClick={() => { setAccountOpen(false); onOpenSettings(); }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium transition-colors hover:bg-[#F0F3FC]"
                  style={{ color: "var(--welcome-text-primary)" }}
                  role="menuitem"
                >
                  <Settings className="size-4" aria-hidden />
                  {t("nav.settings")}
                </button>
                <button
                  onClick={() => { setAccountOpen(false); onSignOut(); }}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium transition-colors hover:bg-[#F0F3FC]"
                  style={{ color: "var(--welcome-text-primary)" }}
                  role="menuitem"
                >
                  <LogOut className="size-4" aria-hidden />
                  {t("dash.signOut")}
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto px-6 py-8 lg:px-10">
          {/* Welcome */}
          <section>
            <h2 className="text-[28px] font-bold" style={{ color: "var(--welcome-text-primary)" }}>
              {t("dash.welcome", { name: displayName })}
            </h2>
            <p className="mt-1 text-[16px]" style={{ color: "var(--welcome-text-secondary)" }}>
              {t("dash.welcomeDescription")}
              {onboarding?.onboarding_completed_at && (
                <span
                  className="ml-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 align-middle text-[12px] font-semibold"
                  style={{ background: "var(--welcome-success-light)", color: "var(--welcome-success-dark)" }}
                >
                  <Check className="size-3" aria-hidden />
                  {t("dash.onboardingDone")}
                </span>
              )}
            </p>
          </section>

          {/* Profile completion reminder — real status from the DB, hidden
              when the profile is complete or skipped. */}
          {profile && profile.completion_status === "incomplete" && onCompleteProfile && (
            <div
              className="mt-6 flex flex-wrap items-center gap-4 rounded-2xl border p-5"
              style={{ background: "#EEEBFF", borderColor: "var(--welcome-border-light)" }}
              role="note"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold" style={{ color: "var(--welcome-text-primary)" }}>
                  {t("dash.profileReminder.heading")}
                </p>
                <p className="mt-0.5 text-[14px]" style={{ color: "var(--welcome-text-secondary)" }}>
                  {t("dash.profileReminder.body")}
                </p>
              </div>
              <button
                onClick={onCompleteProfile}
                className="rounded-full px-5 py-2.5 text-[15px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                style={{ background: "var(--welcome-brand)" }}
              >
                {t("dash.profileReminder.cta")}
              </button>
            </div>
          )}

          {/* Hero */}
          <section
            className="mt-8 flex flex-col gap-6 rounded-2xl border p-8 md:flex-row md:items-center"
            style={{ background: "linear-gradient(120deg, #FFFFFF, #F0F3FC)", borderColor: "var(--welcome-border-light)" }}
          >
            <div className="flex-1">
              <h3 className="text-[24px] font-bold" style={{ color: "var(--welcome-text-primary)" }}>
                {t("dash.hero.heading")}
              </h3>
              <p className="mt-2 max-w-lg text-[16px]" style={{ color: "var(--welcome-text-secondary)" }}>
                {t("dash.hero.description")}
              </p>
              <button
                onClick={onOpenLabs}
                className="mt-5 flex h-[50px] items-center gap-2 rounded-full px-7 text-[16px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                style={{ background: "var(--welcome-brand)" }}
              >
                {t("dash.hero.cta")}
                <svg width="16" height="12" viewBox="0 0 18 14" fill="none" aria-hidden>
                  <path d="M1 7 H15 M10 2 L15 7 L10 12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <CubeLogo size={150} />
          </section>

          {/* Quick access */}
          <section className="mt-10">
            <h3 className="text-[20px] font-bold" style={{ color: "var(--welcome-text-primary)" }}>
              {t("dash.quick.heading")}
            </h3>
            <p className="mt-1 text-[15px]" style={{ color: "var(--welcome-text-secondary)" }}>
              {t("dash.quick.description")}
            </p>
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {quickAccess.map((card) => (
                <div
                  key={card.title}
                  className="flex flex-col gap-3 rounded-2xl border p-5 transition-all hover:shadow-md"
                  style={{
                    background: "#FFFFFF",
                    borderColor: "var(--welcome-border-light)",
                  }}
                >
                  <span
                    className="flex size-11 items-center justify-center rounded-xl"
                    style={{ background: "#EEEBFF", color: "var(--welcome-brand)" }}
                    aria-hidden
                  >
                    <card.icon className="size-6" />
                  </span>
                  <p className="text-[18px] font-semibold" style={{ color: "var(--welcome-text-primary)" }}>
                    {card.title}
                  </p>
                  <p className="flex-1 text-[14px] leading-relaxed" style={{ color: "var(--welcome-text-secondary)" }}>
                    {card.description}
                  </p>
                  {card.action ? (
                    <button
                      onClick={card.action}
                      className="self-start text-[15px] font-semibold underline underline-offset-2 transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                      style={{ color: "var(--welcome-brand)" }}
                    >
                      {card.cta}
                    </button>
                  ) : (
                    <span
                      className="self-start rounded-full px-3 py-1 text-[13px] font-medium"
                      style={{ background: "#F0F3FC", color: "var(--welcome-text-muted)" }}
                    >
                      {card.cta}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Laboratories — real data: exactly one lab exists */}
          <section className="mt-10">
            <h3 className="text-[20px] font-bold" style={{ color: "var(--welcome-text-primary)" }}>
              {t("dash.labs.heading")}
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:max-w-[calc(50%+8px)]">
              <div
                className="flex items-center gap-4 rounded-2xl border p-5"
                style={{ background: "#FFFFFF", borderColor: "var(--welcome-border-light)" }}
              >
                <span
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: "#EEEBFF", color: "var(--welcome-brand)" }}
                  aria-hidden
                >
                  <FlaskConical className="size-6" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[17px] font-semibold" style={{ color: "var(--welcome-text-primary)" }}>
                    {t("labSelect.circuitLab.title")}
                  </p>
                  <p className="mt-0.5 text-[14px]" style={{ color: "var(--welcome-text-secondary)" }}>
                    {t("labSelect.circuitLab.description")}
                  </p>
                </div>
                <button
                  onClick={onOpenLabs}
                  className="shrink-0 self-center rounded-full px-4 py-2 text-[14px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                  style={{ background: "var(--welcome-brand)" }}
                >
                  {t("labSelect.circuitLab.open")}
                </button>
              </div>
            </div>
          </section>

          {/* Progress + activity — honest empty states */}
          <section className="mt-10 grid grid-cols-1 gap-4 xl:grid-cols-2">
            <EmptyStateCard
              heading={t("dash.progress.heading")}
              body={t("dash.progress.empty")}
              icon={<LayoutDashboard className="size-8" />}
            />
            <EmptyStateCard
              heading={t("dash.activity.heading")}
              body={t("dash.activity.empty")}
              icon={<Bell className="size-8" />}
            />
          </section>
        </main>
      </div>

      {/* Mobile nav drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-30 lg:hidden" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0"
            style={{ background: "rgba(8,13,45,0.35)" }}
            onClick={() => setMenuOpen(false)}
            aria-hidden
          />
          <div
            className="absolute inset-y-0 left-0 flex w-[280px] flex-col"
            style={{ background: "#FFFFFF" }}
          >
            <div className="flex items-center justify-between px-5 py-5">
              <div className="flex items-center gap-3">
                <CubeLogo size={32} />
                <span className="text-[16px] font-bold" style={{ color: "var(--welcome-text-primary)" }}>
                  {t("welcome.brand")}
                </span>
              </div>
              <button
                onClick={() => setMenuOpen(false)}
                aria-label={t("workspace.cancel")}
                className="flex size-9 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)]"
                style={{ color: "var(--welcome-text-primary)" }}
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <nav className="flex flex-col gap-1 px-4 py-3" aria-label={t("dash.nav.aria")}>
              {navMain.map((item) => (
                <button
                  key={item.label}
                  onClick={() => {
                    setMenuOpen(false);
                    if ("action" in item && item.action) item.action();
                  }}
                  className="flex items-center gap-3 rounded-xl px-4 py-3 text-left text-[15px] font-medium"
                  style={{
                    background: "active" in item && item.active ? "#EEEBFF" : "transparent",
                    color: "active" in item && item.active ? "var(--welcome-brand)" : "var(--welcome-text-primary)",
                  }}
                >
                  <item.icon className="size-5 shrink-0" aria-hidden />
                  {item.label}
                </button>
              ))}
            </nav>
            <div className="mt-auto p-4">
              <button
                onClick={() => { setMenuOpen(false); onSignOut(); }}
                className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-medium hover:bg-[#F0F3FC]"
                style={{ color: "var(--welcome-text-primary)" }}
              >
                <LogOut className="size-5" aria-hidden />
                {t("dash.signOut")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyStateCard({
  heading,
  body,
  icon,
}: {
  heading: string;
  body: string;
  icon: React.ReactNode;
}) {
  return (
    <div
      className="flex flex-col items-start gap-3 rounded-2xl border p-6"
      style={{ background: "#FFFFFF", borderColor: "var(--welcome-border-light)" }}
    >
      <div className="flex w-full items-center gap-3">
        <span
          className="flex size-10 items-center justify-center rounded-xl"
          style={{ background: "#F0F3FC", color: "var(--welcome-text-muted)" }}
          aria-hidden
        >
          {icon}
        </span>
        <h3 className="text-[18px] font-bold" style={{ color: "var(--welcome-text-primary)" }}>
          {heading}
        </h3>
      </div>
      <p className="text-[15px] leading-relaxed" style={{ color: "var(--welcome-text-secondary)" }}>
        {body}
      </p>
    </div>
  );
}
