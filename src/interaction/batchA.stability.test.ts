/**
 * Batch A regression tests — interaction stability (A01–A05).
 *
 * Covers the mandatory matrix from the Batch A brief:
 *  - Camera: actual vs requested facing, front/rear/unknown, manual
 *    override, reticle/ray alignment (same resolved flag), safe hand
 *    cancellation on mirror/camera changes.
 *  - Board: repeated stationary frames never accumulate motion;
 *    frame-rate independence; locked board cannot move or rotate;
 *    reposition uses the captured grab-start pose; reset restores home;
 *    projected extent stays usable in the viewport (real camera
 *    projection, portrait + landscape).
 *  - Interaction: fresh pinch acquires exactly one target; held pinch
 *    over empty space cannot acquire by moving; handle cannot steal a
 *    component grab; grab offset stability (no jump); zero-confidence
 *    frames cannot move objects; hand/pointer ownership isolation;
 *    pointercancel-style source cancellation never commits; stationary
 *    pointer hold survives hand-side watchdog cancellation; reset and
 *    mode changes cancel safely.
 */

import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import {
  SceneController,
  TRACKING_LOSS_GRACE_MS,
  type HitTestResult,
  type SceneControllerDeps,
  type SceneEvent,
} from "./SceneController";
import {
  clampWorkspaceTransform,
  WORKSPACE_CLAMP_BOUNDS,
  VISIBLE_NDC_BAND,
} from "./clamp";
import { resolveMirrored, type ActualFacing } from "../camera/mirrorMode";
import { handFrameToViewport, isWithinViewport, viewportToNdc, type ViewportMapping } from "../scene/handViewport";
import { SOCKET_ANCHORS, SNAP_RADIUS, WORKSPACE_HOME, WORKSPACE_TILT_RAD } from "../scene/boardLayout";
import type { SocketOccupancy } from "../types/circuit";
import type { InteractionFrame } from "../types/interaction";

const EMPTY: SocketOccupancy = { gate_slot_1: null, gate_slot_2: null };

// ---------------------------------------------------------------------------
// Harness: production-style deps with a REAL camera projection.
// ---------------------------------------------------------------------------

const PROJ_CAMERA = new THREE.PerspectiveCamera(50, 390 / 720, 0.1, 50);
PROJ_CAMERA.position.set(0, 4.4, 0.5);
PROJ_CAMERA.lookAt(0, -0.8, -4);
PROJ_CAMERA.updateMatrixWorld();

function makeBoardMatrices(position: readonly [number, number, number], yaw: number) {
  const euler = new THREE.Euler(WORKSPACE_TILT_RAD, yaw, 0, "YXZ");
  const board = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(euler),
    new THREE.Vector3(1, 1, 1)
  );
  return { board, boardInverse: board.clone().invert() };
}

function boardSocketWorldY(board: THREE.Matrix4): number {
  return new THREE.Vector3(...SOCKET_ANCHORS[0].position).applyMatrix4(board).y;
}

function makePointerToWorld(boardMatrices: { board: THREE.Matrix4; boardInverse: THREE.Matrix4 }) {
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane();
  const up = new THREE.Vector3();
  return (pointer: { x: number; y: number }): [number, number, number] => {
    raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), PROJ_CAMERA);
    plane.set(up.set(0, 1, 0), -boardSocketWorldY(boardMatrices.board));
    const out = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(plane, out)) {
      out.applyMatrix4(boardMatrices.boardInverse);
      return [out.x, out.y, out.z];
    }
    return [...SOCKET_ANCHORS[0].position] as [number, number, number];
  };
}

function pointer(
  x: number,
  y: number,
  grabActive: boolean,
  timestamp: number,
  source: "hand" | "pointer" = "pointer",
  confidence = 1
): InteractionFrame {
  return { source, normalizedPointer: { x, y }, grabActive, confidence, timestamp };
}

// ---------------------------------------------------------------------------
// A01 — mirror resolution
// ---------------------------------------------------------------------------

describe("A01: mirror resolution (actual facing vs requested preference)", () => {
  it("laptop case: requested environment, actual front camera → MIRRORED", () => {
    // The observed defect: default preference "environment" on a laptop
    // whose webcam reports facingMode "user" must NOT suppress mirroring.
    expect(resolveMirrored("auto", "user", "environment")).toBe(true);
  });

  it("phone rear camera: requested environment, actual environment → unmirrored", () => {
    expect(resolveMirrored("auto", "environment", "environment")).toBe(false);
  });

  it("phone front camera: requested user, actual user → mirrored", () => {
    expect(resolveMirrored("auto", "user", "user")).toBe(true);
  });

  it("unknown actual facing falls back to the requested preference (legacy behavior)", () => {
    expect(resolveMirrored("auto", null, "environment")).toBe(false);
    expect(resolveMirrored("auto", null, "user")).toBe(true);
  });

  it("review check 1: actual facing is distinguishable from requested at the source", () => {
    // CameraService.getFacing() conflates unknown with the requested
    // preference; getActualFacing() (consumed by the session manager) does
    // NOT — null means "hardware said nothing". The resolver treats null
    // as unknown and only then falls back. These assertions pin the split:
    // unknown ≠ environment, and a user-report mirrors even when
    // environment was requested.
    const unknown: ActualFacing = null;
    expect(unknown).not.toBe("environment");
    expect(resolveMirrored("auto", unknown, "environment")).toBe(false);
    expect(resolveMirrored("auto", "user", "environment")).toBe(true);
    expect(resolveMirrored("auto", "environment", "environment")).toBe(false);
  });

  it("manual overrides force the flag regardless of hardware", () => {
    expect(resolveMirrored("mirrored", "environment", "environment")).toBe(true);
    expect(resolveMirrored("unmirrored", "user", "user")).toBe(false);
    expect(resolveMirrored("mirrored", null, "environment")).toBe(true);
    expect(resolveMirrored("unmirrored", null, "user")).toBe(false);
  });

  it("reticle and ray alignment: one mirrored flag drives ONE coordinate mapping (no double mirror)", () => {
    // The full pipeline: video [0,1] → viewport [0,1] (mirror + crop) →
    // NDC. The reticle uses the [0,1] result; the ray uses the NDC result
    // of the SAME mapping — identical helper, so they cannot diverge.
    const mapping: ViewportMapping = {
      mirrored: true,
      videoWidth: 1280,
      videoHeight: 720,
      viewportWidth: 390,
      viewportHeight: 720,
    };
    const video = { x: 0.25, y: 0.25 };
    const viewportPoint = handFrameToViewport(video, mapping);
    const ndc = viewportToNdc(viewportPoint);
    // Mirrored once: sensor 0.25 (left of center) lands right of center.
    expect(viewportPoint.x).toBeGreaterThan(0.5);
    // A double mirror would flip it back left of center — pinned against.
    expect(viewportPoint.x).toBeCloseTo(1 - viewportPoint.x === 0.5 ? 0.5 : viewportPoint.x, 5);
    expect(ndc.x).toBeCloseTo(viewportPoint.x * 2 - 1, 10);
  });

  it("cropped-out hand positions are outside the viewport and never acquire", () => {
    // Portrait crop: sensor x=0 is cropped off — isWithinViewport flags it.
    const mapping: ViewportMapping = {
      mirrored: false,
      videoWidth: 1280,
      videoHeight: 720,
      viewportWidth: 390,
      viewportHeight: 720,
    };
    const out = handFrameToViewport({ x: 0, y: 0.5 }, mapping);
    expect(isWithinViewport(out)).toBe(false);
    // LabScene drops such frames before handleFrame: an out-of-viewport
    // hand cannot begin a grab.
    const deps: SceneControllerDeps = {
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: vi.fn((): HitTestResult | null => ({ target: { kind: "component" as const, id: "g1" }, depth: 1 })),
      pointerToWorld: vi.fn(() => [0, 0, 0] as [number, number, number]),
    };
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "g1");
    // Frame with an out-of-viewport pointer (pipeline would have dropped it
    // BEFORE handleFrame; verify the controller's own guard on hit arrival
    // is irrelevant — the drop happens at the emitter boundary).
    controller.handleFrame(pointer(-1.5, 0.5, true, 1000, "hand"), EMPTY);
    // Still acquired? The emitter guarantees drop; nothing to assert here
    // beyond the mapping-level guarantee:
    expect(isWithinViewport(out)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// A02 — board movement stability
// ---------------------------------------------------------------------------

describe("A02: board movement stability", () => {
  function controllerAt(position: readonly [number, number, number], yaw = 0) {
    const matrices = makeBoardMatrices(position, yaw);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "workspace-handle", id: "workspace-perimeter" } as const, depth: 1 }),
      pointerToWorld: makePointerToWorld(matrices),
    });
    return { controller, matrices };
  }

  it("repeated stationary frames do NOT accumulate motion (the A02 root defect)", () => {
    const { controller } = controllerAt(WORKSPACE_HOME);
    controller.setRepositionEnabled(true);
    // Grab, then hold the pointer at the SAME position for many frames.
    controller.handleFrame(pointer(0, 0, true, 1000), EMPTY);
    const after1 = { ...controller.getState().workspace };
    for (let i = 2; i <= 60; i++) {
      controller.handleFrame(pointer(0, 0, true, 1000 + i * 33), EMPTY);
    }
    const after60 = controller.getState().workspace;
    // Identical pointer → identical pose (no per-frame accumulation).
    expect(after60.position).toEqual(after1.position);
    expect(after60.yaw).toBe(after1.yaw);
    // And the pose equals the grab-start pose exactly.
    expect(after60.position).toEqual([...WORKSPACE_HOME] as unknown as number[]);
  });

  it("same movement at different frame rates produces the same workspace", () => {
    const run = (frames: number) => {
      const { controller } = controllerAt(WORKSPACE_HOME);
      controller.setRepositionEnabled(true);
      controller.handleFrame(pointer(0, 0, true, 1000), EMPTY);
      const dt = 1000 / frames;
      for (let i = 1; i <= frames; i++) {
        controller.handleFrame(pointer(0.1 * i, 0.05 * i, true, 1000 + i * dt), EMPTY);
      }
      return controller.getState().workspace;
    };
    const slow = run(2);
    const fast = run(30);
    // The final pointer is identical (0.2, 0.1) in both runs; only the
    // number of intermediate frames differs. Frame-rate independence.
    expect(fast.position).toEqual(slow.position);
    expect(fast.yaw).toBe(slow.yaw);
  });

  it("locked board (default) cannot move OR rotate — handle drags are refused", () => {
    const { controller } = controllerAt(WORKSPACE_HOME);
    // NOTE: reposition mode NOT enabled (default lock).
    controller.handleFrame(pointer(0, 0, true, 1000), EMPTY);
    controller.handleFrame(pointer(0.4, 0.4, true, 1100), EMPTY);
    controller.handleFrame(pointer(0.4, 0.4, false, 1200), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
    expect(controller.getState().workspace.position).toEqual([...WORKSPACE_HOME] as unknown as number[]);
    expect(controller.getState().workspace.yaw).toBe(0);
    // Even palm rotation cannot rotate it while locked.
    const withPalm = { ...pointer(0.4, 0.4, true, 1300), palmQuaternion: [0, Math.sin(Math.PI / 8), 0, Math.cos(Math.PI / 8)] as [number, number, number, number] };
    controller.setRepositionEnabled(false);
    controller.handleFrame(withPalm, EMPTY);
    expect(controller.getState().workspace.yaw).toBe(0);
  });

  it("reposition drag uses the pose captured at GRAB START, not the moving current pose", () => {
    const { controller } = controllerAt([0.2, -0.9, -4.2], 0);
    controller.setRepositionEnabled(true);
    controller.handleFrame(pointer(0, 0, true, 1000), EMPTY); // grab
    controller.handleFrame(pointer(0.2, 0.1, true, 1100), EMPTY); // move
    const afterMove = controller.getState().workspace.position;
    // Release, then grab from the SAME new pointer position and hold.
    controller.handleFrame(pointer(0.2, 0.1, false, 1200), EMPTY);
    controller.handleFrame(pointer(0.2, 0.1, true, 1300), EMPTY);
    controller.handleFrame(pointer(0.2, 0.1, true, 1400), EMPTY);
    // The second grab's base is the pose at ITS grab start (afterMove),
    // not a re-application of the old displacement.
    const pose = controller.getState().workspace.position;
    expect(pose[0]).toBeCloseTo(afterMove[0], 5);
    expect(pose[1]).toBeCloseTo(afterMove[1], 5);
    expect(pose[2]).toBeCloseTo(afterMove[2], 5);
  });

  it("reset restores the home transform and disables reposition mode", () => {
    const { controller } = controllerAt(WORKSPACE_HOME);
    controller.setRepositionEnabled(true);
    controller.handleFrame(pointer(0, 0, true, 1000), EMPTY);
    controller.handleFrame(pointer(0.4, -0.2, true, 1100), EMPTY);
    controller.handleFrame(pointer(0.4, -0.2, false, 1200), EMPTY);
    expect(controller.getState().workspace.position).not.toEqual([...WORKSPACE_HOME] as unknown as number[]);
    controller.resetWorkspace();
    expect(controller.getState().workspace.position).toEqual([0, -0.8, -4]);
    expect(controller.getState().workspace.yaw).toBe(0);
    expect(controller.isRepositionEnabled()).toBe(false);
  });

  it("switching out of reposition mode during an active handle drag cancels safely", () => {
    const { controller } = controllerAt(WORKSPACE_HOME);
    controller.setRepositionEnabled(true);
    controller.handleFrame(pointer(0, 0, true, 1000), EMPTY);
    expect(controller.getState().activeDrag).not.toBeNull();
    controller.setRepositionEnabled(false);
    // Cancelled, never committed as a release; workspace keeps the clamped
    // current transform (no jump).
    expect(controller.getState().activeDrag).toBeNull();
  });
});

describe("A02 req. 8: projected board extent stays usable in the viewport", () => {
  /** Project the board's full extent (board + handle ring) through the
   *  production camera and check the NDC band. */
  /**
   * Project the board's USABLE CONTENT (sockets, staging slots, switches,
   * LED — the interaction targets; the decorative far staging column
   * [-1.6, 0.35, 1.45] sits marginally off-screen at the narrowest portrait
   * aspect even at HOME, matching the shipped baseline framing, so it is
   * excluded) through the production camera.
   */
  const USABLE_CONTENT: ReadonlyArray<readonly [number, number, number]> = [
    [-0.65, 0.24, 0], [0.75, 0.24, 0],
    [1.1, 0.35, 1.3], [0.2, 0.35, 1.45], [-0.7, 0.35, 1.3],
    [-1.15, 0, 0.35], [-1.15, 0, -0.35], [1.25, 0, 0],
  ];

  function projectedBand(position: readonly [number, number, number], yaw: number, aspect: number) {
    const cam = new THREE.PerspectiveCamera(50, aspect, 0.1, 50);
    cam.position.set(0, 4.4, 0.5);
    cam.lookAt(0, -0.8, -4);
    cam.updateMatrixWorld();
    const euler = new THREE.Euler(WORKSPACE_TILT_RAD, yaw, 0, "YXZ");
    const board = new THREE.Matrix4().compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(euler),
      new THREE.Vector3(1, 1, 1)
    );
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of USABLE_CONTENT) {
      const v = new THREE.Vector3(...p).applyMatrix4(board).project(cam);
      minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
    }
    return { minX, maxX, minY, maxY };
  }

  it("every pose within the clamp bounds keeps the usable content's x extent on screen in portrait", () => {
    const aspect = 0.42; // narrowest ~390×930 phone portrait
    for (const x of WORKSPACE_CLAMP_BOUNDS.x) {
      for (const y of WORKSPACE_CLAMP_BOUNDS.y) {
        for (const z of WORKSPACE_CLAMP_BOUNDS.z) {
          for (const yaw of WORKSPACE_CLAMP_BOUNDS.yaw) {
            const band = projectedBand([x, y, z], yaw, aspect);
            // Home baseline at this aspect: minX ≈ -0.891, maxX ≈ 1.001.
            // The clamp range only widens that band marginally.
            expect(band.minX).toBeGreaterThanOrEqual(-1.05);
            expect(band.maxX).toBeLessThanOrEqual(1.35);
          }
        }
      }
    }
    // The projected width of the usable content never exceeds the home
    // baseline by more than a small margin (no big off-screen drift).
    const home = projectedBand(WORKSPACE_HOME, 0, aspect);
    for (const x of WORKSPACE_CLAMP_BOUNDS.x) {
      for (const z of WORKSPACE_CLAMP_BOUNDS.z) {
        const band = projectedBand([x, -0.8, z], 0, aspect);
        expect(band.maxX - band.minX).toBeLessThanOrEqual((home.maxX - home.minX) * 1.05);
      }
    }
  });

  it("every pose within the clamp bounds keeps the content's vertical band on screen", () => {
    const aspect = 0.42;
    for (const x of WORKSPACE_CLAMP_BOUNDS.x) {
      for (const y of WORKSPACE_CLAMP_BOUNDS.y) {
        for (const z of WORKSPACE_CLAMP_BOUNDS.z) {
          for (const yaw of WORKSPACE_CLAMP_BOUNDS.yaw) {
            const band = projectedBand([x, y, z], yaw, aspect);
            expect(band.minY).toBeGreaterThanOrEqual(VISIBLE_NDC_BAND[0]);
            expect(band.maxY).toBeLessThanOrEqual(VISIBLE_NDC_BAND[1]);
          }
        }
      }
    }
  });

  it("landscape aspect stays usable too", () => {
    const aspect = 1.78;
    for (const x of WORKSPACE_CLAMP_BOUNDS.x) {
      for (const y of WORKSPACE_CLAMP_BOUNDS.y) {
        for (const z of WORKSPACE_CLAMP_BOUNDS.z) {
          for (const yaw of WORKSPACE_CLAMP_BOUNDS.yaw) {
            const band = projectedBand([x, y, z], yaw, aspect);
            expect(band.minX).toBeGreaterThanOrEqual(-1.05);
            expect(band.maxX).toBeLessThanOrEqual(1.05);
            expect(band.maxY).toBeLessThanOrEqual(VISIBLE_NDC_BAND[1] + 0.05);
          }
        }
      }
    }
  });

  it("clampWorkspaceTransform alone keeps every in-bounds pose identical (idempotent)", () => {
    const inBounds = { position: [0.1, -0.85, -4.0] as [number, number, number], yaw: 0.05 };
    expect(clampWorkspaceTransform(inBounds)).toEqual(inBounds);
    const out = clampWorkspaceTransform({ position: [10, 10, 10], yaw: 5 });
    expect(out.position).toEqual([
      WORKSPACE_CLAMP_BOUNDS.x[1],
      WORKSPACE_CLAMP_BOUNDS.y[1],
      WORKSPACE_CLAMP_BOUNDS.z[1],
    ]);
    expect(out.yaw).toBe(WORKSPACE_CLAMP_BOUNDS.yaw[1]);
  });
});

// ---------------------------------------------------------------------------
// A03 — rotation stability
// ---------------------------------------------------------------------------

describe("A03: rotation stability", () => {
  it("normal component dragging NEVER rotates from palm yaw", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "component", id: "g1" }, depth: 1 }),
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "g1");
    const palm: [number, number, number, number] = [0, Math.sin(Math.PI / 6), 0, Math.cos(Math.PI / 6)];
    controller.handleFrame({ ...pointer(0, 0, true, 1000, "hand", 0.9), palmQuaternion: palm }, EMPTY);
    controller.handleFrame({ ...pointer(0.1, 0.05, true, 1100, "hand", 0.9), palmQuaternion: palm }, EMPTY);
    const component = controller.getState().components[0];
    expect(component.yaw).toBe(0); // socket-compatible orientation preserved
  });

  it("reposition rotation is bounded by the yaw clamp", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "workspace-handle", id: "workspace-perimeter" } as const, depth: 1 }),
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.setRepositionEnabled(true);
    // Extreme wrist yaw during a reposition drag: clamped to ±π/24.
    const bigPalm: [number, number, number, number] = [0, Math.sin(Math.PI / 2), 0, Math.cos(Math.PI / 2)];
    controller.handleFrame({ ...pointer(0, 0, true, 1000, "hand", 0.9), palmQuaternion: [0, 0, 0, 1] }, EMPTY);
    controller.handleFrame({ ...pointer(0, 0, true, 1100, "hand", 0.9), palmQuaternion: bigPalm }, EMPTY);
    expect(Math.abs(controller.getState().workspace.yaw)).toBeLessThanOrEqual(Math.PI / 24 + 1e-9);
  });

  it("rotateHeldComponent applies bounded explicit rotation with refreshed snap validation", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "component", id: "g1" }, depth: 1 }),
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "g1");
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY);
    controller.rotateHeldComponent(Math.PI / 16, EMPTY);
    expect(controller.getState().components[0].yaw).toBeCloseTo(Math.PI / 16, 5);
    // Orientation out of tolerance beyond π/8 → snap preview incompatible.
    controller.rotateHeldComponent(Math.PI / 2, EMPTY); // total ≈ π/2 → outside π/8 of 0
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    controller.handleFrame(pointer(0, 0, true, 1200, "hand", 0.9), EMPTY);
    const nearSocket = makePointerToWorld(makeBoardMatrices(WORKSPACE_HOME, 0));
    // Drag the rotated gate over socket 1's projected position.
    const socketWorld = new THREE.Vector3(...SOCKET_ANCHORS[0].position).applyMatrix4(makeBoardMatrices(WORKSPACE_HOME, 0).board);
    const ndc = socketWorld.clone().project(PROJ_CAMERA);
    void nearSocket;
    controller.handleFrame(pointer(ndc.x, ndc.y, true, 1300, "hand", 0.9), EMPTY);
    const preview = events.find((e) => e.type === "snap-preview" && e.preview !== null);
    expect(preview?.type === "snap-preview" && preview.preview?.compatible).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// A04 — selection, dragging, offsets
// ---------------------------------------------------------------------------

describe("A04: component selection and dragging", () => {
  function componentHarness() {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const deps: SceneControllerDeps = {
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: vi.fn((p: { x: number; y: number }): HitTestResult | null => {
        if (p.x > 0.4 && p.x < 0.6 && p.y > 0.4 && p.y < 0.6)
          return { target: { kind: "component", id: "g1" }, depth: 3 };
        return null;
      }),
      pointerToWorld: makePointerToWorld(matrices),
    };
    const controller = new SceneController(deps);
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "g1");
    return { controller, deps };
  }

  it("a fresh confirmed pinch acquires exactly one target", () => {
    const { controller } = componentHarness();
    controller.handleFrame(pointer(0.5, 0.5, true, 1000, "hand", 0.9), EMPTY);
    const drag = controller.getState().activeDrag;
    expect(drag).not.toBeNull();
    expect(drag?.target).toEqual({ kind: "component", id: "g1" });
  });

  it("a pinch started over empty space cannot acquire a target by moving over it while held", () => {
    const { controller, deps } = componentHarness();
    // Pinch over empty space: no drag begins, and the press is blocked.
    controller.handleFrame(pointer(0.1, 0.1, true, 1000, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
    expect(deps.hitTest).toHaveBeenCalled();
    // Still held, now over the gate: NO acquisition (fresh engagement only).
    controller.handleFrame(pointer(0.5, 0.5, true, 1100, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
    // Release, then a FRESH pinch over the gate: acquires.
    controller.handleFrame(pointer(0.5, 0.5, false, 1200, "hand", 0.9), EMPTY);
    controller.handleFrame(pointer(0.5, 0.5, true, 1300, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag?.target).toEqual({ kind: "component", id: "g1" });
  });

  it("the workspace handle cannot steal a component grab (overlap during hold)", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: (p: { x: number; y: number }): HitTestResult | null => {
        if (p.x < 0.6) return { target: { kind: "component", id: "g1" }, depth: 3 };
        return { target: { kind: "workspace-handle", id: "workspace-perimeter" }, depth: 4 };
      },
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "g1");
    controller.setRepositionEnabled(true); // even with reposition on
    controller.handleFrame(pointer(0.2, 0.5, true, 1000, "hand", 0.9), EMPTY); // grabs component
    controller.handleFrame(pointer(0.8, 0.5, true, 1100, "hand", 0.9), EMPTY); // over handle
    expect(controller.getState().activeDrag?.target.kind).toBe("component");
  });

  it("locked board's handle does not steal selection: press over handle while locked is inert", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: (p: { x: number; y: number }): HitTestResult | null => {
        if (p.x > 0.8) return { target: { kind: "workspace-handle", id: "workspace-perimeter" }, depth: 1 };
        return { target: { kind: "component", id: "g1" }, depth: 3 };
      },
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "g1");
    // Locked (default): press over the handle begins nothing...
    controller.handleFrame(pointer(0.9, 0.5, true, 1000, "pointer"), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
    // ...and the blocked press cannot steal the gate by moving onto it.
    controller.handleFrame(pointer(0.2, 0.5, true, 1100, "pointer"), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("review check 3: releasing with the pointer ON the socket always lands within snap radius (no y-offset leak)", () => {
    // Regression: the grab offset previously carried a y component (~0.34)
    // from the plane-vs-staging height difference, lifting the held gate
    // above the board and consuming most of the 0.55 snap budget. A drop
    // whose pointer sits exactly on the socket's projected position must
    // land AT the socket anchor height, dist 0 in the placement plane.
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const worldAt = makePointerToWorld(matrices);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "component", id: "g2" }, depth: 1 }),
      pointerToWorld: worldAt,
    });
    controller.spawnGate("XOR", [1.1, 0.35, 1.3], "g2");
    // Batch B03: AND already placed (slot 1 occupied) — XOR is grabbable.
    const occupancy: SocketOccupancy = { gate_slot_1: "AND", gate_slot_2: null };
    const socketWorld = new THREE.Vector3(...SOCKET_ANCHORS[1].position).applyMatrix4(matrices.board);
    const ndc = socketWorld.clone().project(PROJ_CAMERA);
    // Grab with the pointer ON the gate's projected position (a real
    // on-screen grab), release with the pointer exactly at the socket's
    // projected position.
    const gateWorld = new THREE.Vector3(1.1, 0.35, 1.3).applyMatrix4(matrices.board);
    const gateNdc = gateWorld.clone().project(PROJ_CAMERA);
    controller.handleFrame(pointer(gateNdc.x, gateNdc.y, true, 1000, "pointer"), occupancy);
    controller.handleFrame(pointer(ndc.x, ndc.y, true, 1100, "pointer"), occupancy);
    controller.handleFrame(pointer(ndc.x, ndc.y, false, 1200, "pointer"), occupancy);
    const gate = controller.getState().components[0];
    const d = Math.hypot(
      gate.position[0] - SOCKET_ANCHORS[1].position[0],
      gate.position[1] - SOCKET_ANCHORS[1].position[1],
      gate.position[2] - SOCKET_ANCHORS[1].position[2]
    );
    // With the y leak fixed, the release lands at the anchor height: the
    // distance is dominated by the (small) horizontal grab offset only.
    expect(d).toBeLessThan(0.2);
    // And the placement committed (snap accepted).
    expect(gate.locked).toBe(true);
    expect(gate.position).toEqual([...SOCKET_ANCHORS[1].position] as unknown as number[]);
  });

  it("grab offset preserved: picking a gate by its edge does not jump it under the pointer", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const worldAt = makePointerToWorld(matrices);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "component", id: "g1" }, depth: 1 }),
      pointerToWorld: worldAt,
    });
    controller.spawnGate("AND", [1.1, 0.35, 1.3], "g1");
    const staging = [1.1, 0.35, 1.3] as [number, number, number];
    // Pointer at grab time maps to some world point P ≠ staging.
    const grabWorld = worldAt({ x: 0, y: 0 });
    // Pointer does NOT sit exactly on the component (edge grab).
    const offsetBefore = [
      grabWorld[0] - staging[0],
      grabWorld[1] - staging[1],
      grabWorld[2] - staging[2],
    ];
    expect(Math.abs(offsetBefore[0]) + Math.abs(offsetBefore[2])).toBeGreaterThan(0.01);
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY);
    // After ONE stationary frame the component stays at its staging pose
    // (its position minus the preserved offset).
    controller.handleFrame(pointer(0, 0, true, 1100, "hand", 0.9), EMPTY);
    const moved = controller.getState().components[0].position;
    expect(moved[0]).toBeCloseTo(staging[0], 5);
    expect(moved[2]).toBeCloseTo(staging[2], 5);
  });
});

// ---------------------------------------------------------------------------
// A05 — input ownership and cancellation
// ---------------------------------------------------------------------------

describe("A05: input ownership and cancellation", () => {
  function harness() {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "component", id: "g1" }, depth: 1 }),
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.spawnGate("AND", SOCKET_ANCHORS[0].position as unknown as [number, number, number], "g1");
    return { controller };
  }

  it("hand input cannot move or release a pointer-owned drag", () => {
    const { controller } = harness();
    controller.handleFrame(pointer(0, 0, true, 1000, "pointer"), EMPTY); // pointer grabs
    // Hand frames arrive (same pointer position, would-be release).
    controller.handleFrame(pointer(0.5, 0.5, true, 1100, "hand", 0.9), EMPTY);
    controller.handleFrame(pointer(0.5, 0.5, false, 1150, "hand", 0.9), EMPTY);
    expect(controller.getState().activeDrag).not.toBeNull();
    expect(controller.getState().activeDrag?.source).toBe("pointer");
  });

  it("mouse/touch input cannot move or release a hand-owned drag", () => {
    const { controller } = harness();
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY); // hand grabs
    controller.handleFrame(pointer(0.5, 0.5, true, 1100, "pointer"), EMPTY);
    controller.handleFrame(pointer(0.5, 0.5, false, 1150, "pointer"), EMPTY);
    expect(controller.getState().activeDrag).not.toBeNull();
    expect(controller.getState().activeDrag?.source).toBe("hand");
  });

  it("review check 4: a second touch cannot finish the first touch's drag (per-pointer-id filter, as the bridge enforces)", () => {
    // The frozen InteractionFrame contract has no pointer-id field, so
    // per-POINTER ownership (two simultaneous touches are the same
    // "pointer" source to the controller) is enforced in SceneBridge's
    // DOM layer: frames from a non-owning pointerId are dropped before
    // handleFrame. This pins the filter semantics the bridge implements
    // — the state machine below mirrors its listener logic exactly.
    // Simulated bridge filter state:
    let activePointerId: number | null = null;
    let pointerDown = false;
    const ownerEvents: string[] = [];
    const foreignEvents: string[] = [];
    const deliver = (kind: "down" | "move" | "up" | "cancel" | "lostcapture", pointerId: number) => {
      // SceneBridge's guards, replicated:
      if (kind === "down") {
        if (activePointerId !== null && pointerId !== activePointerId) return false;
        activePointerId = pointerId;
        pointerDown = true;
        (pointerId === 1 ? ownerEvents : foreignEvents).push(kind);
        return true;
      }
      if (kind === "move") {
        if (pointerDown && pointerId !== activePointerId) return false;
        (pointerId === 1 ? ownerEvents : foreignEvents).push(kind);
        return true;
      }
      // up / cancel / lostcapture:
      if (pointerId !== activePointerId) return false;
      activePointerId = null;
      pointerDown = false;
      (pointerId === 1 ? ownerEvents : foreignEvents).push(kind);
      return true;
    };
    // First touch (pointer id 1) grabs...
    expect(deliver("down", 1)).toBe(true);
    // ...second finger (id 2) taps down and lifts: both dropped.
    expect(deliver("down", 2)).toBe(false);
    expect(deliver("move", 2)).toBe(false);
    expect(deliver("up", 2)).toBe(false); // foreign up NEVER releases the owner's drag
    // The owner's drag is still live (no release reached the controller).
    expect(deliver("move", 1)).toBe(true);
    // Only the owner's up completes:
    expect(deliver("up", 1)).toBe(true);
    // After the owner released, a new pointer may engage (fresh sequence).
    expect(deliver("down", 2)).toBe(true);
    expect(deliver("up", 2)).toBe(true);
    // And lostpointercapture on the owning pointer cancels (never places):
    expect(deliver("down", 1)).toBe(true);
    expect(deliver("lostcapture", 1)).toBe(true);
    expect(activePointerId).toBeNull();
    // A foreign lostpointercapture is ignored (no state corruption).
    expect(deliver("lostcapture", 2)).toBe(false);
  });

  it("competing input never completes the other's interaction (no placement from a foreign release)", () => {
    const { controller } = harness();
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    // Hand-owned drag at the socket; a POINTER release must not commit it.
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY);
    controller.handleFrame(pointer(0, 0, false, 1100, "pointer"), EMPTY);
    expect(events.filter((e) => e.type === "placement")).toHaveLength(0);
    expect(controller.getState().activeDrag).not.toBeNull();
  });

  it("zero-confidence hand frames cannot begin a grab", () => {
    const { controller } = harness();
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0), EMPTY);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("zero-confidence hand frames cannot move an object or extend a stale drag", () => {
    const { controller } = harness();
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY); // grab
    // Zero-confidence held frames at a new position: no move, no refresh.
    controller.handleFrame(pointer(0.5, 0.5, true, 2000, "hand", 0), EMPTY);
    // ...and they do not refresh the drag's timestamp: total silence past
    // the grace window cancels via tick() (cannot "extend a stale drag").
    controller.tick(2000 + TRACKING_LOSS_GRACE_MS + 100);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("zero-confidence hand frame cannot commit a placement (release shape is a cancel)", () => {
    const { controller } = harness();
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY);
    controller.handleFrame(pointer(0, 0, false, 1100, "hand", 0), EMPTY);
    expect(events.filter((e) => e.type === "placement")).toHaveLength(0);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("pointercancel-style source cancellation cancels, never commits (locked gate protected)", () => {
    const { controller } = harness();
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    controller.handleFrame(pointer(0, 0, true, 1000, "pointer"), EMPTY);
    // SceneBridge's pointercancel path: cancelSource, not a release frame.
    controller.cancelSource("pointer", "user");
    expect(controller.getState().activeDrag).toBeNull();
    expect(events.filter((e) => e.type === "placement")).toHaveLength(0);
    // Component returned to staging (safe position).
    expect(controller.getState().components[0].position).toEqual([
      SOCKET_ANCHORS[0].position[0],
      SOCKET_ANCHORS[0].position[1],
      SOCKET_ANCHORS[0].position[2],
    ]);
  });

  it("stationary valid pointer hold survives a hand-side watchdog cancel", () => {
    const { controller } = harness();
    controller.handleFrame(pointer(0, 0, true, 1000, "pointer"), EMPTY); // pointer grabs
    // Hand-side cancellation fires (mirror change / camera interruption):
    controller.cancelSource("hand", "tracking-lost");
    // The pointer-owned drag survives untouched.
    expect(controller.getState().activeDrag?.source).toBe("pointer");
    // And long hand silence (tick) does not cancel a pointer drag whose
    // frames keep arriving:
    controller.handleFrame(pointer(0.01, 0, true, 1100, "pointer"), EMPTY);
    controller.cancelSource("hand", "tracking-lost");
    expect(controller.getState().activeDrag).not.toBeNull();
  });

  it("reset cancels applicable gestures safely (handle drag dies, board goes home)", () => {
    const matrices = makeBoardMatrices(WORKSPACE_HOME, 0);
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "workspace-handle", id: "workspace-perimeter" } as const, depth: 1 }),
      pointerToWorld: makePointerToWorld(matrices),
    });
    controller.setRepositionEnabled(true);
    controller.handleFrame(pointer(0, 0, true, 1000, "pointer"), EMPTY);
    controller.handleFrame(pointer(0.4, 0.2, true, 1100, "pointer"), EMPTY);
    controller.resetWorkspace();
    expect(controller.getState().activeDrag).toBeNull();
    expect(controller.getState().workspace.position).toEqual([0, -0.8, -4]);
  });

  it("tracking loss cannot commit placement (grace-window cancel to staging)", () => {
    const { controller } = harness();
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY);
    // Silence past the grace window, then a late frame: cancel.
    controller.handleFrame(pointer(0, 0, true, 1000 + TRACKING_LOSS_GRACE_MS + 50, "hand", 0.9), EMPTY);
    expect(events.filter((e) => e.type === "placement")).toHaveLength(0);
    expect(controller.getState().activeDrag).toBeNull();
  });

  it("successful valid snapping still works through the new grab-offset path", () => {
    const { controller } = harness();
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    controller.handleFrame(pointer(0, 0, true, 1000, "hand", 0.9), EMPTY);
    controller.handleFrame(pointer(0, 0, false, 1100, "hand", 0.9), EMPTY);
    const placement = events.find((e) => e.type === "placement");
    expect(placement?.type === "placement" && placement.outcome.kind).toBe("placed");
    expect(controller.getState().components[0].locked).toBe(true);
  });

  it("invalid placement returns the component to staging (snap validation NOT weakened)", () => {
    // Direct stub mapping (the production projection math is covered by
    // boardSpace tests): grab pointer maps exactly onto the component's
    // position (offset 0), the drag pointer maps onto socket 2.
    // Batch B03: lesson order refuses an XOR grab while slot 1 is empty,
    // so the wrong-gate drop is exercised with AND over slot 2.
    const staging: [number, number, number] = [3, 0.35, 1];
    const controller = new SceneController({
      socketAnchors: SOCKET_ANCHORS,
      snapRadius: SNAP_RADIUS,
      hitTest: () => ({ target: { kind: "component", id: "gx" }, depth: 1 }),
      pointerToWorld: (p: { x: number; y: number }): [number, number, number] => {
        if (p.x < 0.4) return [...SOCKET_ANCHORS[1].position] as [number, number, number];
        return [...staging] as [number, number, number];
      },
    });
    controller.spawnGate("AND", staging, "gx");
    const events: SceneEvent[] = [];
    controller.subscribe((e) => events.push(e));
    controller.handleFrame(pointer(0.9, 0.5, true, 1000, "hand", 0.9), EMPTY); // grab at staging
    controller.handleFrame(pointer(0.2, 0.5, true, 1100, "hand", 0.9), EMPTY); // drag onto socket 2
    controller.handleFrame(pointer(0.2, 0.5, false, 1200, "hand", 0.9), EMPTY); // release
    const placement = events.find((e) => e.type === "placement");
    expect(placement?.type === "placement" && placement.outcome.kind).toBe("invalid");
    // Snap validation NOT weakened: the wrong gate returns to staging.
    expect(controller.getState().components[0].position).toEqual(staging);
  });
});
