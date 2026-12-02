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
        className={`z-50 max-h-[min(60vh,420px)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg
          border border-border bg-surface-overlay p-4 shadow-elevation-2
          focus-visible:outline-2 focus-visible:outline-primary ${className}`}
      >
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}
