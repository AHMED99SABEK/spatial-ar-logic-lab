/**
 * Batch E01/E02 regression tests — hover state mapping and responsive
 * layout cancellation (hoverLayout.ts — pure, projection-free).
 *
 * Pins:
 *  - hover applies ONLY to idle gates (never inventory-locked, never a
 *    live interaction state)
  *  - hover never overrides grabbed, snap-ok/snap-bad, invalid-flash
 *  - the tray-arrangement threshold predicate (E02) fires exactly on a
 *    portrait↔landscape crossing and never on same-side jitter
 */

import { describe, expect, it } from "vitest";
import {
  aspectCrossesTrayThreshold,
  gateStateWithHover,
  hoveredGateId,
} from "./hoverLayout";
import type { InteractionTarget } from "../types/interaction";

const comp = (id: string, state: Parameters<typeof gateStateWithHover>[1]) => ({
  id,
  state,
});

describe("E01 — hoveredGateId", () => {
  it("returns the hovered idle gate id", () => {
    const hover: InteractionTarget = { kind: "component", id: "inventory-AND" };
    expect(hoveredGateId(hover, [comp("inventory-AND", "idle")])).toBe("inventory-AND");
  });

  it("returns null for a non-component hover target (workspace handle)", () => {
    const hover: InteractionTarget = {
      kind: "workspace-handle",
      id: "workspace-perimeter",
    };
    expect(hoveredGateId(hover, [comp("inventory-AND", "idle")])).toBeNull();
  });

  it("returns null when no component matches the hover id", () => {
    const hover: InteractionTarget = { kind: "component", id: "ghost" };
    expect(hoveredGateId(hover, [comp("inventory-AND", "idle")])).toBeNull();
  });

  it("does NOT hover an inventory-locked (not-yet-unlocked) chip", () => {
    const hover: InteractionTarget = { kind: "component", id: "inventory-XOR" };
    expect(hoveredGateId(hover, [comp("inventory-XOR", "inventory-locked")])).toBeNull();
  });

  it("returns null for a null hover target", () => {
    expect(hoveredGateId(null, [comp("inventory-AND", "idle")])).toBeNull();
  });
});

describe("E01 — gateStateWithHover", () => {
  it("applies hover to an idle gate", () => {
    expect(gateStateWithHover("g1", "idle", "g1")).toBe("hover");
  });

  it("does NOT apply hover to another gate's id", () => {
    expect(gateStateWithHover("g2", "idle", "g1")).toBe("idle");
  });

  it("live interaction states always win over hover", () => {
    const hover = "g1";
    for (const live of ["grabbed", "snap-ok", "snap-bad", "invalid-flash"] as const) {
      expect(gateStateWithHover("g1", live, hover)).toBe(live);
    }
  });

  it("hover does not disturb locked or inventory-locked states", () => {
    expect(gateStateWithHover("g1", "locked", "g1")).toBe("locked");
    expect(gateStateWithHover("g1", "inventory-locked", "g1")).toBe("inventory-locked");
  });
});

describe("E02 — tray threshold crossing (aspect flip)", () => {
  const THRESHOLD = 0.75;

  it("fires when crossing portrait → landscape", () => {
    expect(aspectCrossesTrayThreshold(0.5, 1.2, THRESHOLD)).toBe(true);
  });

  it("fires when crossing landscape → portrait", () => {
    expect(aspectCrossesTrayThreshold(1.2, 0.5, THRESHOLD)).toBe(true);
  });

  it("does NOT fire for same-side jitter (resize within one arrangement)", () => {
    expect(aspectCrossesTrayThreshold(0.55, 0.6, THRESHOLD)).toBe(false);
    expect(aspectCrossesTrayThreshold(1.1, 1.4, THRESHOLD)).toBe(false);
    expect(aspectCrossesTrayThreshold(0.74, 0.76, THRESHOLD)).toBe(true); // exact edge crosses
  });

  it("never fires for unknown initial aspect (0 = first paint)", () => {
    expect(aspectCrossesTrayThreshold(0, 1.2, THRESHOLD)).toBe(false);
    expect(aspectCrossesTrayThreshold(1.2, 0, THRESHOLD)).toBe(false);
  });
});
