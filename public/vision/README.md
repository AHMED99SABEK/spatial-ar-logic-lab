# public/vision/ — MediaPipe Hand Landmarker assets (COMMITTED)

`HandTrackerService` loads its assets from here at runtime:

```ts
new HandTrackerService(camera, {
  modelAssetPath: "/vision/hand_landmarker.task",
  wasmBasePath: "/vision/wasm",
});
```

**The binaries ARE committed** (owner decision, 2026-12-03, after a fresh
deploy would have 404'd on them — see DECISIONS.md). Every clone and
deploy now serves working hand tracking. Committed set:

## 1. Model

```
public/vision/hand_landmarker.task   (~7.8 MB, float16)
```

Hand Landmarker v1 from Google's official model storage:
`https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`
(validated: TFLite task bundle, TFL3 identifier present).

## 2. WASM runtime

```
public/vision/wasm/vision_wasm_internal.js        (~0.3 MB)
public/vision/wasm/vision_wasm_internal.wasm      (~14 MB)
public/vision/wasm/vision_wasm_module_internal.js
public/vision/wasm/vision_wasm_module_internal.wasm
```

Copied from the installed `@mediapipe/tasks-vision@1.2.3` package — the
JS package, WASM runtime, and model are pinned as ONE tested set per the
SDD §12.2 rule. If the package version ever bumps, refresh these files
together from the new `node_modules/@mediapipe/tasks-vision/wasm/` and
record it in `TECH_STACK.md`.

## Rule (SDD 13.4)

Self-hosted pinned copies only — never load these from a remote CDN at
runtime. The commit keeps that guarantee. Total added repo weight ≈ 16 MB;
the 25 MiB per-file static-asset ceiling (SDD 12.3) is respected with room.
