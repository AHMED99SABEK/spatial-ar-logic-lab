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
