import { ArrowRight, Brain, Box, ChevronDown, Play, ShieldCheck, Zap } from "lucide-react";
import { useT } from "../../i18n";
import { SpatialIllustration } from "./SpatialIllustration";

/**
 * Welcome page — pixel-accurate reproduction of the reference spec
 * (desktop 1536×1024 primary target). Bright, light-only page: the reference
 * is a bright spatial-computing landing, so this view does not follow the
 * app's data-theme dark mode; it uses the scoped --welcome-* tokens.
 *
 * Interactions map onto the existing app journey (no fake links):
 * - Get started / Explore the experience → onStart() → Create Account
 * - Sign in → onStart("signin") → the sign-in page (dev default account,
 *   D011)
 * - Header nav + discovery chevron → scroll to the sections that exist
 *   (feature strip / discovery) or are documented as pending.
 */
export function WelcomeView({
  onStart,
}: {
  onStart: (mode?: "signin") => void;
}) {
  const t = useT();

  const navLinks = [
    { label: t("welcome.nav.explore"), href: "#features" },
    { label: t("welcome.nav.howItWorks"), href: "#features" },
    { label: t("welcome.nav.about"), href: "#discover" },
  ] as const;

  return (
    <div
      className="min-h-dvh w-full overflow-x-hidden"
      style={{ background: "var(--welcome-bg)" }}
    >
      {/* ---------- Header (110px) ---------- */}
      <header
        className="flex items-center justify-between px-[68px]"
        style={{ height: 110 }}
      >
        <a
          href="#top"
          className="flex items-center gap-3 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
          aria-label={t("welcome.brand")}
        >
          <CubeLogo />
          <span
            className="font-bold text-[25px] leading-none"
            style={{ color: "var(--welcome-text-primary)" }}
          >
            {t("welcome.brand")}
          </span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-10 md:flex">
          {navLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="text-[18px] font-medium transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{ color: "var(--welcome-text-primary)" }}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-6">
          <button
            onClick={() => onStart("signin")}
            className="hidden text-[18px] font-medium transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 md:block"
            style={{ color: "var(--welcome-text-primary)" }}
          >
            {t("welcome.signIn")}
          </button>
          <button
            onClick={() => onStart()}
            className="hidden items-center gap-2 rounded-[28px] px-7 py-3 text-[18px] font-semibold text-white transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 md:flex"
            style={{ background: "var(--welcome-brand)" }}
          >
            {t("welcome.getStarted")}
            <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      </header>

      {/* ---------- Hero (685px at 1536×1024) ---------- */}
      <section
        id="top"
        className="mx-auto flex max-w-[1400px] flex-col items-center gap-8 px-[68px] pb-10 lg:h-[685px] lg:flex-row lg:gap-0"
      >
        {/* Left column (~45%) */}
        <div className="flex w-full flex-col items-start lg:w-[45%]">
          <p
            className="text-[14px] font-semibold uppercase"
            style={{ letterSpacing: "1.5px", color: "var(--welcome-text-muted)" }}
          >
            {t("welcome.eyebrow")}
          </p>
          <h1
            className="mt-6 text-[clamp(2.5rem,6.5vw,84px)] font-extrabold leading-[1.03]"
            style={{ color: "var(--welcome-text-primary)", letterSpacing: "-3px" }}
          >
            {t("welcome.headline.line1")}
            <br />
            {t("welcome.headline.line2a")}
            <span
              style={{
                background: "linear-gradient(100deg, var(--welcome-spatial-blue), var(--welcome-spatial-violet))",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent",
              }}
            >
              {t("welcome.headline.line2b")}
            </span>
            <br />
            {t("welcome.headline.line3")}
          </h1>
          <p
            className="mt-7 max-w-[540px] whitespace-pre-line text-[24px] font-normal leading-[1.35]"
            style={{ color: "var(--welcome-text-secondary)" }}
          >
            {t("welcome.description")}
          </p>

          <div className="mt-10 flex flex-wrap items-center gap-5">
            <button
              onClick={() => onStart()}
              className="flex h-[57px] w-[220px] items-center justify-center gap-2 rounded-[28px] text-[18px] font-semibold text-white transition-colors hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{ background: "var(--welcome-brand)" }}
            >
              {t("welcome.getStarted")}
              <ArrowRight className="size-5" aria-hidden />
            </button>
            <button
              onClick={() => onStart()}
              className="flex h-[57px] w-[293px] items-center justify-center gap-3 rounded-[28px] bg-transparent text-[18px] font-semibold transition-colors hover:bg-white/60 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
              style={{
                border: "1.5px solid var(--welcome-brand)",
                color: "var(--welcome-text-primary)",
              }}
            >
              <Play className="size-5 shrink-0" aria-hidden />
              {t("welcome.exploreExperience")}
            </button>
          </div>

          <div className="mt-8 flex items-center gap-2.5">
            <ShieldCheck className="size-5 shrink-0" style={{ color: "var(--welcome-brand)" }} aria-hidden />
            <p className="text-[17px] font-medium" style={{ color: "var(--welcome-text-secondary)" }}>
              {t("welcome.trustLine")}
            </p>
          </div>
        </div>

        {/* Right column (~55%): 3D spatial illustration */}
        <div className="relative h-[420px] w-full lg:h-[685px] lg:w-[55%]">
          <SpatialIllustration />
          {/* Spatial callout labels (DOM overlays on the 3D scene) */}
          <CalloutLabel
            label={t("welcome.labels.space")}
            className="left-[12%] top-[16%]"
          />
          <CalloutLabel
            label={t("welcome.labels.interaction")}
            className="right-[8%] top-[42%]"
            align="right"
          />
          <CalloutLabel
            label={t("welcome.labels.logic")}
            className="bottom-[26%] left-[22%]"
          />
        </div>
      </section>

      {/* ---------- Feature strip (92px) ---------- */}
      <section
        id="features"
        className="flex items-center justify-between border-y px-[68px]"
        style={{
          height: 92,
          background: "var(--welcome-bg-feature)",
          borderColor: "var(--welcome-border-light)",
        }}
      >
        {[
          { icon: Box, label: t("welcome.features.explore3d") },
          { icon: Brain, label: t("welcome.features.spatialLogic") },
          { icon: Zap, label: t("welcome.features.interaction") },
        ].map(({ icon: Icon, label }, i, all) => (
          <div key={label} className="flex w-full items-center justify-center">
            <div className="flex items-center gap-4">
              <Icon className="size-11 shrink-0" style={{ color: "var(--welcome-brand)" }} aria-hidden />
              <span
                className="whitespace-nowrap text-[21px] font-medium"
                style={{ color: "var(--welcome-text-primary)" }}
              >
                {label}
              </span>
            </div>
            {i < all.length - 1 && (
              <span
                className="mx-6 hidden h-12 w-px md:block"
                style={{ background: "var(--welcome-border-medium)" }}
                aria-hidden
              />
            )}
          </div>
        ))}
      </section>

      {/* ---------- Discovery section (137px) ---------- */}
      <section
        id="discover"
        className="flex flex-col items-center justify-center gap-4 py-14"
        style={{ background: "var(--welcome-bg-secondary)" }}
      >
        <p
          className="text-[20px] font-semibold"
          style={{ color: "var(--welcome-text-secondary)" }}
        >
          {t("welcome.discover")}
        </p>
        <a
          href="#top"
          aria-label={t("welcome.discoverAria")}
          className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
        >
          <ChevronDown className="size-6" style={{ color: "var(--welcome-text-muted)" }} aria-hidden />
        </a>
      </section>
    </div>
  );
}

function CalloutLabel({
  label,
  className,
  align = "left",
}: {
  label: string;
  className: string;
  align?: "left" | "right";
}) {
  return (
    <div className={`pointer-events-none absolute ${className}`} aria-hidden>
      <div
        className="flex items-center gap-2"
        style={{ flexDirection: align === "right" ? "row-reverse" : "row" }}
      >
        <span
          className="size-[7px] shrink-0 rounded-full"
          style={{ background: "var(--welcome-text-secondary)" }}
        />
        <span
          className="h-px w-12 shrink-0"
          style={{ background: "var(--welcome-text-secondary)", opacity: 0.5 }}
        />
        <span
          className="text-[12px] font-semibold uppercase tracking-[1.2px]"
          style={{ color: "var(--welcome-text-secondary)" }}
        >
          {label}
        </span>
      </div>
    </div>
  );
}

/** Geometric cube logo — indigo/violet outlined cube, transparent interior. */
export function CubeLogo({ size = 44 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size * 0.9}
      viewBox="0 0 44 40"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <defs>
        <linearGradient id="cube-logo-stroke" x1="4" y1="2" x2="40" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5541FF" />
          <stop offset="1" stopColor="#895BFF" />
        </linearGradient>
      </defs>
      {/* outer cube */}
      <path
        d="M22 2 L40 11 V29 L22 38 L4 29 V11 Z"
        stroke="url(#cube-logo-stroke)"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="none"
      />
      {/* top edges meeting the front-top vertex */}
      <path
        d="M4 11 L22 20 L40 11 M22 20 V38"
        stroke="url(#cube-logo-stroke)"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="none"
      />
      {/* cyan glint */}
      <path d="M22 2 L22 20" stroke="#39DFFF" strokeWidth="1.6" opacity="0.55" />
    </svg>
  );
}
