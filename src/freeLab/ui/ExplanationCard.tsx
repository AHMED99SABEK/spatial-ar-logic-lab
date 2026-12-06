/**
 * Batch J3 — non-modal explanation card (owner: Member B).
 *
 * Opened by the Explain button (touch/mouse) or by FreeLabScene's
 * `onInspect(id)` (Member A's pointing gesture). Shown at the top of the
 * Selected panel, so the 3D view stays fully visible on every screen size.
 * Local text only; it does
 * not call the AI tutor. Disappears safely if the part is deleted or the
 * board is reset (the store clears `inspectedId`).
 */
import { BookOpen, X } from "lucide-react";
import { IconButton } from "../../components/ui";
import { useT } from "../../i18n";
import { useFreeLabStore } from "../state";
import { explainComponent, type Line } from "./explanations";

type T = ReturnType<typeof useT>;

function render(t: T, line: Line): string {
  if (!line.values) return t(line.key);
  const values: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(line.values)) {
    values[k] = typeof v === "object" ? t(v.key) : v;
  }
  return t(line.key, values);
}

export function ExplanationCard() {
  const t = useT();
  const inspectedId = useFreeLabStore((s) => s.inspectedId);
  const model = useFreeLabStore((s) => s.model);
  const close = () => useFreeLabStore.getState().inspect(null);
  const e = inspectedId ? explainComponent(model.circuit, model.evaluation, inspectedId) : null;
  if (!e) return null;

  return (
    <section
      role="region"
      aria-labelledby="free-lab-explain-title"
      data-explanation={e.componentId}
      className="rounded-lg border border-primary/25 bg-surface p-3 shadow-elevation-1"
    >
      <div className="flex items-start gap-2">
        <BookOpen className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-caption text-text-secondary">{t("freeLab.explain.heading")}</p>
          <h2 id="free-lab-explain-title" className="text-body font-semibold text-text-primary">
            {e.label} · {t(e.typeKey)}
          </h2>
        </div>
        <IconButton variant="ghost" aria-label={t("freeLab.explain.close")} onClick={close} className="-mr-1 -mt-1">
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      <p className="mt-2 text-body text-text-primary">{render(t, e.what)}</p>
      <p className="mt-1 font-mono text-caption text-text-secondary">{render(t, e.rule)}</p>
      <p className="mt-2 rounded-md bg-primary-soft px-2.5 py-1.5 text-body text-text-primary" aria-live="polite"
        data-explain-now={e.now.key}>
        {render(t, e.now)}
      </p>
      {(e.inputs.length > 0 || e.feeds.length > 0) && (
        <ul className="mt-2 flex flex-col gap-1 text-caption text-text-secondary">
          {e.inputs.map((l, i) => <li key={`i${i}`}>{render(t, l)}</li>)}
          {e.feeds.map((l, i) => <li key={`f${i}`}>{render(t, l)}</li>)}
        </ul>
      )}
      <p className="mt-2 text-technical text-text-secondary">{t("freeLab.explain.localNote")}</p>
    </section>
  );
}
