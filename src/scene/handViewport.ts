/**
 * Hand-frame → viewport mapping — Member 2 (P1.01, D027).
 *
 * The recognizer emits normalizedPointer in the VIDEO frame ([0,1] origin
 * top-left, MediaPipe convention). Two presentation transforms sit between
 * the video frame and the interactive viewport, and both must be applied in
 * the SAME place or the reticle and the interaction ray diverge:
 *
 *  1. Front-camera mirroring. A user-facing preview is mirrored for natural
 *     presentation (selfie view), so x flips.
 *  2. object-cover crop. The video element scales to FILL the viewport and
 *     crops the overflowing axis: video-x maps to a NARROWER viewport range
 *     when the video is wider than the viewport (portrait phone with a
 *     4:3/16:9 landscape camera is the normal case).
 *
 * `handFrameToViewport` applies both; `videoToViewportX`/`Y` expose the
 * pieces. Consumers: HandReticle (cursor position) and LabScene's
 * handFrameEmitterRef handler (interaction ray, then [0,1]→NDC). Pointer
 * input is unaffected — pointer events already carry viewport coordinates.
 */

export interface ViewportMapping {
  /** Front (user-facing) camera: preview is mirrored, x flips. */
  mirrored: boolean;
  /** Video intrinsic size (videoWidth/videoHeight), pixels. */
  videoWidth: number;
  videoHeight: number;
  /** Viewport (canvas) size, CSS pixels. */
  viewportWidth: number;
  viewportHeight: number;
}

/**
 * Map a normalized [0,1] video-frame coordinate to normalized [0,1]
 * viewport coordinates under object-cover layout + optional mirroring.
 * Values outside [0,1] mean the hand is over the cropped-off region of the
 * video — passed through unclamped; use `isWithinViewport` to detect them.
 */
export function handFrameToViewport(
  point: { x: number; y: number },
  mapping: ViewportMapping
): { x: number; y: number } {
  return {
    x: videoToViewportX(point.x, mapping),
    y: videoToViewportY(point.y, mapping),
  };
}

/** All four dimensions must be positive and finite for the mapping to be
 * defined (video metadata not ready / viewport not laid out yet). */
export function hasValidDimensions(mapping: ViewportMapping): boolean {
  return (
    mapping.videoWidth > 0 &&
    mapping.videoHeight > 0 &&
    mapping.viewportWidth > 0 &&
    mapping.viewportHeight > 0 &&
    Number.isFinite(
      mapping.videoWidth /
        mapping.videoHeight /
        (mapping.viewportWidth / mapping.viewportHeight)
    )
  );
}

/** Map normalized video-x to normalized viewport-x (cover crop + mirror). */
export function videoToViewportX(x: number, mapping: ViewportMapping): number {
  // Unknown geometry: pass through unchanged rather than guessing a center.
  if (!hasValidDimensions(mapping)) return mapping.mirrored ? 1 - x : x;
  const videoAspect = mapping.videoWidth / mapping.videoHeight;
  const viewAspect = mapping.viewportWidth / mapping.viewportHeight;
  // Fraction of the video's x axis visible after cover-cropping.
  const visibleFraction =
    videoAspect > viewAspect ? viewAspect / videoAspect : 1;
  if (visibleFraction <= 0) return mapping.mirrored ? 1 - x : x;
  // Cover EXPANDS the visible band to fill the viewport: the shown slice is
  // only `visibleFraction` of the sensor axis, so a sensor delta maps UP by
  // 1/visibleFraction — divide, never multiply (Q012 P0; multiplication
  // compresses even cropped-out points back inside the viewport).
  const centered = (x - 0.5) / visibleFraction + 0.5;
  // Mirror AFTER crop mapping: the mirror is a presentation flip of the
  // visible image, not of the sensor frame.
  return mapping.mirrored ? 1 - centered : centered;
}

/** Map normalized video-y to normalized viewport-y (cover crop). */
export function videoToViewportY(y: number, mapping: ViewportMapping): number {
  // Unknown geometry: pass through unchanged rather than guessing a center.
  if (!hasValidDimensions(mapping)) return y;
  const videoAspect = mapping.videoWidth / mapping.videoHeight;
  const viewAspect = mapping.viewportWidth / mapping.viewportHeight;
  // Fraction of the video's y axis visible after cover-cropping.
  const visibleFraction =
    videoAspect > viewAspect ? 1 : videoAspect / viewAspect;
  if (visibleFraction <= 0) return y;
  // See videoToViewportX: divide by the visible fraction (Q012 P0).
  return (y - 0.5) / visibleFraction + 0.5;
}

/**
 * True when a mapped viewport point is over the interactive canvas. Values
 * outside [0,1] mean the hand sits over a cropped-off band of the video —
 * those points are PASSED THROUGH, never clamped (Q012 P0): clamping would
 * pretend a cropped-out hand is inside the viewport. Callers decide how to
 * treat out-of-canvas hands (e.g. skip interaction, still show reticle edge).
 */
export function isWithinViewport(point: { x: number; y: number }): boolean {
  return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}

/** True when the video is wider than the viewport and crops horizontally
 * (the portrait-phone-with-landscape-camera case that silently offsets
 * hand x by up to ~21% of the screen at 16:9). */
export function videoCropsHorizontally(mapping: ViewportMapping): boolean {
  return mapping.videoWidth / mapping.videoHeight > mapping.viewportWidth / mapping.viewportHeight;
}

/** [0,1] viewport coordinates → NDC [-1,1] y-up (raycast convention). */
export function viewportToNdc(point: { x: number; y: number }): { x: number; y: number } {
  return {
    x: point.x * 2 - 1,
    y: -(point.y * 2 - 1),
  };
}
