import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ReactNode } from "react";

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverClose = PopoverPrimitive.Close;

export interface PopoverContentProps {
  children: ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
}

/**
 * Non-modal anchored panel on Radix Popover. This is the primitive the tutor
 * floating panel (ADR-009) and small contextual menus will compose from.
 * Radix handles outside-click dismissal, collision avoidance, and Escape.
 */
export function PopoverContent({
  children,
  className = "",
  align = "end",
  side = "top",
  onOpenAutoFocus,
}: PopoverContentProps & { onOpenAutoFocus?: (e: Event) => void }) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        side={side}
        sideOffset={8}
        onOpenAutoFocus={onOpenAutoFocus}
        style={{
          animation: "popover-rise-in 180ms cubic-bezier(0.2, 0.8, 0.3, 1)",
          // Hard viewport-fit cap: callers can only LOWER this via their own
          // max-h class; the inline style wins over both, so a tall popover
          // can never clip the viewport top on short screens.
          maxHeight: "min(48svh, 22rem)",
        }}
        className={`z-50 max-h-[min(60vh,420px)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl
          border border-border bg-surface-overlay p-4 shadow-elevation-3
          focus-visible:outline-2 focus-visible:outline-primary ${className}`}
      >
        <style>{`@keyframes popover-rise-in { from { opacity: 0; margin-top: 6px } to { opacity: 1; margin-top: 0 } }`}</style>
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}
