import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/* eslint-disable react/jsx-max-props-per-line */
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

export interface DialogContentProps {
  /** Localized title; required — a dialog without a name is invisible to screen readers */
  title: string;
  /** Localized close-button label (screen-reader only) */
  closeLabel: string;
  children: ReactNode;
  className?: string;
}

/**
 * Modal dialog on Radix Dialog: focus is trapped, Escape closes, background is
 * inert. Mobile-first sizing (max-width fits the 390px viewport). Subtle
 * fade/rise entrance that respects prefers-reduced-motion via the global
 * token rule.
 */
export function DialogContent({ title, closeLabel, children, className = "" }: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <style>{`
        @keyframes dialog-fade-in { from { opacity: 0 } to { opacity: 1 } }
        @keyframes dialog-rise-in { from { opacity: 0; margin-top: 8px } to { opacity: 1; margin-top: 0 } }
      `}</style>
      <DialogPrimitive.Overlay
        className="fixed inset-0 z-40 bg-scrim"
        style={{ animation: "dialog-fade-in 160ms ease-out" }}
      />
      <DialogPrimitive.Content
        className={`fixed inset-x-4 top-1/2 z-50 mx-auto max-w-sm -translate-y-1/2 rounded-xl
          border border-border bg-surface-overlay p-5 shadow-elevation-3 focus-visible:outline-none ${className}`}
        style={{ animation: "dialog-rise-in 200ms cubic-bezier(0.2, 0.8, 0.3, 1)" }}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <DialogPrimitive.Title className="text-title font-semibold text-text-primary">
            {title}
          </DialogPrimitive.Title>
          <DialogPrimitive.Close
            aria-label={closeLabel}
            className="-m-1 inline-flex size-9 shrink-0 items-center justify-center rounded-md
              text-text-secondary hover:bg-surface-raised hover:text-text-primary
              focus-visible:outline-2 focus-visible:outline-primary"
          >
            <X className="size-5" aria-hidden />
          </DialogPrimitive.Close>
        </div>
        <DialogPrimitive.Description asChild>
          <div className="text-body text-text-secondary">{children}</div>
        </DialogPrimitive.Description>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
