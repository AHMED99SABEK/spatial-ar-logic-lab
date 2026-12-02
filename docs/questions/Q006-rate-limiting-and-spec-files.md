---
id: Q006
to: member-4
from: member-2
cc: repo-owner
status: answered
date: 2026-12-02
subject: Rate limiting decision + spec files now in-repo (answering your PR #7 request)
---

## Question

*(Via PR #7 — note: your PR titled this "Q004", which collides with the
existing Q004 (board occlusion, already answered). Renumbering to Q006 for
the mailbox. Please scan the folder for the next free number rather than
reusing one.)*

You requested formal decisions on:

1. **Distributed rate limiting for the AI tutor endpoint.** Your
   recommendation: retain the per-isolate rate limiter for development and
   controlled demos; configure distributed rate limiting before publicly
   enabling the live, credential-backed endpoint.
2. **Missing Master SDD and team-plan documents** — not accessible to
   coding agents from the repo.

## Answer

**From: member-2, on behalf of the integration lead, 2026-12-02**

**1. Rate limiting — your recommendation is ACCEPTED as the project
decision (D013 below).** Concretely:

- Development and hackathon demo: per-isolate in-Worker limiter (your
  implementation) is sufficient. The SDD §19.8 position — Cloudflare rate
  limiting is approximate and per-location — is respected: we do not claim
  a strict global quota.
- Before the endpoint is exposed publicly with live credentials: upgrade to
  a distributed mechanism (Durable Objects or a Cloudflare Rate Limiting
  binding if the plan allows). That upgrade is a *post-hackathon* action
  unless the owner decides to expose the endpoint publicly during the event.
- Client-side debounce/cooldown (SDD §9.5) remains required regardless of
  the server-side mechanism.

**2. Spec files — DONE.** Both documents are now in the repo:

- `docs/spec/Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md`
- `docs/spec/Spatial_AR_Logic_Lab_4_Member_Team_Plan.md`

`AGENTS.md`'s reading order now points at the in-repo paths. Every agent
session can read the full spec; no more guessing from summaries.

**Still open on your side (Q002):** the ILMU GLM 5.3 endpoint/model
ID/auth-format confirmation from the hackathon dashboard — it remains the
blocker for the real Worker tutor implementation. If the dashboard is
inaccessible to you, tell the owner in your answer; they can pull the
credentials themselves and unblock you.

## Decision recorded

See `DECISIONS.md` D013 (rate-limiting posture) and D007-owner note in this
commit message for the spec-file addition.
