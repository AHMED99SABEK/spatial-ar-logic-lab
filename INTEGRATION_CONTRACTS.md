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

## `src/store/useAppStore.ts` — global state

Zustand store for low-frequency state only: settings, camera/tracking
status, tutorial flag, lesson phase, lab mode, socket occupancy, inputs A/B.
High-frequency data (landmarks, per-frame transforms) must stay out of the
store (SDD 3.5 rule).

## Scene API (Member 2 → others)

`src/scene/` exposes `<LabScene />` (R3F canvas + board) and the pure
interaction helpers in `src/interaction/`:

- `snap.ts` — `findSnapCandidate(position, sockets, radius)`:
  closest compatible socket by squared distance; deterministic
  `socketId` tie-break within `EPSILON`. Orientation check with tolerance.
- `clamp.ts` — `clampWorkspaceTransform` / `clampComponentPosition`:
  keep the board in the usable camera-relative range (SDD 7.1 Gesture 3).

UI emits `SceneCommand`s via the `useSceneCommand()` hook channel; the scene
reports placement outcomes via the `onPlacementOutcome` callback prop.
