import { describe, expect, it } from "vitest";
import {
  evaluateCircuit,
  REQUIRED_GATE_PLACEMENTS,
} from "../types/circuit";

describe("evaluateCircuit — authoritative truth table (SDD 8.2)", () => {
  it.each([
    { a: 0, b: 0, andOutput: 0, finalOutput: 0 },
    { a: 0, b: 1, andOutput: 0, finalOutput: 1 },
    { a: 1, b: 0, andOutput: 0, finalOutput: 0 },
    { a: 1, b: 1, andOutput: 1, finalOutput: 0 },
  ] as const)(
    "A=$a B=$b → AND=$andOutput Y=$finalOutput",
    ({ a, b, andOutput, finalOutput }) => {
      expect(evaluateCircuit({ a, b })).toEqual({ andOutput, finalOutput });
    }
  );
});

describe("required gate placements (SDD 8.4)", () => {
  it("slot 1 requires AND and slot 2 requires XOR", () => {
    expect(REQUIRED_GATE_PLACEMENTS.gate_slot_1).toBe("AND");
    expect(REQUIRED_GATE_PLACEMENTS.gate_slot_2).toBe("XOR");
  });
});
