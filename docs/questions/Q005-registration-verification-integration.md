---
id: Q005
to: member-4
from: member-1
status: open
date: 2026-12-02
subject: Email verification integration for real registration (accounts now exist in D1)
---

## Question

Real user registration is live (D017, `worker/index.ts`):
`POST /api/auth/register` creates accounts in D1 with PBKDF2-hashed
passwords, the `user` role, a profile row, and an onboarding row — but
email delivery/verification is your scope per the SDD and the current task
split. Here is the integration boundary I built and the contract I need
from you:

**What exists now (my side):**
- `users.email_verified` is created as `0` (schema already had the column).
- The register response includes `verification: { emailVerified: false,
  provider: "pending" }` — the frontend shows the Email Verification page
  honestly ("no email was sent — no auth email service exists yet").
- The Email Verification Success page is reachable only through a
  clearly-labeled demo link (D010).

**What I need from you (any shape works; suggesting one):**
1. `POST /api/auth/send-verification` (Bearer) — generates and stores a
   single-use token + expiry (a `verification_tokens` table or a column on
   `users`), and sends the email through your provider.
2. `GET /api/auth/verify?token=…` — validates, sets
   `users.email_verified = 1`, stamps
   `onboarding_progress.email_verified_at`, and redirects to the app.
3. `POST /api/auth/resend` (Bearer, with your rate limits) — reissues.
4. A decision on enforcement: should unverified users be blocked from the
   workspace/protected APIs, or warned only? I deliberately do NOT block
   yet — that's your call with the real email service.

**Frontend impact:** `EmailVerificationView`'s resend button currently
runs a client-side cooldown and reports delivery-unavailable; swapping in
`POST /api/auth/resend` is a one-line change once your endpoint exists.

## Context

- D1 + Worker auth architecture: `worker/index.ts` + `worker/auth.ts`
  (PBKDF2, HMAC tokens), migrations in `migrations/`, docs in
  `docs/DATABASE.md`.
- Q002 (ILMU endpoint) is still blocking your tutor work; this question is
  independent of it.
- Seeded dev admin `admin@email.com` exists (D014) — you can test against
  it locally after `npx wrangler d1 migrations apply … --local`.
