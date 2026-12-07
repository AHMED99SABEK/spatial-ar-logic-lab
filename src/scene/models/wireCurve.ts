/**
 * Batch H04: pure geometry for automatically generated visual wires.
 * A jumper wire leaves each endpoint vertically (as if plugged into a
 * breadboard hole), then arches smoothly between them. The arch height
 * grows with span so long wires clear the components they pass over.
 */
import * as THREE from "three";

export type Vec3 = readonly [number, number, number];

export const WIRE_RADIUS = 0.014;
const BASE_LIFT = 0.07;
const LIFT_PER_UNIT = 0.11;
const MAX_LIFT = 0.32;

/** Arch height above the higher endpoint for a given horizontal span. */
export function wireLift(start: Vec3, end: Vec3): number {
  const span = Math.hypot(end[0] - start[0], end[2] - start[2]);
  return Math.min(MAX_LIFT, BASE_LIFT + LIFT_PER_UNIT * span);
}

/** Smooth cubic Bézier: vertical exit at both ends, arched in between. */
export function wireCurve(start: Vec3, end: Vec3): THREE.CubicBezierCurve3 {
  const top = Math.max(start[1], end[1]) + wireLift(start, end);
  const a = new THREE.Vector3(...start);
  const b = new THREE.Vector3(...end);
  // Control points straight above each end → the wire rises vertically out
  // of the hole and the arch peak stays between the ends.
  const c1 = new THREE.Vector3(start[0], top * 1.25 - start[1] * 0.25, start[2]);
  const c2 = new THREE.Vector3(end[0], top * 1.25 - end[1] * 0.25, end[2]);
  return new THREE.CubicBezierCurve3(a, c1, c2, b);
}

/** Tube segment count scales with length (cheap for short jumpers). */
export function wireSegments(start: Vec3, end: Vec3): number {
  const span = Math.hypot(end[0] - start[0], end[1] - start[1], end[2] - start[2]);
  return Math.max(12, Math.min(40, Math.round(span * 24)));
}

export function wireGeometry(start: Vec3, end: Vec3, radius = WIRE_RADIUS): THREE.TubeGeometry {
  return new THREE.TubeGeometry(wireCurve(start, end), wireSegments(start, end), radius, 8, false);
}
