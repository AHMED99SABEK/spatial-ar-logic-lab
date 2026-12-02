import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Box, Brain, Eye, EyeOff, Lock, Mail, Zap } from "lucide-react";
import { useT } from "../../i18n";
import { ApiAuthError, signIn, type Role } from "../../services/AuthService";
import { CubeLogo } from "./WelcomeView";
import { SpatialIllustration } from "./SpatialIllustration";
import { FeatureStrip } from "./JourneyShared";

/**
 * Login page (Page 00) — the application's entry point for unauthenticated
 * visitors, in the shared journey identity. Supersedes the D013 welcome-first
 * entry.
 *
 * Auth is the REAL Worker API (D014): POST /api/auth/login verifies the
 * PBKDF2-hashed password and returns the server-assigned roles (read from
 * user_roles — never the email). "Remember me" chooses where the token is
 * stored (local vs session storage); the password is never stored anywhere.
 * Forgot-password remains a documented-unavailable note (no recovery flow
 * exists), and social login stays omitted — no provider is configured.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage({
  onSuccess,
  onCreateAccount,
}: {
  /** Receives the SERVER-provided email + role after a successful login. */
  onSuccess: (email: string, role: Role) => void;
  onCreateAccount: () => void;
}) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [forgotNote, setForgotNote] = useState(false);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    setForgotNote(false);
    // Validation: required + email format (spec §8.1–8.2)
    if (!email.trim() || !password) {
      setFormError(t("signin.errors.required"));
      setEmailError(email.trim() && !EMAIL_RE.test(email.trim()) ? t("signin.errors.invalidEmail") : null);
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setEmailError(t("signin.errors.invalidEmail"));
      return;
    }
    setEmailError(null);
    setBusy(true);
    try {
      const session = await signIn(email, password, remember);
      const role: Role = session.user.roles.includes("admin") ? "admin" : "user";
      onSuccess(session.user.email, role);
    } catch (err) {
      if (err instanceof ApiAuthError) {
        setFormError(
          err.kind === "network" ? t("signin.errors.network") : t("signin.errors.invalid")
        );
      } else {
        setFormError(t("signin.errors.network"));
      }
      setBusy(false);
    }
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
              {t("login.heading")}
            </h1>
            <p
              className="mt-5 max-w-[500px] text-[22px] font-normal leading-[1.4]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("login.description")}
            </p>

            <div className="mt-6 hidden h-[280px] w-full md:block lg:h-[320px]">
              <SpatialIllustration />
            </div>
          </div>

          <FeatureStrip
            items={[
              { icon: <Box className="size-8" />, label: t("login.features.explore") },
              { icon: <Brain className="size-8" />, label: t("login.features.logic") },
              { icon: <Zap className="size-8" />, label: t("login.features.interaction") },
            ]}
          />
        </section>

        {/* ---------- Right column: login card ---------- */}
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
            <h2
              className="text-[clamp(1.75rem,3vw,44px)] font-bold leading-tight"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-1px" }}
            >
              {t("signin.card.heading")}
            </h2>
            <p
              className="mt-3 text-[17px] leading-relaxed"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("login.card.description")}
            </p>

            <form className="mt-8 flex flex-col gap-5" onSubmit={onSubmit} noValidate>
              {/* Email */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="login-email"
                  className="text-[16px] font-semibold"
                  style={{ color: "var(--welcome-text-primary)" }}
                >
                  {t("signup.fields.email")}
                </label>
                <div
                  className="flex h-[52px] items-center rounded-xl border transition-colors focus-within:border-[var(--welcome-brand)]"
                  style={{
                    background: "#FFFFFF",
                    borderColor: emailError ? "var(--welcome-error)" : "var(--welcome-border-input)",
                  }}
                >
                  <span
                    className="pl-4"
                    style={{ color: emailError ? "var(--welcome-error)" : "var(--welcome-text-muted)" }}
                    aria-hidden
                  >
                    <Mail className="size-5" />
                  </span>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("login.placeholders.email")}
                    autoComplete="email"
                    aria-invalid={!!emailError}
                    aria-describedby={emailError ? "login-email-error" : undefined}
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-[var(--welcome-text-muted)]"
                    style={{ color: "var(--welcome-text-primary)" }}
                  />
                </div>
                {emailError && (
                  <p id="login-email-error" role="alert" className="text-[13px]" style={{ color: "var(--welcome-error)" }}>
                    {emailError}
                  </p>
                )}
              </div>

              {/* Password */}
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="login-password"
                  className="text-[16px] font-semibold"
                  style={{ color: "var(--welcome-text-primary)" }}
                >
                  {t("signup.fields.password")}
                </label>
                <div
                  className="flex h-[52px] items-center rounded-xl border transition-colors focus-within:border-[var(--welcome-brand)]"
                  style={{
                    background: "#FFFFFF",
                    borderColor: formError ? "var(--welcome-error)" : "var(--welcome-border-input)",
                  }}
                >
                  <span
                    className="pl-4"
                    style={{ color: formError ? "var(--welcome-error)" : "var(--welcome-text-muted)" }}
                    aria-hidden
                  >
                    <Lock className="size-5" />
                  </span>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("login.placeholders.password")}
                    autoComplete="current-password"
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-[var(--welcome-text-muted)]"
                    style={{ color: "var(--welcome-text-primary)" }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? t("signup.hidePassword") : t("signup.showPassword")}
                    aria-pressed={showPassword}
                    className="flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-[var(--welcome-bg-secondary)] focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2"
                    style={{ color: "var(--welcome-text-muted)" }}
                  >
                    {showPassword ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
                  </button>
                </div>
              </div>

              {/* Remember me + forgot password */}
              <div className="flex items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-[15px]" style={{ color: "var(--welcome-text-primary)" }}>
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="size-4 accent-[var(--welcome-brand)]"
                  />
                  {t("login.remember")}
                </label>
                <button
                  type="button"
                  onClick={() => setForgotNote(true)}
                  className="text-[15px] font-semibold underline underline-offset-2 transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                  style={{ color: "var(--welcome-brand)" }}
                >
                  {t("login.forgot")}
                </button>
              </div>
              {forgotNote && (
                <p role="note" className="rounded-md px-3 py-2 text-[14px]" style={{ background: "#F8F9FF", color: "var(--welcome-text-muted)" }}>
                  {t("login.forgotUnavailable")}
                </p>
              )}

              {formError && (
                <p id="login-error" role="alert" className="text-[14px]" style={{ color: "var(--welcome-error)" }}>
                  {formError}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                aria-busy={busy}
                className="mt-2 flex h-[54px] w-full items-center justify-center gap-2 rounded-[28px] text-[18px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 disabled:opacity-50"
                style={{ background: "linear-gradient(100deg, var(--welcome-brand), var(--welcome-violet))" }}
              >
                {busy ? (
                  <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <>
                    {t("signin.submit")}
                    <ArrowRight className="size-5" aria-hidden />
                  </>
                )}
              </button>
            </form>

            <p
              className="mt-6 text-center text-[15px]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("login.noAccount")}{" "}
              <button
                onClick={onCreateAccount}
                className="font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                style={{ color: "var(--welcome-brand)" }}
              >
                {t("login.createAccount")}
              </button>
            </p>

            <p
              className="mt-5 border-t pt-4 text-center text-[13px] leading-relaxed"
              style={{ borderColor: "var(--welcome-border-light)", color: "var(--welcome-text-muted)" }}
            >
              {t("signin.devDefaultHint")}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
