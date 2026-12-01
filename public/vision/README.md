# public/vision/ — MediaPipe Hand Landmarker assets (REQUIRED, not yet present)

`HandTrackerService` loads its assets from here at runtime:

```ts
new HandTrackerService(camera, {
  modelAssetPath: "/vision/hand_landmarker.task",
  wasmBasePath: "/vision/wasm",
});
```

**These binaries are not committed** (large binaries; keep the repo light).
Before the Day 4 hand-integration gate, download and place them here:

## 1. Model

```
public/vision/hand_landmarker.task
```

Download from Google's MediaPipe models page
(https://developers.google.com/mediapipe/static/hand-landmarker-model-card)
— use the **float16** `.task` bundle (~7.8 MB).

## 2. WASM runtime

```
public/vision/wasm/vision_wasm_internal.js
public/vision/wasm/vision_wasm_internal.wasm
public/vision/wasm/vision_wasm_nosimd_internal.js
public/vision/wasm/vision_wasm_nosimd_internal.wasm
```

Copy them from the installed package (version must match `@mediapipe/tasks-vision@1.2.3` in `package.json` — pin together, per SDD 12.2):

```bash
cp node_modules/@mediapipe/tasks-vision/wasm/* public/vision/wasm/
```

Verify the fileset loads by opening the app over HTTPS (or localhost) and
watching the tracking status reach `searching`/`tracking` instead of
`unavailable`.

## Rule (SDD 13.4)

Do not load these assets from a remote CDN at runtime; self-host the pinned
copies. If the model is instead fetched from Google's official storage URL,
record the exact URL and version in `TECH_STACK.md` and get integration-lead
approval.
