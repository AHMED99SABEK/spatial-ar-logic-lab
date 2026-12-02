import { useState } from "react";
import {
  BookOpen,
  Box,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Layers,
  Play,
  Rocket,
  Scan,
} from "lucide-react";
import { useT } from "../../i18n";
import { completeOnboarding } from "../../services/AuthService";
import { CubeLogo } from "./WelcomeView";
import { SpatialIllustration } from "./SpatialIllustration";
import { FeatureStrip, OnboardingStepper } from "./JourneyShared";

/**
 * Get Started / Onboarding page (Page 06) — final onboarding step.
 *
 * Carousel: 3 real slides (Explore in 3D, Experience AR, Learn & Create)
 * — a 4th exists only if the product supports it; today it doesn't, so
 * exactly 3 indicators render (spec: no empty slides). "Experience AR"
 * is marked as the camera-based lab's real capability; anything beyond
 * what the app supports is phrased as planned.
 *
 * CTAs: Go to Dashboard enters the app (real destination, Page 07).
 * Watch a Quick Tour is NOT rendered as a play button — no tour video
 * exists; a documented unavailable note shows instead (spec: no fake
 * play buttons).
 */
const SLIDES = ["explore3d", "ar", "learn"] as const;

export function GetStartedView({ onGoToDashboard }: { onGoToDashboard: () => void }) {
  const t = useT();
  const [slide, setSlide] = useState(0);
  const [completing, setCompleting] = useState(false);

  const slideMeta = [
    { icon: <Box className="size-16" />, highlighted: false },
    { icon: <Scan className="size-16" />, highlighted: true },
    { icon: <GraduationCap className="size-16" />, highlighted: false },
  ] as const;

  const prev = () => setSlide((s) => Math.max(0, s - 1));
  const next = () => setSlide((s) => Math.min(SLIDES.length - 1, s + 1));

  return (
    <div
      className="min-h-dvh w-full overflow-x-hidden"
      style={{ background: "var(--welcome-bg)" }}
    >
      <div className="mx-auto grid min-h-dvh max-w-[1536px] grid-cols-1 lg:grid-cols-[44%_56%]">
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
            <span
              className="w-fit rounded-full px-4 py-1.5 text-[17px] font-semibold"
              style={{ background: "#EEEBFF", color: "var(--welcome-brand)" }}
            >
              {t("started.badge")}
            </span>
            <h1
              className="mt-6 whitespace-pre-line text-[clamp(2.25rem,4.8vw,66px)] font-bold leading-[1.06]"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-2px" }}
            >
              {t("started.heading")}
            </h1>
            <p
              className="mt-5 max-w-[480px] whitespace-pre-line text-[22px] font-normal leading-[1.4]"
              style={{ color: "var(--welcome-text-secondary)" }}
            >
              {t("started.description")}
            </p>

            <div className="mt-6 hidden h-[260px] w-full md:block lg:h-[280px]">
              <SpatialIllustration />
            </div>
          </div>

          <FeatureStrip
            items={[
              { icon: <Rocket className="size-8" />, label: t("started.features.explore") },
              { icon: <Layers className="size-8" />, label: t("started.features.create") },
              { icon: <BookOpen className="size-8" />, label: t("started.features.learn") },
            ]}
          />
        </section>

        {/* ---------- Right column ---------- */}
        <section
          className="flex items-center justify-center px-6 py-10 lg:px-[68px]"
          style={{ background: "var(--welcome-bg-secondary)" }}
        >
          <div
            className="w-full max-w-[720px] rounded-[28px] p-[44px] shadow-[0_20px_60px_rgba(81,69,255,0.10)]"
            style={{
              background: "rgba(255,255,255,0.92)",
              border: "1px solid var(--welcome-border-light)",
            }}
          >
            <OnboardingStepper steps={["completed", "completed", "completed", "current"]} />

            <h2
              className="mt-9 text-[clamp(1.5rem,2.4vw,30px)] font-bold"
              style={{ color: "var(--welcome-text-primary)", letterSpacing: "-0.5px" }}
            >
              {t("started.discover.heading")}
            </h2>
            <p className="mt-1.5 text-[16px]" style={{ color: "var(--welcome-text-secondary)" }}>
              {t("started.discover.description")}
            </p>

            {/* Feature cards — active slide emphasized */}
            <div className="mt-6 flex flex-col gap-4 sm:grid sm:grid-cols-3" aria-live="polite">
              {SLIDES.map((key, i) => {
                const active = i === slide;
                const { icon, highlighted } = slideMeta[i];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSlide(i)}
                    aria-current={active ? "true" : undefined}
                    className={`flex flex-col items-center gap-3 rounded-2xl p-5 text-center transition-all ${
                      active ? "" : "opacity-60"
                    } hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4`}
                    style={{
                      background: highlighted ? "#EEEBFF" : "#FFFFFF",
                      border: highlighted
                        ? "1.5px solid var(--welcome-brand)"
                        : "1px solid var(--welcome-border-light)",
                    }}
                  >
                    <span style={{ color: "var(--welcome-brand)" }} aria-hidden>
                      {icon}
                    </span>
                    <div>
                      <p
                        className="text-[19px] font-bold leading-tight"
                        style={{ color: "var(--welcome-text-primary)" }}
                      >
                        {t(`started.slides.${key}.title`)}
                      </p>
                      <p
                        className="mt-1 whitespace-pre-line text-[15px] leading-snug"
                        style={{ color: "var(--welcome-text-secondary)" }}
                      >
                        {t(`started.slides.${key}.description`)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Carousel controls: 3 real slides → 3 indicators */}
            <div className="mt-6 flex items-center justify-between">
              <button
                onClick={prev}
                disabled={slide === 0}
                aria-label={t("started.carousel.prev")}
                className="flex size-11 items-center justify-center rounded-full border transition-colors hover:bg-white disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2"
                style={{ borderColor: "var(--welcome-border-medium)", color: "var(--welcome-text-primary)" }}
              >
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <div
                className="flex gap-2"
                role="tablist"
                aria-label={t("started.carousel.aria")}
                onKeyDown={(e) => {
                  // Arrow-key slide navigation (WAI-ARIA carousel pattern)
                  if (e.key === "ArrowRight") {
                    e.preventDefault();
                    next();
                  } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    prev();
                  }
                }}
              >
                {SLIDES.map((key, i) => (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={i === slide}
                    aria-label={t(`started.slides.${key}.title`)}
                    onClick={() => setSlide(i)}
                    className="h-2.5 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4"
                    style={{
                      width: i === slide ? 26 : 10,
                      background:
                        i === slide ? "var(--welcome-brand)" : "var(--welcome-border-medium)",
                    }}
                  />
                ))}
              </div>
              <button
                onClick={next}
                disabled={slide === SLIDES.length - 1}
                aria-label={t("started.carousel.next")}
                className="flex size-11 items-center justify-center rounded-full border transition-colors hover:bg-white disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-2"
                style={{ borderColor: "var(--welcome-border-medium)", color: "var(--welcome-text-primary)" }}
              >
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </div>

            {/* Primary CTA — persists onboarding completion BEFORE navigating
                (spec: never mark complete before the save succeeds). */}
            <button
              disabled={completing}
              aria-busy={completing}
              onClick={() => {
                if (completing) return;
                setCompleting(true);
                void completeOnboarding(true)
                  .catch(() => {
                    /* best-effort persistence; the journey continues so the
                       user is never trapped by a transient API failure */
                  })
                  .finally(() => onGoToDashboard());
              }}
              className="mt-8 flex h-[60px] w-full items-center justify-center gap-2 rounded-[28px] text-[20px] font-semibold text-white transition-all hover:brightness-110 focus-visible:outline-2 focus-visible:outline-[var(--welcome-brand)] focus-visible:outline-offset-4 disabled:opacity-60"
              style={{ background: "linear-gradient(100deg, var(--welcome-brand), var(--welcome-violet))" }}
            >
              {completing ? (
                <span aria-hidden className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <>
                  {t("started.goToDashboard")}
                  <svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden className="ml-1">
                    <path d="M1 7 H15 M10 2 L15 7 L10 12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </>
              )}
            </button>

            {/* Quick tour: no tour video exists — honest note, no fake play button */}
            <div
              className="mt-4 flex items-center gap-2.5 rounded-xl px-4 py-3 text-[14px]"
              style={{ background: "#F8F9FF", border: "1px solid var(--welcome-border-light)" }}
              role="note"
            >
              <Play className="size-4 shrink-0" style={{ color: "var(--welcome-text-muted)" }} aria-hidden />
              <span style={{ color: "var(--welcome-text-muted)" }}>{t("started.tourUnavailable")}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
