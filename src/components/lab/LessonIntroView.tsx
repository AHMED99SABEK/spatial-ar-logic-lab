import { ArrowLeft, Check } from "lucide-react";
import { useT } from "../../i18n";
import { Button, IconButton } from "../ui";

/**
 * Lesson Introduction (Stage 3; Batch 3B §5 redesign) — a visual explainer
 * instead of stacked text cards.
 *
 * 1. The full signal flow (A/B switches → AND → G1 → XOR → Y LED) drawn as
 *    one schematic diagram — the same visual grammar as the workspace tray
 *    chips and the home hero, so the learner recognizes the circuit again.
 * 2. The two gate rules as compact schematic cards (real IEC gate symbols:
 *    D for AND, lens-with-double-curve for XOR).
 * 3. The three objectives as a numbered checklist matching the workspace's
 *    STEP N OF 3 progression.
 *
 * Pure presentation: the expression shown is the target; the truth values
 * implied by the diagrams match evaluateCircuit. No circuit logic lives
 * here.
 */

const TEAL = "var(--color-primary)";
const GREEN = "var(--color-secondary-accent)";
const AMBER = "var(--color-accent-vivid)";
const CHIP = "var(--color-surface-raised)";
const MUTED = "var(--color-text-secondary)";

/** IEC-style gate symbol with input/output stubs. */
function GateSymbol({ kind, stroke }: { kind: "and" | "xor"; stroke: string }) {
  return (
    <svg viewBox="0 0 64 40" className="h-10 w-16 shrink-0" fill="none" aria-hidden>
      {/* input stubs */}
      <line x1="2" y1="13" x2="14" y2="13" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      <line x1="2" y1="27" x2="14" y2="27" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
      {kind === "and" ? (
        <path
          d="M14 6 h 10 a 14 14 0 0 1 0 28 h -10 z"
          fill={CHIP}
          stroke={stroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : (
        <g>
          <path
            d="M16 6 h 8 a 14 14 0 0 1 0 28 h -8 z"
            fill={CHIP}
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M11 6 q 5 14 0 28" fill="none" stroke={stroke} strokeWidth="1.5" />
        </g>
      )}
      {/* output stub */}
      <line x1="52" y1="20" x2="62" y2="20" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** The complete circuit as one horizontal schematic. */
function CircuitFlow({ aria }: { aria: string }) {
  return (
    <div
      role="img"
      aria-label={aria}
      className="overflow-x-auto rounded-lg border border-border bg-surface-raised px-4 py-5"
    >
      <svg viewBox="0 0 560 120" className="mx-auto h-[7.5rem] w-full min-w-[30rem]" fill="none">
        {/* Input stubs A and B */}
        <g fontSize="10" fontWeight="700" fontFamily="ui-monospace, monospace">
          <rect x="8" y="24" width="30" height="18" rx="3" fill={CHIP} stroke={MUTED} strokeWidth="1.5" />
          <text x="23" y="37" textAnchor="middle" fill={MUTED}>A</text>
          <rect x="8" y="78" width="30" height="18" rx="3" fill={CHIP} stroke={MUTED} strokeWidth="1.5" />
          <text x="23" y="91" textAnchor="middle" fill={MUTED}>B</text>
        </g>

        {/* Wires: A,B → AND */}
        <path d="M38 33 H60 V50" stroke={TEAL} strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M38 87 H60 V70" stroke={TEAL} strokeWidth="2" fill="none" strokeLinecap="round" />

        {/* AND gate */}
        <g>
          <path d="M60 36 h 18 a 24 24 0 0 1 0 48 h -18 z" fill={CHIP} stroke={TEAL} strokeWidth="2" strokeLinejoin="round" />
          <text x="78" y="64" textAnchor="middle" fontSize="10" fontWeight="700" fill={TEAL} fontFamily="ui-monospace, monospace">AND</text>
          <text x="78" y="96" textAnchor="middle" fontSize="9" fill={MUTED} fontFamily="ui-monospace, monospace">G1</text>
        </g>

        {/* Wire: B branches into the XOR's lower input */}
        <path d="M49 87 V104 H210 V70 H196" stroke={TEAL} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {/* Wire: AND → XOR */}
        <path d="M126 60 H196 V50" stroke={TEAL} strokeWidth="2" fill="none" strokeLinecap="round" />

        {/* XOR gate */}
        <g>
          <path d="M196 36 h 18 a 24 24 0 0 1 0 48 h -18 z" fill={CHIP} stroke={GREEN} strokeWidth="2" strokeLinejoin="round" />
          <path d="M188 36 q 7 24 0 48" fill="none" stroke={GREEN} strokeWidth="1.5" />
          <text x="216" y="64" textAnchor="middle" fontSize="10" fontWeight="700" fill={GREEN} fontFamily="ui-monospace, monospace">XOR</text>
        </g>

        {/* Wire: XOR → LED */}
        <path d="M262 60 H340" stroke={GREEN} strokeWidth="2" fill="none" strokeLinecap="round" />

        {/* Output LED (off — honest: this diagram shows structure, not a state) */}
        <g transform="translate(360 60)">
          <circle r="12" fill={CHIP} stroke={AMBER} strokeWidth="2" />
          <circle r="5" fill={AMBER} opacity="0.55" />
          <text x="0" y="30" textAnchor="middle" fontSize="10" fontWeight="700" fill={AMBER} fontFamily="ui-monospace, monospace">Y</text>
        </g>
      </svg>
    </div>
  );
}

export function LessonIntroView({ onBack, onContinue }: { onBack: () => void; onContinue: () => void }) {
  const t = useT();
  const objectives = [
    t("intro.objective1"),
    t("intro.objective2"),
    t("intro.objective3"),
  ];

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 px-3 pt-3">
        <IconButton aria-label={t("nav.back")} onClick={onBack}>
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold tracking-tight text-text-primary">
          {t("intro.heading")}
        </h1>
      </header>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 pt-4">
        {/* 1. The circuit, end to end */}
        <section>
          <h2 className="text-subtitle font-semibold tracking-tight text-text-primary">
            {t("intro.circuitTitle")}
          </h2>
          <p className="mt-1.5 text-body leading-relaxed text-text-secondary">
            {t("intro.circuitBody")}
          </p>
          <p className="mt-3 rounded-md border border-primary/25 bg-primary-soft px-3 py-2 text-center
            font-mono text-body font-semibold tracking-wide text-primary">
            Y = (A AND B) XOR B
          </p>
          <div className="mt-3">
            <CircuitFlow aria={t("intro.flowAria")} />
          </div>
        </section>

        {/* 2. The two gate rules */}
        <section>
          <h2 className="text-subtitle font-semibold tracking-tight text-text-primary">
            {t("intro.gatesTitle")}
          </h2>
          <p className="mt-1.5 text-body leading-relaxed text-text-secondary">{t("intro.gatesBody")}</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <div
              role="img"
              aria-label={t("intro.gateDiagramAria")}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3.5 shadow-elevation-1"
            >
              <GateSymbol kind="and" stroke={TEAL} />
              <div className="flex min-w-0 flex-col">
                <span className="text-technical font-bold uppercase tracking-[0.14em] text-primary">AND</span>
                <span className="mt-0.5 text-caption leading-snug text-text-secondary">{t("intro.andNote")}</span>
              </div>
            </div>
            <div
              role="img"
              aria-label={t("intro.gateDiagramAria2")}
              className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3.5 shadow-elevation-1"
            >
              <GateSymbol kind="xor" stroke={GREEN} />
              <div className="flex min-w-0 flex-col">
                <span className="text-technical font-bold uppercase tracking-[0.14em] text-secondary-accent">XOR</span>
                <span className="mt-0.5 text-caption leading-snug text-text-secondary">{t("intro.xorNote")}</span>
              </div>
            </div>
          </div>
        </section>

        {/* 3. The three objectives — mirrors the workspace STEP N OF 3 */}
        <section>
          <h2 className="text-subtitle font-semibold tracking-tight text-text-primary">
            {t("intro.objectivesTitle")}
          </h2>
          <ol className="mt-2.5 flex flex-col gap-1.5">
            {objectives.map((o, i) => (
              <li key={o} className="flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full
                  border border-accent/40 bg-accent-soft text-technical font-bold text-accent">
                  {i + 1}
                </span>
                <span className="text-body font-medium text-text-primary">{o}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 flex items-start gap-1.5 text-caption leading-relaxed text-text-secondary">
            <Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />
            {t("intro.outcomeBody")}
          </p>
        </section>
      </div>

      <div className="px-4 pb-4 pt-3">
        <Button size="lg" block onClick={onContinue}>
          {t("intro.continue")}
        </Button>
      </div>
    </div>
  );
}
