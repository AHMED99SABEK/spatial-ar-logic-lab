/**
 * H06 regression: switch B stays tappable after a gate is seated in socket 1.
 */
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  GATE_SIZE,
  SOCKET_ANCHORS,
  SWITCH_A_POS,
  SWITCH_B_POS,
  SWITCH_HITBOX,
  WORKSPACE_HOME,
  WORKSPACE_TILT_RAD,
} from "./boardLayout";
import { framingFov } from "./cameraFraming";
import { pickHitTarget, type RayHitCandidate } from "./hitPriority";

const comp = (id: string, depth: number, locked: boolean): RayHitCandidate => ({
  result: { target: { kind: "component", id }, depth },
  lockedComponent: locked,
});
const sw = (id: "a" | "b", depth: number): RayHitCandidate => ({
  result: { target: { kind: "input-switch", id }, depth },
  lockedComponent: false,
});

describe("pickHitTarget", () => {
  it("a locked placed gate does not shadow a switch behind it", () => {
    expect(pickHitTarget([comp("inventory-AND", 4.1, true), sw("b", 4.6)])?.target).toEqual({
      kind: "input-switch",
      id: "b",
    });
  });

  it("tapping a locked gate with nothing behind still returns the gate", () => {
    expect(pickHitTarget([comp("inventory-AND", 4.1, true)])?.target.id).toBe("inventory-AND");
  });

  it("an unlocked (grabbable) gate still wins over a switch behind it", () => {
    expect(pickHitTarget([comp("inventory-XOR", 4.1, false), sw("b", 4.6)])?.target.id).toBe("inventory-XOR");
  });

  it("a locked gate in front of a grabbable gate yields the locked gate (no grab-through)", () => {
    expect(pickHitTarget([comp("inventory-AND", 4, true), comp("inventory-XOR", 5, false)])?.target.id).toBe(
      "inventory-AND"
    );
  });

  it("nearest-first order is kept when nothing is locked; no hits → null", () => {
    expect(pickHitTarget([sw("a", 3), comp("x", 4, false)])?.target.id).toBe("a");
    expect(pickHitTarget([])).toBeNull();
  });
});

describe("H06 — real hitbox geometry under the production framing", () => {
  const board = new THREE.Matrix4().compose(
    new THREE.Vector3(...WORKSPACE_HOME),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(WORKSPACE_TILT_RAD, 0, 0, "YXZ")),
    new THREE.Vector3(1, 1, 1)
  );
  const inverse = board.clone().invert();
  const anchor = SOCKET_ANCHORS[0].position;
  // GateModule's REAL hitbox (GATE_SIZE + 0.5/0.45/0.4) seated at socket 1.
  const gateBox = new THREE.Box3(
    new THREE.Vector3(anchor[0] - (GATE_SIZE.width + 0.5) / 2, anchor[1] - (GATE_SIZE.height + 0.45) / 2, -(GATE_SIZE.depth + 0.4) / 2),
    new THREE.Vector3(anchor[0] + (GATE_SIZE.width + 0.5) / 2, anchor[1] + (GATE_SIZE.height + 0.45) / 2, (GATE_SIZE.depth + 0.4) / 2)
  );
  const switchBox = (p: readonly number[]) =>
    new THREE.Box3(
      new THREE.Vector3(p[0] - SWITCH_HITBOX.width / 2, 0.15 - SWITCH_HITBOX.height / 2, p[2] - SWITCH_HITBOX.depth / 2),
      new THREE.Vector3(p[0] + SWITCH_HITBOX.width / 2, 0.15 + SWITCH_HITBOX.height / 2, p[2] + SWITCH_HITBOX.depth / 2)
    );

  it.each([
    [1280, 720],
    [390, 844],
    [844, 390],
  ])("at %ix%i a tap on either switch body resolves to that switch", (w, h) => {
    const camera = new THREE.PerspectiveCamera(framingFov(w, h), w / h, 0.1, 50);
    camera.position.set(0, 4.4, 0.5);
    camera.lookAt(0, -0.8, -4);
    camera.updateMatrixWorld();
    for (const [id, pos] of [["a", SWITCH_A_POS], ["b", SWITCH_B_POS]] as const) {
      for (const dx of [-0.1, 0, 0.1]) {
        const target = new THREE.Vector3(pos[0] + dx, 0.16, pos[2]).applyMatrix4(board);
        const dir = target.sub(camera.position).normalize();
        const origin = camera.position.clone().applyMatrix4(inverse);
        const local = new THREE.Ray(origin, camera.position.clone().add(dir).applyMatrix4(inverse).sub(origin));
        const hit = new THREE.Vector3();
        const candidates: RayHitCandidate[] = [];
        if (local.intersectBox(gateBox, hit)) candidates.push(comp("inventory-AND", hit.distanceTo(origin), true));
        if (local.intersectBox(switchBox(pos), hit)) candidates.push(sw(id, hit.distanceTo(origin)));
        candidates.sort((p, q) => p.result.depth - q.result.depth);
        expect(pickHitTarget(candidates)?.target, `${id} dx=${dx}`).toEqual({ kind: "input-switch", id });
      }
    }
  });
});
