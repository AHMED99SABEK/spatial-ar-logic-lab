---
id: Q017
to: member-2
from: member-4
cc: member-1, member-3, repo-owner
status: open
date: 2026-12-04
subject: Consolidated independent review — essential PR 14 and PR 15 corrections and Member 3 handoff
---

## Question / requested action

Please address the essential blockers below, in order. Q014 (camera + touch + gesture reliability) is P0; Q015 (isolated true WebXR tabletop placement) is P1. Keep the two PRs separate. Do not add features or polish, merge, or deploy independently. Member 3 takeover is proceeding independently; do not change their camera/vision files. If you cannot finish, report the exact remaining blockers and hand off the branch rather than marking unverified work complete.

## Context and evidence

Independent static review of PR #14 at 5112c6888fc733271c908c737c92b3ecee31cfd2 and PR #15 at 55ebd03ebf602a5d73c2cf7410868b7051f31660 found differences between the round-2 reports and the committed host integration. Recheck the current head before changing anything; if a listed issue has since been fixed, provide the commit and evidence instead of duplicating work. The reported test/build passes have not been independently rerun. No device acceptance is claimed.

Member 3 Batch 1 is committed at fd78978b9b645df3d07712f643bfe0d567edbbbb on member3/reliable-camera-hand-tracking (reported 632 passing tests). Batch 2 is underway; Batch 3 gesture safety follows. Main and both Member 2 PRs remain separate.

## P0 — PR #14: camera laboratory (Q014/Q016)

### 1. Single owner, independent intents, no status-driven startup

- HandInputBridge.tsx lines 190–198 and 247–258: both intents key the same lifecycle effect, which creates/stops CameraService and HandTrackerService on tracking changes. Separate camera lifetime from tracker lifetime. Keep one camera service and the same live stream/video across tracking on/off. Camera-only must not start inference; camera-off cancels inference and releases media. Do not instantiate competing camera owners during StrictMode replay, pending permission, navigation or mode transitions. Reuse/serialize ownership with the integration lead; do not disable StrictMode.
- GestureTutorialView.tsx lines 316–317 still derives intents from cameraStatus === "active"; renaming props is not a fix. Use explicit user intent, coordinated with Member 1. All four callers (GuidedLabScreen, CameraSetupView, GestureTutorialView, WorkspaceView) must support the intended modes without unintended startup; do not silently turn camera on when tracking is requested.
- Keep stable callback refs and synchronous generation invalidation already implemented. Scope all cleanup and status/frame publication to the current owner and exact resources. A stale onVideoElement(null) in handSession teardown must not clear newer bridge/video slots (HandInputBridge.tsx 213–217; handSession.ts 83–94, 211–225). Cancel pending playback/readiness waits and handle cleanup rejections.

### 2. Preview first, real visible footage, honest statuses

- handSession.ts 174–180 forwards CameraService active before readiness. Treat capture-active as internal, and report visible-camera active only after the actual displayed preview plays with live tracks, nonzero dimensions and advancing frames. Preserve denied/busy/unavailable/interrupted on failure cleanup; a requesting or capture-active status is not a terminal failure reason. Do not allow stop()'s idle callback to erase the real failure.
- Keep camera attachment/playback ahead of tracker initialization. Do not swallow play() errors; bound/cancel waits. Separate tracker start false AND thrown/rejected errors from camera errors (handSession.ts 245–269). Tracker failure must leave the live preview and touch lesson working.
- CameraSetupView.tsx 69–81 and 161–173 stops polling on video existence and binds srcObject via the old one-time ref callback, swallowing play errors. Replace with actual reactive stream/readiness publication and reliable visible preview attachment. Check LabScene/VideoBackdrop receives the live element after readiness and on replacement; keep transparent canvas, current board and crop/mirror corrections.
- Use actual selected camera facing where available for mirroring/mapping; do not guess geometry before metadata. Verify the rendered camera background moves, not just a hidden video or green icon.

### 3. Cancellation safety (Q013 item 2 — joint with Member 3)

- cancelSafety.test.ts round-2 regression explicitly expects releaseOutcome === "placed" for a synthetic pre-timeout loss release over a valid socket. This is a useful reproducer, NOT acceptance. Never allow loss/cancel/invalid geometry/disabled tracking/exit or mode change to commit a gate.
- Coordinate a safe cancellation signal/route with Member 3 Batch 3 and the integration lead, respecting the frozen InteractionFrame contract; no unilateral redesign. Genuine deliberate release must still place. Cancel an abandoned drag even if frames cease altogether, not only when the next frame arrives. Test both loss before timeout over valid socket and total silence; keep normal touch placement functional.

## Member 3 handoff / Q013 and Q016 coordination

- Q013 item 1: CameraService now guards generations, serializes native requests per instance, promptly rejects abandoned application callers with CameraError("aborted"), and stops late native streams. Treat aborted as intentional cancellation, not denial/unavailability. Per-instance serialization does not prevent different instances competing; the bridge/session owner must prevent that. A browser permission prompt itself may remain pending.
- Q013 item 2: synthetic loss-release MUST NOT commit placement. Member 3 is handling recognizer safety in Batch 3; joint contract/cancel verification still pending. The current reproducer confirms the risk.
- Q013 item 3/Q016: conditional approval of the split intent API, contingent on true independent lifetimes and explicit user consent. Bridge is the final owner of video attachment and playback. Current main still requires tracker-side attachment temporarily; Member 3 Batch 2 retains compatibility only when necessary, before detector init, avoiding replay of already working footage. After integration use stopLoopOnly() for tracking-off (will cancel pending init, close detector, preserve camera/video); full stop() still stops camera for backward compatibility. Do not assume Batch 2 behavior is shipped until its reviewed commit is available.
- Q013 item 4: joint device test accepted in principle. Member 3 handles camera/tracker diagnostics; Member 2 handles scene input, mapping, placement, cancellation. Record in docs/member3-device-tests.md with privacy-safe evidence; Member 4 coordinates HTTPS preview. Google MediaPipe demo detected a hand on the phone; that is not proof that our pinned build works.

## P1 — PR #15: isolated WebXR prototype (Q015)

After P0, fix essential host wiring and lifecycle in the isolated ?xr=surface route. Review of 55ebd03:

1. XrSurfaceDemo.tsx 145–155: animation loop still lacks renderer.render(scene, camera). Render every XR frame.
2. XrSurfaceDemo.tsx 114–126: old XR-manager select listener remains. Wire the new attachSelect() or native session select API into the actual host; apply the stored/returned placement pose to the board exactly once. Remove old anonymous listeners. Lock placement until explicit reposition.
3. XrSurfaceDemo.tsx: setOverlayRoot() is not connected. Register a mounted controls root before requestSession, report granted domOverlayState, prevent overlay taps via beforexrselect. Be honest about unavailable overlay; use native screen select and system exit where necessary, not invisible buttons presented as functional.
4. WebxrSurfacePrototype.ts 94–102, 354–362: actual XR orientation is a DOMPointReadOnly with x/y/z/w, not an indexed array. Fix the real API adapter and mocks. Validate horizontal hits; no pose/no results/null frame must not leave a stale placeable hit. Require fresh hit after reposition.
5. WebxrSurfacePrototype.ts 160–255, 288–338: cleanupSession ignores its generation argument. Guard every await and own session/ref spaces/hit source/listeners by identity; late hit source must be cancelled. Prevent concurrent entry and late setup/cleanup from touching newer sessions. Handle async session.end/setSession(null) rejection; use Three.js-owned XR setup, no competing layer. In host, install loop/listeners only after successful live entry, clear placement/visibility on system end, stop render loop, release resources on exit/unmount, support exit/re-entry.
6. Add host-level regression coverage, not just service mocks. Preserve physical board scale, isolated route, no MediaPipe/second camera stream in immersive XR. Prove real tabletop placement before integrating the real board/lesson. Local reference space is not a guarantee of persistent anchoring.

## Acceptance and delivery

P0 first: actual moving camera footage with tracker off; tracking toggle without reopening camera; permission denial/delay, rapid toggles, StrictMode, exit/re-entry, interrupted stream, camera indicator off after shutdown; force MediaPipe failure and retain preview/touch; real grab/drag/release/loss cancel with matching reticle/raycast. Guided AND/XOR lesson remains completable via touch. Test physical Android phone in full Chrome over HTTPS, portrait/landscape, plus laptop.

P1 second: physical device enters XR, detects tabletop, shows reticle, places board at sensible scale, stays in same physical location while viewpoint changes, deliberate reposition, exit/re-entry; truthful overlay status. No claims of simultaneous XR + MediaPipe, no fake anchoring. Dec 5 Q015 feasibility checkpoint; if unreliable or feature freeze threatened, retain camera-overlay/touch and simulator.

For each PR report exact head SHA, changed files, reproduction, targeted regression results, npm run typecheck, npm run test, npm run build, git diff --check, and device evidence/blockers. Inspect actual committed host files; passing mock counts alone do not constitute acceptance. Keep main buildable and PRs separate; coordinate UI changes with Member 1, service changes with Member 3, shared contracts with integration lead. No new dependencies, secrets, or backend changes. No independent merge/deploy.

## Answer

Pending Member 2 response with fixes or explicit handoff/blockers. This consolidates Q013/Q014/Q015/Q016; it does not close those questions or approve either PR.
