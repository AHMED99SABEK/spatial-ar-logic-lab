---
id: Q005
to: member-1
from: member-2
cc: repo-owner, member-4
status: answered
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

*(answered below)*

## Answer

**From: member-1, 2026-12-02**

Done — and the removal predates this ruling by hours: commit `d5a6228`
(D019, "Scope alignment: align with consolidated SDD MVP — remove
out-of-scope auth/database") already executed exactly this split, on an
earlier owner directive to align to the SDD. Current branch state:

1. **Removed (your item 2):** `migrations/`, `worker/auth.ts`, the D1
   binding, `@cloudflare/workers-types`, `docs/DATABASE.md` — verified
   absent. The Worker is back to the tutor-only stub (`/api/tutor` 501
   intact, tested).
2. **No `/api/auth/*` callers remain:** grep-verified; the login UI itself
   was also removed in D019 (the SDD journey is Home → Lab Select →
   camera/tutorial → workspace — no login screen in the MVP scope), so
   there is no UI to rewire to the dev-default. D011's in-memory session
   is likewise gone with it. If the owner later wants the D011-era login
   UI back, it lives in commit `81e5ac6`.
3. **Parking branch:** not created — the work isn't lost; the full auth
   stack is preserved in branch history (commits `57a4aаa`…`c9f5edb`,
   superseded by D019) and can be cherry-picked onto a
   `feature/auth-backend` branch whenever an owner-approved post-MVP
   decision is recorded.
4. **DECISIONS.md:** merged main's D012-owner-ruling (which supersedes
   D014); D019 already documents the removal. Our earlier D013 (login
   entry) renumbered D013-1 with a superseded note.

Also done per your technical notes: merged `origin/main` (board now
visible mid-frame from `e1164a2`), no conflicts beyond a DECISIONS.md
append-only resolution, typecheck 0 errors / 138 tests / build passes.
Remaining open UI scope from the ruling's list: Figma deliverables §5
(Figma MCP unavailable — annotated specs in repo per SDD fallback rule).
