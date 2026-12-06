/**
 * Batch H: single source of truth for the procedural component models.
 *
 * IMPORTANT — educational abstraction: the seven logic models are
 * ABSTRACT EDUCATIONAL LOGIC MODULES. They are drawn as a generic 14-pin
 * DIP package for realism, but the pins do NOT reproduce any physical IC
 * pinout (e.g. a 74HC08 carries four AND gates with power on pins 7/14).
 * Each module represents exactly ONE gate; its inputs/outputs are the
 * module's logical ports, not specific physical pins.
 *
 * All values are in board-local scene units. Dimensions are chosen so the
 * visible geometry stays INSIDE the existing interaction hitboxes (tested
 * in componentSpecs.test.ts).
 */
import { BOARD, GATE_SIZE, SWITCH_HITBOX } from "../boardLayout";

/** The seven basic gates the procedural library can render (Free Lab, Batch I). */
export const LOGIC_MODEL_TYPES = ["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR"] as const;
export type LogicModelType = (typeof LOGIC_MODEL_TYPES)[number];

/** Boolean expression printed on the module (educational marking). */
export const LOGIC_EXPRESSION: Readonly<Record<LogicModelType, string>> = {
  AND: "Y = A·B",
  OR: "Y = A+B",
  NOT: "Y = ¬A",
  NAND: "Y = ¬(A·B)",
  NOR: "Y = ¬(A+B)",
  XOR: "Y = A⊕B",
  XNOR: "Y = ¬(A⊕B)",
};

/** Number of logical inputs per module (NOT is the only single-input gate). */
export const LOGIC_INPUT_COUNT: Readonly<Record<LogicModelType, 1 | 2>> = {
  AND: 2, OR: 2, NOT: 1, NAND: 2, NOR: 2, XOR: 2, XNOR: 2,
};

/** Top surface of the breadboard in board-local Y (board geometry). */
export const BREADBOARD_TOP_Y = BOARD.thickness / 2 + 0.025;

/** Socket anchor height above the board plane (boardLayout SOCKET_ANCHORS). */
const SOCKET_ANCHOR_Y = BOARD.thickness / 2 + 0.18;

/** Breadboard hole pitch (columns and rows). */
export const HOLE_PITCH = 0.1;

/**
 * Generic DIP-14 package. Origin = the gate's interaction origin (socket
 * anchor). When seated in a socket the pin tips touch the breadboard top.
 */
export const DIP = {
  pinsPerSide: 7,
  pinPitch: HOLE_PITCH,
  body: { width: 0.7, height: 0.085, depth: 0.24, radius: 0.012 },
  /** Body bottom (gate-local Y): stand-off above the board, like a real DIP. */
  bodyBottomY: BREADBOARD_TOP_Y - SOCKET_ANCHOR_Y + 0.05,
  /** Pin tip (gate-local Y): touches the breadboard surface when seated. */
  pinTipY: BREADBOARD_TOP_Y - SOCKET_ANCHOR_Y,
  /** Pin rows sit on breadboard rows e/f (straddling the centre channel). */
  pinRowZ: 0.16,
  pinWidth: 0.026,
  pinThickness: 0.012,
} as const;

/** X positions of one pin row (centred on the package). */
export function dipPinXs(): number[] {
  const n = DIP.pinsPerSide;
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * DIP.pinPitch);
}

/** Visible bounds of a logic module (gate-local), excluding its name tag. */
export function dipVisualBounds(): { min: [number, number, number]; max: [number, number, number] } {
  const halfX = DIP.body.width / 2;
  const halfZ = DIP.pinRowZ + DIP.pinWidth;
  return {
    min: [-halfX, DIP.pinTipY, -halfZ],
    max: [halfX, DIP.bodyBottomY + DIP.body.height, halfZ],
  };
}

/** Gate interaction hitbox (GateModule) — must contain the visible model. */
export const GATE_HITBOX = {
  width: GATE_SIZE.width + 0.5,
  height: GATE_SIZE.height + 0.45,
  depth: GATE_SIZE.depth + 0.4,
} as const;

/**
 * Toggle switch (SPDT bat-handle style). Origin = switch position on the
 * board plane (y = 0, matching SWITCH_A_POS / SWITCH_B_POS).
 */
export const TOGGLE = {
  housing: { width: 0.24, height: 0.07, depth: 0.17, y: BREADBOARD_TOP_Y },
  bushing: { radius: 0.034, height: 0.03 },
  /** Chrome lever with a coloured cap (cap centre at the lever tip). */
  bat: { length: 0.08, baseRadius: 0.014, tipRadius: 0.009, capRadius: 0.02 },
  /** Bat throw (radians, around Z): +ON leans one way, OFF the other. */
  throw: 0.44,
} as const;

/** Highest point the toggle bat can reach (board-local Y). */
export function toggleTopY(): number {
  const pivotY = TOGGLE.housing.y + TOGGLE.housing.height + TOGGLE.bushing.height;
  return pivotY + Math.cos(TOGGLE.throw) * (TOGGLE.bat.length + TOGGLE.bat.capRadius);
}

/** The switch hit area spans y ∈ [0.15 ± height/2] (CircuitBoard). */
export const SWITCH_HITBOX_Y = { min: 0.15 - SWITCH_HITBOX.height / 2, max: 0.15 + SWITCH_HITBOX.height / 2 } as const;

/** 5 mm-style LED. Origin = LED position on the board plane. */
export const LED = {
  domeRadius: 0.058,
  bodyHeight: 0.07,
  flangeRadius: 0.068,
  flangeHeight: 0.014,
  /** Visible lead length above the board (leads continue into holes). */
  leadStandoff: 0.05,
  leadRadius: 0.007,
  leadSpacing: 0.05,
} as const;

export type LedColor = "red" | "green" | "yellow" | "blue";

export const LED_COLORS: Readonly<Record<LedColor, { off: string; on: string; glow: string }>> = {
  red: { off: "#5c1515", on: "#ff3b30", glow: "#ff6a5f" },
  green: { off: "#174a26", on: "#34d058", glow: "#7cf29a" },
  yellow: { off: "#5a4a10", on: "#ffd60a", glow: "#ffe766" },
  blue: { off: "#142d5c", on: "#3b82f6", glow: "#8ab4ff" },
};

/**
 * LED visual state from the circuit evaluator's output bit. The LED NEVER
 * computes logic itself (AGENTS.md hard rule 1) — it only maps 0/1.
 */
export function ledVisual(output: 0 | 1, color: LedColor): {
  on: boolean;
  domeColor: string;
  emissiveIntensity: number;
  glowOpacity: number;
  /** Opacity of the light pool cast on the board (no real light source). */
  poolOpacity: number;
} {
  const palette = LED_COLORS[color];
  return output === 1
    ? { on: true, domeColor: palette.on, emissiveIntensity: 2.2, glowOpacity: 0.6, poolOpacity: 0.45 }
    : { on: false, domeColor: palette.off, emissiveIntensity: 0, glowOpacity: 0, poolOpacity: 0 };
}
