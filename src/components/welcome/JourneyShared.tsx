import { Check } from "lucide-react";
import { useT } from "../../i18n";

/**
 * Shared pieces for the Page 05–06 journey cards: the four-step
 * onboarding stepper and a left-column feature strip. Kept here so both
 * pages (and any future step) render identical progress visuals.
 */

export type StepState = "completed" | "current" | "upcoming";

/** Four-step account onboarding stepper (horizontal, connected). */
export function OnboardingStepper({ steps }: { steps: StepState[] }) {
  const t = useT();
  const labels = [
    t("journey.step.account"),
    t("journey.step.email"),
    t("journey.step.profile"),
    t("journey.step.started"),
  ];
  return (
    <ol className="flex items-start" aria-label={t("journey.step.aria")}>
      {steps.map((state, i) => (
        <li key={i} className="flex flex-1 flex-col items-center">
          <div className="flex w-full items-center">
            <span
              className={`h-0.5 flex-1 ${i === 0 ? "invisible" : ""}`}
              style={{
                background:
                  steps[i - 1] === "completed" || state === "completed"
                    ? "var(--welcome-brand)"
                    : "var(--welcome-border-medium)",
              }}
              aria-hidden
            />
            <span
              className={`flex size-10 shrink-0 items-center justify-center rounded-full text-[16px] font-bold ${
                state === "current" ? "text-white" : ""
              }`}
              style={{
                background:
                  state === "completed"
                    ? "var(--welcome-brand)"
                    : state === "current"
                      ? "var(--welcome-violet)"
                      : "#FFFFFF",
                border:
                  state === "upcoming" ? "2px solid var(--welcome-border-medium)" : "none",
                color:
                  state === "completed"
                    ? "#FFFFFF"
                    : state === "current"
                      ? "#FFFFFF"
                      : "var(--welcome-text-muted)",
              }}
              aria-current={state === "current" ? "step" : undefined}
            >
              {state === "completed" ? <Check className="size-5" aria-hidden /> : i + 1}
            </span>
            <span
              className={`h-0.5 flex-1 ${i === steps.length - 1 ? "invisible" : ""}`}
              style={{
                background:
                  state === "completed" ? "var(--welcome-brand)" : "var(--welcome-border-medium)",
              }}
              aria-hidden
            />
          </div>
          <span
            className="mt-2 text-center text-[13px] font-medium leading-tight"
            style={{
              color:
                state === "upcoming" ? "var(--welcome-text-muted)" : "var(--welcome-text-primary)",
            }}
          >
            {labels[i]}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Three-column left-column feature strip shared by pages 02–06. */
export function FeatureStrip({
  items,
}: {
  items: { icon: React.ReactNode; label: string }[];
}) {
  return (
    <div
      className="grid grid-cols-3 border-t pt-6"
      style={{ borderColor: "var(--welcome-border-light)" }}
    >
      {items.map(({ icon, label }, i) => (
        <div key={label} className="flex items-center justify-center">
          <div className="flex flex-col items-center gap-1.5">
            <span style={{ color: "var(--welcome-brand)" }} aria-hidden>
              {icon}
            </span>
            <span
              className="text-center text-[15px] font-medium leading-tight"
              style={{ color: "var(--welcome-text-primary)" }}
            >
              {label}
            </span>
          </div>
          {i < items.length - 1 && (
            <span
              className="ml-6 h-10 w-px"
              style={{ background: "var(--welcome-border-medium)" }}
              aria-hidden
            />
          )}
        </div>
      ))}
    </div>
  );
}
