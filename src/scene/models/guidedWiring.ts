/**
 * Batch H04: automatically generated jumper wires for the guided AND → XOR
 * circuit. Endpoints are fixed breadboard holes in the same terminal strip
 * as the relevant chip/switch/LED lead (VISUAL ONLY — the breadboard does
 * not model hole connectivity).
 *
 * Each wire's signal is copied from the evaluator outputs the board already
 * receives (inputA, inputB, andOutput, finalOutput). Nothing here computes
 * a gate output (AGENTS.md hard rule 1).
 */
import { SOCKET_ANCHORS, SWITCH_A_POS, SWITCH_B_POS, LED_POS } from "../boardLayout";
import { BREADBOARD_TOP_Y } from "./componentSpecs";
import type { Vec3 } from "./wireCurve";

export interface GuidedSignals {
  inputA: 0 | 1;
  inputB: 0 | 1;
  andOutput: 0 | 1;
  finalOutput: 0 | 1;
}

export interface WireSpec {
  id: string;
  start: Vec3;
  end: Vec3;
  color: string;
  signal: 0 | 1;
}

export const WIRE_COLORS = {
  inputA: "#e8b400",
  inputB: "#1f9d55",
  andOutput: "#2f6fde",
  finalOutput: "#ef6c1a",
} as const;

/** Wire ends dip just below the surface so they read as plugged in. */
const HOLE_Y = BREADBOARD_TOP_Y - 0.008;

/** Switch output terminal: first hole column clear of the switch housing. */
const SWITCH_TERMINAL_DX = 0.15;

function hole(x: number, z: number): Vec3 {
  return [Math.round(x * 100) / 100, HOLE_Y, Math.round(z * 100) / 100];
}

export function guidedWires(signals: GuidedSignals): WireSpec[] {
  const slot1X = SOCKET_ANCHORS[0].position[0];
  const slot2X = SOCKET_ANCHORS[1].position[0];
  return [
    {
      id: "a-to-and",
      start: hole(SWITCH_A_POS[0] + SWITCH_TERMINAL_DX, 0.56),
      end: hole(slot1X - 0.2, 0.36),
      color: WIRE_COLORS.inputA,
      signal: signals.inputA,
    },
    {
      id: "b-to-and",
      start: hole(SWITCH_B_POS[0] + SWITCH_TERMINAL_DX, -0.56),
      end: hole(slot1X - 0.3, -0.36),
      color: WIRE_COLORS.inputB,
      signal: signals.inputB,
    },
    {
      id: "b-to-xor",
      start: hole(SWITCH_B_POS[0] + SWITCH_TERMINAL_DX + 0.1, -0.56),
      end: hole(slot2X - 0.3, -0.36),
      color: WIRE_COLORS.inputB,
      signal: signals.inputB,
    },
    {
      id: "and-to-xor",
      start: hole(slot1X + 0.3, 0.36),
      end: hole(slot2X - 0.2, 0.36),
      color: WIRE_COLORS.andOutput,
      signal: signals.andOutput,
    },
    {
      id: "xor-to-led",
      start: hole(slot2X + 0.3, 0.36),
      end: hole(LED_POS[0], 0.16),
      color: WIRE_COLORS.finalOutput,
      signal: signals.finalOutput,
    },
  ];
}
