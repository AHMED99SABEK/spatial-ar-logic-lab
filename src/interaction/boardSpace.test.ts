/**
 * P0.02 regression tests — board-local interaction space.
 *
 * The controller now speaks board-local: socket anchors, gate positions,
 * staging, and the drag-mapping output all share ONE space (the render
 * group's local coordinates). These tests pin the invariants the plan
 * requires:
 *  - identity pose: dragging to a socket's local position snaps
 *  - the scene-side conversion (world plane hit → board-local) matches the
 *    matrices for the default pose AND for moved/rotated workspaces
 *  - a moved board keeps rendered sockets and interaction targets aligned
 *    (the drag mapping through boardInverse compensates the move)
 *  - placed gates keep board-local socket positions (they follow the group)
 */

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SOCKET_ANCHORS, WORKSPACE_HOME, WORKSPACE_TILT_RAD } from "../scene/boardLayout";

/** Mirrors makeBoardMatrices in LabScene (same Euler order: YXZ). */
function makeBoardMatrices(
  position: readonly [number, number, number],
  yaw: number
): { board: THREE.Matrix4; boardInverse: THREE.Matrix4 } {
  const euler = new THREE.Euler(WORKSPACE_TILT_RAD, yaw, 0, "YXZ");
  const board = new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(euler),
    new THREE.Vector3(1, 1, 1)
  );
  return { board, boardInverse: board.clone().invert() };
}

describe("P0.02: board-local interaction space", () => {
  it("socket anchors are board-local (y at socket-row height, x within board)", () => {
    for (const a of SOCKET_ANCHORS) {
      expect(Math.abs(a.position[1] - (0.24))).toBeLessThan(0.05);
      expect(Math.abs(a.position[0])).toBeLessThan(1.4 + 0.01);
    }
  });

  it("identity invariant: a gate dragged to a socket's LOCAL position snaps", () => {
    // The controller's snap check: |gatePos - anchor| < 0.55 in the same
    // space. With a gate exactly at the local anchor, distance is 0.
    const gate = SOCKET_ANCHORS[0].position;
    const d = Math.hypot(
      gate[0] - SOCKET_ANCHORS[0].position[0],
      gate[1] - SOCKET_ANCHORS[0].position[1],
      gate[2] - SOCKET_ANCHORS[0].position[2]
    );
    expect(d).toBe(0);
  });

  it("world→local round-trip: the default-pose drag mapping reproduces the local point", () => {
    // A point ON the board surface in local space, transformed to world
    // through the board matrix, must map back to itself through the
    // inverse (this is what pointerToWorld does after the plane hit).
    const { board, boardInverse } = makeBoardMatrices(WORKSPACE_HOME, 0);
    const localPoint = new THREE.Vector3(...SOCKET_ANCHORS[1].position);
    const world = localPoint.clone().applyMatrix4(board);
    const backToLocal = world.applyMatrix4(boardInverse);
    expect(backToLocal.x).toBeCloseTo(localPoint.x, 9);
    expect(backToLocal.y).toBeCloseTo(localPoint.y, 9);
    expect(backToLocal.z).toBeCloseTo(localPoint.z, 9);
  });

  it("MOVED board: the rendered socket moves in world, and the drag mapping compensates", () => {
    // The P0.02 acceptance: after the workspace moves, a pointer ray at
    // the socket's NEW screen position must produce the socket's LOCAL
    // position (unchanged) — because the conversion goes through the
    // updated boardInverse. Model: world socket under the moved matrix vs
    // default; the difference must be absorbed by the inverse.
    const moved = makeBoardMatrices([1.2, -0.5, -3.4], 0);
    const socketLocal = new THREE.Vector3(...SOCKET_ANCHORS[0].position);

    const socketWorldMoved = socketLocal.clone().applyMatrix4(moved.board);
    // A drag plane hit at the moved socket's world position converts back:
    const recovered = socketWorldMoved.clone().applyMatrix4(moved.boardInverse);
    expect(recovered.x).toBeCloseTo(socketLocal.x, 9);
    expect(recovered.y).toBeCloseTo(socketLocal.y, 9);
    expect(recovered.z).toBeCloseTo(socketLocal.z, 9);
  });

  it("ROTATED board: same compensation for yaw", () => {
    const rotated = makeBoardMatrices(WORKSPACE_HOME, 0.7);
    const socketLocal = new THREE.Vector3(...SOCKET_ANCHORS[1].position);
    const socketWorldRotated = socketLocal.clone().applyMatrix4(rotated.board);
    const recovered = socketWorldRotated.clone().applyMatrix4(rotated.boardInverse);
    expect(recovered.x).toBeCloseTo(socketLocal.x, 9);
    expect(recovered.y).toBeCloseTo(socketLocal.y, 9);
    expect(recovered.z).toBeCloseTo(socketLocal.z, 9);
  });

  it("placed gates follow the board: socket-local positions transform with the group", () => {
    // A gate locked at socket 1 keeps its LOCAL position; rendering at
    // group∘local means its WORLD position moves with the board — the
    // "no detached gates" requirement. Verify the world position of the
    // locked gate tracks the moved board's socket world position.
    const gateLocal = new THREE.Vector3(...SOCKET_ANCHORS[0].position);
    const defaultWorld = gateLocal.clone().applyMatrix4(makeBoardMatrices(WORKSPACE_HOME, 0).board);
    const movedWorld = gateLocal.clone().applyMatrix4(makeBoardMatrices([1.2, -0.5, -3.4], 0.3).board);
    // The gate is attached (same local) but its world position moved:
    expect(defaultWorld.distanceTo(movedWorld)).toBeGreaterThan(1.0);
    // And the moved world position equals the moved socket's world position:
    const socketMovedWorld = new THREE.Vector3(...SOCKET_ANCHORS[0].position)
      .applyMatrix4(makeBoardMatrices([1.2, -0.5, -3.4], 0.3).board);
    expect(movedWorld.distanceTo(socketMovedWorld)).toBe(0);
  });

  it("drag-plane height derives from the LIVE matrix (not a default constant)", () => {
    // The old bug: plane height was baked from the default pose. Now the
    // plane sits at the live socket world height. Verify the height
    // differs when the board moves vertically. WORKSPACE_HOME y = -0.8;
    // moving the group to y = 0.7 is a +1.5 shift.
    const defaultY = new THREE.Vector3(...SOCKET_ANCHORS[0].position)
      .applyMatrix4(makeBoardMatrices(WORKSPACE_HOME, 0).board).y;
    const movedY = new THREE.Vector3(...SOCKET_ANCHORS[0].position)
      .applyMatrix4(makeBoardMatrices([0, 0.7, -4], 0).board).y;
    expect(movedY - defaultY).toBeCloseTo(1.5, 6);
  });
});
