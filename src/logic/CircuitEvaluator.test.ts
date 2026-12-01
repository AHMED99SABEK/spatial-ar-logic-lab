import { describe, expect, it, vi } from "vitest";
import {
  evaluateCircuit,
  TRUTH_TABLE,
} from "./CircuitEvaluator";
import * as authoritative from "../types/circuit";

/**
 * Expected values are defined independently here (hand-derived from
 * G1 = A AND B, Y = G1 XOR B, SDD 8.2) — never computed by the code
 * under test.
 */
const EXPECTED_TRUTH_TABLE: ReadonlyArray<
  { a: 0 | 1; b: 0 | 1; andOutput: 0 | 1; finalOutput: 0 | 1 }
> = [
  { a: 0, b: 0, andOutput: 0, finalOutput: 0 },
  { a: 0, b: 1, andOutput: 0, finalOutput: 1 },
  { a: 1, b: 0, andOutput: 0, finalOutput: 0 },
  { a: 1, b: 1, andOutput: 1, finalOutput: 0 },
];

describe("CircuitEvaluator — evaluateCircuit (SDD 8.2)", () => {
  it.each(EXPECTED_TRUTH_TABLE.map(({ a, b, andOutput, finalOutput }) => ({
    a,
    b,
    andOutput,
    finalOutput,
  })))(
    "A=$a B=$b → AND=$andOutput Y=$finalOutput",
    ({ a, b, andOutput, finalOutput }) => {
      expect(evaluateCircuit({ a, b })).toEqual({ andOutput, finalOutput });
    }
  );
});

describe("CircuitEvaluator — TRUTH_TABLE", () => {
  it("contains exactly the four expected rows in order", () => {
    expect(TRUTH_TABLE).toEqual(EXPECTED_TRUTH_TABLE);
  });
});

describe("CircuitEvaluator — delegation (frozen contract)", () => {
  it("delegates to the authoritative evaluateCircuit, not a reimplementation", () => {
    const spy = vi.spyOn(authoritative, "evaluateCircuit");
    evaluateCircuit({ a: 1, b: 0 });
    expect(spy).toHaveBeenCalledOnce();
    expect(spy).toHaveBeenCalledWith({ a: 1, b: 0 });
    spy.mockRestore();
  });
});
