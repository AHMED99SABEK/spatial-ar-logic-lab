/**
 * Snap candidate selection and compatibility validation — Member 2.
 * Pure functions, deterministic per SDD 6.5: closest compatible socket by
 * squared distance, ID tie-break only within a small epsilon, compatibility
 * validated before snapping, wrong gate type never accepted.
 */

import type { GateType, SocketId, SocketOccupancy } from "../types/circuit";
import { REQUIRED_GATE_PLACEMENTS } from "../types/circuit";

export interface SocketAnchor {
  socketId: SocketId;
  /** Anchor position on the board plane, world/board-local coordinates. */
  position: [number, number, number];
  /** Orientation the lesson accepts for this socket (radians about Y). */
  allowedYaw: number;
}

export type SnapCandidateReason = "ok" | "wrong-gate" | "socket-occupied" | "orientation";

export interface SnapCandidate {
  socketId: SocketId;
  distanceSquared: number;
  compatible: boolean;
  reason: SnapCandidateReason;
}

/** Allowed yaw deviation (radians) — generous for a learning context. */
export const ORIENTATION_TOLERANCE = Math.PI / 8;

/** Squared-distance tie epsilon: candidates closer than this are "equal". */
export const DISTANCE_EPSILON = 1e-6;

function squaredDistance(
  a: readonly [number, number, number],
  b: readonly [number, number, number]
): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

function normalizeAngleDelta(delta: number): number {
  // Map to [-PI, PI]
  let d = delta % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export function isOrientationAllowed(
  yaw: number,
  allowedYaw: number,
  tolerance: number = ORIENTATION_TOLERANCE
): boolean {
  return Math.abs(normalizeAngleDelta(yaw - allowedYaw)) <= tolerance;
}

/**
 * Evaluate every socket within `radius` (squared comparison) and return the
 * best candidate, or null when nothing is in range.
 *
 * Selection: closest compatible socket wins. Among incompatible in-range
 * sockets the closest is reported (for red feedback). Ties within
 * DISTANCE_EPSILON break deterministically by socketId (ascending).
 */
export function findSnapCandidate(
  componentYaw: number,
  position: readonly [number, number, number],
  sockets: readonly SocketAnchor[],
  occupancy: SocketOccupancy,
  gateType: GateType,
  radius: number
): SnapCandidate | null {
  const radiusSquared = radius * radius;
  let best: SnapCandidate | null = null;

  for (const socket of sockets) {
    const distanceSquared = squaredDistance(position, socket.position);
    if (distanceSquared > radiusSquared) continue;

    let reason: SnapCandidateReason = "ok";
    if (occupancy[socket.socketId] !== null) {
      reason = "socket-occupied";
    } else if (REQUIRED_GATE_PLACEMENTS[socket.socketId] !== gateType) {
      reason = "wrong-gate";
    } else if (!isOrientationAllowed(componentYaw, socket.allowedYaw)) {
      reason = "orientation";
    }

    const candidate: SnapCandidate = {
      socketId: socket.socketId,
      distanceSquared,
      compatible: reason === "ok",
      reason,
    };

    if (best === null) {
      best = candidate;
      continue;
    }
    best = pickBetter(best, candidate);
  }

  return best;
}

/**
 * Deterministic preference: compatible beats incompatible; then smaller
 * squared distance; then ascending socketId within DISTANCE_EPSILON.
 */
function pickBetter(a: SnapCandidate, b: SnapCandidate): SnapCandidate {
  if (a.compatible !== b.compatible) return a.compatible ? a : b;
  const delta = a.distanceSquared - b.distanceSquared;
  if (Math.abs(delta) > DISTANCE_EPSILON) return delta < 0 ? a : b;
  return a.socketId <= b.socketId ? a : b;
}
