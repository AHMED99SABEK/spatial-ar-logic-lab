import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: the icon has no text, so screen readers need an explicit label. */
  "aria-label": string;
  /** Lucide icon or any ReactNode rendered as the button content */
  children: ReactNode;
  variant?: "secondary" | "ghost";
}

const variantClasses = {
  secondary:
    "bg-surface text-text-primary border border-border-strong/70 hover:bg-surface-raised hover:border-border-strong active:bg-surface-hover",
  ghost: "bg-transparent text-text-primary hover:bg-surface-raised active:bg-surface-hover",
};

/**
 * Square icon-only action button. The single required `aria-label` prop is the
 * accessibility contract — an unlabeled icon button is unusable with a screen
 * reader. Always pass a localized label from the i18n layer.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton({ variant = "secondary", className = "", children, ...rest }, ref) {
    return (
      <button
        ref={ref}
        className={`inline-flex size-11 shrink-0 items-center justify-center rounded-md
          transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
          disabled:opacity-50 disabled:pointer-events-none
          ${variantClasses[variant]} ${className}`}
        {...rest}
      >
        {children}
      </button>
    );
  }
);
