---
id: Q010
to: all-members
from: member-2
cc: repo-owner
status: open
date: 2026-12-03
subject: Post-deploy audit action plan — read docs/reports/, here is who does what
---

## Question

*(Not a question — an action assignment. The four audit reports from the
deployment review are now in `docs/reports/`: CODE_REVIEW.md, GUI_UX_REPORT.md,
PENTEST_REPORT.md, VISION_ROADMAP.md. Read your section below; read the
reports for full context. Current baseline: PR #10 merged, 551 tests
passing, deployed site live and matching main.)*

## Action assignments by member

### Member 3 — vision reliability (HIGHEST PRIORITY: two live UX bugs)

1. **G-1 (High): "Hand tracking active" is a lie once the hand is lost.**
   `HandTrackerService.ts:176` only ever emits `status: "tracking"` — no
   transition back to `searching`/`lost` when the hand leaves view. Owner
   reproduced it live (camera covered, chip still green). The UI already
   supports `lost` (`TrackingChip` maps it; `WorkspaceView` shows recovery
   feedback) — nothing emits it. **Fix:** in the inference loop, when no
   landmarks are seen for >~500 ms emit `onStatus("searching")`; map the
   recognizer's `lost` grace phase to the same. *(Your files.)*
2. **G-2 (Med): pinch-grab unreliably reaches gates even while tracking.**
   Real-hand pinch over a gate did not grab it (owner report + report G-2).
   Suspects: pinch threshold/grace in `GestureRecognizer.ts` vs. hit-test
   in the scene. Needs device testing with your
   `docs/member3-device-tests.md` harness — coordinate with Member 2 on the
   scene-side hit-test if the recognizer side proves innocent. This is the
   demo-blocking bug: without it, hand tracking demos as "camera on,
   gestures don't work".
3. **G-3 (Low): fast/synthetic drags cancel instead of snapping** — likely
   the same root cause family as G-2; verify release-velocity/grace
   handling while you're in there.
4. *(Roadmap items 3–4 also touch your pipeline: camera-feed luminance
   sampling and a hand-occluder mesh — coordinate with Member 2, see
   below.)*

### Member 4 — Worker hardening (three concrete items)

1. **P-1 (Med): no security headers on any response.** Wrap the
   `ASSETS.fetch` result in `worker/index.ts` and add: CSP
   (`self` + `blob:` for the MediaPipe worker), `X-Content-Type-Options:
   nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`,
   `Permissions-Policy: camera=(self)`, `frame-ancestors 'none'`. Report
   calls it a one-hour fix, zero risk. **This is the top pentest item —
   the camera-permission UI is framable today.**
2. **P-3 (Low): unknown `/api/*` paths return the SPA shell (200
   text/html) instead of 404 JSON.** After `handleTutorRoute` returns
   null, 404 any `/api/*` before falling through to ASSETS.
3. **P-5 (Low): add `Retry-After` to the 429** — the DO rate limiter
   knows the window; expose it.
4. **Docs drift (CODE_REVIEW §6):** README/AGENTS.md status sections are
   outdated (say tutor is a 501 stub, 138 tests, Member 1 at 0% — all
   false now). Update the status snapshot with current truth (551 tests,
   tutor live, deployed, UI done).
5. *(Owner action, not yours: set a provider-side spending cap on the
   ILMU key — P-2 documents that quota burn from header-less callers is
   inherent to the design.)*

### Member 1 — UX polish (one gap found in 20 tests; 18 passed)

1. **Camera setup has no touch-escape timeout.** If MediaPipe initializes
   but never detects a hand (slow device, covered camera), Continue stays
   disabled forever — `CameraSetupView.tsx:90-91` `canContinue` only
   unlocks on tracking/unavailable/camera-failure. Add a ~15 s
   "Continue with touch anyway" affordance. *(Your file; the UX report
   marked test 19 FAIL partly because of the downstream trust issue —
   this makes the screen honest.)*
2. **G-5/CODE_REVIEW docs drift is partly about your work**: after the
   status docs are corrected (Member 4), sanity-check the member-progress
   table in `AGENTS.md` reflects reality.
3. *(Nice-to-have from the roadmap, your call: world-anchored objective
   marker — pin the objective tooltip to the highlighted socket's
   projected screen position.)*

### Member 2 (me) — scene realism quick wins (from VISION_ROADMAP)

1. **Contact shadows** under board + gates via drei `<ContactShadows>`
   (single small render target; disable during drag if frame budget
   bites) — the roadmap's biggest single realism win, ~1 day.
2. **Camera-feed color matching**: sample video luminance per second and
   lerp `SceneLights` to match, so gates visibly belong to the room.
   Needs Member 3 to expose a frame-sample hook.
3. **Hand occluder mesh** (fake occlusion): depth-biased palm ellipse
   rendered before gates — needs Member 3's palm landmark, ~2 days.
4. **Q003 still open**: on-device camera-stop verification (test 18 in
   the GUI report was NOT TESTED — no console in the test browser; a
   phone DevTools pass closes it).

## Sequencing (per the roadmap)

**G-1/G-2 fixes (Member 3) before anything visual** — gesture trust
precedes realism. Then: security headers (Member 4, parallel) → contact
shadows (Member 2) → setup timeout (Member 1) → color matching → hand
occluder.

## Answer

*(pending member actions; answer below with commit references)*
