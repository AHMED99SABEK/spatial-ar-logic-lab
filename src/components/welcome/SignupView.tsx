import { useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRight,
  Brain,
  Check,
  Box,
  Eye,
  EyeOff,
  Zap,
  Lock,
  Mail,
  User,
  X,
} from "lucide-react";
import { useT } from "../../i18n";
import { ApiAuthError, register } from "../../services/AuthService";
import { CubeLogo } from "./WelcomeView";
import { SpatialIllustration } from "./SpatialIllustration";

/**
 * Create Account page — continues the Welcome Page visual identity (same
 * scoped --welcome-* tokens, light-only). Two columns at desktop: left
 * branding/illustration/features, right registration card.
 *
 * AUTH INTEGRATION (D017): REAL registration via POST /api/auth/register.
 * Client-side validation runs first; submit creates the account in D1
 * (server-validated, PBKDF2-hashed, default 'user' role) and signs the
 * new user in with a server-issued token. Duplicate email → clear
 * "already exists" error; network/other failures → retryable error.
 * After success the journey continues to Email Verification — email
 * delivery itself is Member 4's pending integration, so the next page
 * is honest about no email having been sent. Social buttons stay omitted
 * (no provider is configured).
 */

type FieldName = "fullName" | "email" | "password" | "confirm";

interface FormState {
  fullName: string;
  email: string;
  password: string;
  confirm: string;
}

const EMPTY_FORM: FormState = { fullName: "", email: "", password: "", confirm: "" };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(values: FormState) {
  const errors: Partial<Record<FieldName, string>> = {};
  if (!values.fullName.trim()) errors.fullName = "required";
  if (!values.email.trim()) errors.email = "required";
  else if (!EMAIL_RE.test(values.email.trim())) errors.email = "invalidEmail";
  if (!values.password) errors.password = "required";
  if (!values.confirm) errors.confirm = "required";
  else if (values.confirm !== values.password) errors.confirm = "mismatch";
  return errors;
}

function passwordRequirementsMet(password: string) {
  return {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    number: /[0-9]/.test(password),
  };
}

export function SignupView({
  onBack,
  onSignIn,
  onRegistered,
}: {
  onBack: () => void;
  onSignIn: () => void;
  /** Called after REAL successful registration with the registered email. */
  onRegistered: (email: string) => void;
}) {
  const t = useT();
  const [values, setValues] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Typed submit failure: 'email-exists' | 'validation' | 'network' | null
  const [submitError, setSubmitError] = useState<string | null>(null);

  const reqs = passwordRequirementsMet(values.password);
  const allReqsMet = reqs.length && reqs.uppercase && reqs.number;

  const setField = (name: FieldName) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const next = { ...values, [name]: e.target.value };
    setValues(next);
    // Live re-validation once a field has been touched, so errors clear
    // as the user fixes them (but don't appear while first typing).
    if (touched[name]) setErrors(validate(next));
  };

  const blurField = (name: FieldName) => () => {
    setTouched((t0) => ({ ...t0, [name]: true }));
    setErrors(validate(values));
  };

  const errorText = (name: FieldName): string | undefined =>
    errors[name] ? t(`signup.errors.${errors[name]}`) : undefined;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return; // prevent duplicate submissions
    setSubmitError(null);
    const nextErrors = validate(values);
    setErrors(nextErrors);
    setTouched({ fullName: true, email: true, password: true, confirm: true });
    if (Object.keys(nextErrors).length > 0) return;
    if (!allReqsMet) return; // requirements are announced below the fields
    setSubmitting(true);
    try {
      // Real registration (D017): server validates, hashes, assigns the
      // default role, and returns a session token. The new user is signed
      // in; the journey continues to Email Verification with their email.
      await register(values.email.trim(), values.password, values.fullName, true);
      onRegistered(values.email.trim());
    } catch (err) {
      if (err instanceof ApiAuthError) {
        setSubmitError(err.kind);
      } else {
        setSubmitError("network");
      }
      setSubmitting(false);
    }
  };

  const leftFeatures = [
    { icon: Box, label: t("signup.features.explore3d") },
    { icon: Brain, label: t("signup.features.interactive") },
    { icon: Zap, label: t("signup.features.spatialLogic") },
  ] as const;

  return (
    <div
      className="min-h-dvh w-full overflow-x-hidden"
      style={{ background: "var(--welcome-bg)" }}
    >
      <div className="mx-auto grid min-h-dvh max-w-[1536px] grid-cols-1 lg:grid-cols-[52%_48%]">
        {/* ---------- Left column: branding / intro / illustration / features ---------- */}
        <section className="flex flex-col px-[68px] py-10">
          <header className="flex items-center gap-3">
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
              {t("signup.heading")}
            </h1>
            <p
              className="mt-5 max-w-[520px] text-[22px] font-normal leading-[1.4]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("signup.description")}
            </p>

            {/* Spatial illustration — same asset family as the welcome page */}
            <div className="mt-6 hidden h-[300px] w-full md:block lg:h-[340px]">
              <SpatialIllustration />
            </div>
          </div>

          {/* Feature highlights — three columns, separators */}
          <div
            className="grid grid-cols-3 border-t pt-6"
            style={{ borderColor: "var(--welcome-border-light)" }}
          >
            {leftFeatures.map(({ icon: Icon, label }, i) => (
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

        {/* ---------- Right column: registration card ---------- */}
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
              {t("signup.card.heading")}
            </h2>
            <p
              className="mt-3 text-[17px] leading-relaxed"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("signup.card.description")}
            </p>

            <form className="mt-8 flex flex-col gap-5" onSubmit={onSubmit} noValidate>
              <FormField
                label={t("signup.fields.fullName")}
                name="fullName"
                icon={<User className="size-5" aria-hidden />}
                placeholder={t("signup.placeholders.fullName")}
                value={values.fullName}
                onChange={setField("fullName")}
                onBlur={blurField("fullName")}
                error={errorText("fullName")}
                autoComplete="name"
              />
              <FormField
                label={t("signup.fields.email")}
                name="email"
                type="email"
                icon={<Mail className="size-5" aria-hidden />}
                placeholder={t("signup.placeholders.email")}
                value={values.email}
                onChange={setField("email")}
                onBlur={blurField("email")}
                error={errorText("email")}
                autoComplete="email"
              />
              <FormField
                label={t("signup.fields.password")}
                name="password"
                type={showPassword ? "text" : "password"}
                icon={<Lock className="size-5" aria-hidden />}
                placeholder={t("signup.placeholders.password")}
                value={values.password}
                onChange={setField("password")}
                onBlur={blurField("password")}
                error={errorText("password")}
                autoComplete="new-password"
                trailing={
                  <VisibilityToggle
                    visible={showPassword}
                    onToggle={() => setShowPassword((v) => !v)}
                    label={t("signup.showPassword")}
                    hideLabel={t("signup.hidePassword")}
                  />
                }
              />

              {/* Password requirements (live) */}
              {values.password.length > 0 && (
                <ul className="mt-1 flex flex-col gap-1.5" aria-live="polite">
                  {(
                    [
                      ["length", t("signup.req.length")],
                      ["uppercase", t("signup.req.uppercase")],
                      ["number", t("signup.req.number")],
                    ] as const
                  ).map(([key, label]) => (
                    <li key={key} className="flex items-center gap-2 text-[14px]">
                      {reqs[key] ? (
                        <Check
                          className="size-4 shrink-0"
                          style={{ color: "var(--welcome-success)" }}
                          aria-hidden
                        />
                      ) : (
                        <X
                          className="size-4 shrink-0"
                          style={{ color: "var(--welcome-text-muted)" }}
                          aria-hidden
                        />
                      )}
                      <span
                        style={{
                          color: reqs[key]
                            ? "var(--welcome-success)"
                            : "var(--welcome-text-muted)",
                        }}
                      >
                        {label}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <FormField
                label={t("signup.fields.confirm")}
                name="confirm"
                type={showConfirm ? "text" : "password"}
                icon={<Lock className="size-5" aria-hidden />}
                placeholder={t("signup.placeholders.confirm")}
                value={values.confirm}
                onChange={setField("confirm")}
                onBlur={blurField("confirm")}
                error={errorText("confirm")}
                autoComplete="new-password"
                trailing={
                  <VisibilityToggle
                    visible={showConfirm}
                    onToggle={() => setShowConfirm((v) => !v)}
                    label={t("signup.showPassword")}
                    hideLabel={t("signup.hidePassword")}
                  />
                }
              />

              {submitError && (
                <div
                  role="alert"
                  className="flex flex-col gap-1 rounded-md px-3 py-2 text-[15px]"
                  style={{
                    background:
                      submitError === "email-exists"
                        ? "var(--welcome-bg-secondary)"
                        : "rgba(220,38,38,0.06)",
                    color:
                      submitError === "email-exists"
                        ? "var(--welcome-text-primary)"
                        : "var(--welcome-error)",
                  }}
                >
                  {submitError === "email-exists" && (
                    <>
                      <p className="font-semibold">{t("signup.errors.emailExists")}</p>
                      <button
                        type="button"
                        onClick={onSignIn}
                        className="self-start text-[15px] font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                        style={{ color: "var(--welcome-brand)" }}
                      >
                        {t("signup.goToSignIn")}
                      </button>
                    </>
                  )}
                  {submitError === "validation" && <p>{t("signup.errors.serverValidation")}</p>}
                  {submitError === "network" && <p>{t("signup.errors.serverNetwork")}</p>}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || (!allReqsMet && values.password.length > 0)}
                aria-busy={submitting}
                className="mt-2 flex h-[52px] w-full items-center justify-center gap-2 rounded-[28px] text-[18px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 disabled:opacity-50 disabled:pointer-events-none"
                style={{ background: "var(--welcome-brand)" }}
              >
                {submitting ? (
                  <span
                    aria-hidden
                    className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent"
                  />
                ) : (
                  <>
                    {t("signup.submit")}
                    <ArrowRight className="size-5" aria-hidden />
                  </>
                )}
              </button>

              {/* Social auth: NOT rendered — no identity provider is configured
                  in this project (see header comment). The separator row is
                  kept out rather than shown with dead buttons. */}
            </form>

            <p
              className="mt-6 text-center text-[15px]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("signup.hasAccount")}{" "}
              <button
                onClick={onSignIn}
                className="font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                style={{ color: "var(--welcome-brand)" }}
              >
                {t("signup.signIn")}
              </button>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function FormField({
  label,
  name,
  type = "text",
  icon,
  placeholder,
  value,
  onChange,
  onBlur,
  error,
  autoComplete,
  trailing,
}: {
  label: string;
  name: string;
  type?: string;
  icon: React.ReactNode;
  placeholder: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
  error?: string;
  autoComplete?: string;
  trailing?: React.ReactNode;
}) {
  const errorId = error ? `${name}-error` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={name}
        className="text-[16px] font-medium"
        style={{ color: "var(--welcome-text-primary)" }}
      >
        {label}
      </label>
      <div
        className="relative flex h-[52px] items-center rounded-xl border transition-colors focus-within:border-[var(--welcome-brand)]"
        style={{
          background: "#ffffff",
          borderColor: error ? "var(--welcome-error)" : "var(--welcome-border-input, #AAB6FF)",
        }}
      >
        <span
          className="pl-4"
          style={{ color: error ? "var(--welcome-error)" : "var(--welcome-text-muted)" }}
          aria-hidden
        >
          {icon}
        </span>
        <input
          id={name}
          name={name}
          type={type}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={!!error}
          aria-describedby={errorId}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-[var(--welcome-text-muted)]"
          style={{ color: "var(--welcome-text-primary)" }}
        />
        {trailing && <span className="pr-2">{trailing}</span>}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-[13px]" style={{ color: "var(--welcome-error)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

function VisibilityToggle({
  visible,
  onToggle,
  label,
  hideLabel,
}: {
  visible: boolean;
  onToggle: () => void;
  label: string;
  hideLabel: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={visible ? hideLabel : label}
      aria-pressed={visible}
      className="flex size-10 items-center justify-center rounded-lg transition-colors hover:bg-[var(--welcome-bg-secondary)] focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2"
      style={{ color: "var(--welcome-text-muted)" }}
    >
      {visible ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
    </button>
  );
}
