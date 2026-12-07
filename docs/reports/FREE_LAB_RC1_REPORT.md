# Free Lab — Release Candidate 1 report

- **Date:** 2026-12-07
- **Branch:** `upgrade/free-lab-integration`
- **Release candidate:** the commit that adds this report. It is tagged
  `rc/free-lab-1`.
- **Prepared by:** Member A, integration captain
- **Status:** release candidate. **Not merged into `main`. Not deployed.**
  Deployment needs the lead's explicit approval.

## Contents

| Batch | Owner | Commit | What it delivers |
|---|---|---|---|
| I0 | A + B | `96ccfa7` | Frozen Free Lab contracts (PR #18) |
| B engine/state/UI | B | `3c6224e` | Digital engine, store, panels, EN/BM text |
| I3 | A | `056141d` | Reusable 3D workspace: parts, wires, labels |
| I4 | A | `d46ff26` | Tap, toggle, drag with snapped preview, rotate (R) |
| Framing | A | `7b61011` | Mobile-readable board tilt and fov (Free Lab only) |
| K0 | A | `72515d5` | Scene mounted in B's screen (ownership exception D035) |
| Cleanup | B | `0fd9bf5` | Temporary 2D adapter removed |
| J1 | A | `8ccbd42` | Lightweight hand occlusion (camera + tracking only) |
| J2 | A | `0b09bf5` | Point-to-learn: 0.7 s dwell → `onInspect` |
| J3 | B | `117b8c5` | Local EN/BM component explanations (Explain + J2) |

The integration merges are `0a19aee`, `1c5a5c0`, `910cd40`, `88efc58`
and `cd4916e`, all `--no-ff`. Decisions D033–D036 are in `DECISIONS.md`.

## Checks run by Member A on `cd4916e`

All browser checks used headless Chrome against the production
`vite preview` build.

| Check | Command / method | Result |
|---|---|---|
| Typecheck + unit tests + build | `npm run build` | **Pass:** 51 files, 1,200 tests |
| Whitespace | `git diff --check` | **Pass:** clean |
| Half adder, XOR first, via the panels | Sum/Carry LEDs at 390×844, 844×390, 1280×720 | **Pass:** 00→00, 01→10, 10→10, 11→01 at all three sizes |
| Scene touch input (1280×720) | Tap SW 1; drop AND onto XOR | **Pass:** SW 1 HIGH; drop rejected with `overlap`, part snaps back |
| J3 explanation (390×844, EN) | Select XOR 1 → Explain | **Pass:** rule, live output from the engine, input sources and fan-out shown |
| Camera lifecycle (fake camera, 844×390) | Camera on → tracking on → camera off | **Pass:** occlusion on with tracking; off and video released after camera off |
| Guided Lab | Place AND + XOR, flip inputs | **Pass:** Y HIGH, lesson reaches completion |
| Security headers | `curl -I /` | **Pass:** CSP, nosniff, `X-Frame-Options: DENY`, referrer and permissions policies present |
| Unknown API route | `GET /api/nope` | **Pass:** 404, `application/json` |
| CSP console | Every run above | **Pass:** no violations except the blocked MediaPipe telemetry noted below |

Member B independently checked:
- K0 and the adapter cleanup: half adder at all three sizes, the
  second-driver block, delete cleanup.
- J3 in EN and BM.
- A scratch merge of J2 + J3: 1,200 tests.

Their reports are on PR #18.

## Known items

1. **MediaPipe telemetry is blocked.** While hand tracking runs,
   `@mediapipe/tasks-vision` tries to `POST` to
   `odml.pa.googleapis.com/v1/log`. The CSP `connect-src` blocks it, so no
   data leaves the page. This is intended (D036). It is listed as a CSP
   violation in the console.
2. **Hand pointer thresholds are uncalibrated.** The J2 pointing pose and
   dwell and the J1 mask margin are tested only against synthetic
   landmarks.

## Not yet performed (pending a person with devices)

These have **not** been run by either member and must not be reported as
passed:

- Real camera on a laptop and on phones: permission, mirroring, front and
  rear cameras, tab switch and phone lock.
- Real-hand pinch/drag, tracking loss, occlusion quality and pointing
  calibration.
- `?xr=surface` on a WebXR-capable device.
- HTTPS deployment. The camera requires it, and deployment needs the
  lead's approval.

## Rollback points

- `checkpoint/k0-free-lab` → `72515d5`: Free Lab without J1–J3.
- `checkpoint/j2-free-lab` → `1687be7`: with J1/J2, without J3.
- `upgrade/final-hackathon` (`b8291b4`) is untouched: the Guided Lab
  baseline.
