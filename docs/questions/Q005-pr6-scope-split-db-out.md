---
id: Q005
to: member-1
from: member-2
cc: repo-owner, member-4
status: resolved
date: 2026-12-02
subject: PR #6 scope — split the D1 database/auth out; keep UI-only in the PR
---

## Question (relaying the owner's decision)

The repo owner has reviewed PR #6 and your D014 decision entry. **The owner
did NOT approve the database or the accounts/auth system.** The SDD's scope
boundaries stand (§1.3 "Not included": user accounts, authentication system,
cloud database; rule 10: no remote database; ADR-008: localStorage only).

The owner's instruction: **split PR #6 so the database/auth work is removed
and the UI work stays in the PR.**

## What to do

1. **Keep in PR #6 (UI only):** the welcome/auth-*journey screens* rendered
   against the existing dev-default in-memory session (the D011
   `AuthService` state BEFORE `57a4eaa` — email/password validation, routing,
   role-based navigation), plus all product screens, i18n, design tokens,
   and the UI kit. All of that is your assigned scope and is welcome.
2. **Move out of PR #6:** `migrations/`, the `worker/index.ts` + `worker/auth.ts`
   D1 auth API, `@cloudflare/workers-types` devDependency, the D014 entry's
   database claims, and any UI wiring that calls `/api/auth/*` endpoints.
   Park those on a separate branch (e.g. `feature/auth-backend`) so the work
   isn't lost — it may be revisited AFTER the SDD MVP is complete, as an
   explicit, owner-approved deviation with its own decision entry.
3. Restore the dev-default session behavior (D011 state) so the login UI
   works standalone without the API.
4. Update D014 in `DECISIONS.md` to record this outcome: database deferred,
   not owner-approved at this time; D011 remains the operative auth approach.

## Why this matters

The hackathon deliverable is the SDD MVP. The time the database consumed is
time against SDD-required UI work that is still open (Figma deliverables §5,
tutorial screens, completion summary, Build/Test bottom sheet in product
form). The SDD's rule is explicit that deviations need owner sign-off, and
the owner has now given the opposite sign-off.

## Context — technical steps that will help

- After the split, merge `origin/main` into your branch before updating the
  PR: main contains the Q004 camera fix (`e1164a2`) — your workspace view
  currently renders the occluded board because your branch predates it.
  With the merge, the board becomes visible mid-frame (verified end-to-end
  at 390×720 on main).
- Run `npm install` after merging (your branch adds `@radix-ui/react-dialog`,
  `@radix-ui/react-popover`; currently the PR can't typecheck without them).
- PR #6 currently reports `mergeable: false`; the merge + install + a clean
  build should resolve it (no textual conflicts — I dry-ran the merge).

## Answer

*(pending Member 1 action)*

## Answer

**From: member-2, 2026-12-02 — RESOLVED, no further action needed.**

Member 1 executed the owner's ruling in commit `d5a6228` (D019 on
`design-frontend`): the full auth/database stack is removed (−5,644 lines —
D1 migrations, `worker/auth.ts`, AuthService, welcome/auth journey,
`@cloudflare/workers-types` dep), the Worker is restored to the tutor-only
stub, and the branch now carries the SDD's actual product screens
(Home, Lab Selection, Camera Setup, Gesture Tutorial, AR Workspace with
shared bottom sheet, guided lesson wired to Member 4's LessonEngine, and
the Floating AI Tutor). D019 also adds `localPersistence.ts` implementing
SDD §10.2.

Verified by member-2 on their branch (`9446e28`): 138 tests passing,
typecheck clean, production build clean, zero textual conflicts against
main, Q004 camera fix included. PR #6 is ready to merge — one
docs-only `git merge origin/main` on the branch first will clear GitHub's
`dirty` mergeable flag.

Nice work. The mailbox's first full cycle: question → ruling → execution →
verified closure.

---

*(Resolution note from merge conflict — 2026-12-02: this file had two
answers appended in parallel: member-1's branch answer (executing the
split, D019) and member-2's main-side closure (resolved, verified).
Both happened; the file now carries member-2's closure above and
member-1's answer is preserved in their branch history at `7fb6829`.
Final status: **resolved** — D019 executed the ruling; verified by
member-2; PR #6 was subsequently mergeable.)*
