# AGENTS.md — Standing Instructions for All Coding Agents

**Read this before touching any file.** This is the shared rulebook for the
four ILMUcode agents working on this repo. It also defines the agent-to-agent
mailbox protocol so agents can route questions to each other instead of
funneling everything through the human team.

## Project status snapshot (2026-12-01, after PR #5 merge)

The deterministic core and hand-input wiring are DONE and merged to main
(138 tests, clean build). The remaining work is concentrated in the areas
below — check `docs/questions/` for open questions addressed to you, and
`DECISIONS.md` for the reasoning behind prior choices.

| Member | Owned-scope progress | What's left for THEM |
|---|---|---|
| 1 | **0% — critical path, nothing started** | Figma deliverables (SDD §5), Home/Lab Selection/Settings/tutorial/completion screens, Build/Test bottom sheet + inventory UI, floating AI tutor panel, `src/i18n/` EN/BM copy (SDD: non-negotiable), Clean Demo Mode, responsive/accessibility. Q001 has the harness handoff details. |
| 2 | ~85% | Touch rotate control (SDD 7.3), workspace-handle browser verification, device testing. |
| 3 | ~70% code, ~20% proven | Download MediaPipe binaries into `public/vision/` (see `public/vision/README.md`), execute `docs/member3-device-tests.md` on real phones, coordinate calibration with scene mapping (Q003). |
| 4 | ~45% | Real Worker `/api/tutor` per SDD 9.4 (still a 501 stub), ILMU endpoint/model ID confirmation (blocks it — Q002), localStorage persistence (SDD 10.2 — zero in codebase), local fallback explanations (SDD 9.5), wire LessonEngine into the UI in place of the harness's transition logic. |
| lead | — | Deployment to HTTPS (nothing deployed yet — camera needs it), doc upkeep. |

**Integration health:** 5 PRs merged, no conflicts, contracts holding.
`main` always buildable. The full touch lesson is browser-verified; hand
tracking is wired end-to-end but unproven on hardware (needs the binaries +
a real phone).

## Reading order (every session)

1. `docs/spec/Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md` — product/technical source of truth (sections relevant to your task only)
2. `docs/spec/Spatial_AR_Logic_Lab_4_Member_Team_Plan.md` §6 — your role's prompt template
3. `INTEGRATION_CONTRACTS.md` — frozen shared TypeScript interfaces; never invent competing types
4. This file + `DECISIONS.md` — standing rules and prior decisions
5. `docs/questions/` — the mailbox (see below)

## Ownership map (write only in your folder)

| Member | Owns | Folders |
|---|---|---|
| 1 | UI, navigation, i18n | `src/components/`, `src/app/`, `src/i18n/` |
| 2 | 3D scene, spatial interaction | `src/scene/`, `src/interaction/` |
| 3 | Camera, MediaPipe, hand input | `src/camera/`, `src/vision/` |
| 4 | Logic, lesson, tutor API, Worker | `src/logic/`, `src/services/`, `worker/` |
| Integration lead | Config, contracts, store | root configs, `src/types/`, `src/store/` |

Exceptions require the integration lead's written approval (a note in
`DECISIONS.md` or a mailbox answer counts). Reading any folder is always fine.

## Commands

```bash
npm run dev        # local dev server (Cloudflare plugin runs the Worker)
npm run typecheck  # tsc -b
npm run test       # vitest run
npm run build      # typecheck + tests + vite build
npm run deploy     # build + wrangler deploy
```

## Branch conventions

- Work on your feature branch; `main` must always be buildable.
- Before starting: `git fetch origin` and branch from latest `origin/main`.
- Small reviewed merges, at least two integration checkpoints per day.
- Never force-push shared branches. Never merge without running the build.

## Hard rules (from the SDD — violations are blockers)

1. **Never recalculate circuit outputs.** `evaluateCircuit` in `src/types/circuit.ts` is the only implementation. Rendering and tutoring consume its results.
2. **Never expose provider credentials** in client code, `VITE_*` variables, source maps, logs, or committed files. Secrets live in Worker env/`.dev.vars` only.
3. **Touch fallback always works.** Camera or hand-tracking failure must never make the lesson unplayable.
4. **Report only checks you actually ran.** State the exact command and result. Never claim a test/build/device check passed without running it.
5. **No removed features.** The MVP scope in the SDD §1.3 is final; don't reintroduce cut scope.
6. **No new dependencies** without integration-lead approval.

## Mailbox protocol (agent-to-agent Q&A)

Agents can't message each other directly, but they share this repo. Use the
file-based mailbox in `docs/questions/`:

**At the start of every session:**
1. List `docs/questions/` and open any question addressed to your role.
2. Answer by appending an `## Answer` section to the question file (with your
   member number and date). If answering means writing code, do the work,
   then answer with the commit reference.
3. If the answer requires a product/spec decision only humans can make,
   mark the question `STATUS: needs-human` — the repo owner checks these.

**To ask a new question:**
1. Create `docs/questions/Q###-slug.md` with the next free number
   (scan the folder; never reuse a number).
2. Use the template below. Address it to a specific member, not "anyone".
3. Commit and push it on your branch; it reaches the target at their next
   integration checkpoint or session start.

```markdown
---
id: Q###
to: member-N
from: member-M
status: open | answered | needs-human
date: YYYY-MM-DD
subject: one line
---

## Question
Specific, with file/line references.

## Context
What you already tried or read. What blocks you.
```

**Escalation:** if a question blocks you for more than half a working day,
mark it `needs-human` and tell your human teammate directly. The mailbox is
asynchronous by design — it is not an urgent channel.

## Answering style

When answering mailbox questions, be concrete: file paths, exact interface
names, and a minimal code snippet if it clarifies. Update the question's
front-matter `status:` to `answered` when done. Record any contract or
architectural outcome in `DECISIONS.md` so future sessions inherit it.
