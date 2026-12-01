# Member 3 — Manual Device Test Guide (Camera + Hand Tracking)

Run on at least one real Android phone (Chrome) and one iPhone (Safari) before Day 4 gate and again on Day 6/7. Record results per device/browser version.

## Pre-conditions

- App served over **HTTPS** (camera requires secure context; localhost is fine for desktop dev only).
- Camera permission not pre-granted (test the full permission flow at least once).

## 1. Camera lifecycle

| # | Test | Steps | Pass criteria |
|---|---|---|---|
| 1.1 | First grant | Enter lab → grant permission | Camera feed appears; status "active" |
| 1.2 | Permission denied | Deny permission | Friendly error + "Continue with Touch Controls" offered |
| 1.3 | Camera busy | Start a call in another app, then enter lab | "camera unavailable/busy" state, no crash |
| 1.4 | Interruption | With camera active, lock screen / switch apps / take a call | "interrupted" state; returning resumes or offers retry; no duplicate loops |
| 1.5 | Track stop on exit | Exit lab → check (adb logcat / Safari Web Inspector) | All tracks stopped; camera light off |

## 2. Hand detection

| # | Test | Pass criteria |
|---|---|---|
| 2.1 | Normal indoor light, hand 30–60 cm from camera | Hand detected; reticle follows smoothly |
| 2.2 | Dim light / cluttered background | Degrades gracefully to "lost"; touch still works |
| 2.3 | Hand distance too close/far | Confidence gating hides cursor rather than jittering |
| 2.4 | No hand in frame | Tracking status "lost", no stale reticle |

## 3. Gestures

| # | Test | Pass criteria |
|---|---|---|
| 3.1 | Pinch engage/release repeatedly, fast | No accidental grabs; one pinch = one grab (hysteresis + confirmation) |
| 3.2 | Pinch + slow drag | Object follows with minimal lag, no jitter |
| 3.3 | Pinch + fast flick | Filter keeps up (speed-adaptive), object doesn't fly off |
| 3.4 | Wrist rotation while holding | Object rotates smoothly both directions; both left and right hands |
| 3.5 | Tracking lost while holding | Object freezes during grace window, then releases safely — never snaps or vanishes |
| 3.6 | Hand reacquisition | Re-detecting the hand doesn't teleport a held object |
| 3.7 | Sensitivity presets (Settings: low/medium/high) | Low = fewer accidental grabs, more deliberate; High = snappier |
| 3.8 | Perimeter handle pinch vs component pinch | Correct target priority; handle grab never grabs a component |

## 4. Touch fallback

| # | Test | Pass criteria |
|---|---|---|
| 4.1 | Deny camera → full lesson via touch | Every objective completable, no gesture dependency |
| 4.2 | Toggle hand → touch mid-lesson | No stuck state, no duplicate drag owners |

## 5. Performance

- Sustained 10-minute session: UI stays responsive; inference ~15–20 FPS mid-range phone; no thermal-induced UI freeze.
- Verify only **one** inference loop runs after visibility pause/resume.

## Reporting

Post results in the daily stand-up format with device model, OS version, browser version, and notes. Any failure = file an issue and fall back to touch; do not ship an unreliable gesture as "working".
