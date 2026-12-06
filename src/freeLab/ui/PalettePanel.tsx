import { Plus } from "lucide-react";
import {
  FREE_LAB_COMPONENT_TYPES,
  FREE_LAB_MAX_COMPONENTS,
  type ComponentId,
  type FreeLabComponentType,
} from "../contracts";
import { useT } from "../../i18n";
import { componentSignal, useFreeLabStore } from "../state";
import { SignalBadge } from "./SignalBadge";
import { typeName } from "./text";

/** Palette of all nine part types plus the list of parts already on the board. */
export function PalettePanel({
  onAdded,
  onSelectPart,
}: {
  onAdded?: (id: ComponentId, type: FreeLabComponentType) => void;
  /** Called after a part is chosen from the list (the screen opens its details). */
  onSelectPart?: (id: ComponentId) => void;
}) {
  const t = useT();
  const model = useFreeLabStore((s) => s.model);
  const selectedId = useFreeLabStore((s) => s.selectedId);
  const addComponent = useFreeLabStore((s) => s.addComponent);
  const select = useFreeLabStore((s) => s.select);
  const parts = model.circuit.components;
  const full = parts.length >= FREE_LAB_MAX_COMPONENTS;

  return (
    <div className="flex flex-col gap-4">
      <section aria-labelledby="free-lab-palette-heading">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="free-lab-palette-heading" className="text-body font-semibold text-text-primary">
            {t("freeLab.palette.heading")}
          </h2>
          <span className="text-caption text-text-secondary">
            {t("freeLab.count", { count: parts.length, max: FREE_LAB_MAX_COMPONENTS })}
          </span>
        </div>
        <p className="mt-1 text-caption text-text-secondary">{t("freeLab.palette.hint")}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {FREE_LAB_COMPONENT_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              disabled={full}
              data-add={type}
              onClick={() => {
                const r = addComponent(type);
                if (r.accepted && r.componentId) onAdded?.(r.componentId, type);
              }}
              className="flex min-h-11 items-center justify-center gap-1 rounded-md border border-border-strong/70
                bg-surface px-2 text-caption font-semibold text-text-primary hover:bg-surface-raised
                active:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
              aria-label={typeName(t, type)}
            >
              <Plus className="size-3.5 text-primary" aria-hidden />
              {type === "SWITCH" || type === "LED" ? typeName(t, type) : type}
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="free-lab-parts-heading">
        <h2 id="free-lab-parts-heading" className="text-body font-semibold text-text-primary">
          {t("freeLab.palette.onBoard")}
        </h2>
        {parts.length === 0 ? (
          <p className="mt-1 text-caption text-text-secondary">{t("freeLab.palette.empty")}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1.5">
            {parts.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  data-part={c.id}
                  aria-pressed={c.id === selectedId}
                  onClick={() => {
                    select(c.id);
                    onSelectPart?.(c.id);
                  }}
                  className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-3
                    text-left text-body ${
                      c.id === selectedId
                        ? "border-primary bg-primary-soft text-text-primary"
                        : "border-border bg-surface text-text-primary hover:bg-surface-raised"
                    }`}
                >
                  <span className="font-semibold">{c.label}</span>
                  <SignalBadge signal={componentSignal(c, model.evaluation)} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
