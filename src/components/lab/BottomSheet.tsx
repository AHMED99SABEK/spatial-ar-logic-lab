import { ChevronDown, ChevronUp, GripHorizontal } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "../../i18n";

/**
 * Expandable bottom sheet (SDD §4.6, Page 05 D024).
 *
 * One shared sheet for Build and Test modes with three positions —
 * collapsed (peek: mode label + handle), half-expanded (controls), and
 * expanded (full content incl. truth table). The sheet NEVER owns circuit
 * or lesson state: children render from the store, so snapping the sheet
 * or switching modes mid-lesson cannot reset progress. Position changes
 * are pure layout (CSS transform/height), keyboard-operable, and respect
 * prefers-reduced-motion via the global token rule.
 */

export type SheetPosition = "collapsed" | "half" | "expanded";

export function BottomSheet({
  modeLabel,
  modeIcon,
  half,
  expanded,
  initialPosition = "half",
}: {
  modeLabel: string;
  modeIcon: React.ReactNode;
  /** Controls shown at half expansion (the primary interaction row). */
  half: React.ReactNode;
  /** Full content shown only at full expansion (truth table, notes…). */
  expanded: React.ReactNode;
  initialPosition?: SheetPosition;
}) {
  const t = useT();
  const [position, setPosition] = useState<SheetPosition>(initialPosition);
  const titleId = useId();

  const cycleUp = () =>
    setPosition((p) => (p === "collapsed" ? "half" : p === "half" ? "expanded" : "expanded"));
  const cycleDown = () =>
    setPosition((p) => (p === "expanded" ? "half" : p === "collapsed" ? "collapsed" : "collapsed"));

  const heightClass =
    position === "collapsed" ? "max-h-[4.5rem]" : position === "half" ? "max-h-[40vh]" : "max-h-[62vh]";

  return (
    <section
      aria-labelledby={titleId}
      className={`hud-panel absolute inset-x-3 bottom-3 z-10 flex flex-col overflow-hidden
        shadow-elevation-2 backdrop-blur-lg transition-[max-height] duration-[220ms] ease-out ${heightClass}`}
    >
      {/* Drag handle + mode header — the always-visible control row */}
      <div className="flex shrink-0 items-center gap-2 px-3 pt-2">
        <button
          onClick={cycleUp}
          disabled={position === "expanded"}
          aria-label={t("workspace.sheet.expand")}
          aria-disabled={position === "expanded"}
          className="flex min-h-11 flex-1 items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-overlay-surface text-overlay-text-secondary">
            {modeIcon}
          </span>
          <span id={titleId} className="min-w-0 flex-1 truncate text-caption font-semibold text-overlay-text">
            {modeLabel}
          </span>
          <GripHorizontal className="size-4 shrink-0 text-overlay-text-secondary" aria-hidden />
        </button>
        <button
          onClick={cycleDown}
          disabled={position === "collapsed"}
          aria-label={t("workspace.sheet.collapse")}
          aria-disabled={position === "collapsed"}
          className="flex size-11 shrink-0 items-center justify-center rounded-md text-overlay-text-secondary
            transition-colors hover:bg-overlay-surface focus-visible:outline-2 focus-visible:outline-primary
            focus-visible:outline-offset-2 disabled:opacity-40"
        >
          {position === "expanded" ? (
            <ChevronDown className="size-5" aria-hidden />
          ) : (
            <ChevronUp className="size-5" aria-hidden />
          )}
        </button>
      </div>

      {/* Half content (controls) — visible from half up */}
      <div
        className={`min-h-0 overflow-y-auto px-3 pb-3 pt-1 ${
          position === "collapsed" ? "hidden" : ""
        }`}
      >
        {half}
      </div>

      {/* Expanded-only content */}
      <div className={`min-h-0 overflow-y-auto px-3 pb-3 ${position === "expanded" ? "" : "hidden"}`}>
        {expanded}
      </div>
    </section>
  );
}
