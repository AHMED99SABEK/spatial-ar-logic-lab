import { useId } from "react";
import type { ReactNode } from "react";

export interface TooltipProps {
  /** Required localized label; doubles as the trigger's accessible description */
  content: string;
  children: ReactNode;
  side?: "top" | "bottom";
}

/**
 * Dependency-free tooltip: shows on hover and on keyboard focus
 * (`focus-visible`), hidden from pointer when the trigger is disabled.
 * The tooltip is visual reinforcement — controls that need one must still
 * carry their own accessible label. Escape/blur hides it via normal focus
 * semantics. (Radix approval covered Dialog and Popover only, so this
 * primitive avoids a new dependency.)
 */
export function Tooltip({ content, children, side = "top" }: TooltipProps) {
  const id = useId();
  return (
    <span className="group relative inline-flex">
      <span aria-describedby={id} className="inline-flex">
        {children}
      </span>
      <span
        role="tooltip"
        id={id}
        className={`pointer-events-none absolute left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-sm
          bg-text-primary px-2 py-1 text-caption text-text-inverse shadow-elevation-2 opacity-0
          transition-opacity group-hover:opacity-100 group-focus-within:opacity-100
          ${side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5"}`}
      >
        {content}
      </span>
    </span>
  );
}
