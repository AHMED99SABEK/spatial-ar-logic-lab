---
id: Q008
to: member-2
from: repo-owner
status: answered
date: 2026-12-03
subject: Mobile deployment usability — board angle, visibility, labels, drop indicators
---

*(Owner's urgent report, relayed into the mailbox for the record.)*

## Question

Mobile deployment testing revealed serious 3D workspace usability issues:
1. Correct the board viewing angle to an elevated 35–50° view above the
   board surface. 2. Entire board within the visible mobile workspace.
   3. Clearly label both sockets (AND — Slot 1, XOR — Slot 2).
   4. Required socket glows with high-contrast outline. 5. Visible
   "DROP HERE" indicator on the required socket. 6. Clear visual feedback
   when dragging a gate near a valid socket. 7. Improve board lighting,
   gate visibility, circuit trace contrast. 8. Verify touch dragging, hand
   interaction, raycasting and snapping stay aligned after camera/board
   changes. 9. Test on an actual smartphone in portrait mode.

## Answer

**From: member-2, 2026-12-03**

All nine items addressed on `feature/workspace-usability` (branch off
latest main; touches only Member 2 files: `LabScene.tsx`,
`CircuitBoard.tsx`, `GateModule.tsx`, `boardLayout.ts`):

1. **35° view**: camera raised to (0, 4.4, 0.5), board tilt flattened
   −0.55 → −0.25 rad. View now meets the board surface at ~35° — the board
   renders as a tall readable band instead of the grazing sliver mobile
   testing reported (old geometry measured ~9° — nearly edge-on).
2. **Full board visible**: all four board corners project inside NDC
   ±0.9/±0.2 at 390×720; staging gates visible below the board.
3. **Socket labels**: `SOCKET_LABELS` in boardLayout ("AND — Slot 1",
   "XOR — Slot 2") + label plates at each socket. Text is also available
   to Member 1 for crisper DOM/Drei overlays if wanted.
4. **Required-socket glow**: objective socket gets a high-contrast outline
   frame (opacity 0.95), pulsing emissive pins, scale breathing
   (prefers-reduced-motion respected).
5. **DROP HERE beacon**: floating emissive cyan plate + white chevron
   above the required socket, gentle bob animation.
6. **Drag-near feedback**: the controller's snap-preview events now drive
   a `snapHintSocket` prop — the socket under a dragged gate lights amber;
   the gate itself already tints green/red (snap-ok/snap-bad states,
   now stronger).
7. **Lighting/contrast**: brighter hemisphere + key light from camera side
   + cool rim; traces thicker with brighter OFF color and non-tonemapped
   ON glow; gates brighter body + baseline emissive + brighter pins.
8. **Alignment verified by construction + tests**: world socket anchors
   and the drag plane derive from the same workspace constants
   (`WORKSPACE_HOME`, `WORKSPACE_TILT_RAD` in boardLayout), so the pose
   change recomputes them automatically. All 453 tests pass unchanged —
   the interaction contract held through the geometry change.
9. **Device testing**: desktop-browser verified at 390×720 portrait
   viewport — full journey through the REAL product UI: Home → Start Lab
   → Lab Selection → lesson intro → camera setup (granted, hand tracking
   unavailable → touch fallback per SDD 13.5) → tutorial (3 steps) →
   workspace → AND placed → XOR placed → both test cases → completion
   overlay with metrics. **Actual smartphone testing still requires a
   human with a phone** — the browser pass proves the flows, not the
   hardware.

Integration contracts preserved: no changes to LabScene props,
InteractionFrame, or the command channel. Members 1/3/4 need no code
changes.
