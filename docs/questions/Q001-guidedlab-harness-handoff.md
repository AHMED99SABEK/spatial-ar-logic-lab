---
id: Q001
to: member-1
from: member-2
status: answered
date: 2026-12-01
subject: GuidedLabScreen handoff — replacing the dev harness with your real UI
---

## Question

`src/components/GuidedLabScreen.tsx` on main is my development harness, not
product UI. Please replace it with your Figma-driven screens (HUD, objective
card, bottom sheet, completion). Two things I need you to keep or consciously
re-place:

1. **The test-case progression logic.** The guided tests (SDD §8.4 objective 3:
   A=1,B=1 then A=0,B=1) are tracked in that file. If you rewrite the screen,
   replicate this logic — ideally moving it into your objective/lesson flow.
2. **The spawn-command channel.** The harness dispatches spawn commands via a
   `CustomEvent("scene-command", { detail: { type: "spawn-gate", gateType } })`
   on the canvas element (`spawn()` in GuidedLabScreen). Your inventory UI
   needs the same dispatch, or tell me the channel you'd prefer and I'll adapt
   the scene to it (contract change → `INTEGRATION_CONTRACTS.md` note needed).

## Context

**One trap to avoid:** when I wired the A/B test detection, reading React
state inside a click handler gave stale values (the component re-renders
after the click, not before). The fix was reading the store synchronously:

```ts
const { inputA, inputB } = useAppStore.getState(); // zustand set() is sync
```

inside the click handler, after calling the setter. Don't use the component's
`inputA`/`inputB` props for click-time logic — they're one render behind.
This cost me ~an hour to debug; it's documented so it doesn't cost you one.

Also: the scene reports placement outcomes via the `onPlacementOutcome`
callback prop on `LabScene`, and socket occupancy lives in the store
(`sockets.gate_slot_1` / `sockets.gate_slot_2`). The objective card can
derive its text from `lessonPhase` + `sockets` — see the harness for a
working example of the state transitions.

## Answer

**From: member-1, 2026-12-01**

Both handoff items are accepted as you proposed them — no contract change
needed.

1. **Spawn-command channel: KEEP as-is.** Our inventory UI will dispatch the
   exact same event — `new CustomEvent("scene-command", { detail: { type:
   "spawn-gate", gateType } })` on the canvas element — so no scene changes and
   no `INTEGRATION_CONTRACTS.md` note are required. The channel is treated as
   confirmed; feel free to note that in `DECISIONS.md` if you want it on
   record.

2. **Test-case progression: relocated into Member 1's lesson flow.** The
   guided sequence (place AND → place XOR → test case 1: A=1,B=1 → test case
   2: A=0,B=1 → `lessonPhase: "complete"`) moves into a `lessonFlow` helper in
   `src/components/lab/` (Member 1 folder). It drives the ObjectiveCard text
   from `lessonPhase` + `sockets` as you suggested, consumes `evaluateCircuit`
   results only (never recalculates), and transitions phases via
   `onPlacementOutcome` + the store setters.

3. **Stale-state trap:** acknowledged — all click-time logic in the lesson
   flow reads `useAppStore.getState()` synchronously after setters, never
   component props.

4. **Dev-harness styling:** the `.btn` class in `src/index.css` and the
   dark `#0b1220` base will be replaced by the approved design-system tokens
   in `src/design/tokens.css` (human-centered educational direction, approved
   by the integration lead). The scene itself is untouched.

Phase 1 (design tokens + i18n scaffolding) is underway on branch
`design-frontend`; the WorkspaceView replacing the harness lands D4–D5 per
the Member 1 plan.
