import { Check, Lock } from "lucide-react";
import { useT } from "../../i18n";
import type { GateType } from "../../types/circuit";
import { highlightInventoryGate } from "./lessonFlow";
import type { RefObject } from "react";

/**
 * Electronic-chip tile for the compact component tray (Batch 3A §7).
 *
 * The gate is drawn as a small DIP-style chip: an outline body with pins on
 * both sides and the gate symbol (D-shape / lens shape) inside — the same
 * vocabulary as schematic diagrams, not a generic app icon.
 *
 * Batch B05: the ICs are PRE-POPULATED in the 3D virtual tray, so the tile
 * no longer spawns a copy — pressing it asks the scene to SELECT/reveal the
 * existing instance (amber pulse). If the valid unplaced instance is
 * missing, the scene may restore exactly one. States derive from store
 * socket occupancy only:
 *  - placed: the gate's socket is filled (circuit-green, checked)
 *  - available: grab the chip in the tray (teal highlight — primary action)
 *  - locked: the other gate is still pending (muted, lock icon, explains)
 */
function ChipGlyph({ gate, state }: { gate: GateType; state: "placed" | "available" | "locked" }) {
  const stroke =
    state === "placed" ? "var(--color-success)" : state === "available" ? "var(--color-primary)" : "var(--color-overlay-text-secondary)";
  const pin = state === "locked" ? "var(--color-overlay-border)" : stroke;
  return (
    <svg viewBox="0 0 44 32" className="h-8 w-11 shrink-0" aria-hidden focusable="false">
      {/* pins */}
      {[7, 15, 23].map((y) => (
        <g key={y}>
          <line x1="1" y1={y} x2="7" y2={y} stroke={pin} strokeWidth="2" />
          <line x1="33" y1={y} x2="39" y2={y} stroke={pin} strokeWidth="2" />
        </g>
      ))}
      {/* body */}
      <rect x="7" y="3" width="26" height="26" rx="4" fill="none" stroke={stroke} strokeWidth="2" />
      {/* notch */}
      <path d="M 16 3 a 4.5 4.5 0 0 0 9 0" fill="none" stroke={stroke} strokeWidth="2" />
      {/* gate symbol: D (AND) or lens (XOR) with inputs and output */}
      {gate === "AND" ? (
        <path d="M 15 12 h 5 a 5.5 5.5 0 0 1 0 11 h -5 z" fill="none" stroke={stroke} strokeWidth="1.8" />
      ) : (
        <g>
          <path d="M 16 12.5 h 4 a 5 5 0 0 1 0 10 h -4 z" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M 14 12.5 q 3 5 0 10" fill="none" stroke={stroke} strokeWidth="1.4" />
        </g>
      )}
    </svg>
  );
}

export function GateTile({
  gateType,
  placed,
  available,
  canvasHostRef,
}: {
  gateType: GateType;
  /** The gate's required socket is filled. */
  placed: boolean;
  /** Spawn is permitted now (lesson order + not yet placed). */
  available: boolean;
  canvasHostRef: RefObject<HTMLElement | null>;
}) {
  const t = useT();
  const state: "placed" | "available" | "locked" = placed ? "placed" : available ? "available" : "locked";
  const key = gateType === "AND" ? "and" : "xor";
  const stateLabel = placed
    ? t("workspace.gatePlaced")
    : available
      ? t("workspace.gateReady")
      : t("workspace.gateLocked");

  return (
    <button
      // B05: always clickable (also when placed/locked) — the press asks the
      // scene to SELECT the existing instance / explain the state; it can
      // never mint a duplicate copy.
      onClick={() => highlightInventoryGate(canvasHostRef.current, gateType)}
      aria-label={`${t(`workspace.hud.gateName.${key}`)} — ${stateLabel}`}
      className={`group flex min-h-16 flex-1 items-center gap-2.5 rounded-md border px-2.5 py-2 text-left
        transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2
        ${
          state === "placed"
            ? "border-success/40 bg-success-soft/70"
            : state === "available"
              ? "border-primary/60 bg-primary-soft shadow-elevation-1 hover:brightness-[0.98] active:brightness-95"
              : "border-overlay-border bg-transparent opacity-70"
        }`}
    >
      <ChipGlyph gate={gateType} state={state} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={`text-technical font-bold uppercase tracking-widest ${
            state === "placed" ? "text-success" : state === "available" ? "text-primary" : "text-overlay-text-secondary"
          }`}
        >
          {t(`workspace.hud.gateSymbol.${key}`)}
        </span>
        <span className="text-[11px] leading-snug text-overlay-text-secondary">
          {placed && <Check className="mr-0.5 inline size-3 -translate-y-px text-success" aria-hidden />}
          {!placed && !available && <Lock className="mr-0.5 inline size-3 -translate-y-px" aria-hidden />}
          {stateLabel}
        </span>
      </span>
    </button>
  );
}
