import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Camera,
  Check,
  Contact,
  GraduationCap,
  Layers,
  Rocket,
  User,
  UserRound,
} from "lucide-react";
import { useT } from "../../i18n";
import { getMyProfile, saveMyProfile } from "../../services/AuthService";
import { CubeLogo } from "./WelcomeView";
import { SpatialIllustration } from "./SpatialIllustration";
import { FeatureStrip, OnboardingStepper } from "./JourneyShared";

/**
 * Complete Your Profile page (Page 05) — same journey identity.
 *
 * INTEGRATION (D016): real backend. On mount it loads the signed-in
 * user's stored profile via GET /api/me/profile (resume-in-progress);
 * submit PUTs the profile + interests through the same endpoint — the
 * user is identified by the session token server-side, never a client
 * id. On success the journey continues; on failure an error shows and
 * nothing advances. Skip saves a 'skipped' status (never 'complete').
 * Avatar stays a validated LOCAL preview only (no upload endpoint
 * exists — documented gap), so the avatar is not sent on save.
 * Role select is retained for UX but persisted as year_level context;
 * role assignments are an auth concern (user_roles, server-side).
 */

const ROLES = ["student", "educator", "researcher", "professional", "other"] as const;
const INSTITUTIONS = ["utm", "other"] as const;
const PROGRAMMES = ["software", "computer", "electrical", "other"] as const;
const YEARS = ["1", "2", "3", "4"] as const;

const BASE_INTERESTS = ["spatial", "ar", "3d", "ai", "algorithms", "sysdesign"] as const;
const MORE_INTERESTS = [
  "cv",
  "robotics",
  "se",
  "math",
  "physics",
  "gamedev",
  "ml",
  "hci",
] as const;

// UI keys ↔ DB ids (institutions / interests reference seeded rows)
const INSTITUTION_DB: Record<string, string> = { utm: "inst-utm", other: "inst-other" };
const INTEREST_DB: Record<string, string> = {
  spatial: "int-spatial", ar: "int-ar", "3d": "int-3d", ai: "int-ai",
  algorithms: "int-algorithms", sysdesign: "int-sysdesign", cv: "int-cv",
  robotics: "int-robotics", se: "int-se", math: "int-math", physics: "int-physics",
  gamedev: "int-gamedev", ml: "int-ml", hci: "int-hci",
};

const MAX_AVATAR_MB = 2;
const AVATAR_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

interface FormValues {
  fullName: string;
  matricId: string;
  role: (typeof ROLES)[number] | "";
  institution: (typeof INSTITUTIONS)[number] | "";
  programme: (typeof PROGRAMMES)[number] | "";
  year: (typeof YEARS)[number] | "";
}

const EMPTY: FormValues = { fullName: "", matricId: "", role: "", institution: "", programme: "", year: "" };

export function ProfileView({
  initialName,
  onContinue,
  onSkip,
}: {
  initialName: string;
  onContinue: () => void;
  onSkip: () => void;
}) {
  const t = useT();
  const [values, setValues] = useState<FormValues>({ ...EMPTY, fullName: initialName });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, boolean>>>({});
  const [interests, setInterests] = useState<string[]>([]);
  const [showMore, setShowMore] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Load the user's stored profile (resume support). The user is resolved
  // from the session token server-side — never a client-supplied id.
  useEffect(() => {
    let cancelled = false;
    void getMyProfile()
      .then((data) => {
        if (cancelled) return;
        if (data.profile) {
          const p = data.profile;
          const instUi = p.institution_id === "inst-utm" ? "utm" : p.institution_id ? "other" : "";
          const storedInterests = data.interests
            .map((name) => {
              const entry = Object.entries(INTEREST_DB).find(([, db]) => db === name);
              return entry?.[0];
            })
            .filter((k): k is string => !!k);
          setValues((v) => ({
            ...v,
            fullName: p.full_name || v.fullName,
            matricId: p.matric_id ?? "",
            institution: instUi as FormValues["institution"],
            programme: (p.programme === "Software Engineering" ? "software"
              : p.programme === "Computer Science" ? "computer"
              : p.programme === "Electrical Engineering" ? "electrical"
              : p.programme ? "other" : "") as FormValues["programme"],
            year: (p.year_level?.replace("Year ", "") || "") as FormValues["year"],
          }));
          setInterests(storedInterests);
          if (storedInterests.some((k) => !BASE_INTERESTS.includes(k as never))) setShowMore(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(t("profile.loadError"));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const validate = (v: FormValues, selectedInterests: string[]) => {
    const e: Partial<Record<keyof FormValues, boolean>> = {};
    if (!v.fullName.trim()) e.fullName = true;
    if (!v.role) e.role = true;
    if (!v.institution) e.institution = true;
    if (!v.programme) e.programme = true;
    if (!v.year) e.year = true;
    return { errors: e, interestsMissing: selectedInterests.length === 0 };
  };

  const set = <K extends keyof FormValues>(key: K) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const next = { ...values, [key]: e.target.value };
    setValues(next);
    if (touched[key]) setErrors(validate(next, interests).errors);
  };

  const blur = (key: keyof FormValues) => () => {
    setTouched((t0) => ({ ...t0, [key]: true }));
    setErrors(validate(values, interests).errors);
  };

  const toggleInterest = (key: string) => {
    const next = interests.includes(key)
      ? interests.filter((i) => i !== key)
      : [...interests, key];
    setInterests(next);
    if (next.length > 0 && touched.interests) setTouched((t0) => ({ ...t0, interests: false }));
  };

  const onPickAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError(null);
    if (!AVATAR_TYPES.includes(file.type)) {
      setAvatarError(t("profile.avatar.type"));
      return;
    }
    if (file.size > MAX_AVATAR_MB * 1024 * 1024) {
      setAvatarError(t("profile.avatar.size"));
      return;
    }
    // Local preview only; never claims an upload happened (D012).
    setAvatarUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
  };

  const removeAvatar = () => {
    setAvatarUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    if (fileRef.current) fileRef.current.value = "";
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSaveError(null);
    setSavedOk(false);
    const { errors: nextErrors, interestsMissing } = validate(values, interests);
    setErrors(nextErrors);
    setTouched({ fullName: true, role: true, institution: true, programme: true, year: true, interests: interestsMissing });
    if (Object.keys(nextErrors).length > 0 || interestsMissing) return;
    setSubmitting(true);
    try {
      // Real save (D016): profile + interests via PUT /api/me/profile.
      // Server derives the user from the token; interests map to seeded ids.
      await saveMyProfile({
        fullName: values.fullName,
        matricId: values.matricId || undefined,
        institutionId: values.institution ? INSTITUTION_DB[values.institution] : undefined,
        programme:
          values.programme === "software"
            ? "Software Engineering"
            : values.programme === "computer"
              ? "Computer Science"
              : values.programme === "electrical"
                ? "Electrical Engineering"
                : values.programme === "other"
                  ? "Other"
                  : undefined,
        yearLevel: values.year
          ? isStudent
            ? `Year ${values.year}`
            : values.year === "1" ? "Beginner" : values.year === "2" ? "Intermediate"
            : values.year === "3" ? "Advanced" : "Expert"
          : undefined,
        completionStatus: "complete",
        interests: interests.map((k) => INTEREST_DB[k]).filter(Boolean),
      });
      setSavedOk(true);
      onContinue();
    } catch {
      setSaveError(t("profile.saveError"));
      setSubmitting(false);
    }
  };

  const fieldError = (key: keyof FormValues) =>
    touched[key] && errors[key] ? t("profile.errors.required") : undefined;

  const isStudent = values.role === "student";

  return (
    <div
      className="min-h-dvh w-full overflow-x-hidden"
      style={{ background: "var(--welcome-bg)" }}
    >
      <div className="mx-auto grid min-h-dvh max-w-[1536px] grid-cols-1 lg:grid-cols-[45%_55%]">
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
              className="whitespace-pre-line text-[clamp(2.25rem,4.8vw,68px)] font-bold leading-[1.06]"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-2px" }}
            >
              {t("profile.heading")}
            </h1>
            <p
              className="mt-5 max-w-[480px] whitespace-pre-line text-[22px] font-normal leading-[1.4]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("profile.description")}
            </p>

            <div className="mt-6 hidden h-[280px] w-full md:block lg:h-[300px]">
              <SpatialIllustration />
            </div>
          </div>

          <FeatureStrip
            items={[
              { icon: <User className="size-8" />, label: t("profile.features.personalize") },
              { icon: <Layers className="size-8" />, label: t("profile.features.relevant") },
              { icon: <Rocket className="size-8" />, label: t("profile.features.unlock") },
            ]}
          />
        </section>

        {/* ---------- Right column: profile card ---------- */}
        <section
          className="flex items-center justify-center px-6 py-10 lg:px-[68px]"
          style={{ background: "var(--welcome-bg-secondary)" }}
        >
          <div
            className="w-full max-w-[680px] rounded-[28px] p-[48px] shadow-[0_20px_60px_rgba(81,69,255,0.10)]"
            style={{
              background: "rgba(255,255,255,0.92)",
              border: "1px solid var(--welcome-border-light)",
            }}
          >
            <OnboardingStepper steps={["completed", "completed", "current", "upcoming"]} />

            <h2
              className="mt-9 text-[clamp(1.5rem,2.4vw,30px)] font-bold"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-0.5px" }}
            >
              {t("profile.info.heading")}
            </h2>
            <p className="mt-1.5 text-[16px]" style={{ color: "var(--welcome-text-secondary)" }}>
              {t("profile.info.description")}
            </p>

            <form className="mt-7 flex flex-col gap-5" onSubmit={onSubmit} noValidate>
              {/* Avatar upload */}
              <div className="flex items-center gap-5">
                <div
                  className="relative flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full"
                  style={{ background: "#EEEBFF" }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt={t("profile.avatar.alt")} className="h-full w-full object-cover" />
                  ) : (
                    <UserRound className="size-12" style={{ color: "#AAB6FF" }} aria-hidden />
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="flex items-center gap-2 rounded-full px-4 py-2 text-[15px] font-semibold transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                      style={{ background: "var(--welcome-brand)", color: "#FFFFFF" }}
                    >
                      <Camera className="size-4" aria-hidden />
                      {avatarUrl ? t("profile.avatar.replace") : t("profile.avatar.upload")}
                    </button>
                    {avatarUrl && (
                      <button
                        type="button"
                        onClick={removeAvatar}
                        className="rounded-full border px-4 py-2 text-[15px] font-medium transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                        style={{ borderColor: "var(--welcome-border-medium)", color: "var(--welcome-text-secondary)" }}
                      >
                        {t("profile.avatar.remove")}
                      </button>
                    )}
                  </div>
                  <p className="text-[13px]" style={{ color: "var(--welcome-text-muted)" }}>
                    {t("profile.avatar.hint")}
                  </p>
                  {avatarError && (
                    <p role="alert" className="text-[13px]" style={{ color: "var(--welcome-error)" }}>
                      {avatarError}
                    </p>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={onPickAvatar}
                    className="hidden"
                    aria-label={t("profile.avatar.upload")}
                  />
                </div>
              </div>

              {/* Personal information */}
              <TextField
                label={t("profile.fields.fullName")}
                required
                icon={<User className="size-5" aria-hidden />}
                placeholder={t("profile.placeholders.fullName")}
                value={values.fullName}
                onChange={set("fullName")}
                onBlur={blur("fullName")}
                error={fieldError("fullName")}
                autoComplete="name"
              />
              <TextField
                label={t("profile.fields.matric")}
                icon={<Contact className="size-5" aria-hidden />}
                placeholder={t("profile.placeholders.matric")}
                value={values.matricId}
                onChange={set("matricId")}
                autoComplete="off"
              />

              {/* Academic information (two-column on desktop) */}
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <SelectField
                  label={t("profile.fields.role")}
                  required
                  icon={<GraduationCap className="size-5" aria-hidden />}
                  value={values.role}
                  onChange={set("role")}
                  onBlur={blur("role")}
                  error={fieldError("role")}
                  options={ROLES.map((r) => ({ value: r, label: t(`profile.roles.${r}`) }))}
                />
                <SelectField
                  label={t("profile.fields.institution")}
                  required
                  icon={<GraduationCap className="size-5" aria-hidden />}
                  value={values.institution}
                  onChange={set("institution")}
                  onBlur={blur("institution")}
                  error={fieldError("institution")}
                  options={INSTITUTIONS.map((i) => ({ value: i, label: t(`profile.institutions.${i}`) }))}
                />
                <SelectField
                  label={t("profile.fields.programme")}
                  required
                  icon={<Layers className="size-5" aria-hidden />}
                  value={values.programme}
                  onChange={set("programme")}
                  onBlur={blur("programme")}
                  error={fieldError("programme")}
                  options={PROGRAMMES.map((p) => ({ value: p, label: t(`profile.programmes.${p}`) }))}
                />
                <SelectField
                  label={isStudent ? t("profile.fields.year") : t("profile.fields.level")}
                  required
                  icon={<Layers className="size-5" aria-hidden />}
                  value={values.year}
                  onChange={set("year")}
                  onBlur={blur("year")}
                  error={fieldError("year")}
                  options={YEARS.map((y) => ({
                    value: y,
                    label: isStudent ? t("profile.years.year", { y }) : t(`profile.levels.${y}`),
                  }))}
                />
              </div>

              {/* Interests */}
              <fieldset>
                <legend
                  className="text-[16px] font-semibold"
                  style={{ color: "var(--welcome-text-primary)" }}
                >
                  {t("profile.interests.heading")}
                </legend>
                <div className="mt-3 flex flex-wrap gap-2" role="group">
                  {(showMore ? [...BASE_INTERESTS, ...MORE_INTERESTS] : BASE_INTERESTS).map((key) => {
                    const selected = interests.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => toggleInterest(key)}
                        aria-pressed={selected}
                        className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2`}
                        style={{
                          background: selected ? "#EEEBFF" : "#FFFFFF",
                          border: `1.5px solid ${selected ? "var(--welcome-brand)" : "var(--welcome-border-input)"}`,
                          color: selected ? "var(--welcome-brand)" : "var(--welcome-text-primary)",
                        }}
                      >
                        {selected && <Check className="size-4" aria-hidden />}
                        {t(`profile.interests.${key}`)}
                      </button>
                    );
                  })}
                  {!showMore && (
                    <button
                      type="button"
                      onClick={() => setShowMore(true)}
                      className="rounded-full px-4 py-2 text-[15px] font-semibold underline underline-offset-2 transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2"
                      style={{ color: "var(--welcome-brand)" }}
                    >
                      {t("profile.interests.more")}
                    </button>
                  )}
                </div>
                {touched.interests && interests.length === 0 && (
                  <p role="alert" className="mt-2 text-[13px]" style={{ color: "var(--welcome-error)" }}>
                    {t("profile.errors.interest")}
                  </p>
                )}
              </fieldset>

              {loadError && (
                <p role="alert" className="rounded-md px-3 py-2 text-[14px]" style={{ background: "#F8F9FF", color: "var(--welcome-text-muted)" }}>
                  {loadError}
                </p>
              )}
              {saveError && (
                <p role="alert" className="rounded-md px-3 py-2 text-[14px]" style={{ background: "rgba(220,38,38,0.06)", color: "var(--welcome-error)" }}>
                  {saveError}
                </p>
              )}
              {savedOk && (
                <p role="status" className="rounded-md px-3 py-2 text-[14px]" style={{ background: "var(--welcome-success-light)", color: "var(--welcome-success-dark)" }}>
                  {t("profile.saved")}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting}
                className="mt-2 flex h-[54px] w-full items-center justify-center gap-2 rounded-[28px] text-[19px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 disabled:opacity-50"
                style={{ background: "linear-gradient(100deg, var(--welcome-brand), var(--welcome-violet))" }}
              >
                {submitting ? (
                  <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                ) : (
                  <>
                    {t("profile.continue")}
                    <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden className="ml-1">
                      <path d="M1 7 H15 M10 2 L15 7 L10 12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  // Skip persists a real 'skipped' status (never 'complete')
                  // when the user is signed in; the journey continues either way.
                  if (values.fullName.trim()) {
                    void saveMyProfile({
                      fullName: values.fullName.trim(),
                      completionStatus: "skipped",
                    }).catch(() => {
                      /* best-effort: skip proceeds even if the save fails */
                    });
                  }
                  onSkip();
                }}
                className="h-[54px] w-full rounded-[28px] bg-transparent text-[19px] font-semibold transition-colors hover:bg-white/70 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 disabled:opacity-50"
                style={{ border: "1.5px solid var(--welcome-brand)", color: "var(--welcome-text-primary)" }}
              >
                {t("profile.skip")}
              </button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}

function TextField({
  label,
  required,
  icon,
  placeholder,
  value,
  onChange,
  onBlur,
  error,
  autoComplete,
}: {
  label: string;
  required?: boolean;
  icon: React.ReactNode;
  placeholder: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  error?: string;
  autoComplete?: string;
}) {
  const id = label.replace(/\s+/g, "-").toLowerCase();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[16px] font-semibold" style={{ color: "var(--welcome-text-primary)" }}>
        {label}
        {required && (
          <span aria-hidden style={{ color: "var(--welcome-brand)" }}>
            {" *"}
          </span>
        )}
      </label>
      <div
        className="flex h-[52px] items-center rounded-xl border transition-colors focus-within:border-[var(--welcome-brand)]"
        style={{ background: "#FFFFFF", borderColor: error ? "var(--welcome-error)" : "var(--welcome-border-input)" }}
      >
        <span className="pl-4" style={{ color: error ? "var(--welcome-error)" : "var(--welcome-text-muted)" }} aria-hidden>
          {icon}
        </span>
        <input
          id={id}
          type="text"
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-[16px] outline-none placeholder:text-[var(--welcome-text-muted)]"
          style={{ color: "var(--welcome-text-primary)" }}
        />
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-[13px]" style={{ color: "var(--welcome-error)" }}>
          {error}
        </p>
      )}
    </div>
  );
}

function SelectField({
  label,
  required,
  icon,
  value,
  onChange,
  onBlur,
  error,
  options,
}: {
  label: string;
  required?: boolean;
  icon: React.ReactNode;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  onBlur?: () => void;
  error?: string;
  options: { value: string; label: string }[];
}) {
  const id = label.replace(/\s+/g, "-").toLowerCase();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[16px] font-semibold" style={{ color: "var(--welcome-text-primary)" }}>
        {label}
        {required && (
          <span aria-hidden style={{ color: "var(--welcome-brand)" }}>
            {" *"}
          </span>
        )}
      </label>
      <div
        className="flex h-[52px] items-center rounded-xl border transition-colors focus-within:border-[var(--welcome-brand)]"
        style={{ background: "#FFFFFF", borderColor: error ? "var(--welcome-error)" : "var(--welcome-border-input)" }}
      >
        <span className="pl-4" style={{ color: "var(--welcome-text-muted)" }} aria-hidden>
          {icon}
        </span>
        <select
          id={id}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-[16px] outline-none"
          style={{ color: "var(--welcome-text-primary)" }}
        >
          <option value="" disabled>
            {label}
          </option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-[13px]" style={{ color: "var(--welcome-error)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
