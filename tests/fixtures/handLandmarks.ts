import { Landmark } from "../../src/vision/HandPostureMath";

/**
 * Synthetic 21-landmark hand fixtures for deterministic gesture tests.
 * Coordinates are normalized [0,1], y down — same space MediaPipe reports.
 *
 * A simple "flat hand": wrist at bottom center, MCPs above it, pinchable
 * thumb/index tips. Pinch amount is controlled by moving thumb tip toward or
 * away from index tip.
 */

const WRIST = { x: 0.5, y: 0.9, z: 0 };
const MCP_ROW = [0.35, 0.55, 0.75, 0.62]; // index, middle, ring, pinky MCP x offsets around 0.5
const MCP_Y = 0.7;

function baseHand(thumbTip: Landmark, indexTip: Landmark): Landmark[] {
  const lms: Landmark[] = new Array(21).fill(null).map(() => ({ x: 0.5, y: 0.8, z: 0 }));
  lms[0] = { ...WRIST };
  lms[1] = { x: 0.45, y: 0.85, z: 0 }; // thumb CMC
  lms[2] = { x: 0.42, y: 0.8, z: 0 }; // thumb MCP
  lms[3] = { x: 0.4, y: 0.76, z: 0 }; // thumb IP
  lms[4] = { ...thumbTip }; // thumb tip
  lms[5] = { x: 0.5 + MCP_ROW[0] - 0.5, y: MCP_Y, z: 0 }; // index MCP
  lms[6] = { x: 0.5 + MCP_ROW[0] - 0.5, y: MCP_Y - 0.08, z: 0 }; // index PIP
  lms[7] = { x: 0.5 + MCP_ROW[0] - 0.5, y: MCP_Y - 0.14, z: 0 }; // index DIP
  lms[8] = { ...indexTip }; // index tip
  lms[9] = { x: 0.5, y: MCP_Y, z: 0 }; // middle MCP (palm-scale reference)
  lms[10] = { x: 0.5, y: MCP_Y - 0.08, z: 0 };
  lms[11] = { x: 0.5, y: MCP_Y - 0.14, z: 0 };
  lms[12] = { x: 0.5, y: MCP_Y - 0.2, z: 0 };
  lms[13] = { x: 0.5 + MCP_ROW[2] - 0.5, y: MCP_Y, z: 0 }; // ring MCP
  lms[14] = { x: 0.5 + MCP_ROW[2] - 0.5, y: MCP_Y - 0.08, z: 0 };
  lms[15] = { x: 0.5 + MCP_ROW[2] - 0.5, y: MCP_Y - 0.14, z: 0 };
  lms[16] = { x: 0.5 + MCP_ROW[2] - 0.5, y: MCP_Y - 0.2, z: 0 };
  lms[17] = { x: 0.5 + MCP_ROW[3] - 0.5, y: MCP_Y, z: 0 }; // pinky MCP
  lms[18] = { x: 0.5 + MCP_ROW[3] - 0.5, y: MCP_Y - 0.06, z: 0 };
  lms[19] = { x: 0.5 + MCP_ROW[3] - 0.5, y: MCP_Y - 0.1, z: 0 };
  lms[20] = { x: 0.5 + MCP_ROW[3] - 0.5, y: MCP_Y - 0.14, z: 0 };
  return lms;
}

/** Open hand: thumb tip far from index tip (pinch metric well above release). */
export function openHand(): Landmark[] {
  return baseHand({ x: 0.32, y: 0.74, z: 0 }, { x: 0.5, y: 0.62, z: 0 });
}

/** Pinched hand: thumb tip at index tip. */
export function pinchedHand(): Landmark[] {
  return baseHand({ x: 0.5, y: 0.6, z: 0 }, { x: 0.5, y: 0.6, z: 0 });
}

/**
 * Hand pinched at an arbitrary pointer position (moves whole hand so the
 * thumb/index midpoint lands at the requested normalized point).
 */
export function pinchedHandAt(x: number, y: number): Landmark[] {
  const lms = pinchedHand();
  const dx = x - 0.5;
  const dy = y - 0.6;
  return lms.map((lm) => ({ x: lm.x + dx, y: lm.y + dy, z: lm.z }));
}

/** Hand pinched then twisted: whole hand rotated about wrist in-plane. */
export function rotatedPinchedHand(angleRadians: number): Landmark[] {
  const lms = pinchedHand();
  const cos = Math.cos(angleRadians);
  const sin = Math.sin(angleRadians);
  return lms.map((lm) => {
    const dx = lm.x - WRIST.x;
    const dy = lm.y - WRIST.y;
    return {
      x: WRIST.x + dx * cos - dy * sin,
      y: WRIST.y + dx * sin + dy * cos,
      z: lm.z,
    };
  });
}

/** Degenerate hand: wrist, index MCP, pinky MCP collinear -> palm basis must be rejected. */
export function degenerateCollinearHand(): Landmark[] {
  const lms = openHand();
  for (const i of [5, 9, 17]) {
    lms[i] = { x: lms[i].x, y: lms[0].y + (lms[i].x - lms[0].x), z: 0 };
  }
  return lms;
}

/** Noisy version of a pinched hand: adds reproducible pseudo-random jitter. */
export function noisyPinchedHand(seed: number, frames: number): Landmark[][] {
  let s = seed;
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const out: Landmark[][] = [];
  for (let f = 0; f < frames; f++) {
    const jitter = () => (rand() - 0.5) * 0.01;
    out.push(pinchedHand().map((lm) => ({ x: lm.x + jitter(), y: lm.y + jitter(), z: lm.z })));
  }
  return out;
}
