import { describe, expect, it } from "vitest";
import {
  clampComponentPosition,
  clampWorkspaceTransform,
  WORKSPACE_CLAMP_BOUNDS,
} from "./clamp";

describe("clampWorkspaceTransform (SDD 7.1 Gesture 3)", () => {
  it("clamps an out-of-range position into the usable range", () => {
    const result = clampWorkspaceTransform({
      position: [10, 10, 10],
      yaw: 0,
    });
    expect(result.position[0]).toBe(WORKSPACE_CLAMP_BOUNDS.x[1]);
    expect(result.position[1]).toBe(WORKSPACE_CLAMP_BOUNDS.y[1]);
    expect(result.position[2]).toBe(WORKSPACE_CLAMP_BOUNDS.z[1]);
  });

  it("clamps yaw rotation to safe bounds", () => {
    const result = clampWorkspaceTransform({
      position: [0, 0, -4],
      yaw: Math.PI,
    });
    expect(result.yaw).toBe(WORKSPACE_CLAMP_BOUNDS.yaw[1]);
  });

  it("leaves in-range transforms untouched", () => {
    const input = { position: [0.1, -0.8, -4] as [number, number, number], yaw: 0.05 };
    expect(clampWorkspaceTransform(input)).toEqual(input);
  });

  it("Batch A: home stays inside the clamp range (reset-to-home is a no-op)", () => {
    const home = { position: [0, -0.8, -4] as [number, number, number], yaw: 0 };
    expect(clampWorkspaceTransform(home)).toEqual(home);
  });

  it("keeps the board in front of the camera (z never positive)", () => {
    const result = clampWorkspaceTransform({ position: [0, 0, 5], yaw: 0 });
    expect(result.position[2]).toBeLessThan(0);
  });
});

describe("clampComponentPosition", () => {
  it("keeps the component near its drag plane", () => {
    const result = clampComponentPosition([0, 5, 0], 0.3);
    expect(result[1]).toBeLessThanOrEqual(0.3 + 3);
    expect(result[1]).toBeGreaterThanOrEqual(0.3 - 0.5);
  });

  it("bounds lateral drift", () => {
    const result = clampComponentPosition([100, 0, 0], 0);
    expect(Math.abs(result[0])).toBeLessThanOrEqual(6);
  });
});
