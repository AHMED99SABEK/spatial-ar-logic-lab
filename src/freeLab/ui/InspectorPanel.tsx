import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Cable, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { PLACEMENT_GRID, PORTS } from "../contracts";
import { Button, IconButton } from "../../components/ui";
import { useT } from "../../i18n";
import { componentSignal, signalAt, useFreeLabStore } from "../state";
import { SignalBadge } from "./SignalBadge";
import { portName, typeName } from "./text";

/** Details and touch/mouse controls for the selected part (no camera needed). */
export function InspectorPanel({ onWireFrom }: { onWireFrom: () => void }) {
  const t = useT();
  const model = useFreeLabStore((s) => s.model);
  const selectedId = useFreeLabStore((s) => s.selectedId);
  const actions = useFreeLabStore.getState();
  const c = model.circuit.components.find((x) => x.id === selectedId);

  if (!c) {
    return <p className="text-body text-text-secondary">{t("freeLab.inspector.none")}</p>;
  }

  const step = PLACEMENT_GRID;
  const inputs = PORTS[c.type].inputs;
  const hasOutput = PORTS[c.type].outputs.length > 0;

  return (
    <div className="flex flex-col gap-4" data-inspector={c.id}>
      <div>
        <h2 className="text-subtitle font-semibold text-text-primary">{c.label}</h2>
        <p className="text-caption text-text-secondary">{typeName(t, c.type)}</p>
      </div>

      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-body">
        {inputs.length > 0 && (
          <>
            <dt className="text-text-secondary">{t("freeLab.inspector.inputs")}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {inputs.map((p) => (
                <span key={p} className="flex items-center gap-1 text-caption text-text-secondary">
                  {portName(t, p)} <SignalBadge signal={signalAt(model.evaluation, c.id, p)} />
                </span>
              ))}
            </dd>
          </>
        )}
        <dt className="text-text-secondary">
          {c.type === "LED" ? t("freeLab.inspector.lit") : t("freeLab.inspector.output")}
        </dt>
        <dd data-shown-signal={componentSignal(c, model.evaluation) ?? "unresolved"}>
          <SignalBadge signal={componentSignal(c, model.evaluation)} />
        </dd>
      </dl>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          icon={<BookOpen className="size-4" aria-hidden />}
          onClick={() => actions.inspect(c.id)}
          data-action="explain"
        >
          {t("freeLab.explain.open")}
        </Button>
        {c.type === "SWITCH" && (
          <Button onClick={() => actions.toggleSwitch(c.id)} data-action="toggle">
            {t("freeLab.inspector.toggle")}
          </Button>
        )}
        {hasOutput && (
          <Button variant="secondary" icon={<Cable className="size-4" aria-hidden />} onClick={onWireFrom}>
            {t("freeLab.inspector.wireFrom")}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <IconButton aria-label={t("freeLab.inspector.rotateLeft")} onClick={() => actions.rotateBy(c.id, 1)}>
          <RotateCcw className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label={t("freeLab.inspector.rotateRight")} onClick={() => actions.rotateBy(c.id, -1)}>
          <RotateCw className="size-5" aria-hidden />
        </IconButton>
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <span className="sr-only">{t("freeLab.inspector.move")}</span>
        <IconButton aria-label={t("freeLab.inspector.moveLeft")} onClick={() => actions.nudgeComponent(c.id, -step, 0)}>
          <ArrowLeft className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label={t("freeLab.inspector.moveUp")} onClick={() => actions.nudgeComponent(c.id, 0, -step)}>
          <ArrowUp className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label={t("freeLab.inspector.moveDown")} onClick={() => actions.nudgeComponent(c.id, 0, step)}>
          <ArrowDown className="size-5" aria-hidden />
        </IconButton>
        <IconButton aria-label={t("freeLab.inspector.moveRight")} onClick={() => actions.nudgeComponent(c.id, step, 0)}>
          <ArrowRight className="size-5" aria-hidden />
        </IconButton>
      </div>

      <Button variant="danger" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => actions.deleteComponent(c.id)}>
        {t("freeLab.inspector.delete")}
      </Button>
    </div>
  );
}
