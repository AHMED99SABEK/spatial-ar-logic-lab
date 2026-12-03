import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
type ButtonSize = "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon (lucide-react component) */
  icon?: ReactNode;
  /** Full-width button (mobile-primary actions) */
  block?: boolean;
  loading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-on-primary hover:bg-primary-strong active:bg-primary-strong shadow-elevation-1",
  secondary:
    "bg-surface text-text-primary border border-border-strong/70 hover:bg-surface-raised hover:border-border-strong active:bg-surface-hover",
  ghost: "bg-transparent text-primary hover:bg-primary-soft active:bg-primary-soft",
  danger:
    "bg-danger text-white hover:brightness-110 active:brightness-110 shadow-elevation-1",
};

const sizeClasses: Record<ButtonSize, string> = {
  // 44px min height = comfortable touch target (iOS HIG baseline)
  md: "min-h-11 px-4 text-body gap-2",
  lg: "min-h-12 px-5 text-body-lg gap-2",
};

/**
 * Primary action control. Touch-first: every size keeps a >=44px target.
 * Content is provided by the caller — pass already-localized strings.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { variant = "primary", size = "md", icon, block, loading, className = "", children, disabled, ...rest },
    ref
  ) {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={`inline-flex items-center justify-center rounded-md font-medium select-none
          transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
          disabled:opacity-50 disabled:pointer-events-none
          ${variantClasses[variant]} ${sizeClasses[size]} ${block ? "w-full" : ""} ${className}`}
        {...rest}
      >
        {loading ? (
          <span
            aria-hidden
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        ) : (
          icon
        )}
        {children}
      </button>
    );
  }
);
