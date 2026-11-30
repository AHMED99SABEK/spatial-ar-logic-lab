/**
 * Shared circuit types — FROZEN CONTRACT (see INTEGRATION_CONTRACTS.md).
 * Owner: integration lead. Evaluator implementation: Member 4 (src/logic).
 * Renderer: Member 2 (src/scene). UI: Member 1 (src/components).
 */

export type Bit = 0 | 1;

export type GateType = "AND" | "XOR" | "OR" | "NOT";

/** Sockets on the Digital Logic Lab board. Stable semantic IDs (SDD 8.1). */
export type SocketId = "gate_slot_1" | "gate_slot_2";

export interface CircuitInputs {
  a: Bit;
  b: Bit;
}

export interface CircuitResult {
  andOutput: Bit;
  finalOutput: Bit;
}

/**
 * Authoritative evaluation: G1 = A AND B; Y = G1 XOR B.
 * Only Member 4's evaluator implements this; no other module recalculates it.
 */
export function evaluateCircuit(input: CircuitInputs): CircuitResult {
  const andOutput: Bit = (input.a & input.b) as Bit;
  const finalOutput: Bit = (andOutput ^ input.b) as Bit;
  return { andOutput, finalOutput };
}

/** Full wiring: which gate type must occupy which socket (SDD 8.4). */
export const REQUIRED_GATE_PLACEMENTS: Readonly<
  Record<SocketId, Extract<GateType, "AND" | "XOR">>
> = {
  gate_slot_1: "AND",
  gate_slot_2: "XOR",
};

/** Current occupancy of the board sockets (empty until a gate is locked in). */
export type SocketOccupancy = Record<SocketId, GateType | null>;
