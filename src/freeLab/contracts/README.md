# Free Lab integration contract (Batch I0)

Status: **proposed — awaiting approval from Member A and the integration lead.**
Baseline: `upgrade/final-hackathon` @ `b8291b4` (Batch H, 1056 tests).

## Ownership

| Area | Owner | Location |
| --- | --- | --- |
| Contracts, engine, authoritative state, UI, navigation, logical connections | Member B | `src/freeLab/{contracts,engine,state,ui}/`, Free Lab navigation |
| 3D rendering, models, spatial interaction, port endpoint geometry, camera, vision | Member A | `src/freeLab/scene/`, `src/scene/`, `src/camera/`, `src/vision/` |

The Guided Lab contracts in `src/types/` (GateType, SocketId, CircuitResult, TutorRequest) are unchanged. `guidedWires()` is not used by the Free Lab.

## Files

| File | Contents |
| --- | --- |
| `types.ts` | Signals, components, ports, connections, circuit, validation errors, evaluation result |
| `ports.ts` | Component list, port table, 12-component limit, `portKey` |
| `placement.ts` | Coordinate system, grid, bounds, footprints, rotation transform, `validatePlacement` |
| `scene.ts` | `FreeLabSceneProps` and intent callbacks for Member A's `FreeLabScene` |
| `index.ts` | Public surface; import from `src/freeLab/contracts` |

## Rules

1. **Signals:** `0 | 1` is a resolved level; `null` is unresolved (floating input, unresolved upstream, or a cycle). `null` is never treated or shown as LOW. This matches Batch H's `Wire` (`signal?: 0 | 1 | null`).
2. **Components:** `AND OR NOT NAND NOR XOR XNOR SWITCH LED`. The gate list is Batch H's `LOGIC_MODEL_TYPES` (asserted by test). Ids are minted only by the authoritative state.
3. **Ports:** two-input gates `in1 in2 out` · NOT `in1 out` · SWITCH `out` · LED `in1`. Logical only, not DIP-14 pinouts.
4. **Connections:** stored driver → sink (`from` = an `out` port, `to` = an `in` port). Fan-out allowed; each input has at most one driver. Wires are drawn from connections only.
5. **Coordinates:** board-local; +X right, +Y up, +Z toward the viewer. Placement stores `{ x, z }` and `rotation` in quarter turns (0–3, counter-clockwise from above, three.js `rotation.y`); render with `quarterTurnsToRadians`. Y is derived per model from Batch H constants (board top 0.085, seated chip origin 0.24, switch and LED origin 0).
6. **Placement:** origins on the 0.1 grid (= hole pitch). The rotated footprint must lie inside the printed top face (x ±1.37, z ±0.87). Footprints must not overlap; touching edges is allowed. Footprints come from Batch H: chip 0.7 × 0.372, switch 0.24 × 0.17, LED Ø 0.136; width and depth swap on odd quarter turns.
7. **Rotation transform:** `rotateOffset` / `localToBoard` are the single convention for moving a component-local point (e.g. a port endpoint) to board space. Tested against three.js `makeRotationY`.
8. **Capacity:** at most 12 components (software limit). A six-part half adder fits (tested); 12 parts are not guaranteed to fit physically.
9. **Engine independence:** the engine computes outputs from the logical graph only, never from positions.

## FreeLabScene contract

The scene receives `circuit`, `evaluation`, `selectedComponentId` and `interaction` (`enabled`, `input`, `reducedMotion`). It emits `onSelect`, `onPlace`, `onMove`, `onRotate`, `onToggleSwitch` and `onInspect`.

- Placement, move, rotate and toggle return a synchronous `FreeLabIntentResult`, so a rejected drag can snap back in the same frame. Accepted changes arrive as new props.
- The scene may keep transient drag-preview state and may call `validatePlacement` for live feedback. It must not keep its own circuit store or evaluate gates.
- LEDs take their state from `evaluation.leds`; `null` renders unlit **with a visible unresolved indicator**. Wires take endpoints from connections plus Member A's port geometry, and their signal from `evaluation.connections`.
- Shared model resources are owned by Member A and are not disposed by individual Free Lab components.

## Decisions needing Member A's confirmation

1. Rotation stored as integer quarter turns (`QuarterTurns`), not raw radians.
2. Placement bounds = printed top face (x ±1.37, z ±0.87), whole footprint inside.
3. Overlap uses visual footprints with no extra clearance. Guided `GATE_HITBOX` (1.0 × 0.76) would overlap neighbouring chips at legal spacing: will Free Lab use smaller hitboxes?
4. Chips are not required to straddle the centre channel (holes have no modelled connectivity).
5. Proposed port endpoints at rotation 0 (component-local x, z), implemented by Member A with `localToBoard`: two-input gates `in1` (−0.35, −0.1), `in2` (−0.35, 0.1), `out` (0.35, 0); NOT `in1` (−0.35, 0), `out` (0.35, 0); SWITCH `out` (0.12, 0); LED `in1` (−0.068, 0).
6. Synchronous `FreeLabIntentResult` from placement, move, rotate and toggle intents.
7. Connections are created and removed in Member B's UI (port picker), not in the scene. A scene-side port-pick intent can be added later if wanted.
8. The unresolved-LED indicator is drawn by Member A in `src/freeLab/scene/` around the existing `LedModel` (which accepts only 0 | 1).
9. LED colour is a scene default (not stored in the circuit) for I0.
10. `LOGIC_MODEL_TYPES`, `LOGIC_INPUT_COUNT`, `DIP`, `TOGGLE`, `LED`, `HOLE_PITCH`, `dipVisualBounds` and `TOP_FACE` stay exported with their current meaning; the contract derives from them.
