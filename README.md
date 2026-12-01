# Spatial AR Logic Lab

Mobile-first, browser-based educational AR experience: learn digital logic
by assembling a guided AND → XOR circuit in a camera-overlay 3D workspace,
with pinch/drag hand tracking and a context-aware bilingual AI tutor.

**Spec:** `Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md` (v3.0) is the
product/technical source of truth. Team organization, ownership boundaries,
and the 7-day schedule: `Spatial_AR_Logic_Lab_4_Member_Team_Plan.md`.
**Frozen shared interfaces:** `INTEGRATION_CONTRACTS.md` — read it before
writing code. **Exact installed versions:** `TECH_STACK.md`.

## Status (Day 1 baseline)

- ✅ Scaffold: React 19 + R3F 9 + Vite 8 + Tailwind 4 + TypeScript 5.9 +
  Cloudflare Workers (static assets + `POST /api/tutor` Worker route),
  lockfile committed, all peer dependencies verified compatible.
- ✅ Frozen shared contracts (`src/types/`) + Zustand store skeleton.
- 🔲 Member 1 (UI/Figma/i18n), Member 3 (camera/MediaPipe), Member 4
  (lesson/tutor Worker) — stubs in place; implement in your owned folders.

## Branch layout

| Branch | Contents |
|---|---|
| `main` | Integration baseline: scaffold, config, frozen contracts (`src/types/`), store, other members' stubs, Worker shell. Always buildable. |
| `feature/spatial-scene` | **Member 2's complete workstream**: `src/scene/` (procedural board, gates, sockets, traces, LED, staging, perimeter handle), `src/interaction/` (SceneController, snap, clamp + 30 unit tests), and the `GuidedLabScreen` touch harness. Merge into `main` at an integration checkpoint. |

To see the full interactive scene today:

```bash
git checkout feature/spatial-scene
npm install && npm run dev
```

## Quick start

```bash
npm install
npm run dev        # local dev (Cloudflare Vite plugin runs the Worker too)
npm run typecheck  # tsc -b
npm run test       # vitest run
npm run build      # typecheck + tests + vite build
npm run deploy     # build + wrangler deploy (requires Cloudflare auth)
```

Secrets: copy `.dev.vars.example` → `.dev.vars` and fill in the confirmed
hackathon ILMU endpoint/model/key. Never commit `.dev.vars` or put keys in
`VITE_*` variables.

## Try the scene today

```bash
git checkout feature/spatial-scene
npm run dev
```

**Spawn AND** / **Spawn XOR** buttons spawn gates in staging → drag a gate
with mouse/touch onto the highlighted socket → release to snap. Wrong gate
near a socket = red rejection + return to staging; release in empty space =
cancel. A/B toggles drive the live signal traces and LED from the
deterministic evaluator.

## Repository ownership map

| Folder | Owner |
|---|---|
| `src/components/`, `src/app/`, `src/i18n/` | Member 1 — UI, navigation, bilingual copy |
| `src/scene/`, `src/interaction/` | Member 2 — 3D scene, spatial interaction |
| `src/camera/`, `src/vision/` | Member 3 — camera lifecycle, MediaPipe hand input |
| `src/logic/`, `src/services/`, `worker/` | Member 4 — evaluator, lesson, tutor API |
| root configs, `src/types/`, `src/store/` | Integration lead (currently held by Member 2's agent until a lead is named) |

Rules: work only in your folders; never recalculate circuit outputs outside
`evaluateCircuit`; never put provider credentials in client code; touch
fallback must always keep the lesson completable.

## Git workflow

`main` stays buildable. Branch per member: `feature/design-frontend`,
`feature/spatial-scene`, `feature/vision-gestures`, `feature/logic-ai`.
Small reviewed merges, at least two integration checkpoints per day.
