# Spatial AR Logic Lab

Mobile-first, browser-based educational AR experience: learn digital logic
by assembling a guided AND → XOR circuit in a camera-overlay 3D workspace,
with pinch/drag hand tracking and a context-aware bilingual AI tutor.

**Spec:** `Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md` (v3.0) is the
product/technical source of truth. Team organization, ownership boundaries,
and the 7-day schedule: `Spatial_AR_Logic_Lab_4_Member_Team_Plan.md`.
**Frozen shared interfaces:** `INTEGRATION_CONTRACTS.md` — read it before
writing code. **Agent rules + inter-agent mailbox:** `AGENTS.md` — every
coding agent reads it at session start. **Decisions:** `DECISIONS.md`.
**Exact installed versions:** `TECH_STACK.md`.

## Status

- ✅ Scaffold: React 19 + R3F 9 + Vite 8 + Tailwind 4 + TypeScript 5.9 +
  Cloudflare Workers (static assets + `POST /api/tutor` Worker route),
  lockfile committed, all peer dependencies verified compatible.
- ✅ Frozen shared contracts (`src/types/`) + Zustand store skeleton.
- ✅ **Member 2 (3D scene + spatial interaction) merged** (PR #2): procedural
  board, gates, sockets, snap validation, touch input through the shared
  SceneController.
- ✅ **Member 3 (camera + vision pipeline) merged** (PR #3): CameraService,
  HandTrackerService, GestureRecognizer, OneEuroFilter. MediaPipe binaries
  still need downloading into `public/vision/` (see its README).
- ✅ **Member 4 (evaluator + lesson engine) merged** (PRs #1, #4):
  CircuitEvaluator, LessonEngine with extensive tests.
- ✅ **Day 4 hand-input integration merged** (PR #5): HandInputBridge +
  HandReticle wire the vision pipeline into the scene; touch fallback
  verified in the browser (SDD 13.5).
- 🔲 **Member 1 (UI/Figma/i18n) — not started; critical path.** Figma
  deliverables, real screens, bottom sheet, tutor panel, EN/BM copy.
- 🔲 Worker `/api/tutor` still a 501 stub — blocked on ILMU endpoint/model
  confirmation (see `docs/questions/Q002`).
- 🔲 No deployment yet (camera requires HTTPS); no real-device tests run.
- 🔲 Hand tracking wired end-to-end but never run with a real hand.

**138 tests passing, production build clean** (verified after PR #5).

## Branch layout

| Branch | Contents |
|---|---|
| `main` | Everything merged: contracts, store, scene/interaction, vision pipeline, hand-input bridge, evaluator + LessonEngine. Always buildable. |
| `design-frontend` | Member 1's branch — created, no commits yet. |
| `member4/logic-ai-backend` | Member 4's branch — merged through PR #4; refresh from main before next PR. |
| `feature/spatial-hand-integration` | Merged via PR #5; safe to delete. |
| `feature/spatial-scene` | Member 2's original branch — kept as history backup, fully merged; do not open PRs from it. |
| `feature/spatial-scene-v2` | Merged via PR #2; safe to delete. |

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

`main` stays buildable. Branch per member (`feature/<area>` naming; see
`AGENTS.md` for the full rules). Small reviewed merges, at least two
integration checkpoints per day. Agent-to-agent questions go through the
mailbox in `docs/questions/` — see `AGENTS.md`.
## Who it's for

Students taking the **Digital Logic** course at **Universiti Teknologi Malaysia (UTM)**.

**Proof of use:** our test user, **Yahya Hammad**, is taking Digital Logic at UTM this semester.

<img src="docs/assets/user-yahya-hammad.png" alt="Yahya Hammad using Spatial AR Logic Lab on a laptop" width="320">

> "This app helped me so much to understand our digital logic subject this semester, the controls are very intuitive and the ai tutor is super helpful"
>
> — Yahya Hammad, Digital Logic student, UTM
> <img width="332" height="447" alt="image" src="https://github.com/user-attachments/assets/290a6033-dd3b-4149-b282-dc07b168ced1" />

