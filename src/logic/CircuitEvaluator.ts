/**
 * CircuitEvaluator — Member 4 (stub-level implementation, tests to follow in
 * src/logic per the frozen contract). Delegates to the single authoritative
 * reference implementation in src/types/circuit.ts; nobody recalculates.
 */

import {
  evaluateCircuit,
  type CircuitInputs,
  type CircuitResult,
} from "../types/circuit";

export { evaluateCircuit };
export type { CircuitInputs, CircuitResult };

/** Full truth table, computed via the evaluator (acceptance source). */
export const TRUTH_TABLE: ReadonlyArray<
  CircuitInputs & CircuitResult
> = [0, 1].flatMap((a) =>
  [0, 1].map((b) => ({ a: a as 0 | 1, b: b as 0 | 1, ...evaluateCircuit({ a: a as 0 | 1, b: b as 0 | 1 }) }))
);
