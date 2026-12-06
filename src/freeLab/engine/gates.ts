/**
 * Batch I1 — gate truth functions for the Free Lab (owner: Member B).
 *
 * The ONLY place Free Lab gate outputs are defined. Separate from the
 * Guided Lab's `evaluateCircuit` (unchanged), which stays the single source
 * for the guided AND → XOR lesson.
 */
import type { Bit, FreeLabGateType, Signal } from "../contracts";

const not = (a: Bit): Bit => (a === 1 ? 0 : 1);

/** Boolean function of each gate on resolved bits. NOT ignores `b`. */
export const GATE_FUNCTIONS: Readonly<Record<FreeLabGateType, (a: Bit, b: Bit) => Bit>> = {
  AND: (a, b) => (a === 1 && b === 1 ? 1 : 0),
  OR: (a, b) => (a === 1 || b === 1 ? 1 : 0),
  NOT: (a) => not(a),
  NAND: (a, b) => not(a === 1 && b === 1 ? 1 : 0),
  NOR: (a, b) => not(a === 1 || b === 1 ? 1 : 0),
  XOR: (a, b) => (a !== b ? 1 : 0),
  XNOR: (a, b) => (a === b ? 1 : 0),
};

/**
 * Conservative gate output: if ANY required input is unresolved the output
 * is unresolved (`null`). A floating input is never read as 0.
 * `inputs` lists the gate's required inputs in port order (in1[, in2]).
 */
export function applyGate(type: FreeLabGateType, inputs: readonly Signal[]): Signal {
  const fn = GATE_FUNCTIONS[type];
  if (inputs.length === 0 || inputs.some((s) => s !== 0 && s !== 1)) return null;
  const a = inputs[0] as Bit;
  const b = (inputs.length > 1 ? inputs[1] : 0) as Bit;
  return fn(a, b);
}
