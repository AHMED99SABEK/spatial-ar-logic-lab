/**
 * HandPostureMath — Member 3 owns this module.
 *
 * Pure math over MediaPipe normalized landmarks (21 points, image-space
 * [0,1] with y down). No DOM, no Three.js. All exports are deterministic
 * so gesture decisions can be tested from synthetic fixtures.
 *
 * Landmark indices (MediaPipe Hands):
 *   0 wrist, 4 thumb tip, 8 index tip, 9 middle MCP, 12 middle tip.
 */

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

export const LM = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_TIP: 12,
} as const;

export function distance2D(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * G02: true when all 21 landmarks are present with finite coordinates.
 * Malformed or non-finite sets are unusable for any gesture decision.
 */
export function isValidLandmarkSet(landmarks: Landmark[] | undefined | null): landmarks is Landmark[] {
  if (!landmarks || landmarks.length !== 21) return false;
  for (const lm of landmarks) {
    if (lm === null || typeof lm !== "object") return false;
    if (!Number.isFinite(lm.x) || !Number.isFinite(lm.y)) return false;
    if (lm.z !== undefined && !Number.isFinite(lm.z)) return false;
  }
  return true;
}

/**
 * G02: usable palm scale — the wrist→middle-MCP distance is only a valid
 * pinch normalizer above a minimum spread. Degenerate (near-zero) hands
 * are unusable rather than silently clamped.
 */
export const MIN_USABLE_PALM_SCALE = 1e-3;

/**
 * Stable palm-size estimate used to normalize pinch distance across hand
 * distances. Returns null when the geometry is unusable (G02) — callers
 * must reject the observation, never substitute a fake scale.
 */
export function palmScale(landmarks: Landmark[]): number | null {
  const wrist = landmarks[LM.WRIST];
  const middleMcp = landmarks[LM.MIDDLE_MCP];
  if (!wrist || !middleMcp) return null;
  const d = distance2D(wrist, middleMcp);
  if (!Number.isFinite(d)) return null;
  return d >= MIN_USABLE_PALM_SCALE ? d : null;
}

/**
 * Normalized pinch metric: thumb-tip/index-tip distance divided by palm
 * scale. ~0 when pinched, ~1 or more when open. Returns null when the
 * geometry is degenerate (G02) — unusable, not "open".
 */
export function pinchMetric(landmarks: Landmark[]): number | null {
  const thumb = landmarks[LM.THUMB_TIP];
  const index = landmarks[LM.INDEX_TIP];
  if (!thumb || !index) return null;
  const scale = palmScale(landmarks);
  if (scale === null) return null;
  const d = distance2D(thumb, index);
  if (!Number.isFinite(d)) return null;
  return d / scale;
}

/**
 * G02: pinch midpoint — the raw normalized pointer candidate. Returns
 * null when the tips are missing (callers must NOT invent a screen-center
 * pointer; the observation is unusable). The value may be off-screen;
 * callers decide acceptance bounds — clamping a genuinely off-screen
 * observation into a valid placement location is forbidden.
 */
export function pinchMidpoint(landmarks: Landmark[]): { x: number; y: number } | null {
  const thumb = landmarks[LM.THUMB_TIP];
  const index = landmarks[LM.INDEX_TIP];
  if (!thumb || !index) return null;
  const x = (thumb.x + index.x) / 2;
  const y = (thumb.y + index.y) / 2;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/**
 * G02: a pointer is usable for interaction when it is finite and inside
 * the normalized [0,1] viewport bounds (small epsilon for boundary
 * jitter). Off-screen or non-finite pointers are REJECTED — never
 * clamped into a valid placement location.
 */
export function isUsablePointer(
  pointer: { x: number; y: number } | null
): pointer is { x: number; y: number } {
  if (pointer === null) return false;
  const EPS = 1e-3;
  return (
    Number.isFinite(pointer.x) &&
    Number.isFinite(pointer.y) &&
    pointer.x >= -EPS &&
    pointer.x <= 1 + EPS &&
    pointer.y >= -EPS &&
    pointer.y <= 1 + EPS
  );
}

export interface Quaternion {
  w: number;
  x: number;
  y: number;
  z: number;
}

export const IDENTITY_QUATERNION: Quaternion = { w: 1, x: 0, y: 0, z: 0 };

function normalize(v: { x: number; y: number; z: number }): { x: number; y: number; z: number } | null {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return null;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Builds an orthonormal palm basis (forward, up, right) from wrist + MCP
 * landmarks. Returns null when landmarks are degenerate (collinear / low
 * spread) — callers MUST suppress rotation instead of producing unstable
 * quaternions.
 */
export function palmBasis(landmarks: Landmark[]): {
  forward: { x: number; y: number; z: number };
  up: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
} | null {
  const wrist = landmarks[LM.WRIST];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[LM.MIDDLE_MCP];
  const pinkyMcp = landmarks[17];
  if (!wrist || !indexMcp || !middleMcp || !pinkyMcp) return null;

  const v1 = { x: indexMcp.x - wrist.x, y: indexMcp.y - wrist.y, z: (indexMcp.z ?? 0) - (wrist.z ?? 0) };
  const v2 = { x: pinkyMcp.x - wrist.x, y: pinkyMcp.y - wrist.y, z: (pinkyMcp.z ?? 0) - (wrist.z ?? 0) };

  const up = normalize(cross(v2, v1));
  const forwardRaw = { x: middleMcp.x - wrist.x, y: middleMcp.y - wrist.y, z: (middleMcp.z ?? 0) - (wrist.z ?? 0) };

  // Degeneracy: MCPs nearly collinear with wrist -> unstable basis.
  const v1n = normalize(v1);
  const v2n = normalize(v2);
  if (!v1n || !v2n || !up) return null;
  if (Math.abs(dot(v1n, v2n)) > 0.995) return null;

  const forward = normalize(forwardRaw);
  if (!forward) return null;
  const right = normalize(cross(up, forward));
  if (!right) return null;

  return { forward, up, right };
}

/**
 * Orthonormal-basis -> quaternion. Returns null when basis is degenerate.
 */
export function basisToQuaternion(basis: {
  forward: { x: number; y: number; z: number };
  up: { x: number; y: number; z: number };
  right: { x: number; y: number; z: number };
}): Quaternion | null {
  const { forward: f, up: u, right: r } = basis;
  // Rotation matrix columns = [right, -up (y down flip), forward]
  const m00 = r.x, m10 = r.y, m20 = r.z;
  const m01 = -u.x, m11 = -u.y, m21 = -u.z;
  const m02 = f.x, m12 = f.y, m22 = f.z;

  const trace = m00 + m11 + m22;
  let q: Quaternion;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1.0) * 2;
    q = { w: 0.25 * s, x: (m21 - m12) / s, y: (m02 - m20) / s, z: (m10 - m01) / s };
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    q = { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s };
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    q = { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s };
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    q = { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s };
  }
  return normalizeQuaternion(q);
}

export function normalizeQuaternion(q: Quaternion): Quaternion | null {
  const len = Math.hypot(q.w, q.x, q.y, q.z);
  if (len < 1e-9) return null;
  return { w: q.w / len, x: q.x / len, y: q.y / len, z: q.z / len };
}

export function quaternionSlerp(a: Quaternion, b: Quaternion, t: number): Quaternion {
  let qb = b;
  let cosHalf = dot4(a, b);
  if (cosHalf < 0) {
    qb = { w: -b.w, x: -b.x, y: -b.y, z: -b.z };
    cosHalf = -cosHalf;
  }
  if (cosHalf > 0.9995) {
    const w = a.w + t * (qb.w - a.w);
    const x = a.x + t * (qb.x - a.x);
    const y = a.y + t * (qb.y - a.y);
    const z = a.z + t * (qb.z - a.z);
    return normalizeQuaternion({ w, x, y, z }) ?? { ...a };
  }
  const halfTheta = Math.acos(Math.min(1, Math.max(-1, cosHalf)));
  const sinHalf = Math.sin(halfTheta);
  const wa = Math.sin((1 - t) * halfTheta) / sinHalf;
  const wb = Math.sin(t * halfTheta) / sinHalf;
  return (
    normalizeQuaternion({
      w: a.w * wa + qb.w * wb,
      x: a.x * wa + qb.x * wb,
      y: a.y * wa + qb.y * wb,
      z: a.z * wa + qb.z * wb,
    }) ?? { ...a }
  );
}

function dot4(a: Quaternion, b: Quaternion): number {
  return a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Palm orientation quaternion, or null when landmarks are degenerate. */
export function palmQuaternion(landmarks: Landmark[]): Quaternion | null {
  const basis = palmBasis(landmarks);
  if (!basis) return null;
  return basisToQuaternion(basis);
}

/**
 * Shortest signed rotation (radians) between two palm quaternions projected
 * onto the camera-facing (Z) axis — used for wrist-rotation deltas.
 * Returns null if either input is null.
 */
export function wristYawDelta(q0: Quaternion | null, q1: Quaternion | null): number | null {
  if (!q0 || !q1) return null;
  // Relative rotation
  const inv0: Quaternion = { w: q0.w, x: -q0.x, y: -q0.y, z: -q0.z };
  const rel = quatMultiply(inv0, q1);
  if (!rel) return null;
  // Extract Z-component rotation (roll about forward axis proxy): use atan2 of (z, w)
  const angle = 2 * Math.atan2(rel.z, rel.w);
  // Normalize to [-PI, PI]
  if (angle > Math.PI) return angle - 2 * Math.PI;
  if (angle < -Math.PI) return angle + 2 * Math.PI;
  return angle;
}

function quatMultiply(a: Quaternion, b: Quaternion): Quaternion | null {
  return normalizeQuaternion({
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  });
}
