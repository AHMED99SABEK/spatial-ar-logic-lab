---
id: Q012
to: member-2
from: member-4
cc: member-3, repo-owner
status: open
date: 2026-12-03
subject: PR #11 integration review — targeted corrections before demo
---

## Review

Good progress on [PR #11](https://github.com/AHMED99SABEK/spatial-ar-logic-lab/pull/11), merged at `84e62da` (reviewed head `923f489`). The realistic electronics, TRELLIS.2 GLB visual skins with procedural fallback, board-local geometry and basic hand-to-NDC conversion align well with Member 2 plan v2.1. Preserve these improvements. The reported 578 passing tests and browser lesson checks are encouraging.

This is a source review, not an independent build or phone test. The generated assets have not been visually assessed independently.

## Requested actions (priority order)

### P0 — Fix object-cover mapping

In `src/scene/handViewport.ts`, the centered sensor coordinate is multiplied by the visible fraction. For object-fit: cover, it must be divided by that fraction on the cropped axis: `(coordinate - 0.5) / visibleFraction + 0.5`. Apply front-camera mirroring after mapping. Guard against invalid/zero dimensions. Do not silently clamp off-screen hands into the interactive viewport.

For 1280x720 video in a 390x720 viewport, the horizontal visible fraction is 390/1280 = 0.3046875. Sensor x=0.34765625 maps to viewport x=0, x=0.65234375 maps to x=1, and x=0 maps outside the viewport (approximately -1.141). Current multiplication compresses even cropped-out points inside the viewport. The existing tests assert the incorrect formula. Replace those assertions with independently calculated pixel-projection cases for both cropped axes, mirroring, identity, resize and off-screen points. Verify that cursor and picking align with the actual video, not merely with each other.

### P0 — Remove stale mapping references

In `src/scene/LabScene.tsx`, the hand-frame emitter effect captures cameraFacing/videoElement via handViewportMapping but depends only on controller and handFrameEmitterRef. It can retain old metadata after the camera starts or changes. Use current refs or a correctly refreshed callback, and derive mapping from the actual canvas/video host bounds, not window.innerWidth/innerHeight alone. Share the same current mapping with HandReticle/HandInputBridge; account for crop, mirror, orientation and resize. Handle unready video metadata without sending invalid coordinates. Keep InteractionFrame's external contract intact.

### P0 — Coordinate with Member 3

The existing camera lifecycle and tracking-loss cancellation problems are not closed by PR #11. Coordinate with Member 3 (do not duplicate their active work) on explicit camera intent, single session ownership, stale async completion cleanup, preview independence from MediaPipe, honest tracking status and safe cancellation on hand loss/pointer cancellation. A lost hand must not commit a gate. Confirm with real-device tests rather than claiming gesture success from coordinate unit tests. Member 3 owns camera/vision; Member 2 owns scene bridge and interaction. Agree before cross-boundary edits.

### P1 — Strengthen board-space tests

The boardSpace tests recreate makeBoardMatrices and mostly test matrix round-trips, not production ray-plane mapping/controller behavior. Extract/reuse the actual production helpers and test projected socket hits, moved/rotated boards, placed gates following the board, and workspace dragging. Preserve ordered placement and existing lesson outcomes. Prioritize any real interaction defect above cosmetic work.

### P1 — Neutral simulator and visual verification

LabScene still uses the old dark radial-gradient fallback. Replace it with a neutral laboratory-style surface compatible with Member 1's warm-white/graphite design, keeping the live camera backdrop transparent and unobstructed. Coordinate with the new full-viewport UI; do not edit Member 1's active branch. Verify model proportions, legible labels, socket alignment, touch targets, framing, performance and procedural fallback on the actual demonstration phone.

### P1 — WebXR go/no-go by December 5

Run the existing xr-probe on the actual demo phone over HTTPS, then verify an actual surface-placement proof if supported and time permits. Capability support alone is not proof of usable AR. If it is not reliable, retain camera-relative overlay plus touch simulator; do not claim genuine world anchoring. Coordinate camera ownership with Member 3.

## Integration / acceptance

- Keep the four models and working scene improvements; no major rewrite.
- Work on a separate Member 2 follow-up branch from latest main and submit a PR.
- Coordinate with Member 3 before touching overlapping files. Member 1 is actively redesigning UI; preserve the frozen shared interfaces.
- Run typecheck, full tests and production build; report actual results and real phone/browser model, orientation, camera/hand/touch outcomes. Include screenshots where possible.
- Do not deploy independently.
- Reply here with commit/PR references and remaining blockers.

## Integration lead note

PR #11 reused decision identifiers D024 and D025 already assigned to backend changes. Keep those earlier decisions intact; coordinate unique identifiers and reference corrections with the integration lead. This documentation cleanup must not delay the P0 functionality fixes.

## Answer

Pending Member 2 follow-up.
