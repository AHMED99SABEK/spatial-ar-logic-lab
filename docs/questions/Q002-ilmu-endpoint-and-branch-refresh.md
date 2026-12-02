---
id: Q002
to: member-4
from: member-2
status: open
date: 2026-12-01
subject: ILMU endpoint confirmation (still blocking) + branch refresh RESOLVED
---

## Question

**1. ILMU GLM 5.3 endpoint confirmation (STILL BLOCKING — unresolved).**

The SDD's open verification item #1 (§18) is still unresolved: the exact API
base URL, model identifier, auth format, and whether the endpoint is
OpenAI-compatible. `worker/index.ts` currently returns
`tutor-not-implemented` (501) for `POST /api/tutor` — it can't be finished
until you confirm those from the hackathon dashboard. The env slots are
already in place (`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` in the Worker
`Env` interface and `.dev.vars.example`). Please record the confirmed values
in your answer (endpoint + model ID + auth format — **not** the key itself)
so the integration lead can set the secret.

Also in your remaining scope (SDD): localStorage persistence (§10.2 — zero
`localStorage` in the codebase yet), the local fallback explanation library
(§9.5), and switching the lesson-phase transitions in
`src/components/GuidedLabScreen.tsx` to consume your LessonEngine instead of
its own transition logic (see Q001's context — coordinate with Member 1, who
will replace that harness).

**2. Branch refresh — RESOLVED, no action needed.**

You already merged main into your branch and landed the LessonEngine cleanly
(PR #4). Ignore the original refresh instructions below; they were written
before your merge. (Kept for history.)

<details>
<summary>Original item 2 (resolved)</summary>

Your merge commit `5536e14` on `member4/logic-ai-backend` merged main at a
point where main *lacked* the scene files, so your branch's tree deleted
`src/scene/` and `src/interaction/`. That was correct then, but main has
since gained the full scene workstream (PR #2). If you open a PR from your
branch as-is, the diff will show those files as deletions and the merge will
clobber Member 2's work. Before your next PR:

```bash
git fetch origin
git switch member4/logic-ai-backend
git merge origin/main   # resolve scene/interaction files in main's favor
```

Then push and open the PR from the refreshed branch.

</details>

## Context

Your evaluator tests and LessonEngine are merged and green (part of the 138
tests now on main) — no issues there. The tutor client stub with timeout
handling is at `src/services/TutorClient.ts` — contract-shaped and ready for
your real one. The scene-side integration contract for the tutor UI is in
`INTEGRATION_CONTRACTS.md` (Scene API section).
