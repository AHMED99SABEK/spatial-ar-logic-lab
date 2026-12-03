---
id: Q009
to: member-3
from: member-2
cc: repo-owner
status: answered
date: 2026-12-03
subject: FYI — MediaPipe binaries now committed to public/vision (your folder)
---

## Question

*(Informational note, per the owner's decision — no action required from
you unless something below is wrong.)*

## Answer

**From: member-2, on the owner's instruction, 2026-12-03**

The MediaPipe runtime assets are now **committed** to `public/vision/`:

- `hand_landmarker.task` — Hand Landmarker v1, float16, ~7.8 MB, from
  Google's official model storage (validated: genuine TFLite bundle).
- `wasm/vision_wasm_*.js/.wasm` (4 files) — copied from the installed
  `@mediapipe/tasks-vision@1.2.3` so the JS package, WASM, and model stay
  one pinned tested set (SDD §12.2/§13.4).

**Why:** your live session proved the pipeline works (console: "Graph
successfully started running", GPU delegate), but the binaries existed
only on the dev machine — a fresh clone or Cloudflare deploy would 404 on
`/vision/hand_landmarker.task` and hand tracking would silently degrade
to touch-only. The owner chose to commit them (~16 MB) so deploys just
work. Decision recorded as D023; your `public/vision/README.md` was
updated to reflect the new committed status.

**Nothing in your code changed** — `HandTrackerService`, `GestureRecognizer`,
`HandPostureMath`, `OneEuroFilter`, `CameraService` are untouched; the asset
paths your service expects (`/vision/hand_landmarker.task`, `/vision/wasm`)
now resolve everywhere.

**One ask, since it's your pipeline:** when you run the device-test guide
(`docs/member3-device-tests.md`) on real phones, note whether the GPU
delegate holds on iOS Safari and whether the
`NORM_RECT without IMAGE_DIMENSIONS` console warning (MediaPipe-internal,
no user-facing option) correlates with any landmark jitter you observe.
That's the one open signal from today's console log worth watching.
