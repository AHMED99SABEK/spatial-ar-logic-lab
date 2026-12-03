/**
 * Realistic electronics palette — Member 2, Phase C (P0.03).
 * Single source for the restyled board/gate materials so the procedural
 * fallback and the TRELLIS.2 GLB skins share one visual language.
 * Replaces the arcade neon scheme: matte lab-bench electronics instead of
 * emissive glow. State feedback moves to outline + wording + subtle
 * emissive tints (SDD 19.9 readability beyond color).
 */

export const PCB = {
  /** Green carrier substrate under the breadboard. */
  color: "#246B45",
  roughness: 0.55,
  metalness: 0.1,
} as const;

export const BREADBOARD = {
  /** Ivory breadboard body. */
  color: "#F5F5F0",
  sideColor: "#E7E6DD",
  /** Hole grid + power rails drawn onto the top face (canvas texture). */
  holeColor: "#8f8d85",
  railPositive: "#B42318",
  railGround: "#1D4ED8",
  roughness: 0.75,
} as const;

export const IC = {
  /** Graphite DIP package (matches and-ic.glb / xor-ic.glb body). */
  body: "#202C32",
  /** Tin-silver leads (matches GLB pin material). */
  pins: "#B9C3C6",
  roughness: 0.68,
} as const;

export const TRACE = {
  /** Copper idle traces. */
  idle: "#9A7446",
  /** Teal active traces. */
  active: "#087F8C",
  /** Active traces get a mild emissive lift so state reads at distance —
   * deliberately far below the old arcade glow intensity. */
  activeEmissive: 0.35,
  roughness: 0.35,
  metalness: 0.85,
} as const;

export const STATE = {
  /** Amber objective: highlighted socket / snap hint / drop beacon. */
  amber: "#D99C35",
  /** Teal active: occupied socket, active trace. */
  teal: "#087F8C",
  /** Red invalid: rejected placement, invalid flash. */
  red: "#B42318",
  /** Neutral outline for idle sockets. */
  neutral: "#91A1B5",
  /** Label plate / text. */
  text: "#F1F5F9",
  labelChip: "#151F30",
} as const;

/** Gate body tints per visual state (emissive lift on the graphite body). */
export const GATE_STATE_TINT = {
  idle: { color: IC.body, emissive: 0.05 },
  hover: { color: "#2b3c45", emissive: 0.18 },
  grabbed: { color: "#2b3c45", emissive: 0.3 },
  "snap-ok": { color: STATE.teal, emissive: 0.55 },
  "snap-bad": { color: STATE.red, emissive: 0.55 },
  "invalid-flash": { color: STATE.red, emissive: 0.9 },
  locked: { color: STATE.teal, emissive: 0.2 },
} as const;

export type GateTintState = keyof typeof GATE_STATE_TINT;

/**
 * Q012 P1: neutral laboratory simulator surface shown when no camera feed
 * is available (touch-only fallback). Replaces the old dark radial-gradient
 * backdrop — warm-white/graphite bench tones compatible with Member 1's
 * UI, so the "no camera" state no longer reads as an error state.
 */
export const SIMULATOR_SURFACE = {
  /** Light lab bench base. */
  top: "#EDEAE2",
  /** Soft graphite vignette at the bottom edge (depth, not darkness). */
  bottom: "#5B6470",
} as const;
