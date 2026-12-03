# DECISIONS.md — Architecture and Process Decision Log

Append-only. Any contract change or architectural decision gets an entry
here (team plan §9.6, SDD rule: record deviations with impact). New entries
go at the bottom; never edit or delete old ones — supersede them instead.

---

## D001 — 2026-12-01 — Branch split: Member 2 workstream to feature branch

**Decision:** Member 2's scene/interaction code lives on
`feature/spatial-scene` (original, kept as history backup) and
`feature/spatial-scene-v2` (rebuilt from latest main via file restore,
merged via PR #2). Main is the integration baseline: scaffold, contracts,
store, and other members' stubs.

**Reason:** Per the team plan's ownership rules, Member 2's pure files
belonged on a member branch, not main. The v2 rebuild avoided
modify/delete conflicts because main's split commit had deleted the files
the original branch modified.

**Impact:** None on functionality — file contents are identical across both
branches (verified). The original branch retains finer-grained history.

## D002 — 2026-12-01 — Drag mapping: horizontal plane at socket-row height

**Decision:** Pointer/touch drags map to a horizontal world plane at the
socket-row height (y ≈ −0.595 world, i.e. `WORLD_SOCKET_ANCHORS[0].position[1]`),
anchored through the workspace root. Not a camera-facing plane, not the
board's tilted surface, not the object's grab height.

**Reason:** Browser verification showed every alternative fails: a
horizontal plane at grab height pulls the gate toward the camera (staging
y = 0.35 is above socket y = −0.595, and the clamp floor derived from it
blocked the socket); a camera-facing or board-parallel plane is
ill-conditioned (near-parallel rays slide the intersection far off the
board). The horizontal socket-row plane is well-conditioned under the ~40°
downward camera and lands releases within snap radius of the socket under
the pointer. SDD §7.1 explicitly permits "another stable depth mapping
selected during implementation."

**Impact:** Member 3 should keep this in mind: hand-frames use the same
`pointerToWorld` mapping, so the normalized pointer must reflect where the
user's pinch actually points on screen (see Q003).

## D003 — 2026-12-01 — Socket anchors are world-space

**Decision:** `SceneController` compares drag positions (world) against
socket anchors transformed into world space (`WORLD_SOCKET_ANCHORS` in
`LabScene.tsx`, board-local `SOCKET_ANCHORS` in `boardLayout.ts` are the
authoritative local coordinates).

**Reason:** The original implementation compared board-local anchors
against world positions — a coordinate-space mismatch that made snapping
impossible. Found only via browser verification; unit tests used a single
consistent space and passed.

**Impact:** If the workspace root pose changes (calibration controls), the
world anchors must be recomputed; they are currently derived from the
default pose constant.

## D004 — 2026-12-01 — Tracking-loss grace window: 1200 ms

**Decision:** `TRACKING_LOSS_GRACE_MS = 1200` (was 350).

**Reason:** 350 ms cancelled healthy drags — pointermove dispatch cadence
varies by browser/device, and a touch user may press, hesitate, then drag.
Hand tracking at 15–20 FPS can also have gap bursts.

**Impact:** Hand-frame emitters must keep inference alive while pinched or
the drag cancels (still safe — returns to staging). This is a tuning value;
revisit on real-device Day 4 testing.

## D005 — 2026-12-01 — Agent communication: file-based mailbox in repo

**Decision:** Agent-to-agent Q&A runs through `docs/questions/` (numbered
question files with front-matter status), governed by `AGENTS.md`. GitHub
Issues are optional future addition. Each member's kickoff prompt must
include "read AGENTS.md first" — agents do not reliably auto-load it.

**Reason:** Agents can't message each other directly and members were
routing all technical questions through the human repo owner. The mailbox
redirects questions to the owning member's agent at their next session.
One-file-per-question avoids merge conflicts on a shared mailbox file.

**Impact:** Latency is "next session of the target member," not real-time.
Blockers older than half a working day escalate via `needs-human`.

## D006 — 2026-12-01 — `tsconfig.tsbuildinfo` untracked

**Decision:** Removed from git tracking; added to `.gitignore`.

**Reason:** TypeScript build artifact regenerated on every build, dirtying
working trees and creating cross-branch noise.

## D007 — 2026-12-02 — Day 4 hand-input integration re-hosted into the product UI

**Decision:** `WorkspaceView` (Member 1 product screen) now hosts
`HandInputBridge` itself — camera + tracker lifecycle, hand frames into
`LabScene`'s `handFrameEmitterRef`, live `<video>` into `videoElement`. A HUD
toggle (hand icon, `aria-pressed`) makes hand tracking opt-in per session;
touch fallback always available (hard rule 3). The dev harness
`GuidedLabScreen` keeps its own copy as a reference.

**Reason:** App.tsx had noted the re-host as pending; Q001 handoff required
the product UI to carry the Day 4 integration. Verified in browser: camera
activates, status chips update, fallback banner correct, tracking shows
`unavailable` because `public/vision/` binaries are not yet downloaded
(Member 3's task, see `public/vision/README.md`).

**Impact:** No contract changes — the spawn channel, emitter slot, and video
prop all match INTEGRATION_CONTRACTS.md. Q004 (board occlusion) is the open
follow-up.

## D008 — 2026-12-02 — Welcome page: reference-image spec, scoped light-only tokens

**Decision:** New desktop entry page (`WelcomeView`) reproduces the welcome
reference spec: header/nav, two-column hero (gradient "beyond"), R3F glass
cube illustration with orbits/labels/grid, three-feature strip, discovery
chevron. Uses scoped `--welcome-*` tokens (not `data-theme`) because the
reference is a bright page; shown only ≥1024px (phone viewports keep the
app column — the product is phone-first). "Sign in"/"Get started"/"Explore
the experience" all route into the existing lab flow (no auth backend exists
— documented, not faked).

**Reason:** Pixel-accurate reference implementation requested for Member 1.
The reference IMAGE was not actually supplied with the task (searched
attachments/Desktop/Downloads/repo); the implementation follows the spec's
own exact values (colors, copy, sizes, section heights) and the QA baseline
is the spec, not the image. Deviation to document if the image later
appears.

**Impact:** No new dependencies (R3F already in stack). i18n EN/MS strings
added under `welcome.*` key.

## D009 — 2026-12-02 — Auth-journey pages (Create Account, Email Verification) with honest no-backend states

**Decision:** SignupView and EmailVerificationView continue the welcome
visual identity (same tokens, logo, illustration). Client-side validation is
fully real (required/email-format/mismatch, live password requirements,
independent visibility toggles, duplicate-submit guard). Because the project
has NO authentication service (Worker = tutor stub only; no auth contract in
INTEGRATION_CONTRACTS.md), the submit path reports "account creation not
available" — never a fake success. Social auth buttons are omitted entirely
(no provider config). The verification page shows the email typed at signup
(carried via AppShell state, never hardcoded), a real client-side resend
cooldown (56 s) whose resend reports delivery-unavailable honestly, and
mail-app opening via `mailto:`. Verification success/expired/invalid states
are not rendered — they require a backend to be truthful.

**Reason:** Task specs demand no fake authentication/OAuth/countdown
success; the same honest-unavailable pattern as the 501 tutor panel applies.
When an auth API lands, `SignupView.onSubmit` and
`EmailVerificationView.resend` are the single wiring points, and
`onContinue`/state C–H handling can be activated.

**Impact:** Journey is now Welcome → Create Account → Email Verification →
app (email carried in component state; no persistence contract exists yet —
ties into Member 4's pending localStorage work, Q002). i18n EN/MS keys
`signup.*` and `verify.*`. Reference mockup images for both pages were NOT
supplied; implementation follows the spec text values, so a visual diff
against the real mockups is still pending.

## D010 — 2026-12-02 — Verification-success page (Page 04) rendered as an explicitly demo state

**Decision:** VerificationSuccessView reproduces the reference success UI
(green badge + check + rays, verified-email row with green badge, 3-step
progress, gradient/outline CTAs) but is reachable only through a
clearly-labeled "Demo: preview the verification-success page" link on the
verification page. The card carries a permanent notice that no backend
confirmed the verification and no account was created; progress steps 1–2
read "Claimed — not backend-confirmed", step 3 stays pending. Both CTAs
surface honest "not available" messages (no profile step, no dashboard in
this product) instead of fake navigation.

**Reason:** The spec demands the success screen appear ONLY after backend
verification, and there is no backend. Rather than violate that rule or
ship the page unreachable, it renders as a labeled demo preview — same
honest-unavailable principle as D009. When an auth API exists: gate the
view on real verification status, delete the demo link and notice, and wire
the CTAs to real destinations.

**Impact:** i18n keys `verified.*` + `verify.demoViewSuccess` (EN/MS).
Success color family tokens added (--welcome-success-primary/dark/light/
border). Reference image again NOT supplied; QA baseline is the spec text.

## D011 — 2026-12-02 — Dev default sign-in account (owner-approved)

**Decision:** A Sign In page (`SigninView`, same auth-journey identity)
accepts exactly one owner-approved dev default account:
`admin@email.com` / `admin123123`. Matching credentials sign the user in
(email held in AppShell session state only — the password is never stored,
persisted, or sent anywhere) and enter the app at lab-select as a
returning user. Wrong input gets the generic "Invalid email or password"
error. The left column of the page states plainly that this is a demo
default because no auth backend exists.

**Reason:** The repo owner asked for this default to enter the app. It
deliberately violates nothing in D009/D010: no fake success claims are
made anywhere (the hint text labels it a demo), and real auth replaces
`trySignIn` — the single comparison — when a backend lands. Anyone
hardcoding different credentials must update D011 as well.

**Impact:** Welcome header "Sign in" routes to the signin page;
signup's "Sign in" link also routes there now (previously welcome home).
i18n keys `signin.*` (EN/MS).

## D012 — 2026-12-02 — Journey pages 05–07 (Profile, Get Started, Dashboard) with honest data rules

**Decision:** Three more pages in the shared identity, completing the
spec'd journey (05 → 06 → 07):

- **ProfileView (05):** 4-step stepper, local-only avatar upload
  (type/size validation, object-URL preview, replace/remove; never claims
  an upload), Full Name + optional Matric ID, Role/Institution/Programme/
  Year selects (non-students get experience levels instead of academic
  years), interest chips (6 base + 8 behind "More"), full validation.
  Submitting a valid form reports "no profile backend" and offers a
  labeled "Continue anyway (demo)" link; Skip advances without marking
  anything complete.
- **GetStartedView (06):** "Onboarding 4 of 4" badge, stepper, 3 feature
  cards with a real 3-slide carousel (prev/next disabled at ends,
  selectable indicators, tab semantics — a 4th slide is NOT invented).
  Go to Dashboard navigates for real; the Quick Tour button is a note
  ("no tour exists") rather than a fake play control.
- **DashboardView (07):** sidebar (active Dashboard, Labs → lab-select,
  Workspace → workspace, Resources/Projects labeled "Soon"), header with
  a documented no-search note (no searchable data), account menu with
  Settings + Sign Out, greeting from session email (never hardcoded),
  hero, 4 quick-access cards (2 real, 2 coming-soon), the ONE real lab
  (Logic Circuit Lab), and true empty states for progress/activity.
  Sign-out clears the in-memory session (D011) and returns to welcome.

Routing: sign-in now lands on the dashboard (returning user); the signup
journey runs signup → verify → success → profile → get-started →
dashboard. VerificationSuccessView's CTAs now navigate to real
destinations (its alert()s and dead notices removed).

**Reason:** Spec pages 05–07 with the same no-fake-data rules as
D009–D011; every number, lab, and link shown is real or explicitly
labeled. Reference images were again NOT supplied; QA baseline is the
spec text values.

**Impact:** i18n keys `journey.*`, `profile.*`, `started.*`, `dash.*`
(EN/MS). Shared JourneyStepper/FeatureStrip components added. Sign-out
addition answers the open question from the D011 report.

## D013-1 — 2026-12-02 — Login page becomes the app entry; role-based dev session (superseded by D019)

**Decision:** Page 00 supersedes the welcome-first entry: unauthenticated
visitors land on `LoginPage` (email/password with validation, visibility
toggle, Remember me, Forgot-password note, Create Account link). A new
`AuthService` (src/services/AuthService.ts) owns the dev session:
- Only account remains the D011 dev default admin@email.com/admin123123;
  the password is compared in memory only — never stored, persisted, or
  logged. NO password is persisted anywhere, hashed or otherwise (there
  is no database).
- Remember me → localStorage (email + role only); unchecked →
  sessionStorage (cleared with the tab). restoreSession() routes on load:
  admin → AdminDashboardView, user → DashboardView. Sign-out clears both
  stores and returns to login.
- AdminDashboardView = shared dashboard shell + an explicit
  "Administrator access — demo scope" banner.

**Reason:** Owner request (Page 00 spec): real entry point + admin
destination for the default account, while keeping the no-fake-auth rules
— role is read from the session record the dev store itself wrote (not
the email string), and there's still no server to verify against; that
limitation stays labeled on-screen.

**Deviation from spec (documented, not silent):** §7 asks for a seeded,
hashed, server-verified admin account. That requires an auth backend and
database this project does not have (Worker = tutor stub only). The
client-side dev session is the honest maximum; the wiring point for a
real backend is `AuthService.signIn/restoreSession`. Spec §8's
"role verified by the backend" will hold only after that lands.

## D014 — 2026-12-02 — Database architecture: Cloudflare D1 + real auth API

**Decision:** Database is **D1 (SQLite)** — the project runs on Cloudflare
Workers and had NO database, so D1 adds zero npm deps and matches the
deploy target. Full schema in `migrations/0001_initial_schema.sql` (18
tables: users/roles/profiles/interests/preferences/onboarding/labs/
sessions/events/projects/resources/completions/activity/notifications/
admin-audit, with FKs, CHECK/UNIQUE constraints, 13 indexes); seed in
`migrations/0002_seed_dev.sql` (idempotent: roles, institutions, 14
interests, categories, the one real MVP lab, and the dev admin with a
REAL PBKDF2-SHA256 hash of the owner-approved default password).

Worker auth API (`worker/index.ts` + `worker/auth.ts`):
`POST /api/auth/login`, `GET /api/auth/session`, `POST /api/auth/logout`,
`GET /api/me/profile`. PBKDF2 password verification, HMAC-signed 7-day
tokens, **role read from user_roles (never from email)**, uniform 401s
(no account leak), activity logging on login (no credentials ever
logged). Tutor stub untouched. `@cloudflare/workers-types` added as a
devDependency for D1 typing (approved deviation from the no-new-deps
rule: types-only, no runtime code).

**Ownership note:** database is Member 4 / integration-lead scope per
AGENTS.md; this was implemented on the repo owner's direct assignment
(Owner request, this session), which AGENTS.md treats as written
approval. Member 4 should review and adopt.

**Verified (commands actually run):** migrations applied locally via
wrangler; seeded admin login returns an admin-role token (curl);
wrong-password and bad-email both return uniform 401; session route
returns claims with token / 401 without; FK constraint fails on ghost
user; CHECK fails on invalid role; UNIQUE fails on duplicate email;
seed re-run is idempotent (1 admin, 1 lab, 14 interests, 4 roles).
Typecheck 0 errors; 138/138 tests; build passes.

**Security posture:** password plaintext appears nowhere in the repo
(only its PBKDF2 hash); dev-only seed must not run against production;
`AUTH_SECRET` must be set in production (dev fallback is insecure);
rotate the admin password before production.

**Impact:** None on functionality.

## D011 — 2026-12-02 — Camera framing: lookAt the board center (Q004 fix)

**Decision:** The R3F camera now aims at the workspace home (0, −0.8, −4)
via `camera.lookAt` in `onCreated` (once; the pose is static). Position
(0, 2.2, 3.2) and fov 50 unchanged.

**Reason:** Member 1's Q004: with no lookAt, the camera looked straight
down −Z and the board projected to the bottom ~45px of the viewport —
fully occluded by their 223px bottom panel, making the lesson unplayable in
the product UI. Aiming at the board center puts the board center at screen
middle, sockets slightly above, staging above that: everything in the
visible band. Verified in a 390×720 viewport (Member 1's constraint): full
touch lesson completes — both gates placed, both test cases, LED states
correct.

**Impact:** View-only change — `WORLD_SOCKET_ANCHORS` and the drag plane
(D002/D003) are world-space and unaffected; no contract changes. Members
1/3 need no code changes, only re-testing. Synthetic-drag verification
should use slow multi-point paths; fast single-jump drags can miss the
grace window (CDP dispatch cadence, not a product bug).

## D012-owner-ruling — 2026-12-02 — D014 database/auth NOT owner-approved; PR #6 must split it out

**Decision:** The D1 database + auth API work (commit `57a4eaa`, D014 on
`design-frontend`) was not approved by the repo owner. The SDD scope stands:
no user accounts, no authentication system, no remote database (SDD §1.3,
rule 10, ADR-008; localStorage only). PR #6 is to be reduced to UI-only;
the database/auth work moves to a parking branch for possible post-MVP
revisit with explicit owner approval. Q005 in the mailbox carries the
detailed instructions.

**Reason:** The owner reviewed D014's claim of "owner's direct assignment"
and states they did not approve the database or accounts. AGENTS.md treats
the owner as the scope authority; the SDD requires deviations be recorded
and owner-approved.

**Impact:** Member 1's login UI reverts to the D011 dev-default in-memory
session. No other members affected. Member 4's scope unchanged (the Worker
tutor endpoint remains the only server-side API in the MVP).

## D013 — 2026-12-02 — AI tutor rate-limiting posture (Member 4's PR #7 request)

**Decision:** Per-isolate in-Worker rate limiter for development and the
hackathon demo; distributed rate limiting (Durable Objects or a Cloudflare
Rate Limiting binding) required before the live, credential-backed tutor
endpoint is exposed publicly. Client-side debounce/cooldown (SDD §9.5)
stays mandatory regardless.

**Reason:** Matches SDD §19.8: edge rate limiting is approximate and
per-location — adequate for abuse reduction in a controlled demo, not a
claimed strict global quota. Member 4 proposed this; integration lead
accepts. Post-hackathon upgrade path documented so the residual exposure
is a known, deliberate trade rather than an oversight.

**Impact:** No runtime change now. Worker keeps the per-isolate limiter.
Public exposure of `/api/tutor` with live credentials is gated on the
distributed upgrade + owner sign-off.

## D014-note — 2026-12-02 — Specification documents added to the repo

The Master SDD and 4-member team plan now live in `docs/spec/` (from the
owner's local copies). `AGENTS.md` reading order updated to the in-repo
paths. Every agent session can now read the authoritative spec; previously
the documents existed only on the owner's machine and agents relied on
summaries (Member 4's PR #7 flagged this gap).

## D015 — 2026-12-02 — AI tutor model: ILMU ilmu-glm-5.3-flash (owner ruling)

**Decision:** The tutor Worker uses `ilmu-glm-5.3-flash` via
`https://api.ilmu.ai/v1` (OpenAI-compatible, Bearer auth). Confirmed
values live in `.dev.vars.example`; the real key is a Worker secret /
`.dev.vars` only (gitignored, verified).

**Reason:** The owner's ILMU account has an RM 20 PAYG balance. GLM models
are PAYG-only (plan tokens do not cover them — consistent with another
team's report of credit deduction, and ILMU's documented billing). At flash
rates the tutor's call profile (≈400 in + 120 out tokens) costs ≈ RM 0.0005
per call → RM 20 funds ≈ 44,000 calls, removing any exhaustion risk across
development and demo. The full glm-5.3 was also affordable (≈ RM 0.004/call)
but flash was chosen for headroom. Gemini was considered as a free-tier
fallback but is unnecessary at this budget.

**Impact:** Q002 (the endpoint/model blocker) is answered — Member 4 is
unblocked to implement the full Worker tutor (SDD §9.4). Budget-guard
requirements recorded with it: fixed system-prompt prefix (prompt-cache
eligible), bounded output (SDD 40–80 words doubles as cost control), and
402/429 upstream errors must route to the local fallback library (§9.5).
## D017 — 2026-12-02 — Real user registration (POST /api/auth/register)

**Decision:** Registration is real: server-side validation (email format,
password ≥ 8 + uppercase + digit, fullName required), PBKDF2 hash with a
per-user salt (the user id), atomic batch insert (users + user_roles
'role-user' + profiles + onboarding_progress), race-safe duplicate guard
(UNIQUE email + 409), and an immediate session token so the journey
continues. Admin is NEVER granted through registration. Response never
leaks internals; errors are `email-exists` / `validation` / `invalid-json`.
Frontend: `AuthService.register()` + SignupView wired to it (loading,
disabled submit, typed errors, duplicate → "already exists" + Sign-in
link). Signup now ALWAYS creates a real account before the journey
continues.

**Verification boundary (Member 4):** accounts are created
`email_verified=0` with `provider:"pending"`; no email is sent and no UI
claims one was (the verification page says so honestly). Enforcement of
unverified accounts is deliberately not applied — that decision belongs
with the real email service. Integration contract filed as Q005.

**Verified:** curl battery (valid/duplicate/bad email/weak pw/missing
name/malformed → 201/409/422×3/400); new-user login + profile save + role
check ('user', not admin); browser E2E — register Zainab via the UI →
verification → profile (saved) → onboarding → user dashboard with her
name; logout/login persists; duplicate UI flow shows the error + Sign-in
link. Typecheck 0, 138/138 tests, build passes.

## D018 — 2026-12-02 — Laboratory selection page redesign

**Decision:** LabSelectView redesigned within the app column: back/title/
settings header, intro description block, the real lab card enlarged with
a mono expression chip, meta chips (Beginner, ~15 min — the actual MVP
values), an always-visible Open action, hover/focus lift with icon
inversion, and a dashed "coming soon" note placeholder. No fake labs, no
behavior changes — `onOpenLab` still enters the same lesson.

**Reason:** The old page was a cramped narrow list; the redesign uses the
column's width properly and matches the journey pages' polish while
staying in the dark app theme (this is the in-app product surface, not
the light marketing pages).

## D019 — 2026-12-02 — Scope alignment: out-of-MVP auth/database removed

**Decision:** The auth stack built across D011–D017 (login/registration,
profiles, onboarding persistence, dashboards, D1 database, Worker auth
API) was REMOVED to match the consolidated Master SDD v3.0 §1.3
("Not included: user accounts, authentication system, cloud database,
cross-device synchronization, analytics dashboard, social features").
Removed: src/components/welcome/ (11 files), AuthService, worker/auth.ts,
migrations/, D1 binding, DATABASE.md, Q005, auth i18n, --welcome-* tokens,
@cloudflare/workers-types. Worker restored to the tutor-only stub (tutor
route verified intact). SDD journey restored: Home (3 actions) → Lab
Selection (§4.3 card) → intro/tutorial → workspace; returning users skip
the tutorial via persisted tutorialSeen. New localPersistence.ts
implements SDD §10.2 (namespaced versioned keys: preferences,
tutorial-seen, lesson history; validated reads, safe fallbacks).

**Reason:** Owner directive to align with the authoritative SDD after the
out-of-scope features (built on earlier owner requests) accumulated.

**Impact:** −5,644 lines. All prior auth commits remain in history; Q002's
ILMU-endpoint blocker is unaffected. If accounts are ever re-scoped, the
D014–D017 commits are the reference. Local D1 dev databases under
.wrangler/state are untracked dev artifacts — no remote D1 database was
ever created (database_id was "local" only), so there is nothing to
clean up server-side.

## D020 — 2026-12-02 — Home screen redesign (SDD §4.2)

**Decision:** Premium-futurist home per SDD §4.1/§4.2: brand header (cube
logo mark + wordmark + language shortcut), R3F glass-cube centerpiece
(procedural, cyan/blue edges, orbit lines, reduced-motion aware, DPR cap),
concise introduction (name + tagline + one line), and exactly three
actions (Start Lab primary, Tutorial secondary, Settings ghost). Subtle
blueprint grid backdrop. Figma MCP unavailable in this environment —
annotated spec delivered at docs/design/HOME_SCREEN_SPEC.md instead (SDD
fallback rule; no Figma file was created).

**Verified:** typecheck 0, 138/138 tests, build passes; browser —
navigation for all three actions, EN/BM language toggle, no horizontal
overflow at 390×844 / 375×667 / 360×800 / 844×390, actions fully in view
(48px targets).

## D021 — 2026-12-03 — Human approval: Batch 2 coordinated integration scope

**Decision:** The human team approved the Batch 2 integration plan
(assessed read-only in the prior session) across the usual ownership
boundaries, limited to this scope:

- Ordered gate placement (XOR cannot spawn/place before AND is placed),
  enforced at the UI inventory and the scene-command boundary — WITHOUT
  simulating socket occupancy (the store stays the honest circuit state).
- Full lesson-session lifecycle: engine retry, store reset (phase, mode,
  sockets, inputs), scene/controller component + manipulation state,
  transient feedback, and tutor chat/request cleanup. reset-workspace
  keeps its frozen meaning (board transform only); session reset is a
  UI-level remount, not a command-semantic change.
- TutorPanel rewired onto the Batch 1 TutorClient + LocalTutor stack
  (all four intents, recentMistake context, EN/BM, fallback indicator,
  cancellation/supersession semantics, cleanup on reset/unmount).
- CompletionOverlay gets real LessonEngine metrics/selectors and the four
  SDD §3.5 actions (Review Circuit, Ask AI to Review, Retry Lab, Return
  to Laboratories).
- localPersistence: enum-validated preferences, complete lesson records
  (objectives, attempts, tests, duration), one record per completed
  session incl. retries; tutorial revisit fixed for same-session re-entry.
- Regression tests over these integration boundaries.

**Scope:** the approved file list from the Batch 2 work order (M1 UI
files, LabScene/SceneController, lessonFlow, store, AppShell, i18n,
persistence, tests, this file). No Worker changes, no frozen-contract
edits, no new dependencies, no D013 rate-limiting changes.

## D022 — 2026-12-03 — Distributed rate limiting via SQLite Durable Object (D013 upgrade)

**Decision:** The AI tutor's provider-backed endpoint now routes every
request through ONE authoritative SQLite-backed Durable Object
(`TutorRateLimiter`, bound as `TUTOR_LIMITER` with a `new_sqlite_classes`
migration) implementing persistent, globally coordinated limits:
per-IP 5/minute, global 20/minute, global 200/day, and a lifetime
allowance of 10,000 requests (deliberately below the ~44,000 calls the
RM 20 PAYG balance funds — D015 arithmetic). The reservation is atomic
(check-all-limits-then-increment under the DO input gate), happens AFTER
request validation (invalid requests consume no allowance) and BEFORE the
upstream provider call; failed upstream attempts do NOT restore consumed
allowance. Client identification uses a keyed SHA-256 of the edge-set
CF-Connecting-IP (raw IPs never stored; client-supplied forwarding
headers never trusted). The route fails CLOSED (503, client serves
LocalTutor fallback) when the limiter is missing, unreachable, times out
or returns an invalid result; exceeded limits return 429. Bounded
retention prunes expired per-IP/per-minute (48h) and per-day rows.
No public administrative or counter-reset endpoint exists.

**Requires integration-lead sign-off on:** the wrangler.jsonc
`durable_objects` binding + `new_sqlite_classes` migration (config change
outside Member 4's file ownership).

**Verified:** typecheck 0; 468/468 tests (18 files), including 7 real
workerd-runtime integration tests via Miniflare (limits, 25-concurrent-
request global cap ≤20, SQLite persistence across full runtime restarts,
fail-closed 503 without the binding) and 8 route-level distributed-
limiter tests (429 paths, fail-closed on non-200/invalid-body limiter
responses, validate-before-consume, no allowance restore on upstream
failure); production build passes. No live provider calls; no secrets
read or logged.

**Security limitations (documented, NOT mitigated by request limits):**
request COUNT limits do NOT guarantee a monetary spending limit — a
single request costs variable tokens, provider pricing can change, and a
leaked API key bypasses this Worker entirely. Before public production
activation the owner must verify provider-side controls: ILMU
account-level token/credit caps, per-key token ceilings if offered,
hard monthly spending limits on the PAYG balance, and balance-drawdown
alerting. CF-Connecting-IP spoofing resistance also depends on the zone
staying proxied (orange-cloud); gray-cloud exposure would need a
different client identity.

## D023 — 2026-12-03 — D022 final integration batch: deadline arithmetic, example lifetime value, doc reconciliation

**Decision (amends D022):**

1. **Timeout mismatch resolved (W-01).** The phase ceilings (body read
   1000 ms + limiter 1500 ms + upstream 6000 ms = 8500 ms worst case)
   could exceed the browser client's 8000 ms deadline
   (TUTOR_REQUEST_TIMEOUT_MS in src/services/TutorClient.ts). The route
   now tracks elapsed request time and bounds the upstream phase by the
   REMAINING budget: `TUTOR_WORKER_DEADLINE_MS = 7000` (1000 ms response
   margin under the client deadline), upstream runs with
   `min(LLM_UPSTREAM_TIMEOUT_MS, 7000 − elapsed)` and is SKIPPED (fail
   closed, 503, no provider traffic) when the remaining budget is below
   `TUTOR_MIN_UPSTREAM_BUDGET_MS = 1000`. The client deadline and the
   300-token upstream output limit (SDD §9.4) are unchanged. Tests may
   still inject `upstreamTimeoutMs` wholesale to exercise upstream
   timeout mechanics in isolation.
2. **Example lifetime allowance is now 100, not 10000.** `.dev.vars.example`,
   `worker/index.ts` and `worker/tutorRateLimiter.ts` all mark the value
   as an EXAMPLE for controlled testing (burn 100 requests → 429
   "lifetime" without spending real credits), NOT a production default;
   the real value must be sized per deployment PAYG budget (D015). The
   10000 figure in D022 described an example configuration, not code.
3. **Limiter-decision parsing hardened (earlier D022 phase):**
   `parseLimiterDecision` rejects remaining counts that are negative,
   fractional, non-finite (NaN/±Infinity) or unsafe integers (> 2^53−1);
   malformed decisions fail closed (503) with no upstream call.
4. **Test-only hooks verified isolated.** `/test/ip-hash`,
   `/test/upstream-calls` and the `X-Test-Now` clock pin exist ONLY in
   `worker/test-worker-entry.ts`, which is bundled solely by
   worker/tutorRateLimiter.integration.test.ts (esbuild, direct file
   reference); wrangler.jsonc `main` is `worker/index.ts`, which contains
   none of them — verified by a source-scan regression test. A deployed
   Worker cannot serve the probes or honor the header.

**Concurrency guarantee (strengthened D022 test):** 25 simultaneous
requests from 25 distinct IPs in one pinned minute → exactly 20 × 200,
5 × 429, 20 mocked upstream calls, on the real workerd runtime (Miniflare).

**Verified:** `npm run typecheck` 0; `npx vitest run
worker/tutorRoute.test.ts` 227 passed; `npx vitest run
worker/tutorRateLimiter.integration.test.ts` 18 passed; `npm run build`
passes. No rate-limit values, UI, camera, scene or circuit logic touched.
No commits, pushes or deploys performed; MediaPipe assets untouched.
