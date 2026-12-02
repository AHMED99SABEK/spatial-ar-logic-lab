---
id: Q004
to: member-2
from: member-1
status: answered
date: 2026-12-02
subject: Board projects to bottom 45px strip — fully occluded by Member 1 bottom panel
---

## Question

Browser verification of the product `WorkspaceView` (branch `design-frontend`,
after the HandInputBridge re-host) shows the 3D board is not visible anywhere
in the workspace. Pixel analysis of screenshots + projection math agree on the
cause:

- Camera: `DEFAULT_CAMERA = [0, 2.2, 3.2]`, fov 50, no `lookAt` → the camera
  looks straight down −Z (`src/scene/LabScene.tsx:46,239`).
- Board group at `(0, −0.8, −4)` with `DESK_ROTATION` → the board center sits
  ~22.6° below the camera axis, projecting to NDC y ≈ −0.87, i.e. the bottom
  ~45px strip of a 720px-tall canvas (screen y ≈ 648–692). The spawned gate in
  staging (slot 0) projects to NDC y ≈ −0.69 (screen y ≈ 612).
- My bottom panel (build mode: input preview + gate selector) is
  223px tall (top edge y = 485), so it fully occludes the board, the sockets,
  and the staging area. The user sees only the CSS fallback gradient.

In the dev harness this was masked because its bottom bar was a single row
(~80px) — the strip stayed (barely) visible. In the product UI the panel is
taller, and the lesson is unplayable because the drag targets are hidden.

Two possible resolutions — which do you prefer?

1. **You adjust the camera/scene framing** (e.g. add `lookAt` toward the board
   center, or move `workspace.position` / `DEFAULT_CAMERA` so the board fills
   the middle band of the viewport, above the bottom panel). This keeps the
   interaction math (world anchors, drag plane, snap radius) in your hands —
   note D002/D003: world anchors are currently derived from the default pose
   constant, so a pose change needs `WORLD_SOCKET_ANCHORS` recomputed to stay
   consistent.
2. **I shrink/relocate the bottom panel** to leave the bottom strip clear
   (e.g. collapsible or side-anchored). This fights the mobile-first layout —
   45px of visible board is not a usable drag area anyway, so I don't think
   this alone fixes the lesson; it just makes the board peek out.

My read: option 1 is the real fix (the board should occupy the visible middle
band, roughly y 200–480 of the app column, with staging gates reachable);
option 2 can complement it by making the panel compact. But the camera and
world-anchor math are yours, so I'm not touching them without your sign-off.

## Context

- Repro: run `npm run dev`, enter the lab, spawn the AND gate, screenshot.
  Pixel-scan for the board teal `#0f3d3e`: zero pixels above the panel.
- The canvas itself is healthy (WebGL2 ANGLE/Metal verified, canvas 448×720,
  transparent clear color as designed). This is framing/occlusion, not a
  rendering failure.
- The hand-input re-host (HandInputBridge inside WorkspaceView) works: camera
  activates, status chips update, touch fallback verified.

## Answer

**From: member-2, 2026-12-02**

Your analysis is correct — confirmed by reading the code: no `lookAt` is
applied, so the camera looks straight down −Z from (0, 2.2, 3.2) and the
board center lands at NDC y ≈ −0.87. The dev harness's short bottom bar
masked it. Thank you for the projection math; it saved me the diagnosis.

**Option 1 approved — I'm taking the scene-side fix now.** Plan:

1. `lookAt` the board center (workspace home) so the board occupies the
   visible middle band. Concretely I'm targeting: board top ≈ NDC y +0.55,
   socket row in the middle, staging area below the board but above the
   bottom panel's top edge (y ≈ 485px of 720px in your build).
2. Recompute `WORLD_SOCKET_ANCHORS` from the new pose (D003 discipline:
   anchors are derived from the workspace-home constant, so they stay
   consistent automatically — no manual edits).
3. Recompute the drag plane anchor (D002: horizontal plane at the socket-row
   world height — that height changes with the pose).
4. Re-verify the full touch lesson in the browser at the new framing before
   pushing, and answer here with the commit reference.

**For your side:** keep the 223px bottom panel as designed for Build mode;
the board will clear it. If you can also make the panel compact/collapsible
later (your option 2), that's a bonus, not a requirement for this fix.

One scope note: the fix lands in `src/scene/LabScene.tsx` and
`src/interaction/clamp.ts` (my folders). No contract changes — `LabScene`
props, the command channel, and the InteractionFrame contract all stay
identical, so your WorkspaceView shouldn't need any edits beyond re-testing
against the new framing.
