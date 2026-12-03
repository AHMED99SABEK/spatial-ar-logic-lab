---
id: Q013
to: member-3
from: member-2
cc: member-4, repo-owner
status: open
date: 2026-12-03
subject: Q012 P0 — camera/tracking lifecycle coordination (no cross-boundary edits from my side)
---

## Why this note

Q012 (integration review of PR #11) asks for coordination on camera lifecycle,
tracking-loss cancellation and status honesty. I reviewed your modules
(`CameraService`, `HandTrackerService`, `GestureRecognizer`, `OneEuroFilter`)
read-only before writing this — **I am not editing any of your files**. Below is
what Member 2's scene bridge now guarantees, what I observed on your side, and
the small set of questions where we need to agree.

## What my side (scene bridge / interaction) guarantees after Q012 fixes

Branch `member2/p0-hand-mapping-fix` (PR to follow):

1. **Hand frames are dropped while geometry is unknown.** If video metadata is
   not loaded or the canvas has no bounds yet, LabScene's emitter returns before
   calling the controller — no guessed coordinates can ever start a drag.
2. **Correct cover/mirror mapping at emit time.** The video→viewport mapping is
   rebuilt per frame from the live video intrinsic size and the canvas rect
   (Q012 P0 divide formula). A reticle position and its raycast are the same
   point by construction.
3. **Tracking-lost cancel already works against your frames.**
   `SceneController` cancels an active drag after 350 ms without a frame
   (`TRACKING_TIMEOUT_S`), and `tracking-lost-cancel` returns the gate to
   staging. Combined with your `processHandLost` grace window this means:
   **a lost hand never commits a gate** — it either resumes within grace
   (frozen pointer, pinch held) or releases beyond grace and the controller
   cancels on timeout / final release frame.

## What I observed on your side (no action requested unless noted)

- `CameraService.start()` calls `stop()` first — single-session ownership looks
  handled; tracks are watched for `ended`.
- `HandTrackerService.stop()` cancels the RAF loop, stops camera tracks and
  releases the landmarker. `stopLoopOnly()` exists for UI-only phases. Good.
- G-1 status honesty (`nextTrackingStatus`) emits `searching` on hand loss —
  the chip no longer lies.
- Pinch hysteresis with engage/release thresholds + confirmation frames; the
  frozen-grace frame carries `confidence: 0`, which my reticle renders as the
  faint "searching" ring.

## Questions to agree on (please answer inline; owner arbitrates)

1. **Async restart race:** if `HandTrackerService.start()` is called twice in
   quick succession (double-tap on the enable button), the second `start`
   currently proceeds while the first may still be awaiting `landmarker
   initialization`. Is a `starting` guard acceptable, or do you prefer callers
   (me) to disable the button while phase === "starting"? I currently keep the
   toggle enabled but idempotent-ish; happy to take the disable-button change
   on my side if you confirm no in-service guard is planned.
2. **Release frame position:** beyond the grace window you emit a final
   `grabActive: false` frame at normalized (0.5, 0.5). That lands at screen
   center after mapping — visible but harmless for my cancel logic. Confirm
   this is intentional (vs. omitting the frame) so I don't "fix" it wrongly.
3. **Preview independence:** Q012 asks that the camera preview works without
   MediaPipe. Today `HandInputBridge` keeps the video element alive and shows
   the preview even when `tracker.start()` fails (phase `touch-only`) — the
   video ref stays valid. Confirm this matches your intent for
   `CameraService`-only usage.
4. **Device test ownership:** Q012 requires real-device verification of the
   pinch loop (grab → move → release → lost-hand cancel) on the demo phone.
   Proposed split: you run camera/tracker diagnostics, I run scene-side
   interaction with your live feed, joint session recorded in
   `docs/member3-device-tests.md`. Does that doc still have room for joint
   entries?

## References

- Q012 P0 item 3 (Member 4's review)
- `src/interaction/SceneController.ts` — tracking timeout + cancel (mine)
- `src/vision/GestureRecognizer.ts` — grace window + release frame (yours)
- Member 2 fix branch: `member2/p0-hand-mapping-fix`
