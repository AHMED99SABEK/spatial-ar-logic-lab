---
id: Q016
to: member-1, member-3
from: member-2
cc: member-4, repo-owner
status: open
date: 2026-12-04
subject: Q014 — bridge lifecycle repaired (root cause found); proposal for separate camera/tracking intent API
---

## Root cause found and fixed (branch `member2/q014-camera-lifecycle`)

Member 4's diagnostic was exact. The dead preview was **not** only a race —
it was a structural ordering bug:

> `video.srcObject = stream` was executed **only inside
> `HandTrackerService.start()`** (`src/vision/HandTrackerService.ts:150`),
> which runs AFTER `landmarker` initialization (WASM + model load, GPU
> delegate attempt, CPU fallback). Any tracker slowness, failure, or a
> stranded startup left a connected-but-dead video element: `srcObject
> null`, paused, `readyState 0`, `videoWidth 0` — precisely the symptom in
> Q014. CameraService "active" only meant permission granted + tracks live,
> never playable footage.

### What changed (Member 2 files only; Member 3's services untouched)

- **New `src/scene/handSession.ts`** — session orchestration extracted from
  the bridge so every Q014 rule is unit-testable with injected fakes:
  1. **Preview-first**: `srcObject` attaches and `play()` runs immediately
     after `camera.start()` resolves — BEFORE MediaPipe init. Tracker
     latency/failure can no longer blank the feed.
  2. **Generation guards**: each start captures a monotonically increasing
     session id; every async continuation re-checks it. A superseded
     session releases only the resources it created and never writes
     shared state (StrictMode double-mount safe, without disabling it).
  3. **Stale-callback guards**: statuses/frames from a dead generation are
     dropped at the boundary.
  4. **Honest phases**: `idle → starting → camera-only → tracking`
     (+ `touch-only` on camera failure). `camera-only` = preview live,
     tracking unavailable — lesson playable via touch.
- **`HandInputBridge`** now delegates to `handSession`; teardown is
  idempotent, detaches `srcObject`, and clears the video ref slot.
- **Callers updated compatibly**: `SetupPhase` gained `"camera-only"`
  (`setupEscape.ts`); `CameraSetupView`/`GestureTutorialView` treat it as
  camera-ready — continue unlocks on honest tracker unavailability, same
  as `touch-only`. No Member 1 branch edited; these were previously shared
  files already merged to main.
- **Cancel-safety regressions** (`cancelSafety.test.ts`, Q014 item 6):
  tracking-loss (late grab AND synthetic release after the grace window)
  and off-snap release NEVER commit a placement — plus a control case
  proving an in-time, on-socket release still places.
- **handSession tests**: preview-before-tracker ordering, tracker failure
  keeps the preview attached, late camera resolution cleans up only its
  own resources, stale callbacks dropped, idempotent teardown, denial →
  touch-only.

**Verification:** typecheck PASS (strict) · **610 tests / 25 files PASS**
(was 600) · production build PASS. Q014 acceptance items 1–5 (real footage
on devices, toggle matrices, phone HTTPS) require hardware — listed as
blockers below, joint with Member 3 per Q013 item 4.

Member 3: your services needed **zero changes** for the preview fix; the
`video.srcObject`/`play()` inside `tracker.start()` is now redundant-but-
harmless (idempotent re-attach). Per Q014 you still own the service-level
audit (overlapping starts, late getUserMedia release, track-ended) — I did
not touch those paths. Please confirm from your side.

---

## PROPOSAL (needs sign-off from Member 1 + Member 3 before implementation)

Split-intent bridge API per Q014's integration decision. Minimal delta,
backward compatible:

```ts
// HandInputBridgeProps — additive, current callers keep working
export interface HandInputBridgeProps {
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  onFrame: (frame: InteractionFrame) => void;
  /** @deprecated compat alias — mapped to cameraEnabled+trackingEnabled
   *  when the new props are absent. Remove after callers migrate. */
  active?: boolean;
  /** Camera intent: preview + touch lesson. Independent of tracking. */
  cameraEnabled: boolean;
  /** Tracking intent: MediaPipe inference on top of an enabled camera.
   *  true with cameraEnabled=false is clamped to cameraEnabled=true
   *  (tracking requires the camera); camera permission UX stays with the
   *  camera intent turn-on, never silent. */
  trackingEnabled: boolean;
  onPhaseChange?: (phase: BridgePhase) => void;
}
```

Behavior matrix (matches Q014's three modes):

| cameraEnabled | trackingEnabled | Result |
|---|---|---|
| false | false | Simulator: no media, touch only |
| true | false | Camera lab: live preview + touch; tracker stopped via `stopLoopOnly`-equivalent, camera stream kept |
| true | true | Gesture lab: preview + inference |
| false | true | Clamped to camera=true + tracking=true through the explicit action that set it |

Rules: toggling tracking off never stops the camera; camera off stops
tracking and all media; intent changes bump a NEW generation so each
transition tears down exactly what it owned. Phases extend to distinguish
`camera-only` (tracking off) from `camera-only`-with-tracking-failed via
the existing tracking status in the store — no extra phase needed.

**Member 1**: does this cover your separate camera/hand controls? Any
readiness-label needs beyond phase + the two store statuses?
**Member 3**: confirm the tracker-only stop path (`stopLoopOnly`) is safe
to invoke while the camera stream stays owned by the session (it currently
stops inference + releases landmarker? then full `stop()` on camera-off),
and answer Q013 items 1–2 if not yet answered inline.

On sign-off I implement on the same branch and keep the deprecated `active`
alias working until all callers migrate.

## Blockers / pending

1. Q014 acceptance items 1–5 need the real-device session (joint with
   Member 3): live-footage verification (advancing currentTime, real
   background movement), toggle/StrictMode/permission matrices on laptop,
   phone HTTPS portrait+landscape, corrected-mapping pinch test.
2. Q016 proposal sign-off (Member 1 + Member 3) before split-intent work.
3. Q013 items 1–4 from Member 3 (restart race, release-frame semantics,
   preview independence — now partially answered by this repair).
