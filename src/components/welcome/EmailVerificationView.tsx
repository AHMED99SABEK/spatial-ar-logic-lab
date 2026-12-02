import { useEffect, useState } from "react";
import { ArrowLeft, Box, ExternalLink, Mail, ShieldCheck, Zap } from "lucide-react";
import { useT } from "../../i18n";
import { CubeLogo } from "./WelcomeView";
import { SpatialIllustration } from "./SpatialIllustration";

/**
 * Email Verification page (Page 03) — continues the Welcome/Sign Up visual
 * identity (same scoped --welcome-* tokens, light-only).
 *
 * AUTH INTEGRATION STATUS (honest): there is no authentication backend in
 * this project (Worker = tutor stub only, no auth contract). Therefore:
 * - The email shown is the one the user typed on the Sign Up page, passed
 *   in via navigation state (never hardcoded; falls back to an explicit
 *   "unknown" note when navigated to directly).
 * - The resend button runs a REAL client-side cooldown but reports that
 *   email delivery is unavailable — it never simulates a successful send.
 * - Successful-verification / expired-link / invalid-link states cannot
 *   occur without a backend, so they are not shown; the page stays in the
 *   waiting state. States C/E/F/G/H land here when an auth API exists.
 */
const RESEND_COOLDOWN_S = 56;

export function EmailVerificationView({
  email,
  onBack,
  onDemoVerified,
}: {
  email: string;
  onBack: () => void;
  /** Demo-only bridge to the success page — never a real verified state. */
  onDemoVerified: () => void;
}) {
  const t = useT();
  const [secondsLeft, setSecondsLeft] = useState(RESEND_COOLDOWN_S);
  const [resendStatus, setResendStatus] = useState<"idle" | "sending" | "failed">("idle");

  // Cooldown ticks down locally (real UI countdown; not a backend signal).
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [secondsLeft]);

  const resend = () => {
    if (secondsLeft > 0 || resendStatus === "sending") return;
    setResendStatus("sending");
    // No auth service exists — honest failure, never a fake success notice.
    window.setTimeout(() => {
      setResendStatus("failed");
      setSecondsLeft(RESEND_COOLDOWN_S);
    }, 400);
  };

  const openEmail = () => {
    // Open the user's default mail application. Harmless, real action; does
    // NOT claim verification succeeded.
    window.location.href = "mailto:";
  };

  const instructions = [
    t("verify.steps.1"),
    t("verify.steps.2"),
    t("verify.steps.3"),
  ] as const;

  const features = [
    { icon: Box, label: t("verify.features.secure") },
    { icon: ShieldCheck, label: t("verify.features.identity") },
    { icon: Zap, label: t("verify.features.start") },
  ] as const;

  return (
    <div
      className="min-h-dvh w-full overflow-x-hidden"
      style={{ background: "var(--welcome-bg)" }}
    >
      <div className="mx-auto grid min-h-dvh max-w-[1536px] grid-cols-1 lg:grid-cols-2">
        {/* ---------- Left column ---------- */}
        <section className="flex flex-col px-[68px] py-10">
          <header>
            <button
              onClick={onBack}
              className="flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              aria-label={t("signup.backToWelcome")}
            >
              <CubeLogo />
              <span
                className="text-[27px] font-bold leading-none"
                style={{ color: "var(--welcome-text-primary)" }}
              >
                {t("welcome.brand")}
              </span>
            </button>
          </header>

          <div className="mt-10 flex flex-1 flex-col justify-center">
            <h1
              className="text-[clamp(2rem,4.5vw,60px)] font-extrabold leading-[1.08]"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-2px" }}
            >
              {t("verify.heading")}
            </h1>
            <p
              className="mt-5 max-w-[520px] whitespace-pre-line text-[22px] font-normal leading-[1.4]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("verify.description")}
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
                    className="size-8 shrink-0"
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

        {/* ---------- Right column: verification card ---------- */}
        <section
          className="flex items-center justify-center px-6 py-10 lg:px-[68px]"
          style={{ background: "var(--welcome-bg-secondary)" }}
        >
          <div
            className="w-full max-w-[560px] rounded-2xl p-[48px] shadow-[0_20px_60px_rgba(81,69,255,0.10)]"
            style={{
              background: "rgba(255,255,255,0.92)",
              border: "1px solid var(--welcome-border-light)",
            }}
          >
            <div className="flex justify-center">
              <EnvelopeIllustration />
            </div>

            <h2
              className="mt-8 text-center text-[clamp(1.5rem,2.5vw,32px)] font-bold leading-tight"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-0.5px" }}
            >
              {t("verify.card.heading")}
            </h2>
            <p
              className="mt-2 text-center text-[17px]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("verify.card.subheading")}
            </p>

            {/* Registered email — from navigation state, never hardcoded */}
            <div
              className="mt-5 flex items-center gap-3 overflow-hidden rounded-xl px-4 py-3"
              style={{ background: "#EEEBFF" }}
            >
              <Mail
                className="size-5 shrink-0"
                style={{ color: "var(--welcome-brand)" }}
                aria-hidden
              />
              {email ? (
                <span
                  className="min-w-0 truncate text-[16px] font-semibold"
                  style={{ color: "var(--welcome-text-primary)" }}
                >
                  {email}
                </span>
              ) : (
                <span
                  className="min-w-0 truncate text-[16px] italic"
                  style={{ color: "var(--welcome-text-muted)" }}
                >
                  {t("verify.emailUnknown")}
                </span>
              )}
            </div>

            {/* Instructions */}
            <ol className="mt-8 flex flex-col gap-4">
              {instructions.map((text, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-full text-[15px] font-bold"
                    style={{ background: "#EEEBFF", color: "var(--welcome-brand)" }}
                    aria-hidden
                  >
                    {i + 1}
                  </span>
                  <span
                    className="text-[16px] leading-snug"
                    style={{ color: "var(--welcome-text-primary)" }}
                  >
                    {text}
                  </span>
                </li>
              ))}
            </ol>

            <button
              onClick={openEmail}
              className="mt-8 flex h-[55px] w-full items-center justify-center gap-2 rounded-[28px] text-[18px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{
                background:
                  "linear-gradient(100deg, var(--welcome-brand), var(--welcome-violet))",
              }}
            >
              {t("verify.openEmail")}
              <ExternalLink className="size-5" aria-hidden />
            </button>

            {/* Resend */}
            <div className="mt-6 flex flex-col items-center gap-2">
              <p className="text-[15px]" style={{ color: "var(--welcome-text-secondary)" }}>
                {t("verify.resendPrompt")}
              </p>
              <button
                onClick={resend}
                disabled={secondsLeft > 0 || resendStatus === "sending"}
                aria-busy={resendStatus === "sending"}
                aria-live="polite"
                className="text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 disabled:opacity-60"
                style={{ color: "var(--welcome-brand)" }}
              >
                {secondsLeft > 0
                  ? t("verify.resendIn", { s: secondsLeft })
                  : resendStatus === "sending"
                    ? t("verify.resending")
                    : t("verify.resend")}
              </button>
              {resendStatus === "failed" && (
                <p role="alert" className="text-center text-[14px]" style={{ color: "var(--welcome-error)" }}>
                  {t("verify.resendUnavailable")}
                </p>
              )}
            </div>

            <button
              onClick={onBack}
              className="mt-8 flex w-full items-center justify-center gap-2 text-[15px] font-semibold transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{ color: "var(--welcome-brand)" }}
            >
              <ArrowLeft className="size-4" aria-hidden />
              {t("verify.backToSignup")}
            </button>

            {/* Demo-only bridge to the success page. Real verification needs a
                backend; this is labeled as a demo, not a verified state. */}
            <button
              onClick={onDemoVerified}
              className="mt-3 w-full text-center text-[13px] font-medium underline underline-offset-2 transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{ color: "var(--welcome-text-muted)" }}
            >
              {t("verify.demoViewSuccess")}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Envelope + verification document illustration (SVG): white/pale-blue
 * envelope, indigo-violet gradients, document emerging, purple checkmark
 * badge. Communicates "email sent", NOT "account verified".
 */
function EnvelopeIllustration() {
  return (
    <svg width="180" height="140" viewBox="0 0 180 140" fill="none" aria-hidden>
      <defs>
        <linearGradient id="env-body" x1="30" y1="50" x2="150" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#E9EDFC" />
        </linearGradient>
        <linearGradient id="env-flap" x1="90" y1="60" x2="90" y2="115" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#C9D3F7" />
          <stop offset="1" stopColor="#AAB6FF" />
        </linearGradient>
        <linearGradient id="env-doc" x1="72" y1="20" x2="108" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#EEEBFF" />
        </linearGradient>
        <linearGradient id="env-glow" x1="90" y1="0" x2="90" y2="140" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5145FF" stopOpacity="0.12" />
          <stop offset="1" stopColor="#22D3EE" stopOpacity="0.05" />
        </linearGradient>
      </defs>

      {/* soft ambient glow */}
      <ellipse cx="90" cy="70" rx="85" ry="65" fill="url(#env-glow)" />

      {/* verification document emerging from the envelope */}
      <g>
        <rect x="72" y="18" width="36" height="44" rx="3" fill="url(#env-doc)" stroke="#AAB6FF" strokeWidth="1.2" />
        <line x1="79" y1="30" x2="101" y2="30" stroke="#7655FF" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        <line x1="79" y1="38" x2="101" y2="38" stroke="#AAB6FF" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
        <line x1="79" y1="46" x2="95" y2="46" stroke="#AAB6FF" strokeWidth="2" strokeLinecap="round" opacity="0.6" />
      </g>

      {/* envelope body */}
      <path d="M28 62 H152 V122 H28 Z" fill="url(#env-body)" stroke="#E1E7F8" strokeWidth="1.5" />
      {/* flap */}
      <path d="M28 62 L90 100 L152 62 V62 H152 L90 100 L28 62 Z" fill="url(#env-flap)" opacity="0.9" />
      <path d="M28 62 L90 100 L152 62" stroke="#7655FF" strokeWidth="2" strokeLinejoin="round" fill="none" opacity="0.8" />

      {/* purple circular checkmark — delivery indicator */}
      <circle cx="138" cy="34" r="17" fill="#7655FF" />
      <path d="M131 34 L136 39 L146 29" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
