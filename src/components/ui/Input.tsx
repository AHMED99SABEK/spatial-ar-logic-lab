import { forwardRef, useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  /** Localized field label; rendered above the input and wired via htmlFor */
  label: string;
  /** Optional supporting text (hint or error message) */
  hint?: ReactNode;
  invalid?: boolean;
}

/**
 * Text input with an always-visible label. The label is required rather than
 * optional: a placeholder alone is not an accessible name.
 */
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, invalid, className = "", ...rest },
  ref
) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-caption font-medium text-text-primary">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={hint ? hintId : undefined}
        className={`min-h-11 rounded-md border bg-surface px-3 text-body text-text-primary
          shadow-elevation-1 transition-colors
          placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-primary
          disabled:opacity-50
          ${invalid ? "border-danger" : "border-border-strong/60"} ${className}`}
        {...rest}
      />
      {hint ? (
        <p id={hintId} className={invalid ? "text-caption text-danger" : "text-caption text-text-secondary"}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});
