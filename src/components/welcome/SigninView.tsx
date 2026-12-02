import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useT } from "../../i18n";
import { CubeLogo } from "./WelcomeView";
import { SpatialIllustration } from "./SpatialIllustration";

/**
 * Sign In page — completes the auth-journey page set (02–04) in the same
 * visual identity (scoped --welcome-* tokens, light-only).
 *
 * AUTH STATUS (D011): this project has no authentication backend, so this
 * is an owner-approved DEV DEFAULT LOGIN, not real authentication:
 *   admin@email.com / admin123123
 * Accepting exactly these credentials signs the demo user in (email kept
 * in AppShell state; no password is stored or persisted anywhere). Any
 * other input shows the same generic invalid-credentials error a real
 * backend would give. When an auth API lands, replace `trySignIn` with
 * the real call — it is the single wiring point.
 */

const DEFAULT_EMAIL = "admin@email.com";
const DEFAULT_PASSWORD = "admin123123";

export function SigninView({
  onBack,
  onSuccess,
}: {
  onBack: () => void;
  /** Called with the signed-in email when the default credentials match. */
  onSuccess: (email: string) => void;
}) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const trySignIn = (mail: string, pass: string): boolean =>
    mail.trim().toLowerCase() === DEFAULT_EMAIL && pass === DEFAULT_PASSWORD;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!email.trim() || !password) {
      setError(t("signin.errors.required"));
      return;
    }
    setBusy(true);
    window.setTimeout(() => {
      if (trySignIn(email, password)) {
        onSuccess(email.trim());
      } else {
        setError(t("signin.errors.invalid"));
        setBusy(false);
      }
    }, 300);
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
              {t("signin.heading")}
            </h1>
            <p
              className="mt-5 max-w-[520px] text-[22px] font-normal leading-[1.4]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("signin.description")}
            </p>

            <div className="mt-6 hidden h-[300px] w-full md:block lg:h-[340px]">
              <SpatialIllustration />
            </div>
          </div>

          <div
            className="border-t pt-5 text-[13px] leading-relaxed"
            style={{ borderColor: "var(--welcome-border-light)", color: "var(--welcome-text-muted)" }}
          >
            {t("signin.devDefaultHint")}
          </div>
        </section>

        {/* ---------- Right column: sign-in card ---------- */}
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
              {t("signin.card.description")}
            </p>

            <form className="mt-8 flex flex-col gap-5" onSubmit={onSubmit} noValidate>
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="signin-email"
                  className="text-[16px] font-medium"
                  style={{ color: "var(--welcome-text-primary)" }}
                >
                  {t("signup.fields.email")}
                </label>
                <div
                  className="flex h-[52px] items-center rounded-xl border transition-colors focus-within:border-[var(--welcome-brand)]"
                  style={{
                    background: "#ffffff",
                    borderColor: error ? "var(--welcome-error)" : "var(--welcome-border-input)",
                  }}
                >
                  <span
                    className="pl-4"
                    style={{ color: error ? "var(--welcome-error)" : "var(--welcome-text-muted)" }}
                    aria-hidden
                  >
                    <Mail className="size-5" />
                  </span>
                  <input
                    id="signin-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("signup.placeholders.email")}
                    autoComplete="email"
                    className="h-full min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-[var(--welcome-text-muted)]"
                    style={{ color: "var(--welcome-text-primary)" }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="signin-password"
                  className="text-[16px] font-medium"
                  style={{ color: "var(--welcome-text-primary)" }}
                >
                  {t("signup.fields.password")}
                </label>
                <div
                  className="flex h-[52px] items-center rounded-xl border transition-colors focus-within:border-[var(--welcome-brand)]"
                  style={{
                    background: "#ffffff",
                    borderColor: error ? "var(--welcome-error)" : "var(--welcome-border-input)",
                  }}
                >
                  <span
                    className="pl-4"
                    style={{ color: error ? "var(--welcome-error)" : "var(--welcome-text-muted)" }}
                    aria-hidden
                  >
                    <Lock className="size-5" />
                  </span>
                  <input
                    id="signin-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("signup.placeholders.password")}
                    autoComplete="current-password"
                    aria-invalid={!!error}
                    aria-describedby={error ? "signin-error" : undefined}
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

              {error && (
                <p id="signin-error" role="alert" className="text-[14px]" style={{ color: "var(--welcome-error)" }}>
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                aria-busy={busy}
                className="mt-2 flex h-[52px] w-full items-center justify-center gap-2 rounded-[28px] text-[18px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 disabled:opacity-50"
                style={{ background: "var(--welcome-brand)" }}
              >
                {busy ? (
                  <span
                    aria-hidden
                    className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent"
                  />
                ) : (
                  <>
                    {t("signin.submit")}
                    <ArrowLeft className="size-5 rotate-180" aria-hidden />
                  </>
                )}
              </button>
            </form>

            <p
              className="mt-6 text-center text-[15px]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("signin.noAccount")}{" "}
              <button
                onClick={onBack}
                className="font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                style={{ color: "var(--welcome-brand)" }}
              >
                {t("signup.submit")}
              </button>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
