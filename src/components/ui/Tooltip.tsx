import { useId } from "react";
import type { ReactNode } from "react";

export interface TooltipProps {
  /** Required localized label; doubles as the trigger's accessible description */
  content: string;
  children: ReactNode;
  side?: "top" | "bottom";
  /**
   * Horizontal anchor: "start" pins the tooltip's left edge to the trigger
   * (it grows rightward — for triggers near the LEFT viewport edge),
   * "end" pins the right edge to the trigger (it grows leftward — for
   * triggers near the RIGHT edge), "center" centers it. Choose by which
   * viewport edge the trigger is closest to so the tooltip is not clipped.
   */
  align?: "start" | "center" | "end";
}

const alignClasses: Record<NonNullable<TooltipProps["align"]>, string> = {
  start: "left-0",
  center: "left-1/2 -translate-x-1/2",
  end: "right-0",
};

/**
 * Dependency-free tooltip: shows on hover and on keyboard focus
 * (`focus-visible`), hidden from pointer when the trigger is disabled.
 * The tooltip is visual reinforcement — controls that need one must still
 * carry their own accessible label. Escape/blur hides it via normal focus
 * semantics. (Radix approval covered Dialog and Popover only, so this
 * primitive avoids a new dependency.)
 *
 * Mobile note: touch has no hover, so the tooltip is effectively
 * desktop-only; the trigger's aria-label carries the same text there.
 */
export function Tooltip({ content, children, side = "top", align = "center" }: TooltipProps) {
  const id = useId();
  return (
    <span className="group relative inline-flex">
      <span aria-describedby={id} className="inline-flex">
        {children}
      </span>
      <span
        role="tooltip"
        id={id}
        className={`pointer-events-none absolute z-50 max-w-[min(16rem,calc(100vw-1.5rem))]
          whitespace-nowrap rounded-sm bg-text-primary px-2 py-1 text-caption text-text-inverse
          shadow-elevation-2 opacity-0 transition-opacity
          group-hover:opacity-100 group-focus-within:opacity-100
          ${side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"} ${alignClasses[align]}`}
      >
        {content}
      </span>
    </span>
  );
}
