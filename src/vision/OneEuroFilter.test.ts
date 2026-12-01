import { describe, expect, it } from "vitest";
import { OneEuroFilter, OneEuroFilter2D } from "./OneEuroFilter";

describe("OneEuroFilter", () => {
  it("passes a constant signal through unchanged after settling", () => {
    const f = new OneEuroFilter({ freq: 20 });
    let out = 0;
    for (let i = 0; i < 30; i++) {
      out = f.filter(0.5, i / 20);
    }
    expect(out).toBeCloseTo(0.5, 3);
  });

  it("suppresses jitter on a noisy static signal", () => {
    const f = new OneEuroFilter();
    const raw = [0.502, 0.498, 0.503, 0.499, 0.501, 0.5, 0.497, 0.502];
    let min = Infinity;
    let max = -Infinity;
    raw.forEach((v, i) => {
      const out = f.filter(v, i / 20);
      min = Math.min(min, out);
      max = Math.max(max, out);
    });
    // Filtered range should be tighter than raw range (0.006).
    expect(max - min).toBeLessThan(0.006);
  });

  it("tracks fast motion with limited lag", () => {
    const f = new OneEuroFilter({ minCutoff: 1.0, beta: 0.2 });
    let out = 0;
    for (let i = 0; i < 40; i++) {
      out = f.filter(Math.min(1, i / 10), i / 20);
    }
    expect(out).toBeCloseTo(1.0, 1);
  });

  it("reset clears history so the next sample initializes from it", () => {
    const f = new OneEuroFilter();
    f.filter(0.2, 0);
    f.reset();
    expect(f.filter(0.9, 1)).toBeCloseTo(0.9, 3);
  });
});

describe("OneEuroFilter2D", () => {
  it("filters x and y independently", () => {
    const f = new OneEuroFilter2D();
    let last = { x: 0, y: 0 };
    for (let i = 0; i < 20; i++) {
      last = f.filter(0.4, 0.6, i / 20);
    }
    expect(last.x).toBeCloseTo(0.4, 3);
    expect(last.y).toBeCloseTo(0.6, 3);
  });

  it("reset clears both axes", () => {
    const f = new OneEuroFilter2D();
    f.filter(0.4, 0.6, 0);
    f.reset();
    const out = f.filter(0.9, 0.1, 0.05);
    expect(out.x).toBeCloseTo(0.9, 3);
    expect(out.y).toBeCloseTo(0.1, 3);
  });
});
