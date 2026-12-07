# INTEGRATION_CONTRACTS.md — Frozen Shared Contracts

**Status:** FROZEN as of 2026-12-01 (Day 1). Owner: integration lead.
Any change to a contract below requires a short written note in this file
plus approval from every impacted owner.

Source of truth for product behavior: `Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md` (v3.0).
Team plan: `Spatial_AR_Logic_Lab_4_Member_Team_Plan.md`.

## Workstream ownership

| Member | Owns | Files |
|---|---|---|
| 1 | UI, navigation, i18n, design tokens | `src/components/`, `src/app/`, `src/i18n/` |
| 2 | 3D scene, spatial interaction | `src/scene/`, `src/interaction/` |
| 3 | Camera, MediaPipe, hand input | `src/camera/`, `src/vision/` |
| 4 | Logic, lesson, tutor API, Worker | `src/logic/`, `src/services/`, `worker/` |
| lead | Config, store, shared types | root configs, `src/types/`, `src/store/` |

Others may read any module; they may not write outside their folder without
integration-lead approval. `evaluateCircuit` in `src/types/circuit.ts` is the
only circuit calculation in the codebase — no module may reimplement it.

## `src/types/circuit.ts` — circuit contract

```ts
export type Bit = 0 | 1;
export type GateType = "AND" | "XOR" | "OR" | "NOT";
export type SocketId = "gate_slot_1" | "gate_slot_2";

export function evaluateCircuit(input: { a: Bit; b: Bit }): {
  andOutput: Bit;
  finalOutput: Bit;
};
```

Logic (authoritative, SDD 8.2): `G1 = A AND B`, `Y = G1 XOR B`.
Truth table: (0,0)→(0,0), (0,1)→(0,1), (1,0)→(0,0), (1,1)→(1,0).
Member 4 owns the exhaustive test suite; Member 2 renders results; nobody
recalculates. A reference implementation lives in the types module so the
repo is runnable from Day 1; Member 4 wraps/extends it in `src/logic/`.

## `src/types/interaction.ts` — interaction contract

- `InteractionFrame`: source-agnostic normalized input (`hand` | `pointer`),
  `normalizedPointer` in [0,1] (origin top-left), `grabActive`, optional
  `palmQuaternion`, `confidence`, `timestamp`.
- Member 3 produces `InteractionFrame`s from MediaPipe; Member 2's
  `SceneController` consumes them. Pointer/touch input goes through the same
  controller, producing identical frames.
- `TransformCommand` / `PlacementOutcome` / `SceneCommand` are the scene's
  outward vocabulary: `spawn-gate`, `reset-workspace`, placement outcomes
  (`placed` / `invalid` / `cancelled`) with deterministic semantics from
  SDD 6.5 (empty-space release = cancel, not a failed attempt).

## `src/types/tutor.ts` — AI tutor contract

`TutorRequest` (structured circuit facts only — never camera frames or raw
landmarks) and `TutorResponse`. Member 4 owns `POST /api/tutor` in `worker/`;
Member 1 owns presentation. Requests are validated on client and Worker.

**D039 (L2) — Free Lab variant.** `TutorRequest` is unchanged. The Free Lab
sends `FreeLabTutorRequest` (`lab: "free-lab"`, `language`, `intent` ∈
`explain-circuit | explain-selected | find-problems | user-question`,
`circuit: { components: {id, type, label, value?}[] ≤ 12, connections:
{from, to, port}[] ≤ 24 }`, optional `selectedId`, `recentError`,
`userMessage` ≤ 500 chars). It carries structure only — no signals,
positions or camera data. `AnyTutorRequest = TutorRequest |
FreeLabTutorRequest`; `validateAnyTutorRequest` (src/services/
tutorValidation.ts) routes on the presence of `lab`, so Guided Lab requests
and their error codes are unaffected. Validation, snapshot and local
fallback live in `src/freeLab/tutor/`; the Worker recomputes all signals
with `evaluateFreeLab` before prompting. `TutorResponse` is unchanged.

## `src/store/useAppStore.ts` — global state

Zustand store for low-frequency state only: settings, camera/tracking
status, tutorial flag, lesson phase, lab mode, socket occupancy, inputs A/B.
High-frequency data (landmarks, per-frame transforms) must stay out of the
store (SDD 3.5 rule).

## Scene API (Member 2 → others)

`src/scene/` exposes `<LabScene />` (R3F canvas + board) and the pure
interaction helpers in `src/interaction/`:

- `snap.ts` — `findSnapCandidate(componentYaw, position, sockets, occupancy,
  gateType, radius)`: closest compatible socket by squared distance;
  deterministic `socketId` tie-break within `EPSILON`. Compatibility is
  validated before snapping (wrong gate type never accepted). Orientation
  check with tolerance. Occupied sockets are rejected.
- `clamp.ts` — `clampWorkspaceTransform` / `clampComponentPosition`:
  keep the board in the usable camera-relative range (SDD 7.1 Gesture 3).
- `SceneController.ts` — the authoritative gesture state machine. Pointer/
  touch and hand input feed it the SAME `InteractionFrame` contract; it owns
  target selection, transforms, snap preview and commit. Unit-tested
  (15 tests); do not reimplement its logic elsewhere.

**`<LabScene />` props (real signatures, verified against code):**

```ts
onPlacementOutcome?: (outcome: PlacementOutcome) => void;
// Outcome kinds: "placed" {socketId, gateType} | "invalid" {socketId,
// gateType, reason} | "cancelled". Fired once per completed release.
handFrameEmitterRef?: React.MutableRefObject<((frame: InteractionFrame) => void) | null>;
// Member 3's pipeline registers/calls this to inject hand frames.
videoElement?: HTMLVideoElement | null;
// Live camera <video> for the backdrop (VideoBackdrop). Null → dark
// fallback background, scene stays playable.
```

**Command channel (real):** the UI spawns gates by dispatching
`new CustomEvent("scene-command", { detail: { type: "spawn-gate", gateType } })`
on the canvas element (see `GuidedLabScreen.spawn()`). There is no
`useSceneCommand()` hook — earlier revisions of this doc mentioned one;
that was wrong. Member 1's inventory UI should use this dispatch or propose
a replacement in the mailbox (a replacement requires a contract note here).

**Hand-input surfaces (Day 4 integration, merged):**

- `HandInputBridge` (`src/scene/HandInputBridge.tsx`) owns the camera +
  tracker lifecycle: `active` prop drives start/stop; `onFrame` receives
  every recognizer frame; `videoRef` receives the live `<video>` element
  (pass it to `LabScene`'s `videoElement`).
- Member 3's `HandTrackerCallbacks.onFrame` emits `InteractionFrame | null`;
  null frames (recognizer skips) are dropped by the bridge — never forwarded.
- Status flows through the store: `setCameraStatus` / `setTrackingStatus`
  (Member 1's HUD reads these).
- `HandReticle` renders the hand cursor from frames; the bridge mounts it.
