export interface ProgressIndicatorProps {
  /** 0–1; use `indeterminate` when total progress is unknown */
  value?: number;
  indeterminate?: boolean;
  /** Localized label announced to screen readers (e.g. "Loading…", "Step 2 of 4") */
  label: string;
  /** Show the label visually above the bar */
  showLabel?: boolean;
  className?: string;
}

/**
 * Horizontal progress bar. Percent progress is conveyed via the ARIA
 * progressbar role's value attributes; the visible label is optional since
 * space is tight on the AR workspace HUD.
 */
export function ProgressIndicator({
  value,
  indeterminate,
  label,
  showLabel = true,
  className = "",
}: ProgressIndicatorProps) {
  const pct = indeterminate ? undefined : Math.round(Math.min(1, Math.max(0, value ?? 0)) * 100);
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {showLabel ? <span className="text-caption text-text-secondary">{label}</span> : null}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={indeterminate ? undefined : 0}
        aria-valuemax={indeterminate ? undefined : 100}
        aria-valuenow={indeterminate ? undefined : pct}
        className="h-1.5 w-full overflow-hidden rounded-full border border-border bg-surface-raised"
      >
        <div
          className={`h-full rounded-full bg-primary transition-[width] duration-300 ${indeterminate ? "w-1/3 animate-pulse" : ""}`}
          style={pct !== undefined ? { width: `${pct}%` } : undefined}
        />
      </div>
    </div>
  );
}
