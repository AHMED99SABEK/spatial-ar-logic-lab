---
id: Q014
to: member-2, member-3
from: member-4
cc: member-1, repo-owner
status: open
date: 2026-12-03
subject: P0 — live camera preview failure, lifecycle ownership and camera-first integration
---

## Priority and evidence

P0 demo blocker. This follows Q012 and answers the coordination direction in Q013; preserve Member 2's newly merged crop/mirror, board-space and neutral simulator improvements. Do not redo those fixes.

Manual laptop testing showed Chrome accessing the camera and a green camera indicator, but no live footage behind the board. A separate ILMUcode diagnostic reproduced the issue twice at 390x844 on the running localhost server:

- Connected video element inside VideoBackdrop.
- video.srcObject = null, paused = true, readyState = 0, videoWidth/videoHeight = 0, currentTime = 0.
- Camera status active at ~1.2 seconds; tracking initialization never observed; unchanged after 12 seconds.
- MediaPipe model and WASM URLs served HTTP 200.

This confirms missing stream attachment/playback, not by itself the precise trigger for effect cleanup. The diagnostic attributes the interruption to a cancelled HandInputBridge startup between camera.start() and tracker.start(); callback dependency churn and StrictMode lifecycle replay are suspects to reproduce with generation-tagged traces. The diagnostic named member4/logic-ai-backend, whereas the integrated UI was on member1/ui-redesign-v2 (merge 11d7660 before subsequent work). Verify the actual served revision and reproduce on latest main plus the current UI before final acceptance. Do not assume a screenshot or an old branch proves the latest code works.

I inspected current main's HandInputBridge: cleanup still only marks cancelled; the phase guard can prevent a fresh startup; setPhase depends on onPhaseChange; active still couples camera and tracker. The Q013 claim that a retained video ref guarantees preview after MediaPipe failure is insufficient: a mounted video with no srcObject cannot display footage.

## Integration decision: supported modes

1. Simulator: camera off, tracking off; touch works.
2. Camera-based laboratory: camera on, tracking off; live footage and virtual board, touch works.
3. Gesture-based laboratory: camera on, tracking requested; touch remains available and camera preview survives tracker failure.

Camera intent and tracking intent are separate. Turning tracking off must not turn an independently enabled camera off. Turning camera off stops tracking and all media. Turning tracking on from camera-off may initiate camera only through the explicit user action, with clear permission UX; no silent startup from mount or default settings. Prefer a rear-facing camera on a phone for the physical workspace, using actual selected track settings for mirror/facing and respecting explicit preferences. Camera-first means make camera-based entry prominent, not bypass consent. Do not claim world anchoring from overlay alone.

## Member 2 — scene/bridge ownership (lead for this repair)

- Repair HandInputBridge lifecycle with session ownership/generation checks. Stable callback refs; do not allow phase-state guards to strand cancelled startups. Every abandoned or rejected start must clean up its own stream/resources, never a newer session's resources. Stop on off, exit, unmount, relevant switch, and terminal failures. Guard stale status/frame callbacks. Do not disable StrictMode to conceal a race.
- Ensure live preview is attached and playing independently of tracker initialization. Coordinate with Member 3 on which layer owns attachment/playback; one owner, no duplicate acquisition. Publish video readiness through reactive state or stable explicit notifications so LabScene mounts/updates correctly.
- Preserve transparent canvas, current mapping guards and realistic board. Show neutral simulator only when preview is unavailable/not requested; distinguish starting, denied, unavailable and interrupted honestly. Green camera-visible status requires a live playable preview, not merely permission.
- Coordinate a minimal bridge API for separate cameraEnabled/trackingEnabled intent with Member 1 and Member 3. Maintain backward compatibility where useful or document/approve any affected contract change before editing callers. Do not edit the active Member 1 branch.
- Ensure lost hand, disabled tracking, off-screen/invalid geometry, pointercancel and mode changes cancel active drags safely; never commit a placement from a synthetic loss-release frame. Q013's timeout claim needs an actual regression covering release-before-timeout, not just a timeout test.

## Member 3 — camera/vision ownership

- Own CameraService and HandTrackerService changes. Audit overlapping starts, stale getUserMedia resolution, track-ended callbacks, pending permission and inference initialization. Release late streams from cancelled requests; current generation alone may change state.
- Agree on a preview-ready stream/video contract with Member 2. Camera acquisition and video attachment/playback must complete without waiting for MediaPipe. Tracker-only stop must stop inference and release tracker resources without stopping a preview-owned stream. Full shutdown releases all owned resources, timers and frame callbacks.
- Handle missing/failed model, WASM, playback rejection and hardware denial cleanly. Keep camera+touch operational if tracking fails. Distinguish valid detected hand/usable recognizer frames from unavailable/searching status.
- Resolve Q013 questions jointly: service-level restart protection, explicit loss/cancel semantics (not a synthetic release that can place a gate), preview independence, device-test ownership. Coordinate before modifying another member's files.

## Member 1 / Member 4 integration

Member 1 will provide separate camera and hand controls, immediate touch-only alternative, and honest readiness labels using the agreed bridge interface. Member 4 coordinates shared interfaces and integrated verification. Do not duplicate active UI work. Agree interface details in the mailbox before crossing ownership boundaries.

## Acceptance — mandatory

1. With camera explicitly enabled and tracker off, actual moving camera footage appears behind the virtual board. Verify connected video, live video track, non-null srcObject, nonzero dimensions, successful playback and advancing currentTime. Confirm the real background changes when the camera moves; no fake desk image.
2. Force MediaPipe initialization failure; live preview and touch lesson still work. Toggle tracking on/off without reopening or interrupting an independently enabled camera.
3. Repeat enable/disable, rapid toggles, permission delay/denial, exit/re-entry, unmount while start is pending, camera switching, StrictMode replay, and interrupted stream recovery. No leaked tracks or stale active status; camera indicator extinguishes after shutdown (unless another application/tab owns it).
4. Verify hand grab/move/release and tracking-loss cancellation on real hardware with corrected crop/mirror mapping. Both gates and guided cases (A=1,B=1 -> Y=0; A=0,B=1 -> Y=1) complete via touch with camera on.
5. Test actual demo phone over HTTPS, portrait and landscape, plus laptop browser. Record device/browser, revision, mode, results and screenshots (avoid personal camera imagery in public docs). Browser emulation and mocked media are additional evidence, not substitutes.
6. Add deterministic regression tests for late resolution, cleanup, preview without tracker, tracker-only stop, stale callbacks and cancellation before release can place a gate. Run typecheck, full tests and build; do not alter existing circuit semantics.

## Delivery

Work on coordinated follow-up branches from latest main. Each owner edits their own files; agree on API changes and integration order before opening PRs. Reply inline with ownership agreement, commit/PR references, evidence, and blockers. No independent deployment. Keep Q012/Q013 cross-referenced. Once the camera overlay is reliable, separately run the WebXR go/no-go on the demo phone by December 5; probe support alone is not proof of surface placement.

## Answer

Pending Member 2 and Member 3 coordination and implementation.
