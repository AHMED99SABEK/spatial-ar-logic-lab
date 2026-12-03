/**
 * Brand identity assets (Batch 3B §2) — lightweight inline SVG, token-based
 * colors, no external files. One visual vocabulary shared by every screen:
 *
 * The logo mark fuses spatial computing and logic electronics: an isometric
 * plane (the "spatial" floor, drawn in perspective) carrying a circuit
 * trace that ends in a glowing output node — a logic signal traveling
 * through space. Teal for the plane/trace, amber for the live node.
 *
 * All illustrations consume the semantic CSS custom properties so they
 * re-theme with light/dark automatically (currentColor for strokes).
 */

/** Semantic palette hooks (resolved per theme). */
const TEAL = "var(--color-primary)";
const GREEN = "var(--color-secondary-accent)";
const AMBER = "var(--color-accent-vivid)";
const GRAPHITE = "var(--color-text-secondary)";

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden className="shrink-0">
      {/* Isometric spatial plane */}
      <path
        d="M6 22 L20 14 L34 22 L20 30 Z"
        stroke={TEAL}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Perspective lines rising off the plane (spatial depth) */}
      <path d="M12 25 L14 17" stroke={TEAL} strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
      <path d="M28 25 L26 17" stroke={TEAL} strokeWidth="1.2" strokeLinecap="round" opacity="0.55" />
      {/* Circuit trace across the plane: input pad → via → trace */}
      <path
        d="M11 22.4 L17 19.4 M23 19.4 L29 22.4"
        stroke={GRAPHITE}
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.8"
      />
      <circle cx="20" cy="19.4" r="2" fill={GREEN} stroke="none" />
      {/* Output node above the plane — the "live signal" */}
      <circle cx="20" cy="9" r="3.2" fill={AMBER} stroke="none" />
      <path d="M20 12.2 V16.2" stroke={AMBER} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Wordmark lockup: mark + product name, used in headers. */
export function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <BrandMark size={compact ? 28 : 34} />
      <span className="flex flex-col">
        <span className="text-technical font-bold leading-none tracking-[0.08em] text-text-primary">
          SPATIAL AR
        </span>
        <span className="mt-1 text-technical font-bold leading-none tracking-[0.28em] text-primary">
          LOGIC LAB
        </span>
      </span>
    </span>
  );
}
