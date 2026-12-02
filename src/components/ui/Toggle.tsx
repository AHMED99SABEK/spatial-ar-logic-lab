import { useId } from "react";

export interface ToggleProps {
  /** Controlled on/off state */
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Localized visible label; doubles as the accessible name */
  label: string;
  disabled?: boolean;
}

/**
 * Switch control (Radix-free on purpose: a native checkbox styled as a switch
 * needs no extra dependency and is fully keyboard/screen-reader accessible —
 * Space toggles, label click toggles, form integration free).
 */
export function Toggle({ checked, onCheckedChange, label, disabled }: ToggleProps) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-body text-text-primary">
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition-colors
          focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
          disabled:opacity-50 ${checked ? "bg-primary" : "bg-border-strong"}`}
      >
        <span
          aria-hidden
          className={`mx-1 size-6 rounded-full bg-surface shadow-elevation-1 transition-transform
            ${checked ? "translate-x-6" : "translate-x-0"}`}
        />
      </button>
    </div>
  );
}
