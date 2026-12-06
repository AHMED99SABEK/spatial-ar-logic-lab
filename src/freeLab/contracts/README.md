# Free Lab integration contract (Batch I0)

Status: **approved by Member A (mohammedalrshadi) on PR #18, 2026-12-06.** This commit is the final I0 checkpoint.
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
5. **Coordinates:** board-local; +X right, +Y up, +Z toward the viewer. Placement stores `{ x, z }` and `rotation` in quarter turns (0–3, counter-clockwise from above, three.js `rotation.y`); render with `quarterTurnsToRadians`. Y is derived per model from Batch H constants (currently board top 0.085, seated chip origin 0.24, switch and LED origin 0).
6. **Placement:** origins on the 0.1 grid (= hole pitch). The rotated footprint must lie inside the printed top face (x ±1.37, z ±0.87). Footprints must not overlap; touching edges is allowed. Footprints are derived from the Batch H constants (currently chip 0.7 × 0.372, switch 0.24 × 0.17, LED Ø 0.136); width and depth swap on odd quarter turns. Tests assert the derivation, not the numbers, so Member A can tune model geometry.
7. **Rotation transform:** `rotateOffset` / `localToBoard` are the single convention for moving a component-local point (e.g. a port endpoint) to board space. Tested against three.js `makeRotationY`.
8. **Capacity:** at most 12 components (software limit). A six-part half adder fits (tested); 12 parts are not guaranteed to fit physically.
9. **Engine independence:** the engine computes outputs from the logical graph only, never from positions.

## FreeLabScene contract

Export: `export function FreeLabScene(props: FreeLabSceneProps)` in `src/freeLab/scene/FreeLabScene.tsx` (Member A). Member B's screen in `src/freeLab/ui/` imports it from that path and owns screen composition. Until A's scene is published, B uses a test-only harness, never a competing production scene.

- **Props:** `circuit`, `evaluation`, `selectedComponentId`, `interaction` (`enabled`, `cameraEnabled`, `trackingEnabled`, `reducedMotion`).
- **Intents:** `onSelect`, `onMove`, `onRotate`, `onToggleSwitch`, `onInspect`. Move, rotate and toggle return a synchronous `FreeLabIntentResult` computed from the state's latest value, so a rejected drag can snap back in the same frame.
- **Creation:** B's palette adds components at the first legal free grid cell. The scene moves existing components; there is no drag-from-palette dependency. Connections are chosen in B's UI (source output → destination input); there is no cable manipulation.
- **Previews:** the scene may keep transient drag-preview state and should preview with `snapToGrid` + `validatePlacement` against `circuit.components`: the same validator the state uses for the final change. It must not keep its own circuit store or evaluate gates.
- **Camera host:** B's screen owns the camera and tracking toggles (shared session intents). FreeLabScene hosts the camera backdrop and hand input through the existing single camera owner (A). No second camera owner.
- **Signals:** LEDs take their state from `evaluation.leds`; `null` or a missing key renders unlit **with a visible unresolved indicator**. Wires take endpoints from connections plus A's port anchors, and their signal from `evaluation.connections`; unresolved wires get their own style, distinct from LOW.
- **Labels:** each component carries a stable `label` minted by the state (for example "XOR 1"); the scene shows it.
- **Resources:** shared model resources are owned by A and are not disposed by individual Free Lab components.

## Hit targets for dense layouts

Free Lab does not use the oversized Guided Lab hitboxes (`GATE_HITBOX` is 1.0 × 0.76).

- The default hit target is the visual footprint plus 0.02 per side.
- Parts smaller than 0.3 may get a scene-internal minimum target of 0.3 × 0.3, so LEDs and switches stay usable by touch.
- Where targets overlap, the scene picks the component whose footprint centre is nearest the pointer's board point.
- Hit targets never change placement validation. This policy lives entirely in `src/freeLab/scene/` (Member A).

## Trusted versus validated inputs

| Input | Treatment |
| --- | --- |
| Scene intents (ids, positions, rotations) | Validated by the state: unknown ids rejected, position must be finite, snapped, on the board and non-overlapping, rotation 0–3 |
| Connection requests from B's UI | Validated by the engine: known components and ports, output → input, one driver per input, no duplicates, no self-connection, no cycle |
| Circuit held in the state | Trusted: only validated mutations reach it, and a rejected mutation leaves it unchanged |
| Evaluation | Total: never throws; unresolved values are `null`; a missing map key means `null` |
| External or persisted circuits | Not supported in this release |

## Agreements recorded from the execution plan

1. Rotation stored as integer quarter turns (`QuarterTurns`).
2. Placement bounds = printed top face (x ±1.37, z ±0.87), whole footprint inside; 0.1 grid.
3. Overlap uses visual footprints with no extra clearance; touching is allowed.
4. Chips may sit off the centre channel (educational model, no breadboard connectivity).
5. Port anchors are visual geometry owned by Member A (`src/freeLab/scene/portAnchors.ts`), computed with `localToBoard`. They are not part of this contract, and Member B's engine, state and UI never consume them. (The temporary 2D preview in `src/freeLab/ui/` uses its own rough anchors and is deleted at K0.) A attaches gate inputs and outputs at end pins, the switch at an output terminal and the LED at its anode lead, with every anchor inside the derived footprint.
6. Synchronous `FreeLabIntentResult` from move, rotate and toggle.
7. The unresolved-LED indicator is drawn by A around the existing `LedModel` (which accepts only 0 | 1).
8. LED colour is a scene default (not stored in the circuit).
9. `LOGIC_MODEL_TYPES`, `LOGIC_INPUT_COUNT`, `DIP`, `TOGGLE`, `LED`, `HOLE_PITCH`, `dipVisualBounds` and `TOP_FACE` keep their current exports and meaning.

## Review record

| Revision | SHA | Status |
| --- | --- | --- |
| Draft 1 | `02744f5` | Published for review |
| Draft 2 (plan agreements: palette creation, labels, finite/type checks, camera host, hit targets) | `ea20237` | Reviewed by Member A: items 1–4, 7, 8 approved; 5 and 6 reworded |
| Additive error codes `unknown-connection`, `board-full` | `9837959`, `2ee9581` | Approved by Member A |
| Final I0 (items 5 and 6 reworded, derived-footprint tests, approval record) | this commit | **Approved.** Member A branches `upgrade/free-lab-scene` from this exact commit |

Member A's review notes, recorded without contract changes:

- The scene drives the existing `HandSessionManager` from `interaction.cameraEnabled` / `trackingEnabled` and reads the shared mirror preference from the app store; no new prop.
- The scene treats a missing evaluation key as `null`, and skips components with an unknown type or non-finite position and connections to unknown components or ports. The state remains the only validator.
