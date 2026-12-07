> **Archived — not part of the shipped app.** This describes a Cloudflare D1
> database and auth API that was prototyped on 2026-12-02 and then removed
> from scope by D019 (out-of-MVP auth/database removed). There is no D1
> binding, no `migrations/` folder and no `/api/auth` route in the current
> code. Kept only as a record of the decision history.

# Spatial AR Logic Lab — Database Architecture (D014)

Cloudflare **D1** (SQLite at the edge), bound as `DB` in `wrangler.jsonc`,
migrations in `migrations/`. Chosen because the app already runs on
Cloudflare Workers — D1 adds zero npm dependencies and deploys with the
same toolchain.

## Commands

```bash
npx wrangler d1 migrations apply spatial-ar-logic-lab --local   # dev
npx wrangler d1 migrations apply spatial-ar-logic-lab --remote  # production (needs review)
npx wrangler d1 execute spatial-ar-logic-lab --local --command "SELECT ..." --json
```

## ER diagram

```mermaid
erDiagram
    users ||--o{ user_roles : has
    roles ||--o{ user_roles : grants
    users ||--|| profiles : "1:1"
    institutions ||--o{ profiles : "institution"
    users ||--o{ user_interests : selects
    interests ||--o{ user_interests : "selected by"
    users ||--|| user_preferences : has
    users ||--|| onboarding_progress : has
    laboratory_categories ||--o{ laboratories : categorizes
    users ||--o{ laboratory_sessions : plays
    laboratories ||--o{ laboratory_sessions : "hosted in"
    laboratory_sessions ||--o{ session_events : emits
    users ||--o{ projects : owns
    projects ||--o{ project_assets : contains
    resource_categories ||--o{ learning_resources : categorizes
    users ||--o{ lesson_completions : completes
    learning_resources ||--o{ lesson_completions : "completed via"
    users ||--o{ laboratory_completions : completes
    laboratories ||--o{ laboratory_completions : "completed via"
    users ||--o{ activity_logs : generates
    users ||--o{ notifications : receives
    users ||--o{ admin_audit_logs : "audited as admin"
```

## Tables (18)

| Table | Purpose | Key constraints |
|---|---|---|
| `users` | Identity + PBKDF2 password hash | `email` UNIQUE, status CHECK |
| `roles` | admin / user / educator / researcher | `name` UNIQUE + CHECK |
| `user_roles` | User↔role grants (source of authz truth) | composite PK |
| `profiles` | 1:1 profile page data | FK→users CASCADE, institution nullable |
| `institutions` | Reference list | — |
| `interests` | 14 seeded interest options | `name` UNIQUE |
| `user_interests` | M:N interests | composite PK, FKs CASCADE |
| `user_preferences` | language/theme/font-size | CHECK enums |
| `onboarding_progress` | Journey timestamps + version | 1:1 with users |
| `laboratory_categories` | Reference list | — |
| `laboratories` | Labs with draft/published/archived | status CHECK |
| `laboratory_sessions` | AR/lab play sessions | FKs, status CHECK |
| `session_events` | Per-session telemetry (JSON payloads) | FK CASCADE |
| `projects` | User projects | owner FK, status/visibility CHECK |
| `project_assets` | Asset metadata (binaries in object storage) | storage_key, not blobs |
| `learning_resources` | Lessons/materials | draft/published |
| `lesson_completions` / `laboratory_completions` | Verified completions only | UNIQUE(user, resource) |
| `activity_logs` | Login/lab/project events — never credentials | enum CHECK |
| `notifications` | Per-user, read tracking | is_read index |
| `admin_audit_logs` | Admin actions (admin-only access) | FK RESTRICT |

Deletion behavior: user-owned data CASCADEs with the user; historical
completions and admin audit rows use RESTRICT/audit-safe choices. No
large binaries in tables — object-storage references only.

## Authentication integration

- Passwords: PBKDF2-SHA256, 100k iterations, stored as
  `pbkdf2$<iters>$<salt-b64>$<hash-b64>` (`worker/auth.ts`).
- Sessions: HMAC-SHA256 signed tokens (7-day TTL) issued by
  `POST /api/auth/login`; verified on `GET /api/auth/session`,
  `POST /api/auth/logout`, `GET /api/me/profile`.
- **Role is read from `user_roles` by the Worker** — never from the email
  address. Login failures are uniform (`invalid-credentials`) so account
  existence is not leaked.
- API routes live in `worker/index.ts`; the `/api/tutor` stub (Member 4)
  is untouched.

## Development admin seed (migrations/0002_seed_dev.sql)

- `admin@email.com` with the owner-approved dev default password as a
  **real PBKDF2 hash** (plaintext is nowhere in the repo; the hash line
  is the only representation).
- Idempotent (`INSERT OR IGNORE`) — re-running creates no duplicates
  (verified: exactly 1 admin role after re-apply).
- **Dev-only**: apply migrations per environment; do NOT run the seed
  against production. Rotate the password before any production use.
  `AUTH_SECRET` must be set in production (dev fallback is insecure).

## API integration contract (for the frontend)

```
POST /api/auth/register {email, password, fullName}
                         → 201 {token, user:{id,email,roles:["user"]}, verification:{emailVerified:false,provider:"pending"}}
                         | 409 {error:"email-exists"} | 422 {error:"validation",fields:[...]} | 400 invalid-json
POST /api/auth/login    {email, password} → 200 {token, user:{id,email,roles[]}} | 401
GET  /api/auth/session  Bearer → 200 {user} | 401
POST /api/auth/logout   Bearer → 204 | 401
GET  /api/me/profile    Bearer → 200 {profile|null, interests[], onboarding} | 401
PUT  /api/me/profile    Bearer {fullName, matricId?, institutionId?, programme?, yearLevel?, avatarUrl?, completionStatus?, interests?[]} → 200 | 422 | 401
PUT  /api/me/onboarding Bearer {completed:boolean} → 200 | 422 | 401
```

Registration notes (D017): server-side validation (email format, password
≥8 chars with uppercase + digit, fullName required); passwords PBKDF2-hashed
with a per-user salt (never plaintext); default role is `user` — admin is
never granted via registration; batch insert (users + user_roles + profiles
+ onboarding_progress) is atomic and race-safe via the UNIQUE(email)
constraint; errors never leak internals. Verification state is created as
`email_verified=0` + `provider:"pending"` — **email delivery is Member 4's
pending integration** (see docs/questions/Q005): no email is sent and
nothing claims one was.

Verified against local D1: seeded admin login returns an admin-role token;
wrong password/bad email → uniform 401; no token → 401; FK / CHECK /
UNIQUE constraints all enforced; seed is idempotent.

## Remaining integration work

- Frontend `AuthService` still uses the D011 client-side session; swap
  `signIn/restoreSession` to call the API above (the shapes match).
- Profile-save, notifications, and progress endpoints are the next API
  additions; tables are ready.
- Remote D1 database must be created (`wrangler d1 create`) and
  `database_id` updated from `"local"` before first deploy.
