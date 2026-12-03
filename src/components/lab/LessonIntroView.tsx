import { ArrowLeft, Lightbulb } from "lucide-react";
import { useT } from "../../i18n";
import { Button, Card, IconButton } from "../ui";

/**
 * Lesson Introduction (Stage 3): teach the concept before entering AR.
 * Diagrams are pure presentation (static labels), the equation is the target;
 * no circuit logic lives here.
 */
function GateDiagram({
  inputs,
  gate,
  output,
  note,
}: {
  inputs: string;
  gate: string;
  output: string;
  note: string;
}) {
  return (
    <div
      role="img"
      aria-label={`${inputs} → ${gate} → ${output}. ${note}`}
      className="flex items-center gap-2 rounded-md bg-surface-raised px-3 py-2 font-mono text-caption text-text-primary"
    >
      <span>{inputs}</span>
      <span aria-hidden className="text-text-secondary">→</span>
      <span className="rounded-sm bg-primary-soft px-2 py-0.5 font-semibold text-primary">{gate}</span>
      <span aria-hidden className="text-text-secondary">→</span>
      <span className="font-semibold text-accent">{output}</span>
      <span className="ml-auto hidden text-text-secondary sm:inline">{note}</span>
    </div>
  );
}

export function LessonIntroView({ onBack, onContinue }: { onBack: () => void; onContinue: () => void }) {
  const t = useT();
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-2 px-3 pt-3">
        <IconButton aria-label={t("nav.back")} onClick={onBack}>
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <h1 className="min-w-0 flex-1 truncate text-title font-semibold text-text-primary">
          {t("intro.heading")}
        </h1>
      </header>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-4">
        <Card raised className="p-4">
          <div className="flex items-center gap-2">
            <Lightbulb className="size-5 shrink-0 text-accent" aria-hidden />
            <h2 className="text-subtitle font-semibold text-text-primary">{t("intro.gatesTitle")}</h2>
          </div>
          <p className="mt-2 text-body text-text-secondary">{t("intro.gatesBody")}</p>
          <div className="mt-3 flex flex-col gap-2">
            <GateDiagram
              inputs="A, B"
              gate="AND"
              output="G1"
              note={t("intro.andNote")}
            />
            <GateDiagram
              inputs="G1, B"
              gate="XOR"
              output="Y"
              note={t("intro.xorNote")}
            />
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="text-subtitle font-semibold text-text-primary">{t("intro.circuitTitle")}</h2>
          <p className="mt-2 text-body text-text-secondary">{t("intro.circuitBody")}</p>
          <p className="mt-3 rounded-md border border-accent/25 bg-accent-soft p-3 text-center font-mono text-body font-semibold text-accent">
            Y = (A AND B) XOR B
          </p>
        </Card>

        <Card className="p-4">
          <h2 className="text-subtitle font-semibold text-text-primary">{t("intro.outcomeTitle")}</h2>
          <p className="mt-2 text-body text-text-secondary">{t("intro.outcomeBody")}</p>
        </Card>
      </div>

      <div className="px-4 pb-4 pt-3">
        <Button size="lg" block onClick={onContinue}>
          {t("intro.continue")}
        </Button>
      </div>
    </div>
  );
}
