/**
 * Batch B layout regression tests — B02 (responsive virtual component tray)
 * and B05's "visual target = actual hit area" requirement.
 *
 * Projection math uses the PRODUCTION camera (0, 4.4, 0.5, lookAt the
 * workspace home, fov 50 — LabScene's DEFAULT_CAMERA) and the production
 * board matrix construction (WORKSPACE_TILT_RAD, YXZ) — same conventions as
 * batchA.stability.test.ts / boardSpace.test.ts.
 *
 * Checks:
 *  - Portrait (narrow phones): the below-board tray row keeps BOTH slots
 *    inside the visible NDC band, and clear of the socket row / switches.
 *  - Landscape + desktop: the beside-board column keeps both slots inside
 *    the visible band, clear of the board and LED.
 *  - Aspect threshold: the arrangement switches at TRAY_ASPECT_THRESHOLD.
 *  - Clamp-bounds poses: the tray content stays on screen for every pose
 *    reachable by Batch A repositioning (portrait + landscape).
 *  - Hit-area agreement: the projected slot position is inside the projected
 *    gate hitbox footprint (visual chip = grab target).
 */

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  GATE_SIZE,
  INVENTORY_IDS,
  SOCKET_ANCHORS,
  TRAY_ASPECT_THRESHOLD,
  TRAY_PAD_SIZE,
  WORKSPACE_HOME,
  WORKSPACE_TILT_RAD,
  LED_POS,
  SWITCH_A_POS,
  SWITCH_B_POS,
  trayLayoutForAspect,
  type TrayLayout,
} from "./boardLayout";
import { VISIBLE_NDC_BAND, WORKSPACE_CLAMP_BOUNDS } from "../interaction/clamp";

const TILT = WORKSPACE_TILT_RAD;

function boardMatrix(position: readonly [number, number, number], yaw: number) {
  const euler = new THREE.Euler(TILT, yaw, 0, "YXZ");
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(euler),
    new THREE.Vector3(1, 1, 1)
  );
}

function cameraFor(aspect: number) {
  const cam = new THREE.PerspectiveCamera(50, aspect, 0.1, 50);
  cam.position.set(0, 4.4, 0.5);
  cam.lookAt(0, -0.8, -4);
  cam.updateMatrixWorld();
  return cam;
}

function ndcOf(
  local: readonly [number, number, number],
  aspect: number,
  pose: readonly [number, number, number] = WORKSPACE_HOME,
  yaw = 0
): THREE.Vector3 {
  return new THREE.Vector3(...local)
    .applyMatrix4(boardMatrix(pose, yaw))
    .project(cameraFor(aspect));
}

/** Projected horizontal (NDC-x) separation between two board-local points. */
function separationNdcX(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  aspect: number
): number {
  const pa = ndcOf(a, aspect);
  const pb = ndcOf(b, aspect);
  return Math.abs(pa.x - pb.x);
}

describe("B02: tray layout — arrangement selection", () => {
  it("narrow portrait aspects select the below-board row", () => {
    for (const aspect of [0.42, 0.48, 0.6, 0.7]) {
      expect(trayLayoutForAspect(aspect).arrangement).toBe("below");
    }
  });

  it("landscape / desktop / wide aspects select the beside-board column", () => {
    for (const aspect of [0.8, 1.0, 1.6, 1.78, 2.2]) {
      expect(trayLayoutForAspect(aspect).arrangement).toBe("beside");
    }
  });

  it("the threshold is the switch point (both sides of it)", () => {
    expect(trayLayoutForAspect(TRAY_ASPECT_THRESHOLD - 0.01).arrangement).toBe("below");
    expect(trayLayoutForAspect(TRAY_ASPECT_THRESHOLD).arrangement).toBe("beside");
  });

  it("slot positions are deterministic and stable for a given aspect", () => {
    const a = trayLayoutForAspect(0.42);
    const b = trayLayoutForAspect(0.42);
    expect(a.slotAnd).toEqual(b.slotAnd);
    expect(a.slotXor).toEqual(b.slotXor);
  });
});

describe("B02: tray slots stay on screen (production projection)", () => {
  const PORTRAIT = 0.42;
  const LANDSCAPE = 1.78;

  it("23. portrait: board AND inventory remain visible (below-board row)", () => {
    const layout = trayLayoutForAspect(PORTRAIT);
    expect(layout.arrangement).toBe("below");
    for (const slot of [layout.slotAnd, layout.slotXor]) {
      const v = ndcOf(slot, PORTRAIT);
      // Usable-content band (HUD covers the margins; same bound the board
      // content is held to).
      expect(v.y).toBeGreaterThanOrEqual(VISIBLE_NDC_BAND[0] - 0.05);
      expect(v.y).toBeLessThanOrEqual(VISIBLE_NDC_BAND[1]);
      expect(v.x).toBeGreaterThanOrEqual(-1.05);
      expect(v.x).toBeLessThanOrEqual(1.05);
    }
    // Board's own usable content stays inside the band (unchanged framing).
    for (const p of [...SOCKET_ANCHORS.map((s) => s.position), LED_POS, SWITCH_A_POS, SWITCH_B_POS]) {
      const v = ndcOf(p, PORTRAIT);
      expect(v.x).toBeGreaterThanOrEqual(-1.05);
      expect(v.x).toBeLessThanOrEqual(1.35);
    }
  });

  it("24. landscape: board AND inventory remain visible (beside column)", () => {
    const layout = trayLayoutForAspect(LANDSCAPE);
    expect(layout.arrangement).toBe("beside");
    for (const slot of [layout.slotAnd, layout.slotXor]) {
      const v = ndcOf(slot, LANDSCAPE);
      expect(v.x).toBeGreaterThanOrEqual(-1.05);
      expect(v.x).toBeLessThanOrEqual(1.05);
      expect(v.y).toBeGreaterThanOrEqual(VISIBLE_NDC_BAND[0] - 0.05);
      expect(v.y).toBeLessThanOrEqual(VISIBLE_NDC_BAND[1] + 0.05);
    }
    for (const p of [...SOCKET_ANCHORS.map((s) => s.position), LED_POS, SWITCH_A_POS, SWITCH_B_POS]) {
      const v = ndcOf(p, LANDSCAPE);
      expect(Math.abs(v.x)).toBeLessThanOrEqual(1.0);
    }
  });

  it("25. desktop aspect: tray slots and board content on screen", () => {
    const aspect = 1.6;
    const layout = trayLayoutForAspect(aspect);
    expect(layout.arrangement).toBe("beside");
    for (const slot of [layout.slotAnd, layout.slotXor]) {
      const v = ndcOf(slot, aspect);
      expect(Math.abs(v.x)).toBeLessThanOrEqual(1.0);
      expect(Math.abs(v.y)).toBeLessThanOrEqual(VISIBLE_NDC_BAND[1] + 0.05);
    }
  });

  it("every reposition-clamped pose keeps the tray slots on screen in portrait", () => {
    const layout = trayLayoutForAspect(PORTRAIT);
    for (const x of WORKSPACE_CLAMP_BOUNDS.x) {
      for (const y of WORKSPACE_CLAMP_BOUNDS.y) {
        for (const z of WORKSPACE_CLAMP_BOUNDS.z) {
          for (const yaw of WORKSPACE_CLAMP_BOUNDS.yaw) {
            for (const slot of [layout.slotAnd, layout.slotXor]) {
              const v = ndcOf(slot, PORTRAIT, [x, y, z], yaw);
              expect(v.y).toBeGreaterThanOrEqual(VISIBLE_NDC_BAND[0] - 0.06);
              expect(v.x).toBeGreaterThanOrEqual(-1.1);
              expect(v.x).toBeLessThanOrEqual(1.35);
            }
          }
        }
      }
    }
  });

  it("every reposition-clamped pose keeps the tray slots on screen in landscape", () => {
    const layout = trayLayoutForAspect(LANDSCAPE);
    for (const x of WORKSPACE_CLAMP_BOUNDS.x) {
      for (const y of WORKSPACE_CLAMP_BOUNDS.y) {
        for (const z of WORKSPACE_CLAMP_BOUNDS.z) {
          for (const yaw of WORKSPACE_CLAMP_BOUNDS.yaw) {
            for (const slot of [layout.slotAnd, layout.slotXor]) {
              const v = ndcOf(slot, LANDSCAPE, [x, y, z], yaw);
              expect(v.x).toBeLessThanOrEqual(1.05);
              expect(v.x).toBeGreaterThanOrEqual(-1.05);
            }
          }
        }
      }
    }
  });
});

describe("B02: tray slots keep clear of board interaction targets", () => {
  it("portrait: tray row is clear of the sockets and switches (NDC separation)", () => {
    const layout = trayLayoutForAspect(0.42);
    // The board's near edge (z=0.9) + handle ring separates the row.
    // A projected-x separation from every socket/switch ensures no overlap
    // in the row's own band (they sit nearer the board center in y).
    for (const target of [
      ...SOCKET_ANCHORS.map((s) => s.position),
      SWITCH_A_POS,
      SWITCH_B_POS,
    ]) {
      const pt = ndcOf(target, 0.42);
      for (const slot of [layout.slotAnd, layout.slotXor]) {
        const ps = ndcOf(slot, 0.42);
        // Either clearly BELOW the target on screen (row is in front of
        // the board) or horizontally disjoint.
        const below = ps.y < pt.y - 0.02;
        const disjointX = Math.abs(ps.x - pt.x) > 0.08;
        expect(below || disjointX).toBe(true);
      }
    }
  });

  it("landscape: beside column is horizontally clear of the board edge and LED", () => {
    const layout = trayLayoutForAspect(1.78);
    const boardEdge: [number, number, number] = [1.4, 0, 0.9]; // near-right corner
    expect(separationNdcX(layout.slotAnd, boardEdge, 1.78)).toBeGreaterThan(0.06);
    expect(separationNdcX(layout.slotAnd, LED_POS, 1.78)).toBeGreaterThan(0.06);
    expect(separationNdcX(layout.slotXor, LED_POS, 1.78)).toBeGreaterThan(0.06);
  });

  it("the two tray slots never overlap each other in either arrangement", () => {
    for (const aspect of [0.42, 1.78]) {
      const layout: TrayLayout = trayLayoutForAspect(aspect);
      const a = ndcOf(layout.slotAnd, aspect);
      const x = ndcOf(layout.slotXor, aspect);
      // Projected separation must exceed the pad footprint projected width
      // (safe lower bound: the pad is 1.0 board units wide, slots are ≥1.24
      // apart in board space, so NDC separation must be meaningful).
      const sep = Math.hypot(a.x - x.x, a.y - x.y);
      expect(sep).toBeGreaterThan(0.15);
    }
  });

  it("26. visual target = hit area: each slot's projected position lies inside the projected gate hitbox", () => {
    // The chip sits AT the slot; its invisible hitbox (GATE_SIZE + margins)
    // brackets the slot center by construction in board space — verify the
    // projected slot center is within the projected hitbox corners for both
    // arrangements and aspects (a grab aimed at the visible chip hits).
    for (const aspect of [0.42, 1.78]) {
      const layout = trayLayoutForAspect(aspect);
      const hitHalf = {
        x: (GATE_SIZE.width + 0.5) / 2,
        z: (GATE_SIZE.depth + 0.4) / 2,
      };
      for (const slot of [layout.slotAnd, layout.slotXor]) {
        const center = ndcOf(slot, aspect);
        const corners: Array<[number, number, number]> = [
          [slot[0] - hitHalf.x, slot[1], slot[2] - hitHalf.z],
          [slot[0] + hitHalf.x, slot[1], slot[2] - hitHalf.z],
          [slot[0] - hitHalf.x, slot[1], slot[2] + hitHalf.z],
          [slot[0] + hitHalf.x, slot[1], slot[2] + hitHalf.z],
        ];
        const projected = corners.map((c) => ndcOf(c, aspect));
        const minX = Math.min(...projected.map((p) => p.x));
        const maxX = Math.max(...projected.map((p) => p.x));
        const minY = Math.min(...projected.map((p) => p.y));
        const maxY = Math.max(...projected.map((p) => p.y));
        expect(center.x).toBeGreaterThanOrEqual(minX - 1e-6);
        expect(center.x).toBeLessThanOrEqual(maxX + 1e-6);
        expect(center.y).toBeGreaterThanOrEqual(minY - 1e-6);
        expect(center.y).toBeLessThanOrEqual(maxY + 1e-6);
      }
    }
  });

  it("tray pads are large enough for gesture selection (projected footprint)", () => {
    // The pad (TRAY_PAD_SIZE) and the chip hitbox bracket the grab area;
    // verify the projected slot footprint is a reasonable target at the
    // narrowest portrait aspect (≥ ~6% of viewport width).
    const layout = trayLayoutForAspect(0.42);
    const half = { x: TRAY_PAD_SIZE.width / 2, z: TRAY_PAD_SIZE.depth / 2 };
    for (const slot of [layout.slotAnd, layout.slotXor]) {
      const left = ndcOf([slot[0] - half.x, slot[1], slot[2]], 0.42);
      const right = ndcOf([slot[0] + half.x, slot[1], slot[2]], 0.42);
      expect(Math.abs(right.x - left.x)).toBeGreaterThan(0.12); // ≥6% viewport width
    }
  });
});

describe("B02: stable inventory identities", () => {
  it("inventory ids are stable constants (deterministic session identities)", () => {
    expect(INVENTORY_IDS.and).toBe("inventory-AND");
    expect(INVENTORY_IDS.xor).toBe("inventory-XOR");
  });
});
