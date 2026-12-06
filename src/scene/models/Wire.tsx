/**
 * Batch H04: reusable, automatically generated visual wire.
 *
 * Purely presentational: no grabbing, dragging, snapping, physics or
 * inventory. Endpoints are supplied by the caller (the guided board today;
 * Free Lab's circuit graph in Batch I). The signal state, when given, is
 * the evaluator's value for the driving net — the wire never computes it.
 *
 * Resources: the tube geometry is owned per wire and disposed when the
 * endpoints change or the wire unmounts; materials are shared per
 * colour/signal (sharedAssets).
 */
import { useEffect, useMemo } from "react";
import { wireGeometry, type Vec3 } from "./wireCurve";
import { wireMaterial } from "./sharedAssets";

export interface WireProps {
  start: Vec3;
  end: Vec3;
  color: string;
  /** Evaluator value of the net this wire carries (null = unknown/none). */
  signal?: 0 | 1 | null;
}

const noRaycast = () => null;

export function Wire({ start, end, color, signal = null }: WireProps) {
  const [sx, sy, sz] = start;
  const [ex, ey, ez] = end;
  const geometry = useMemo(() => wireGeometry([sx, sy, sz], [ex, ey, ez]), [sx, sy, sz, ex, ey, ez]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      name="wire"
      geometry={geometry}
      material={wireMaterial(color, signal)}
      raycast={noRaycast}
    />
  );
}
