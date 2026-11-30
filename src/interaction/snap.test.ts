import { describe, expect, it } from "vitest";
import {
  DISTANCE_EPSILON,
  findSnapCandidate,
  isOrientationAllowed,
  type SocketAnchor,
} from "./snap";
import type { SocketOccupancy } from "../types/circuit";

const EMPTY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };

const SOCKETS: readonly SocketAnchor[] = [
  { socketId: "gate_slot_1", position: [0, 0, 0], allowedYaw: 0 },
  { socketId: "gate_slot_2", position: [2, 0, 0], allowedYaw: 0 },
];

describe("findSnapCandidate (SDD 6.5)", () => {
  it("finds the closest compatible socket within radius", () => {
    const result = findSnapCandidate(0, [0.2, 0, 0], SOCKETS, EMPTY, "AND", 0.55);
    expect(result).not.toBeNull();
    expect(result!.socketId).toBe("gate_slot_1");
    expect(result!.compatible).toBe(true);
  });

  it("returns null when nothing is in range", () => {
    const result = findSnapCandidate(0, [1, 0, 1], SOCKETS, EMPTY, "AND", 0.55);
    expect(result).toBeNull();
  });

  it("rejects a wrong gate type even when geometrically close", () => {
    const result = findSnapCandidate(0, [0.2, 0, 0], SOCKETS, EMPTY, "XOR", 0.55);
    expect(result).not.toBeNull();
    expect(result!.compatible).toBe(false);
    expect(result!.reason).toBe("wrong-gate");
    expect(result!.socketId).toBe("gate_slot_1");
  });

  it("rejects an occupied socket", () => {
    const occupied: SocketOccupancy = { gate_slot_1: "AND", gate_slot_2: null };
    const result = findSnapCandidate(0, [0.2, 0, 0], SOCKETS, occupied, "AND", 0.55);
    expect(result!.compatible).toBe(false);
    expect(result!.reason).toBe("socket-occupied");
  });

  it("prefers the compatible socket over a closer incompatible one", () => {
    // AND at x=1.0: distance² to slot1 (0,0) = 1.0; to slot2 (2,0) = 1.0.
    // Both within radius 1.1, tie → but slot1 is compatible for AND, slot2 is not.
    const result = findSnapCandidate(0, [1.0, 0, 0], SOCKETS, EMPTY, "AND", 1.1);
    expect(result!.socketId).toBe("gate_slot_1");
    expect(result!.compatible).toBe(true);
  });

  it("breaks exact distance ties deterministically by socketId", () => {
    const tied: readonly SocketAnchor[] = [
      { socketId: "gate_slot_2", position: [1, 0, 0], allowedYaw: 0 },
      { socketId: "gate_slot_1", position: [1, 0, 0], allowedYaw: 0 },
    ];
    const result = findSnapCandidate(0, [1, 0, 0], tied, EMPTY, "AND", 0.5);
    expect(result!.socketId).toBe("gate_slot_1");
  });

  it("uses squared-distance comparison (radius semantics)", () => {
    // Distance 0.6 > radius 0.55 but 0.36 < 0.55² would wrongly match a
    // linear check. Squared check must correctly reject.
    const result = findSnapCandidate(0, [0.6, 0, 0], SOCKETS, EMPTY, "AND", 0.55);
    expect(result).toBeNull();
  });

  it("rejects a misoriented gate within tolerance rules", () => {
    const result = findSnapCandidate(Math.PI / 2, [0.2, 0, 0], SOCKETS, EMPTY, "AND", 0.55);
    expect(result!.compatible).toBe(false);
    expect(result!.reason).toBe("orientation");
  });

  it("DISTANCE_EPSILON is small and positive", () => {
    expect(DISTANCE_EPSILON).toBeGreaterThan(0);
    expect(DISTANCE_EPSILON).toBeLessThan(1e-3);
  });
});

describe("isOrientationAllowed", () => {
  it("accepts yaw within tolerance", () => {
    expect(isOrientationAllowed(0.1, 0)).toBe(true);
    expect(isOrientationAllowed(-0.1, 0)).toBe(true);
  });

  it("rejects yaw outside tolerance", () => {
    expect(isOrientationAllowed(Math.PI / 2, 0)).toBe(false);
  });

  it("handles wrap-around angles", () => {
    // 2π is equivalent to 0
    expect(isOrientationAllowed(2 * Math.PI - 0.1, 0)).toBe(true);
  });
});
