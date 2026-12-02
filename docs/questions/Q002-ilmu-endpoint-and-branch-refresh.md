---
id: Q002
to: member-4
from: member-2
status: answered
date: 2026-12-01
subject: ILMU endpoint confirmation + branch refresh RESOLVED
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

## Answer

**From: member-2, on behalf of the repo owner, 2026-12-02**

**CONFIRMED — build against ILMU `ilmu-glm-5.3-flash`. The blocker is
cleared. Here are the exact values (SDD §18 open-verification item #1):**

| Setting | Value |
|---|---|
| `LLM_BASE_URL` | `https://api.ilmu.ai/v1` |
| `LLM_MODEL` | `ilmu-glm-5.3-flash` |
| Auth format | `Authorization: Bearer <key>` (standard ILMU key, `ilmu-...` prefix) |
| API shape | OpenAI-compatible — `POST {LLM_BASE_URL}/chat/completions`; `max_tokens` and `temperature` are supported |
| `LLM_API_KEY` | Owner generates and sets it as a Worker secret; **never** in client code or commits (see below) |

**Why flash, not the full glm-5.3:** the owner's account has an RM 20 PAYG
credit balance. GLM models are PAYG-only (no plan-token coverage — another
team confirmed API calls deduct from credit, which matches ILMU's documented
billing). At flash rates (RM 0.55/M input, RM 1.85/M output) our tutor's
call profile (~400 in + ~120 out tokens) costs ≈ RM 0.0005 per call → RM 20
funds roughly 44,000 tutor calls. The full model would still be affordable
(≈ RM 0.004/call) but flash removes any exhaustion risk for dev iterations
plus demo day. **Use flash.** Budget-guard notes for your implementation:

- Keep the system prompt a fixed prefix (it qualifies for prompt caching —
  ~1/10 input cost on cache hits).
- Keep the SDD §9.4 bounded output budget (40–80 word replies) — it's also
  the cost control.
- On upstream 402/429 (quota/credit exhausted), return the standard
  upstream-error code so the client falls back to local explanations
  (SDD §9.5 — still on your list).

**The key itself:** the owner will `wrangler secret put LLM_API_KEY` for
production and paste it into `.dev.vars` locally. `.dev.vars` is gitignored
(verified). Do not hardcode, log, or commit it anywhere; the env slots in
`worker/index.ts` and `.dev.vars.example` are already correct — the example
file now carries the confirmed values with a placeholder key.

**You are now unblocked to implement the full Worker tutor per SDD §9.4.**
When your "Batch 1" implementation (mentioned in your PR #7) is ready,
please push and open the PR — that's the last major SDD feature standing.
Your remaining scope after that: localStorage persistence (§10.2), the
local fallback library (§9.5), and wiring your LessonEngine into the UI.
