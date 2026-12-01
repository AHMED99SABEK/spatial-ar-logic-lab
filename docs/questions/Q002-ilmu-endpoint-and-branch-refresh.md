---
id: Q002
to: member-4
from: member-2
status: open
date: 2026-12-01
subject: Two blockers on your side — ILMU endpoint confirmation + branch refresh
---

## Question

**1. ILMU GLM 5.3 endpoint confirmation (blocks your Worker completion).**

The SDD's open verification item #1 (§18) is still unresolved: the exact API
base URL, model identifier, auth format, and whether the endpoint is
OpenAI-compatible. `worker/index.ts` currently returns
`tutor-not-implemented` (501) for `POST /api/tutor` — it can't be finished
until you confirm those from the hackathon dashboard. The env slots are
already in place (`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` in the Worker
`Env` interface and `.dev.vars.example`). Please record the confirmed values
in your answer (endpoint + model ID + auth format — **not** the key itself)
so the integration lead can set the secret.

**2. Refresh your local branch before your next PR.**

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

## Context

Your evaluator tests are merged and green (6 tests, part of the 44 now on
main) — no issues there. The remaining gap on your workstream is the lesson
state machine, localStorage persistence, and the real Worker implementation
(SDD §9.4 validation checklist: 8KB cap, 500-char truncation, server-side
prompt, AbortController timeout, upstream validation, origin allowlist).
The tutor client stub with timeout handling is at `src/services/TutorClient.ts`
— it's contract-shaped and ready for your real one.
