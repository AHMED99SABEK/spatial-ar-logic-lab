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
