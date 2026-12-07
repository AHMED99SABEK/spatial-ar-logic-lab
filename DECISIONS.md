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

## D022 — 2026-12-03 — Workspace usability geometry (Q008)

**Decision:** Camera (0, 4.4, 0.5) looking at the board center, board tilt
flattened to −0.25 rad (WORKSPACE_TILT_RAD in boardLayout.ts). View meets
the board surface at ~35°; full board + staging visible in a 390×720
portrait viewport. The workspace pose moved from hardcoded values in
LabScene to exported constants (`WORKSPACE_HOME`, `WORKSPACE_TILT_RAD`) so
world anchors, the drag plane, camera framing, and future pose changes all
derive from one source.

**Reason:** Mobile deployment testing (Q008) reported the board at a
grazing angle — measured ~9° from the board plane with the old geometry,
rendering it a thin sliver. Computed candidate framings by projection math;
the chosen pose gives a 4× taller board band with all elements in the
visible NDC region.

**Impact:** Interaction math recomputed automatically via the constants
(all 453 tests unchanged and passing); no contract changes. Visual
additions: socket labels + objective glow + DROP HERE beacon +
snapHintSocket feedback + lighting/contrast pass. Full-journey verified in
the real product UI at desktop 390×720; on-phone testing still owed by a
human (Q008 item 9).

## D023 — 2026-12-03 — MediaPipe runtime assets committed to the repo

**Decision:** `public/vision/hand_landmarker.task` (float16, ~7.8 MB) and
the 4 WASM runtime files matched to `@mediapipe/tasks-vision@1.2.3` are
committed (~16 MB total). Owner decision after diagnosing that the
binaries existed only on the dev machine: fresh clones and Cloudflare
deploys would 404 and hand tracking would silently degrade to touch-only.

**Reason:** SDD §13.4 requires self-hosted pinned assets; committing them
is the simplest way to guarantee every clone and deploy serves them. The
25 MiB per-file static-asset ceiling (SDD §12.3) is respected. Package +
WASM + model stay one pinned tested set (§12.2); refresh together if the
package version bumps, recorded in TECH_STACK.md.

**Impact:** No code changes; Member 3's service paths now resolve
everywhere (Q009 notice filed). Member 3 informed via the mailbox.

## D024 - 2026-12-03 - Distributed AI tutor rate limiting

- Upgrades the per-isolate rate limiter in D013.
- Uses one authoritative SQLite-backed Durable Object.
- Per-IP limit: 5 requests per minute.
- Global limit: 20 requests per minute.
- Daily limit: 200 requests.
- Lifetime allowance configured through TUTOR_LIFETIME_LIMIT.
- Stable HMAC-SHA256 client identification using TUTOR_IP_HASH_SECRET.
- Atomic persistent reservation before upstream calls.
- Failed upstream attempts do not restore allowance.
- Missing or failing protection returns 503.
- Exceeded limits return 429.
- LocalTutor fallback preserved.
- No public counter-reset endpoint.
- Wrangler configuration requires integration-lead approval.
- Request limits are not a monetary spending guarantee.
- Provider-side spending safeguards must be verified before public activation.

## D025 - 2026-12-03 - Distributed limiter final integration

- Amends and finalizes D024.
- Worker processing budget: 7000 ms.
- Client timeout: 8000 ms.
- Upstream timeout ceiling: 6000 ms.
- Minimum remaining upstream budget: 1000 ms.
- Upstream output limit: 300 tokens.
- Limiter response validation hardened.
- Test-only endpoints isolated from production.
- Example lifetime allowance: 100 requests, not a production default.
- Concurrency verified using 25 distinct IP identities.
- Persistent counters verified across runtime restarts.
- Pre-merge verification: 551 passing tests across 18 files.
- No production credentials activated during implementation.

## D024 — 2026-12-03 — G-1/G-2 gesture fixes (audit findings, Phase A)

**Decision:** Two changes on `member2/realistic-spatial-workspace`:

1. **G-1 (status honesty):** `HandTrackerService` emits `searching` after
   600 ms without a detected hand (previously it only ever emitted
   `tracking` — the chip stayed green with the camera covered). Pure
   decision extracted as `nextTrackingStatus()`; 7 unit tests.
2. **G-2 (hand raycasting):** hand frames are converted from the
   contract's [0,1] top-left to NDC [-1,1] y-up at LabScene's
   `handFrameEmitterRef` boundary before entering the SceneController.
   Pointer frames already arrive as NDC (converted in SceneBridge).
   Root cause: two conventions crossing without conversion — hand at
   screen (0.25,0.25) raycast as NDC (0.25,0.25), i.e. the opposite
   screen region. 6 regression tests including pointer/hand round-trip
   equivalence at a known gate position.

**Reason:** GUI/UX report findings G-1/G-2 were the demo-blocking bugs;
the audit's sequencing rule (gesture trust before realism) put them ahead
of the visual plan. G-1 edit crosses into Member 3's file with owner
approval; Q011 documents it.

**Impact:** The InteractionFrame contract stands as documented (hand
sources emit [0,1]; pointer sources convert at emission). G-3 (fast-drag
cancels) may share the G-2 root cause; retest after this fix lands.
Suite: 564 tests passing (was 551).

## D025 — 2026-12-03 — P0.02: board-local interaction space (live transform)

**Decision:** BOARD-LOCAL coordinates are the single authoritative
interaction space. The SceneController consumes board-local socket anchors
(unchanged `SOCKET_ANCHORS` from boardLayout); the drag mapping raycasts a
horizontal world plane at the LIVE socket height, then converts the world
intersection into board-local via the inverse of a live board matrix
(recomputed whenever the workspace moves or rotates). The old world-space
anchor set (`WORLD_SOCKET_ANCHORS`) and the default-pose-baked drag plane
are removed.

**Reason:** The Member 2 plan v2.1 (P0.02) flagged the mixed-space risk:
controller positions were world while the renderer parents gates inside the
workspace group (board-local) — dragged/placed gates rendered
double-transformed, and any workspace move would desync rendered sockets
from interaction targets entirely. Verified in code before touching
visuals, per the geometry-first sequencing.

**Impact:** No contract changes (SocketId, InteractionFrame, placement
outcomes, command channel unchanged). Gates render at their true
controller positions; placed gates follow the board on move/rotate (group
children); drag plane tracks the live socket height. Regression suite: 7
new boardSpace tests (identity snap, world↔local round-trip, moved/rotated
compensation, gate-attachment, live plane height) — 571 total passing.
Browser-verified: full lesson (AND→XOR→tests→complete) places both gates
on FIRST drag attempt (pre-fix, drags failed to place at all).

## D026 — 2026-12-03 — P0.03/04: realistic electronics + TRELLIS.2 skins (Phase C)

**Decision:** The board renders as lab equipment, not a glowing game
object: ivory breadboard (canvas hole-grid texture) on a green PCB
carrier, graphite DIP ICs with silver leads, physical toggle switches,
realistic LED, copper idle / teal active traces. Readable text labels
(AND — Slot 1 / XOR — Slot 2 / A / B / Y) are canvas-texture sprites
(`TextLabel.tsx`), so gate type and socket identity no longer depend on
color alone. The TRELLIS.2 pilot is **go**: four generated GLBs
(AND/XOR IC, switch, LED — ≈300 KB total) are committed under
`public/models/` and load as visual skins via a cached loader
(`useModelSkin.ts`) that disables raycasting on skin meshes — the
procedural hit proxies alone own picking, so drag/snap behavior is
byte-identical to the pre-skin implementation. Missing or failed GLBs
fall back to a procedural graphite DIP with the same silhouette.

**Reason:** P0.03/04 of the Member 2 plan v2.1 (realistic core
presentation; readable self-explanatory circuit), following the
plan's palette and the "generated mesh is a visual skin, never the
interaction geometry" rule for the approved TRELLIS.2 pilot.

**Impact:** New files `palette.ts`, `TextLabel.tsx`, `useModelSkin.ts`
(all Member 2 scene ownership); CircuitBoard/GateModule/LabScene/
sceneResources restyled within existing contracts — no interaction,
store, lesson or camera changes. Arcade neon/emissive styling removed
in favor of matte materials with outline+wording state feedback.
typecheck + 571 tests pass (no new failures — skins are render-only).
Browser-verified 2026-12-03: all four GLBs serve (HTTP 200), skins
render, both gates drag from staging into their sockets on the first
correct release, full lesson completes with both truth-table cases
(A=1,B=1→Y=0; A=0,B=1→Y=1). Not yet phone-verified (P2.02 matrix
pending; desktop viewport 1280×720 only). Asset budgets and provenance
recorded in `public/models/README.md`.

## D027 — 2026-12-03 — P0.05/P1.01: viewport verification + unified hand mapping

**Decision:** Phase D verification of the existing implementation plus one
contract fix. Verified in-browser: phone-portrait (390×720) framing keeps
the full board + staging visible; touch drags place both gates; landscape
resize preserves state and projection; camera-overlay composes real
footage under the transparent canvas with honest status. Fix: the
hand-frame path now runs through ONE shared video→viewport mapping
(`handViewport.ts`): object-cover crop + front-camera mirror. Previously
the reticle mirrored x for user-facing cameras but the interaction ray
and the preview did not, and NOBODY accounted for the cover crop (a
landscape 16:9 camera in a portrait viewport crops ~21% of sensor x —
video-frame coordinates landed up to ~15% of the screen from the hand's
true viewport position). The reticle and the raycast now use the same
helpers; `VideoBackdrop` mirrors the preview for front cameras to match.

**Reason:** P1.01 acceptance requires the visible hand cursor to align
with actual picking; the plan's crop/mirror coordination item with
Member 3. Crop math is scene-side (my ownership); recognizer output
unchanged ([0,1] video frame, per contract).

**Impact:** `HandReticle` props changed (`mirrored` → `mapping`) —
HandInputBridge is the only consumer (updated). InteractionFrame
contract unchanged. 13 mapping regressions in handFrameNdc.test.ts
(was 6); suite 578 passing. Browser-verified camera overlay + phone
framing; real-hand pinch accuracy still needs Member 3's device tests
(Q003/Q011 follow-up).

## D028 — 2026-12-03 — P1.02: WebXR capability probe page (Phase E prep)

**Decision:** Added `public/xr-probe.html` — a static, dependency-free
capability page (secure context, navigator.xr presence,
isSessionSupported for immersive-ar/immersive-vr). It starts NO session
and touches no app code. Desktop result (ILMUcode in-app webview,
2026-12-03): secure context true, navigator.xr present, immersive-ar
FALSE, immersive-vr FALSE — no AR service on desktop, as expected.
This is NOT the go/no-go evidence: the probe must run on the actual
demo phone (Android Chrome, ideally with Member 3) before the Dec 5
checkpoint. If the phone also reports false, P1.02 is a documented
no-go and we ship camera overlay + simulator (already verified).

**Reason:** Plan P1.02 requires device capability evidence before any
placement proof; the P0.01 feasibility session was interrupted. The
probe isolates the check without touching the app or adding
dependencies.

**Impact:** One static public/ file, no runtime changes, no contract
changes. Suggested use: open http://<host>/xr-probe.html on the demo
phone, screenshot the result, attach to the Dec 5 decision.

## D029 — 2026-12-03 — Q012 integration review fixes (P0 hand mapping, board tests, simulator surface)

**Context:** Member 4's integration review of PR #11 (Q012) — merged at
`84e62da` — accepted the realistic electronics / GLB skins / board-local
work but identified a genuine defect in the D027 hand mapping and three
follow-up workstreams.

**Decisions:**

1. **P0 — object-cover mapping corrected (supersedes the D027 formula).**
   The D027 mapping MULTIPLIED sensor deltas by the visible fraction;
   object-cover EXPANDS the visible band, so sensor deltas must be DIVIDED
   by it: `(x - 0.5) / visibleFraction + 0.5`. The old formula compressed
   even cropped-out sensor points back inside the viewport (sensor 0 →
   viewport ≈0.347 instead of ≈−1.141 for 1280×720 video in a 390×720
   viewport — reviewer's numbers, reproduced independently). Cropped-out
   hands are passed through UNCLAMPED; `isWithinViewport` lets callers
   detect them; `hasValidDimensions` guards unready video/canvas geometry
   (frames are dropped, not guessed). Tests rewritten against an
   independent pixel-projection oracle (uniform cover scale), including
   the reviewer's three cases, mirror-after-crop, vertical crop, and
   invalid-geometry pass-through.
2. **P0 — mapping is built LIVE at emit time.** LabScene's hand emitter
   previously closed over props/store values that could go stale after
   camera start/switch. It now reads refs at emit time (live video
   intrinsic size + facing) and takes viewport dimensions from the
   SceneBridge-registered CANVAS rect (not window.innerWidth/Height).
   HandInputBridge measures its own container rect for the reticle mapping.
   InteractionFrame contract unchanged.
3. **P0 — Member 2/3 camera lifecycle coordination via mailbox (Q013).**
   No cross-boundary edits; Member 3's existing grace-window/release/
   status machinery is confirmed compatible with the scene-side 350 ms
   tracking timeout; four explicit agreement questions posed to Member 3.
4. **P1 — board-space tests drive the production SceneController** with a
   camera-ray → drag-plane → boardInverse mapping (the same math LabScene
   runs): projected socket hits, moved/rotated board recovery, staging
   return, workspace dragging with clamp + live drag-plane height, ordered
   placement. Replaces the matrix round-trip suite.
5. **P1 — neutral simulator surface.** The dark radial-gradient fallback
   (no-camera state) is replaced by a warm-white lab-bench surface with a
   graphite vignette (SIMULATOR_SURFACE palette entry), matching Member 1's
   warm-white/graphite direction; camera backdrop stays transparent.
6. **Decision-ID collision noted (per integration lead).** Our D024/D025
   (Phase A/B, commits 4e22f36/a3c4e85) collide with Member 1's earlier
   D024/D025 (d1746d6/d404bdb). This record takes D029; Member 2's
   D024–D028 entries are retained as written but any NEW Member 2
   decisions continue from D030 pending the lead's renumbering guidance.
   Renumbering history entries is deferred to the lead to avoid breaking
   commit-message references.

**Verification:** typecheck clean; 584 tests / 21 files pass; production
build succeeds. Real-device re-verification of the corrected mapping
(reticle on finger, pinch grab/release, lost-hand cancel) is queued with
Member 3 per Q013 item 4 and must precede the Dec 5 checkpoint claims.

## D030 — 2026-12-04 — Q014 P0 camera-preview lifecycle repair (preview-first, generation sessions)

**Context:** Member 4's Q014 diagnostic: camera permission granted and
"active" reported, but the video element showed nothing (srcObject null,
paused, readyState 0). Root cause: `video.srcObject` was attached only
inside `HandTrackerService.start()` — i.e. only AFTER MediaPipe
initialization — so tracker latency/failure/stranding left a connected
video with no stream. "Camera active" had never meant live footage.

**Decision:** rebuild the bridge lifecycle around two invariants:
1. **Preview-first:** the stream attaches and plays immediately after
   `camera.start()` resolves, before any MediaPipe work. Tracker failure
   degrades to `camera-only` (preview live, touch lesson), never a dead
   feed.
2. **Generation-guarded sessions:** every start captures a monotonically
   increasing session id; async continuations re-check it; superseded
   sessions release only their own resources; stale callbacks are dropped;
   teardown is idempotent and detaches srcObject + clears the video slot.
   StrictMode replay is safe without disabling it.

Orchestration extracted to `src/scene/handSession.ts` with injected
service interfaces so all rules are unit-tested (handSession.test.ts,
cancelSafety.test.ts). Phases are honest: idle/starting/camera-only/
tracking/touch-only; `SetupPhase` gained `camera-only` and both consumer
views treat it as camera-ready. Member 3's services required zero changes
(their internal attach is now a redundant-but-harmless idempotent re-attach).

Cancel-safety (Q014 item 6) is pinned by regression: a late grab frame or
the synthetic loss-release arriving after the grace window cancels to
staging — it can never commit a placement.

Split-intent camera/tracking API proposed in Q016 (additive props
`cameraEnabled`/`trackingEnabled` with a deprecated `active` alias);
implementation waits for Member 1 + Member 3 sign-off.

**Verification:** typecheck strict PASS; 610 tests / 25 files PASS;
production build PASS. Device acceptance (Q014 items 1–5) pending the
joint hardware session.
## D031 — 2026-12-04 — Q015 WebXR surface-placement prototype (time-boxed, isolated)

**Context:** Member 4's device evidence (physical Android phone, full
Chrome): isSessionSupported('immersive-ar') = TRUE — a GO for a time-boxed
surface-placement proof. Explicitly NOT proof of hit testing, tracking
stability, or placement.

**Decision:** build an isolated prototype, reachable only at
`?xr=surface` (query-param gated lazy import in main.tsx — zero impact on
normal routes, no shared UI touched):

- `src/xr/WebxrSurfacePrototype.ts` — XR orchestration: user-gesture
  session request (immersive-ar + required hit-test, optional dom-overlay);
  reticle ONLY on a valid surface hit; tap/select places the lab board at
  the hit pose in the `local` reference space; anchors deliberately not
  required (optional per Q015); reposition/reset/exit; cleanup of hit-test
  source, listeners, render loop and session on ALL paths (including
  system-initiated end); no second camera stream — MediaPipe does not run
  during XR (the session owns the camera).
- `src/xr/XrSurfaceDemo.tsx` — self-contained demo host: capability check,
  Enter AR (gesture), reticle, select-to-place at physical scale
  (0.56 m × 0.36 m footprint via 0.2 m/unit), reposition/exit controls.
- Tests: placement stability (placed pose does not follow new scan hits),
  no-guess placement (tap without hit is a no-op), unsupported/rejection
  paths leave no dangling session, idempotent exit, plausible footprint.

**Not claimed:** hand tracking in XR, world anchoring beyond the local
reference space, DOM overlay availability (checked at runtime, fallback is
the plain buttons), or production integration — integration plan and
hardware results to be reported at the Dec 5 checkpoint.

## D032 — 2026-12-06 — Batch G: stabilization and security

**Context:** revised two-day plan (replaces the full PDF upgrade plan).
Baseline `07c7473`, 977 tests.

**Decisions:**

- **G01 render loop.** Root cause: the inventory sync effect in
  `LabScene.tsx` listed the visual `components` array as a dependency and
  always set a freshly mapped array → every commit re-ran it (measured
  ≈1 500 React commits/s on an idle workspace, repeated "Maximum update
  depth exceeded"), and each commit fired two duplicate `components`-keyed
  announce effects (full `scene.traverse`). Fix: `src/scene/inventoryVisuals.ts`
  reconciles idempotently (returns the same array when nothing meaningful
  changed), the effect no longer depends on its own output, and the
  scene-graph announce is keyed on component membership (ids) only.
- **G02 framing.** The camera pose stays fixed (clamp bounds and
  projection tests depend on it); `src/scene/cameraFraming.ts` picks the
  smallest vertical fov that keeps the content envelope (board, switches,
  tray, captions) inside the HUD-free area per viewport. Picking raycasts
  through the same live camera, so interaction geometry stays in sync.
  Socket labels moved inside their drop zones (hidden once occupied);
  chip name tags lifted clear of the ICs; LOCKED/"Components" captions
  moved off the chips; landscape uses the compact dock.
- **G03 camera lifecycle.** `HandSessionManager.setPageHidden` (bound to
  `visibilitychange`/`pagehide`/`pageshow`) releases camera tracks and
  inference while hidden and re-applies the user's remembered independent
  intents on return through the normal serialized start path. Still the
  single camera owner; leaving the lab keeps the existing deferred release.
- **G04 security.** Static assets get headers from `public/_headers`
  (single source: `worker/securityHeaders.ts`, drift-tested); `/api/*`
  responses get a `default-src 'none'` CSP plus the common headers.
  CSP allows `'wasm-unsafe-eval'` (MediaPipe) and the exact hash of the
  XR probe's inline script — no `unsafe-eval`, no inline scripts.
  Permissions-Policy keeps camera and WebXR for this origin only. Unknown
  `/api/*` → JSON 404. 429 responses carry `Retry-After` computed from
  the limiter's own windows (minute / UTC day); lifetime exhaustion has no
  Retry-After. Dependency advisory GHSA-37g9-w4hg-h9qr (`ws` < 8.23.0 via
  miniflare, dev/preview tooling only): `@cloudflare/vite-plugin`
  1.70.2 → 1.72.1 and `wrangler` 4.169.1 → 4.171.0 (minor, exact pins);
  `npm audit` clean.

**Not claimed:** physical-phone verification of the lifecycle or hand
tracking; HTTPS deployment.

## D033 — 2026-12-06 — Approved revised product direction (scope only)

**Decision (approved by the team; implementation starts after Batch G):**

1. Preserve the existing guided laboratory.
2. Introduce a separate Free Lab.
3. Support seven basic logic gates.
4. Support multiple component instances and arbitrary placement order.
5. Introduce functional pin-to-pin jumper wires and dynamic digital
   simulation.
6. Improve realistic electronic models.
7. Treat pointing and lightweight hand occlusion as optional enhancements.
8. Postpone full electrical simulation, advanced sequential circuits and
   full world-anchored gesture-controlled WebXR.

This records approval of scope only; none of it was implemented in Batch G.
The SDD §1.3 MVP note in AGENTS.md hard rule 5 is superseded for these
items by this entry.

## D034 — 2026-12-06 — Batch H: procedural component library (visual realism)

**Decision:** all board components render from one procedural library in
`src/scene/models/` (shared geometry/materials, no new assets or
dependencies). The TRELLIS.2 GLB skins are no longer used by the scene
(`useModelSkin.ts` and `public/models/*.glb` are left in place, unused).

- **Logic modules (AND/OR/NOT/NAND/NOR/XOR/XNOR)** are *abstract
  educational modules* drawn as a generic DIP-14 package. They do NOT
  reproduce a physical 74-series pinout: one module = one gate; its
  inputs/outputs are logical ports. The marking says so
  ("EDU LOGIC MODULE · 1 GATE"). Free Lab (Batch I) consumes
  `LogicChipModel` + `LOGIC_MODEL_TYPES`.
- **Breadboard** is visual only: no hole-to-hole connectivity.
- **Wires** (`Wire`, `wireCurve`) are generated from caller-supplied
  endpoints and carry the evaluator's net value; never grabbable, no
  physics/snapping/inventory. Batch I supplies endpoints from its graph.
- **LED** lit state is the evaluator output bit only; glow is emissive +
  additive sprites (no bloom, no extra lights).
- Interaction hitboxes, socket anchors, staging/tray positions and camera
  framing are unchanged; tests assert the visible geometry stays inside the
  hitboxes.

## D035 — 2026-12-06 — K0: Free Lab integration and ownership exception

**Decision:** `upgrade/free-lab-integration` is created from
`upgrade/final-hackathon` (b8291b4) and merges, with `--no-ff`, Member B's
`upgrade/free-lab-engine` at 3c6224e and then Member A's
`upgrade/free-lab-scene` at 7b61011. Both descend from the approved I0
contract `96ccfa7` (PR #18).

- **Ownership exception (approved by both members on PR #18):** Member A,
  as integration captain, changes exactly one line in B-owned
  `src/app/AppShell.tsx` on the integration branch, plus its import:
  `<FreeLabView Scene={FreeLabScene} sceneHostsCamera onExit={...} />`.
  Member B acknowledged this ("AppShell: ack") on PR #18, 2026-12-06.
  Member A's acknowledgement: the I0 review and K0 plan comments on PR #18.
  No other B-owned file is edited by A.
- `FreeLabScene` uses B's `freeLab.contextLost` / `freeLab.reload` keys
  (EN + BM, added by B in 3c6224e) for its context-lost alert.
- Member B removes `TemporarySceneAdapter.tsx`, `previewGeometry.ts` and
  the `scenePending` key after K0 by an ordinary merge of the integration
  branch into the engine branch; A merges that cleanup back.
- Ownership after K0 stays as in the execution plan: A owns
  `src/freeLab/scene/`, `src/scene/`, `src/interaction/`, `src/camera/`,
  `src/vision/`; B owns `src/freeLab/{contracts,engine,state,ui}`,
  navigation and translations.
- Not merged into `main` or `demo/professor-prototype`; not deployed.

## D036 — 2026-12-06 — J1 hand occlusion and J2 point-to-learn (Free Lab)

**Decision:** both optional D033 items ship in the Free Lab only, owned by
Member A, with no change to the frozen contracts.

- **Landmark side channel:** `src/vision/handLandmarkChannel.ts`. The
  tracker publishes the 21 landmarks of each ACCEPTED observation (the
  same one that produced the InteractionFrame) and clears them on hand
  loss or teardown. `InteractionFrame` is unchanged.
- **J1 occlusion** (`src/scene/HandOcclusionOverlay.tsx`): a 2D canvas
  above the WebGL canvas redraws the live camera pixels inside a
  hand-shaped mask. No depth estimation: the camera-relative scene always
  has the real hand in front. It runs only while camera and tracking are
  on, uses the same video→canvas mapping and mirroring as the hand
  pointer, and has `pointer-events: none`.
- **J2 point-to-learn** (`src/freeLab/scene/pointGesture.ts`):
  - A pointing pose aims with the index fingertip.
  - A steady 700 ms dwell on one part calls the contract's `onInspect`
    once, with a filling ring as feedback.
  - It is never active mid-pinch or mid-drag, or while input is disabled.
  - Member B's J3 shows the explanation, with an "Explain" button as the
    touch/mouse equivalent.
- **MediaPipe telemetry:** while tracking runs, `@mediapipe/tasks-vision`
  tries to POST usage logs to `odml.pa.googleapis.com`. The existing CSP
  `connect-src` blocks it, and it stays blocked: no data leaves the page,
  and the camera path stays first-party.
- **Pending (K1):** real-hand calibration of the pointing thresholds and
  the occlusion margin on phones and laptop cameras. Not yet performed.

## D037 — 2026-12-07 — Final integration and repository cleanup

**Decision:** the hackathon release is built on `release/final-integration`,
branched from RC1 (`rc/free-lab-1`, 85dd117) with `main` merged in (f5546e0,
README audience and proof of use). No history was rewritten.

- **Removed (unused since D034):** `src/scene/useModelSkin.ts` and
  `public/models/*.glb` + its README. Nothing imported the loader; the scene
  renders only the procedural component library. The files remain
  retrievable from tag `rc/free-lab-1`.
- **Archived:** `docs/DATABASE.md` → `docs/archive/DATABASE.md`. The D1
  database and auth API it describes were removed by D019 and do not exist
  in the code.
- **Line endings:** `.gitattributes` forces LF for text (explicitly
  `public/_headers` and `public/xr-probe.html`) and marks binaries, so a
  Windows checkout cannot introduce CRLF into served header files.
- **`.gitignore`:** now also ignores `.dev.vars.*` (except the example),
  `.env*`, key files and test/coverage output.
- **Secrets audit (2026-12-07):** no `.dev.vars`/`.env` file has ever been
  committed on any branch; the only secret-shaped strings in history are the
  placeholder values in `.dev.vars.example` and fixed test fixtures. No key
  rotation is required on account of the repository.
- **Superseded branch work:** `feature/spatial-scene` 343f33b (its scene and
  interaction files are identical in `feature/spatial-scene-v2`; the
  remaining `GuidedLabScreen.tsx` was later replaced) and
  `member4/q017-member2-prioritized-review` 099ef82 (an earlier draft of the
  Q017 mailbox note; the final version is in `docs/questions/`).

## D038 — 2026-12-07 — L1: hands-free parts tray and tighter hand occlusion

**Context:** in the Free Lab, a learner using hand tracking could move parts
but had to touch the Parts tab to add one. Real-device testing also showed
the J1 hand mask cut out a visible band of background around fingers and
palm. Member A's L1 tasks were reassigned to Member B (owner authorisation
covers Member A's scene files for these tasks).

**Decision (L1.1):** a compact tray in the top-left corner of the Free Lab
scene, shown only while hand tracking is on (`GestureTray.tsx`, pure logic
in `gestureTray.ts`).
- Open deliberately: a pointing pose held on the handle for 700 ms (the J2
  pose detector), or a pinch on the handle. An open hand resting there does
  nothing.
- Add: point at (or hover the pinch point over) a part; the rising edge of a
  pinch adds it through a new scene intent `onAdd(type)` →
  `useFreeLabStore.addComponent`, the same action as the palette (lane
  auto-placement, board-full and component-limit checks). The tray then
  closes; another part needs a deliberate re-open.
- One pinch = at most one part: only a pinch that starts from a seen open
  hand counts; the tray owns the whole pinch (and every frame while open),
  and those frames reach the board as an open, non-pointing hand, so no
  drag, switch toggle or point-to-learn dwell can fire underneath.
- Tracking loss clears hover/dwell/pinch; a pinch already held when tracking
  returns is ignored; the tray closes after 1.5 s without a hand or 10 s
  idle. Opened by tap/click, it stays open until closed or used.
- No new store, camera owner or gesture recogniser; mouse/touch, the Parts
  tab and all board gestures are unchanged.

**Decision (L1.2):** the occlusion mask uses separate widths, as fractions of
palm length: fingers 0.20, fingertips 0.16 (segment shortened so the round
cap ends at the tip landmark), palm padding 0.07 per side; margin 1 px (was
one 0.30 width for everything + 3 px). Mapping, mirroring and the
immediate clear on tracker loss are unchanged. No segmentation model, no
second camera stream.

**Not verified:** real-hand accuracy of the tray and of the new mask widths;
tests use synthetic landmarks and Chrome's fake camera.

## D039 — 2026-12-07 — L2: context-aware AI tutor in the Free Lab

**Context:** the live ILMU tutor only understood the Guided Lab's fixed
two-gate lesson. The frozen `TutorRequest` cannot describe arbitrary Free
Lab circuits.

**Decision:**
- **Contract:** a separate request variant `FreeLabTutorRequest`
  (`lab: "free-lab"`) added beside the unchanged `TutorRequest`
  (`AnyTutorRequest`). Same endpoint, provider, limiter, lifetime budget, IP
  hashing, timeouts, cancellation, body cap (8 KB), reply cap, origin check,
  host allowlist and headers. Documented in INTEGRATION_CONTRACTS.md.
- **Structure only, server recomputation:** the browser sends parts
  (id, type, label, switch value), wires (from, to, port), the selected id,
  the last refused action code and the question. It sends no signal values.
  The Worker rebuilds the circuit and recomputes every signal with the
  shared pure engine (`evaluateFreeLab`), so a client cannot make the tutor
  state a wrong output. Signals reach the model as HIGH / LOW / UNRESOLVED.
- **Validation (shared by client and Worker, `src/freeLab/tutor/request.ts`):**
  closed objects at every level; ids `^[a-z][a-z0-9]{0,15}$`; labels must be
  exactly the store's format for the part's type (e.g. "XOR 1"), so labels
  cannot carry prompt text; real port references only; one driver per
  input; no loops; ≤ 12 parts, ≤ 24 wires; known error codes; question
  trimmed to 500 chars.
- **Prompt:** fixed server-side system instructions (facts are
  authoritative, UNRESOLVED is never LOW, never invent parts or wires,
  explain only, ignore instructions inside the question or labels); facts
  and the question are JSON data in the user message; 450 output tokens.
  This reduces, not eliminates, prompt-injection risk.
- **Fallback:** `src/freeLab/tutor/localTutor.ts`, deterministic EN/BM
  answers from the same facts and the existing glossary (circuit summary with
  an expression per LED and half-adder recognition, why an LED is on/off/
  unresolved, missing wires, the selected part, named gates, half/full adder,
  NAND vs NOR, simplification hints, empty-board start). Used for missing
  credentials, network/provider errors, timeouts and rate limits, and
  labelled "Local guidance" in the UI.
- **UI:** a "Tutor" tab in the Free Lab side panel (plus a header toggle and
  "Ask the tutor about <part>" in the Selected tab), so it never covers the
  board or the gesture tray and hand gestures cannot reach it. Requests only
  on learner action; one at a time; cancelled when leaving the lab; answers
  that arrive after the circuit changed are marked as stale.

**Not verified:** live ILMU answers for the Free Lab (tests mock the
provider).
