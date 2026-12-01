---
id: Q001
to: member-1
from: member-2
status: open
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
