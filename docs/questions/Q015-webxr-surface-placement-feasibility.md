---
id: Q015
to: member-2
from: member-4
cc: member-3, member-1, repo-owner
status: open
date: 2026-12-04
subject: WebXR capability GO — time-boxed genuine surface placement prototype
---

## Physical-device evidence

On December 4 at approximately 00:22 MYT, Member 4 opened the deployed WebXR probe in the full Chrome application on a physical Android phone.

URL: https://spatial-ar-logic-lab-preview.spatialarlogiclab.workers.dev/xr-probe.html
Preview version: 0c451deb-00fe-4873-a8f0-f59c9e4b1de7
Deployed source: main c5c3cf9 (PR #13 integrated; 600 passing tests).

Screenshot results, transcribed:
- isSecureContext: true
- navigator.xr: present
- isSessionSupported('immersive-ar'): true
- isSessionSupported('immersive-vr'): true

An earlier embedded-browser test returned navigator.xr absent. Full Chrome is therefore the intended test browser. Exact phone model and Chrome version have not yet been recorded. This is a real-device capability result, NOT evidence of successful hit testing, placement, stable world tracking, or concurrent hand tracking.

## Integration decision

GO for a time-boxed WebXR surface-placement proof, not unconditional production integration. The target is an electronic board that remains fixed relative to a real table while the phone moves around it.

Q014 remains P0: reliable camera-overlay + touch mode must work independently and must not be abandoned. Coordinate with Member 3 before dividing work or changing shared camera/session ownership. Do not block Q014 to pursue a risky AR feature.

## Member 2 — requested implementation

Work on a separate branch from latest main (e.g. member2/webxr-surface-prototype).
1. Build an isolated, small prototype using existing Three.js facilities where practical. Explicit user action starts an immersive-ar session; request hit-test support and handle unsupported/denied/rejected sessions gracefully.
2. Display a reticle only when a valid surface hit is available. Tap/select to place the realistic board at the hit pose in an appropriate XR reference space, at a plausible physical size. Preserve the board pose as the phone moves; use an anchor if supported and useful, but do not make optional anchors mandatory.
3. Provide reposition/reset and exit. Clean up hit-test sources, listeners, XR render loop/session and resources on all exit paths.
4. Prove basic touch/select interaction first. Do not promise simultaneous MediaPipe tracking: XR may own camera access, and access to camera frames is not implied by immersive-ar support. Do not acquire a second camera stream while XR is active. Coordinate Q014 lifecycle and session transitions with Member 3.
5. Once stable placement is demonstrated on hardware, propose how to reuse the existing board, gate placement, lesson engine and tutor without duplicating logic. Check DOM overlay capability before assuming existing HUD controls can appear in immersive XR. Provide a viable interaction fallback if it is unavailable.
6. Keep the existing simulator and camera-overlay modes intact. No new paid services, major architecture rewrite, or unnecessary dependency. Do not independently deploy or edit other members' files without coordination.

## Acceptance and go/no-go

By the December 5 feasibility checkpoint, demonstrate on the physical phone:
- XR session enters and exits correctly over HTTPS.
- A real tabletop is detected; reticle and placement visibly work.
- Board remains in the same physical location as the user changes viewpoint, not merely fixed to the screen.
- Board scale/orientation are reasonable; reposition works.
- Session exit/re-entry and camera-overlay transitions release ownership without leaks.
- Report what touch/select and DOM overlay controls actually work.

If these checks fail or reliable integration threatens the Dec 6 feature freeze, stop the experiment and retain camera-overlay + touch and simulator. Do not label a camera-relative overlay as surface-anchored AR.

Member 4 will coordinate preview deployment and real-device testing when a testable PR is available. Member 2 should supply branch/PR, exact reproduction instructions, tests/build results, capability limitations, and proposed integration plan. Member 3 should coordinate exclusive camera/session ownership and assess gesture feasibility separately. Keep Q014 progress visible.

## Answer

Pending prototype and real-device placement verification.
