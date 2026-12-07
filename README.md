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

## Status (2026-12-06, branch `upgrade/final-hackathon`)

The guided AND → XOR laboratory is complete end to end and browser-verified
with touch/mouse input:

- ✅ Home, lab selection, lesson intro, camera setup, gesture tutorial,
  workspace, completion — EN/BM copy (`src/i18n/`).
- ✅ 3D workspace: pre-populated AND/XOR inventory tray, sockets with snap
  validation, physical A/B toggle switches, live traces + output LED from
  the deterministic evaluator, board lock/reposition, responsive framing
  (phone portrait/landscape, desktop).
- ✅ Camera + MediaPipe hand tracking (binaries committed in
  `public/vision/`), independent camera / tracking controls, Auto /
  Mirrored / Unmirrored preview; camera and inference are released while
  the page is hidden (tab switch, phone lock) and restored on return.
- ✅ Worker `POST /api/tutor`: ILMU provider, SQLite Durable Object rate
  limiter (per-IP, global per-minute/daily, lifetime), fail-closed, local
  fallback explanations; security headers on all responses, JSON 404 for
  unknown `/api/*`, accurate `Retry-After` on 429.
- ✅ Isolated WebXR surface-placement prototype at `?xr=surface`.
- 🔲 Physical-device verification of hand tracking and the camera
  lifecycle; HTTPS deployment.

Approved next scope (D033): a separate Free Lab with the seven basic gates,
multiple instances, jumper wires and dynamic digital simulation.

**Tests:** 1021 passing, production build clean (`npm run build` = typecheck + full Vitest suite + Vite build; verified 2026-12-06).

## Branch layout

| Branch | Contents |
|---|---|
| `main` | Last merged release (PR #17). Always buildable. |
| `demo/professor-prototype` | Demo checkpoint `07c7473`. |
| `upgrade/final-hackathon` | Batch G stabilization + security on top of `07c7473`. |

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

## Try the lab

```bash
npm run dev
```

Start Lab → Enter Laboratory → Continue → (enable the camera or continue
with touch) → skip or complete the gesture tutorial. In the workspace,
drag the AND IC from the Components tray into Slot 1, then the XOR IC into
Slot 2, and flip the A/B switches to test the circuit. A wrong gate near a
socket shows a red rejection and returns to the tray. The isolated WebXR
prototype is at `/?xr=surface`; the WebXR capability probe is at
`/xr-probe.html`.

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

