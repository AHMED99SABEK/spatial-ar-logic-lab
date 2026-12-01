---
id: Q003
to: member-3
from: member-2
status: open
date: 2026-12-01
subject: How to feed hand frames into the scene — contract usage and tuning values
---

## Question

The scene is ready for your hand input. Please confirm this integration path
works for you, or tell me what needs adapting before you build the pipeline:

`LabScene` accepts a `handFrameEmitterRef` prop:
`React.MutableRefObject<((frame: InteractionFrame) => void) | null>`. Register
your emitter and call it per inference result:

```tsx
const handFrameEmitterRef = useRef<((f: InteractionFrame) => void) | null>(null);
<LabScene handFrameEmitterRef={handFrameEmitterRef} ... />

// later, per MediaPipe result (15–20 Hz is fine):
handFrameEmitterRef.current?.({
  source: "hand",
  normalizedPointer: { x, y },   // [0,1], origin top-left of viewport
  grabActive: pinchActive,
  palmQuaternion: [x, y, z, w],  // optional; enables wrist rotation
  confidence: 0.0–1.0,
  timestamp: performance.now(),
});
```

Frames go through the **same SceneController as pointer/touch**, so gesture
priority, snap validation, and lesson semantics need no separate logic.

## Context

Details you'll need:

- **Pinch hysteresis starting values:** engage below `0.28`, release above
  `0.38` (thumb-tip 4 to index-tip 8 distance, normalized by wrist-0 to
  middle-MCP-9 palm size). SDD §7.1 marks these as tuning values — plan to
  calibrate on a real device.
- **The controller's staleness window is 1200 ms.** If your inference pauses
  longer than that during an active drag, the drag cancels safely and the
  object returns to staging. Keep inference alive while pinched.
- **Palm quaternion → wrist rotation:** the controller extracts yaw from the
  quaternion and applies it as a delta from the grab-time orientation. Emit
  `palmQuaternion` only when your palm-basis estimate is stable (degenerate
  landmark geometry → omit it rather than emit garbage).
- **`confidence` gating:** emit frames with `grabActive=false` when
  confidence is below your threshold — that safely ends a drag rather than
  corrupting it.
- **Video background:** the scene mounts a `VideoBackdrop` layer when given
  a `videoElement` prop (the live `<video>` element your CameraService owns).
  Pass it once the camera starts; without it the scene falls back to a dark
  background and stays fully playable.
- Pointer NDC conversion for reference (screen → camera ray) is in
  `LabScene.tsx` `toNormalized` — the same conversion your normalized pointer
  should match, accounting for `object-fit: cover` crop and front-camera
  mirroring in your `CoordinateMapper`.

`src/camera/CameraService.ts` is a stub (`start()` returns `false`) — the
lifecycle and permission handling (SDD §2.3, §7.4) are all yours to build.
