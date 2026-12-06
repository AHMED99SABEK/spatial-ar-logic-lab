import { describe, expect, it } from "vitest";
import { DWELL_IDLE, POINT_DWELL_MS, POINT_GRACE_MS, isPointingPose, pointingTip, stepDwell, type DwellState } from "./pointGesture";

type P = { x: number; y: number; z: number };

/**
 * Synthetic right hand, wrist at (0.5, 0.8), fingers pointing up (−y),
 * palm length 0.1. `extended[f]` straightens finger f (0 = thumb … 4 = pinky).
 */
function hand(extended: [boolean, boolean, boolean, boolean, boolean], thumbOnIndex = false): P[] {
  const W = { x: 0.5, y: 0.8, z: 0 };
  const pts: P[] = [W];
  // Thumb: out to the side.
  const thumbDir = extended[0] ? { x: -1, y: -0.6 } : { x: -0.4, y: -0.5 };
  for (let j = 1; j <= 4; j++) pts.push({ x: W.x + thumbDir.x * 0.03 * j, y: W.y + thumbDir.y * 0.03 * j, z: 0 });
  const xs = [-0.03, 0, 0.025, 0.05];
  xs.forEach((dx, f) => {
    const mcp = { x: W.x + dx, y: W.y - 0.1 };
    pts.push({ ...mcp, z: 0 });
    for (let j = 1; j <= 3; j++) {
      // Extended: continue upward. Curled: fold back toward the wrist.
      const y = extended[f + 1] ? mcp.y - 0.035 * j : mcp.y - 0.02 + 0.02 * j;
      pts.push({ x: mcp.x, y, z: 0 });
    }
  });
  if (thumbOnIndex) pts[4] = { ...pts[8] };
  return pts;
}

describe("pointing pose", () => {
  it("accepts an extended index with the other fingers curled", () => {
    expect(isPointingPose(hand([true, true, false, false, false]))).toBe(true);
    expect(isPointingPose(hand([false, true, false, false, false]))).toBe(true);
  });

  it("rejects an open hand, a fist, a peace sign and a pinch", () => {
    expect(isPointingPose(hand([true, true, true, true, true]))).toBe(false);
    expect(isPointingPose(hand([false, false, false, false, false]))).toBe(false);
    expect(isPointingPose(hand([false, true, true, false, false]))).toBe(false);
    expect(isPointingPose(hand([false, true, false, false, false], true))).toBe(false);
  });

  it("rejects missing, incomplete or degenerate hands", () => {
    expect(isPointingPose(null)).toBe(false);
    expect(isPointingPose(hand([false, true, false, false, false]).slice(0, 20))).toBe(false);
    const flat = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    expect(isPointingPose(flat)).toBe(false);
  });

  it("is independent of the hand's distance from the camera", () => {
    const small = hand([false, true, false, false, false]).map((p) => ({ x: 0.5 + (p.x - 0.5) * 0.4, y: 0.8 + (p.y - 0.8) * 0.4, z: 0 }));
    expect(isPointingPose(small)).toBe(true);
  });

  it("aims with the index fingertip", () => {
    const h = hand([false, true, false, false, false]);
    expect(pointingTip(h)).toEqual({ x: h[8].x, y: h[8].y });
  });
});

describe("dwell to inspect", () => {
  const run = (hits: [string | null, number][]) => {
    let state: DwellState = DWELL_IDLE;
    const inspected: string[] = [];
    let last = stepDwell(state, null, 0);
    for (const [id, t] of hits) {
      last = stepDwell(state, id, t);
      state = last.state;
      if (last.inspect) inspected.push(last.inspect);
    }
    return { inspected, last };
  };

  it("inspects once after a steady point and reports progress", () => {
    const mid = run([["xor", 0], ["xor", 150], ["xor", 300], ["xor", POINT_DWELL_MS / 2]]);
    expect(mid.inspected).toEqual([]);
    expect(mid.last.progress).toBeCloseTo(0.5);
    const done = run([["xor", 0], ["xor", 150], ["xor", 300], ["xor", 450], ["xor", 600], ["xor", POINT_DWELL_MS], ["xor", POINT_DWELL_MS + 100]]);
    expect(done.inspected).toEqual(["xor"]);
    expect(done.last.progress).toBe(1);
  });

  it("restarts when the aim moves to another part", () => {
    const r = run([["xor", 0], ["xor", 150], ["xor", 300], ["xor", 450], ["and", 600], ["and", 750], ["and", 900]]);
    expect(r.inspected).toEqual([]);
    expect(r.last.pointedId).toBe("and");
  });

  it("tolerates a short dropout but resets after the grace period", () => {
    const keep = run([["xor", 0], ["xor", 150], ["xor", 300], [null, 300 + POINT_GRACE_MS - 10], ["xor", 450], ["xor", 600], ["xor", POINT_DWELL_MS]]);
    expect(keep.inspected).toEqual(["xor"]);
    const lost = run([["xor", 0], ["xor", 150], ["xor", 300], [null, 300 + POINT_GRACE_MS + 10]]);
    expect(lost.last.pointedId).toBeNull();
    expect(lost.last.state).toEqual(DWELL_IDLE);
  });

  it("needs the learner to point away before asking again", () => {
    const steady = [0, 150, 300, 450, 600, 700, 850, 1000, 1150, 1300, 1450, 1600].map((t) => ["xor", t] as [string, number]);
    expect(run(steady).inspected).toEqual(["xor"]);
    const again = run([...steady, [null, 2000], ["xor", 2100], ["xor", 2250], ["xor", 2400], ["xor", 2550], ["xor", 2700], ["xor", 2850]]);
    expect(again.inspected).toEqual(["xor", "xor"]);
  });

  it("treats a long gap between sightings of the same part as a new point", () => {
    const r = run([["xor", 0], ["xor", 150], ["xor", 150 + POINT_GRACE_MS + 50], ["xor", 700]]);
    expect(r.inspected).toEqual([]);
  });
});
