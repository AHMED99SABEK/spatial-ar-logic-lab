# GUI_UX_REPORT.md — Live preview functional test

- **Target:** https://spatial-ar-logic-lab-preview.spatialarlogiclab.workers.dev/
- **Deploy-vs-main drift:** Landing shows "Explore. Build. Understand.", live tutor answers via ILMU, BM i18n present → deployed build matches `main` (525ebf7), i.e. includes PR #10. Verified functionally (a `main`-pre-PR#10 build would 501 the tutor). No visible drift detected.
- **Environment:** ILMUcode in-app browser (Chromium, desktop 1280×720 + 390×844). A real webcam WAS available — hand tracking tested live.

## Test matrix

| # | Feature | Steps | Expected | Actual | Verdict | Evidence |
|---|---|---|---|---|---|---|
| 1 | Landing load | open / | "Explore. Build. Understand." + Start Lab/Tutorial/Settings | Matches; 3D centerpiece renders | PASS | screenshot (landing) |
| 2 | Load perf | navigate | acceptable | ~0.9 s to DOMContentLoaded (assets likely cached); bundle 425 kB gzip + ~8 MB vision model fetched on demand | PASS w/ note | Task 0 build size |
| 3 | Lab selection | Start Lab → Enter Laboratory | Digital Logic Lab card + Enter | Matches | PASS | DOM snapshot |
| 4 | Lesson intro | Continue | "What you'll learn" with AND/XOR diagrams | Matches | PASS | DOM snapshot |
| 5 | Camera setup | Enable Camera | permission → preview + readiness list | Camera live, all 3 checks Ready once hand seen | PASS | screenshot (hand visible) |
| 6 | Gesture tutorial | Next ×3 → Finish | 3 steps, pinch/drag/release | Matches; "hand tracking off" hint when no hand | PASS | DOM snapshot |
| 7 | Spawn AND | Build panel → AND gate | gate spawns in staging tray | Spawned (dark block, tray) | PASS | screenshot |
| 8 | Drag → socket snap | drag AND from tray to left socket | snap + objective 1 complete | "AND gate locked in — objective 1 complete", AND shows ✓ Placed | PASS | screenshot |
| 9 | Release in empty space = cancel | drag XOR, release off-socket | cancel + return to tray (SDD 6.5) | Toast "Gate returned to the tray. Drag it onto a socket to place it." | PASS | screenshot |
| 10 | XOR placement | drag XOR to right socket | objective 2 complete | **Could not complete via synthetic CUA drags** (7 attempts, varied paths/dwell). Mouse-drag worked for AND earlier, so mechanism works; synthetic drag precision/hold may differ. Marked PARTIAL — needs human touch verification | PARTIAL | screenshots |
| 11 | A/B toggles → Y | set A=1, B=1 | preview Y = (1 AND 1) XOR 1 = 0 | "Y = 0, A = 1, B = 1" | PASS | DOM read |
| 12 | AI tutor (real API) | tap "What does the AND gate do?" | contextual reply | Correct, lesson-aware EN reply referencing A=1,B=1 and missing XOR gate (1 /api/tutor request spent) | PASS | dialog text |
| 13 | Exit guard | Back during lesson | confirm dialog (progress resets) | "Leave the lesson?" Stay/Leave | PASS | DOM snapshot |
| 14 | Language switch | header toggle | full BM UI | "Terokai. Bina. Fahami." / "Mula Makmal" / "Tetapan" — no placeholder copy found | PASS | DOM snapshot |
| 15 | Settings screens | Tetapan | theme/language/text-size | All present, radio groups working | PASS | DOM snapshot |
| 16 | Settings persistence | set Gelap + BM, reload | persisted | BM + dark retained after reload | PASS | screenshot |
| 17 | Responsive 390px | resize | usable layout | Objective/HUD/build panel stack cleanly; board scales; tutor FAB reachable | PASS | screenshot |
| 18 | Camera-stop on exit | leave lesson | stream stops | NOT VERIFIED via API; left lesson via UI (no console access in IAB to confirm track end) | NOT TESTED | — |
| 19 | Hand tracking — real hand | hand in view | reticle + pinch grab | Hand detected in setup (readiness → Ready). **During lesson: could not grab gate with pinch** (user's real-hands attempt also failed, see finding G-1) | FAIL | user report + code |
| 20 | WebGL-unavailable fallback | N/A | — | NOT TESTED (no way to disable WebGL in IAB) | NOT TESTED | — |

## Findings

### G-1 (High, UX) — "Hand tracking active" is a lie once hand is lost
Repro: complete camera setup with a hand in view (status → "tracking"), then cover the camera or remove the hand. Chip keeps saying "Hand tracking active".
Evidence: `src/vision/HandTrackerService.ts:176` — status only ever advances to `"tracking"` (`if (frame !== null && lm) onStatus("tracking")`); no transition back to `"searching"`/`"lost"` exists on hand loss. The UI already supports a `lost` state (`TrackingChip.tsx:12` maps `lost: "warning"`; `WorkspaceView.tsx:155` shows recovery feedback) but nothing emits it. Confirmed live by the owner (object covering camera, chip still green).
Fix: in `HandTrackerService.infer()`, when `lm === undefined` for > ~500 ms emit `onStatus("searching")`; map recognizer `phase === "lost"` grace to the same.

### G-2 (Med, UX) — Hand-pinch grab unreliably reaches gates even when tracking is active
Real-hand pinch over a gate did not grab it (owner report); setup screen detected the hand fine. Likely causes: pinch threshold/grace in `GestureRecognizer.ts` vs gate hit-testing in `SceneController`, or reticle-to-ray mapping sensitivity. Needs device testing with the `docs/member3-device-tests.md` harness — code reading alone can't settle it.

### G-3 (Low, UX) — Synthetic/fast drags cancel instead of snapping
7 CUA drag attempts at the XOR socket all ended in the cancel toast; the one earlier AND snap used an identical pattern, so the snap radius vs release-velocity handling is fragile for non-human input. Human touch test needed before demo.

### G-4 (Info) — Load performance
425 kB gzip JS + ~8 MB hand_landmarker.task fetched during camera setup (not blocking first paint). Vision bundle not code-split from app JS. Fine for demo; note for field use.

### G-5 (Info) — Member 1's UI is NOT "0%"`
AGENTS.md/README say Member 1 unstarted, but full screen system, i18n, design tokens, accessibility labels exist in `src/components/` + `src/i18n/`. Docs drift only; quality is good.

## Console errors
IAB does not expose the devtools console to the agent — NOT TESTED. Recommend a quick manual `chrome://devtools` pass on a phone.
