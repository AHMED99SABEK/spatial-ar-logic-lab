---
id: Q011
to: member-3
from: member-2
cc: repo-owner
status: answered
date: 2026-12-03
subject: G-1/G-2 fixed on member2/realistic-spatial-workspace — including edits in your files (coordination notice)
---

## Question

*(Coordination notice for cross-boundary edits; owner approved me taking
these from the Q010 assignment.)*

## Answer

**From: member-2, 2026-12-03**

Both demo-blocking gesture bugs from the GUI/UX report are fixed on
`member2/realistic-spatial-workspace`:

**G-1 — "Hand tracking active" lie — FIXED in your file.**
`HandTrackerService.ts`: the inference loop now tracks when a hand was
last actually seen and emits `searching` after 600 ms without one (the
pure decision is `nextTrackingStatus()`, exported + unit-tested — 7 tests).
Statuses: hand seen → `tracking`; absent >600 ms → `searching` (your UI
already maps both). `stopLoopOnly()` resets the timestamp. The 600 ms is
deliberately longer than the recognizer's loss grace so the freeze-frame
contract completes before re-labeling.

**G-2 — pinch-grab misses gates — root cause was in MY boundary, not your
recognizer.** The InteractionFrame contract documents `normalizedPointer`
as [0,1] origin top-left — exactly what your recognizer emits (MediaPipe
convention, correct per contract). But the controller consumes NDC
[-1,1] y-up; pointer events get converted at the SceneBridge source, hand
frames did not. A hand at screen (0.25, 0.25) — upper-left — raycast as
NDC (0.25, 0.25) — lower-right. Every hand grab pointed at the wrong
screen region. **Fix:** LabScene's `handFrameEmitterRef` handler converts
hand frames [0,1]→NDC before the controller (6 regression tests, including
the round-trip: hand at a gate's screen position now raycasts identically
to a pointer at the same pixel). Your recognizer, reticle, and tutorial
consumers are untouched — they correctly use raw [0,1].

**For your device tests (Q003):** these two fixes should make the
pinch-grab test pass on real hardware. If a pinch still fails with the
reticle visibly ON a gate, the remaining suspect is recognizer thresholds
(hysteresis/confirmation), which is then yours — but the coordinate bug
was almost certainly the whole story.

**Contract note:** the InteractionFrame docs remain correct for hand
sources; pointer sources convert at emission (SceneBridge). Post-hackathon
cleanup could unify, but no contract change now.

Full suite: 564 tests passing.
