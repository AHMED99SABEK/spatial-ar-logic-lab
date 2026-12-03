# TRELLIS.2 model assets — Phase C pilot (Member 2)

Drop the generated `.glb` files directly into this folder. The scene will load
them from `/models/<file>` at runtime and use them as visual skins over the
existing procedural hit proxies (interaction geometry is unchanged, so drag
and snap behavior is untouched).

Generator: https://huggingface.co/spaces/microsoft/TRELLIS.2 (Image → 3D)
Owner-approved, 60-minute time-boxed pilot — go/no-go recorded in DECISIONS.md
by Dec 4.

## Required models (Phase C minimum)

| File           | Subject                        | Used for            |
| -------------- | ------------------------------ | ------------------- |
| `and-ic.glb`   | DIP IC chip, graphite body     | AND gate visual     |
| `xor-ic.glb`   | DIP IC chip, same form factor  | XOR gate visual     |

DIP IC chip = black/graphite rectangular body (~#202C32), one row of silver
pins along each long side, a notch (half-circle cut) at one short edge, and a
small orientation dot near pin 1. One chip photographed from a slightly
elevated 3/4 angle so both pin rows are visible.

Top markings (AND / XOR text) do NOT need to come from the model — readable
labels are rendered separately as canvas-texture sprites. A generic chip is
fine.

## Optional models (only if the pilot session has time left)

| File              | Subject                        | Used for          |
| ----------------- | ------------------------------ | ----------------- |
| `toggle-switch.glb` | Metal toggle switch, red bat | A / B inputs      |
| `led-5mm.glb`       | Clear 5mm dome LED            | Y output indicator |

## Generation settings (TRELLIS.2 Space)

- Mode: **Image → 3D** (single reference image)
- Sampling steps: default (~12)
- SLAT resolution: **64** (bump to 96 only if chip detail looks mushy — slower)
- Texture: **enabled**
- Seed: **42** (record any change here so regeneration stays reproducible)
- Export format: **GLB**

## Reference-image checklist (per model)

1. Single object, centered, fills ~80% of the frame
2. Plain white background, no shadows, no hands, no props
3. Even diffuse lighting (no strong highlights to bake into the texture)
4. ~1024px on the long edge
5. Slightly elevated 3/4 view for the ICs so both pin rows are visible

## Delivery constraints (per model)

- **≤10,000 triangles** after optimization
- **≤500 KB** file size after optimization
- Single object (no ground plane, no environment baked in)
- If a model exceeds these, drop it here anyway with a note in the name
  (e.g. `and-ic-heavy.glb`) — I run the optimization pass (weld/prune/dedupe
  via gltf-transform) on my side before integrating.

## What stays procedural (do not generate)

- The breadboard surface, PCB carrier, traces, and sockets — flat/large
  surfaces are poor fits for image-to-3D generation and remain procedural
  geometry (P0.03 restyle).
