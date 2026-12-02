import { useState } from "react";
import { Box, Check, LayoutGrid, Lock, Mail, ShieldCheck, Zap } from "lucide-react";
import { useT } from "../../i18n";
import { CubeLogo } from "./WelcomeView";
import { SpatialIllustration } from "./SpatialIllustration";

/**
 * Email Verification Success page (Page 04) — continues the auth-journey
 * visual identity (scoped --welcome-* tokens, light-only).
 *
 * HONESTY CONSTRAINT (same as Pages 02/03): this project has no
 * authentication backend, so verification can NEVER be backend-confirmed.
 * The spec says "never show a success screen without backend confirmation"
 * and "never rely only on frontend state" — those two rules cannot both be
 * satisfied today. Resolution: the page renders the complete reference UI
 * but carries a prominent, non-dismissible notice that verification is NOT
 * confirmed by any backend and no account exists. The email shown comes
 * from journey state (never hardcoded). The progress indicator honestly
 * marks steps 1–2 as *claimed*, not completed — see the notice.
 *
 * When an auth API lands: gate this view on its verification status, drop
 * the notice, and flip the progress rows to real states.
 */

export function VerificationSuccessView({
  email,
}: {
  email: string;
  /**
   * Future wiring points when real destinations exist (auth backend +
   * profile step / dashboard). Both CTAs currently surface honest
   * "not available" notices instead of fake navigation.
   */
  onCompleteProfile?: () => void;
  onGoToDashboard?: () => void;
}) {
  const t = useT();
  const [dashboardNotice, setDashboardNotice] = useState(false);

  const features = [
    { icon: Box, label: t("verified.features.accountActive") },
    { icon: ShieldCheck, label: t("verified.features.emailVerified") },
    { icon: Zap, label: t("verified.features.continueSetup") },
  ] as const;

  const completeProfile = () => {
    // No Complete-Profile route exists yet in this app (onboarding flow
    // lives inside the lab journey). Honest failure instead of fake nav.
    setDashboardNotice(false);
    window.alert(t("verified.profileUnavailable"));
  };

  const goToDashboard = () => {
    // No dashboard view exists in this product (SDD MVP has no dashboard);
    // the app's main surface is the lab. Honest notice instead of a dead
    // or misleading destination.
    setDashboardNotice(true);
  };

  return (
    <div
      className="min-h-dvh w-full overflow-x-hidden"
      style={{ background: "var(--welcome-bg)" }}
    >
      <div className="mx-auto grid min-h-dvh max-w-[1536px] grid-cols-1 lg:grid-cols-2">
        {/* ---------- Left column ---------- */}
        <section className="flex flex-col px-[68px] py-10">
          <header>
            <div className="flex items-center gap-3">
              <CubeLogo />
              <span
                className="text-[27px] font-bold leading-none"
                style={{ color: "var(--welcome-text-primary)" }}
              >
                {t("welcome.brand")}
              </span>
            </div>
          </header>

          <div className="mt-10 flex flex-1 flex-col justify-center">
            <h1
              className="text-[clamp(2.25rem,4.8vw,66px)] font-bold leading-[1.06]"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-2px" }}
            >
              {t("verified.heading")}
            </h1>
            <p
              className="mt-5 max-w-[520px] whitespace-pre-line text-[22px] font-normal leading-[1.4]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("verified.description")}
            </p>

            <div className="mt-6 hidden h-[300px] w-full md:block lg:h-[340px]">
              <SpatialIllustration />
            </div>
          </div>

          <div
            className="grid grid-cols-3 border-t pt-6"
            style={{ borderColor: "var(--welcome-border-light)" }}
          >
            {features.map(({ icon: Icon, label }, i) => (
              <div key={label} className="flex items-center justify-center">
                <div className="flex items-center gap-3">
                  <Icon
                    className="size-10 shrink-0"
                    style={{ color: "var(--welcome-brand)" }}
                    aria-hidden
                  />
                  <span
                    className="text-center text-[17px] font-medium"
                    style={{ color: "var(--welcome-text-primary)" }}
                  >
                    {label}
                  </span>
                </div>
                {i < 2 && (
                  <span
                    className="ml-6 h-10 w-px"
                    style={{ background: "var(--welcome-border-medium)" }}
                    aria-hidden
                  />
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Right column: success card ---------- */}
        <section
          className="flex items-center justify-center px-6 py-10 lg:px-[68px]"
          style={{ background: "var(--welcome-bg-secondary)" }}
        >
          <div
            className="w-full max-w-[560px] rounded-[28px] p-[48px] shadow-[0_20px_60px_rgba(81,69,255,0.10)]"
            style={{
              background: "rgba(255,255,255,0.92)",
              border: "1px solid var(--welcome-border-light)",
            }}
          >
            {/* Success illustration — green badge + check + ring + rays */}
            <div className="flex justify-center" aria-hidden>
              <svg width="132" height="132" viewBox="0 0 132 132" fill="none">
                {/* celebratory rays */}
                {Array.from({ length: 12 }).map((_, i) => {
                  const a = (i * Math.PI * 2) / 12;
                  const x1 = 66 + Math.cos(a) * 56;
                  const y1 = 66 + Math.sin(a) * 56;
                  const x2 = 66 + Math.cos(a) * 63;
                  const y2 = 66 + Math.sin(a) * 63;
                  return (
                    <line
                      key={i}
                      x1={x1} y1={y1} x2={x2} y2={y2}
                      stroke={i % 3 === 0 ? "#7655FF" : i % 3 === 1 ? "#4385FF" : "#B8EBD9"}
                      strokeWidth="3"
                      strokeLinecap="round"
                      opacity={i % 3 === 2 ? 0.9 : 0.5}
                    />
                  );
                })}
                {/* pale green outer ring */}
                <circle cx="66" cy="66" r="47" fill="var(--welcome-success-light)" />
                <circle cx="66" cy="66" r="47" fill="none" stroke="var(--welcome-success-border)" strokeWidth="2" />
                {/* green badge + white check */}
                <circle cx="66" cy="66" r="34" fill="var(--welcome-success-primary)" />
                <path
                  d="M53 66 L62 75 L80 57"
                  stroke="#FFFFFF"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <h2
              className="mt-6 text-center text-[clamp(1.5rem,2.6vw,42px)] font-bold leading-tight"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-1px" }}
            >
              {t("verified.card.heading")}
            </h2>
            <p
              className="mt-3 text-center text-[18px] leading-relaxed"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("verified.card.description")}
            </p>

            {/* Verified email display — from journey state, never hardcoded */}
            <div
              className="mt-6 flex w-full items-center gap-3 overflow-hidden rounded-xl px-4 py-3"
              style={{ background: "#EEEBFF" }}
            >
              <Mail
                className="size-5 shrink-0"
                style={{ color: "var(--welcome-brand)" }}
                aria-hidden
              />
              {email ? (
                <span
                  className="min-w-0 flex-1 truncate text-[20px] font-semibold"
                  style={{ color: "var(--welcome-text-primary)" }}
                >
                  {email}
                </span>
              ) : (
                <span
                  className="min-w-0 flex-1 truncate text-[20px] italic"
                  style={{ color: "var(--welcome-text-muted)" }}
                >
                  {t("verify.emailUnknown")}
                </span>
              )}
              <span
                className="flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold"
                style={{
                  background: "var(--welcome-success-light)",
                  color: "var(--welcome-success-dark)",
                }}
              >
                <Check className="size-3.5" aria-hidden />
                {t("verified.badge")}
              </span>
            </div>

            {/* Honest-status notice: no backend confirmed this */}
            <p
              role="note"
              className="mt-5 rounded-xl border px-4 py-3 text-[14px] leading-relaxed"
              style={{
                background: "var(--welcome-success-light)",
                borderColor: "var(--welcome-success-border)",
                color: "var(--welcome-success-dark)",
              }}
            >
              <Lock className="mr-1.5 inline size-4 align-[-2px]" aria-hidden />
              {t("verified.notice")}
            </p>

            {/* Account progress: steps 1–2 claimed-only, 3 pending */}
            <ol className="mt-8 flex flex-col">
              <ProgressStep
                label={t("verified.progress.account")}
                state="claimed"
                last={false}
              />
              <ProgressStep
                label={t("verified.progress.email")}
                state="claimed"
                last={false}
              />
              <ProgressStep
                label={t("verified.progress.profile")}
                state="pending"
                last
              />
            </ol>

            {/* Primary CTA */}
            <button
              onClick={completeProfile}
              className="mt-9 flex h-[58px] w-full items-center justify-center gap-2 rounded-[28px] text-[19px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{
                background: "linear-gradient(100deg, var(--welcome-brand), var(--welcome-violet))",
              }}
            >
              {t("verified.completeProfile")}
              <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden className="ml-1">
                <path d="M1 7 H15 M10 2 L15 7 L10 12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {/* Secondary CTA */}
            <button
              onClick={goToDashboard}
              className="mt-4 flex h-[54px] w-full items-center justify-center gap-2 rounded-[28px] bg-transparent text-[19px] font-semibold transition-colors hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{
                border: "1.5px solid var(--welcome-brand)",
                color: "var(--welcome-text-primary)",
              }}
            >
              <LayoutGrid className="size-5" style={{ color: "var(--welcome-brand)" }} aria-hidden />
              {t("verified.goToDashboard")}
            </button>
            {dashboardNotice && (
              <p role="alert" className="mt-3 text-center text-[14px]" style={{ color: "var(--welcome-error)" }}>
                {t("verified.dashboardUnavailable")}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function ProgressStep({
  label,
  state,
  last,
}: {
  label: string;
  state: "claimed" | "pending";
  last: boolean;
}) {
  const t = useT();
  return (
    <li className="flex items-stretch gap-4">
      <div className="flex flex-col items-center">
        {state === "claimed" ? (
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full"
            style={{ background: "var(--welcome-success-primary)" }}
            aria-hidden
          >
            <Check className="size-5 text-white" />
          </span>
        ) : (
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full border-2"
            style={{ borderColor: "#C9D3F7", background: "#FFFFFF" }}
            aria-hidden
          >
            <span className="text-[15px] font-bold" style={{ color: "var(--welcome-brand)" }}>
              3
            </span>
          </span>
        )}
        {!last && (
          <span className="my-1 w-0.5 flex-1" style={{ background: "var(--welcome-border-medium)" }} aria-hidden />
        )}
      </div>
      <div className="flex flex-col justify-center gap-0.5 pb-5 pt-1">
        <span
          className="text-[18px] font-medium"
          style={{ color: "var(--welcome-text-primary)" }}
        >
          {label}
        </span>
        <span
          className="text-[13px] font-semibold uppercase tracking-wide"
          style={{
            color:
              state === "claimed"
                ? "var(--welcome-success-dark)"
                : "var(--welcome-text-muted)",
          }}
        >
          {state === "claimed" ? t("verified.progress.claimed") : t("verified.progress.pending")}
        </span>
      </div>
    </li>
  );
}
