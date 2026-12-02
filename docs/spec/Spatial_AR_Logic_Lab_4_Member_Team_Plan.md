# Spatial AR Logic Lab — Four-Member Hackathon Team Plan

**Companion to:** `Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md` (v3.0)  
**Team:** 4 members  
**Schedule:** 7 hackathon days  
**Model allocation:** Each member reports 700 million code tokens available (2.8 billion team total, as supplied by the team). The allocation is a resource, not a reason to expand MVP scope.

---

## 1. Purpose and governing rules

This plan turns the consolidated SDD into parallel workstreams for four people and their ILMUcode/GLM coding agents. The SDD remains the product and technical source of truth. This document defines ownership, interfaces, integration rules, and day-by-day coordination.

### Non-negotiable product boundaries

Build one polished, guided **Digital Logic Lab**. Do not restore the Server Rack or Motherboard labs, MindAR/marker tracking, true world anchoring, custom model uploads, Lesson Builder, remote database, free-play sandbox, voice features, or two-hand scaling as a core requirement.

Core experience:

1. Three-action home screen: Start Lab, Tutorial, Settings.
2. One Digital Logic Lab selection card.
3. First-entry/revisitable guided cube gesture tutorial.
4. Rear-camera, desk-style **camera-relative overlay** workspace (not persistent world-anchored AR).
5. Build/Test bottom sheet and floating AI assistant.
6. Component selection from inventory, spawn in 3D staging area, then direct 3D manipulation.
7. Single-hand pinch/drag, wrist rotation, and dedicated perimeter-handle movement/rotation.
8. Touch/mouse fallback for all essential actions.
9. Guided AND → XOR circuit lesson and deterministic truth table.
10. ILMU GLM 5.3 contextual bilingual tutor. The model explains; deterministic TypeScript code calculates and validates.

### Team operating rules

- Assign one human owner to every workstream and one technical integration lead for the repository. A person may also own a workstream.
- Coding agents work only inside their owner's assigned folders unless the integration lead approves an exception.
- Freeze shared interfaces before parallel implementation. Do not let agents invent their own competing data contracts.
- Use separate Git branches or worktrees. Never have multiple agents editing the same working tree concurrently.
- Every owner writes tests for their own module and reports exact files changed, commands run, test/build outcomes, and known limitations.
- No agent may claim Figma, deployment, browser support, API connectivity, or performance results without actually verifying them.
- Merge small working increments daily. Do not postpone integration until Day 6 or Day 7.
- No new features after the Day 6 scope freeze unless they fix a blocker.

---

## 2. Four workstreams and clear ownership

The people should be assigned to these roles based on their strengths. Names are intentionally left blank.

| Member | Role | Primary ownership | Main deliverable |
|---|---|---|---|
| Member 1 | Product design + Frontend | Figma, design system, app navigation, screen components, responsive UI, floating AI panel UI | A complete, consistent mobile UX matching the approved Figma flow |
| Member 2 | 3D scene + Spatial interaction | R3F scene, procedural circuit board, gate meshes, sockets, component staging, perimeter handle, snapping, scene transforms | A working interactive 3D circuit scene that accepts normalized interaction input |
| Member 3 | Camera + Vision + Gesture input | Camera lifecycle, MediaPipe, landmark normalization, pinch state, wrist orientation, filters, tracking-loss behavior | Reliable hand input that can control components and workspace through the shared interaction contract |
| Member 4 | Logic + Learning + AI/Worker | Circuit evaluator, objective progression, test cases, metrics, tutor API/Worker, ILMU integration, AI fallback, integration test suite | Correct guided learning flow and secure, context-aware bilingual AI tutoring |

### Member 1 — Product design and frontend

**Owns:**
- Figma MCP connection check and design file/project creation.
- All Figma frames, Auto Layout, components, tokens, and clickable prototype listed in SDD Section 5.
- Home, laboratory selection, camera/setup screens, tutorial UI, Settings, main HUD, objective card, bottom sheet, floating AI assistant UI, completion summary, dialogs, loading/error states, EN/BM UI copy.
- Mobile portrait-first layout at 390 × 844 baseline and responsive checks at SDD viewports.
- UI accessibility, safe-area spacing, font-size preference, reduced motion, focus states, readable contrast.

**Does not own:** Three.js scene graph, MediaPipe inference, circuit evaluator, or Worker provider calls. Consume the contracts from Members 2–4.

**Key handoff:** A Figma file URL (only if actually created), frame inventory, design tokens, component states, clickable prototype, and React UI components with stable props.

### Member 2 — 3D scene and spatial interaction

**Owns:**
- R3F Canvas and camera-overlay composition boundary.
- Procedural board, gate modules (AND/XOR plus visual inventory for other gate types if included), sockets, circuit traces, input switches, output LED, staging area.
- Dedicated perimeter handle with clear hit region and visual hover/selected states.
- Component transform, board transform, snap preview, validation visualization, placement animation, target hit testing, interaction cancellation and safe reset.
- Performance budgets, render quality tiers, scene resource disposal, context-loss handling.
- Pointer/touch adapter for the 3D scene, using the same interaction command interface as hand tracking.

**Does not own:** MediaPipe model initialization or the authoritative truth-table implementation. It receives circuit state from Member 4 and input events from Member 3 / UI.

**Key handoff:** A scene component with a documented API to spawn a gate, select a target, update a transform, preview snap, commit/cancel placement, move/rotate workspace, and render circuit state.

### Member 3 — Camera, vision, and gesture input

**Owns:**
- CameraService lifecycle and rear/front camera selection where supported.
- HTTPS/permission/error states in coordination with Member 1.
- MediaPipe HandLandmarker loading and configuration; GPU delegate attempt and supported fallback; inference throttling; visibility pause/resume; disposal.
- Hand landmark normalization, screen-space pointer, pinch hysteresis, pinch midpoint, hand posture/quaternion estimate, wrist rotation delta, confidence gating, smoothing, cooldown/debounce, tracking-loss detection.
- Hand reticle data and camera/tracking status events.
- Device-specific manual validation of hand tracking.

**Does not own:** Direct Three.js mesh mutation. It emits normalized interaction data/commands through the shared contract. Member 2 maps these into scene rays and transforms.

**Key handoff:** A Vision/Interaction service whose output is independent of the 3D component implementation, with test fixtures for sample landmarks and no-hand/tracking-lost cases.

### Member 4 — Logic, learning, AI, and backend

**Owns:**
- Pure deterministic circuit evaluator and exhaustive truth-table tests.
- Guided lesson objectives and success rules: place AND, place XOR, complete the two required input combinations.
- Placement-attempt and completion metric semantics.
- AI tutor request/response schemas, server-side prompt, Worker `/api/tutor`, ILMU endpoint integration and exact model ID verification, secret configuration, timeouts, response validation, error codes, fallback explanations, bilingual response handling.
- AI privacy and request-abuse controls appropriate to the hackathon deployment.
- Integration/E2E test plan and final release checklist, coordinating tests with all owners.

**Does not own:** UI presentation of the tutor, 3D gate manipulation, or hand inference. Members 1–3 consume the service contracts.

**Key handoff:** A deterministic `evaluateCircuit()` API, lesson state machine, tested tutor endpoint, sample successful/error responses, and test report.

---

## 3. Shared architecture and interface contracts

Before parallel coding begins, the integration lead creates or approves the shared types and stubs. The exact names may be adapted once, but all four workstreams must use the same contracts after they are frozen.

### 3.1 Shared TypeScript modules

Recommended shared files:

```text
src/types/
  app.ts          # Language, AppSettings, CameraStatus, TrackingStatus
  circuit.ts      # GateType, CircuitInputs, CircuitResult, LessonObjective
  interaction.ts  # InteractionTarget, InteractionFrame, InteractionCommand
  tutor.ts        # TutorRequest, TutorResponse, TutorIntent
src/store/
  useAppStore.ts  # Low-frequency app, preference, lesson, and tutor state
```

### 3.2 Circuit contract — Member 4 owns implementation

```ts
export type Bit = 0 | 1;

export interface CircuitInputs {
  a: Bit;
  b: Bit;
}

export interface CircuitResult {
  andOutput: Bit;
  finalOutput: Bit;
}

export function evaluateCircuit(input: CircuitInputs): CircuitResult;
```

Authoritative logic:

```text
andOutput = A AND B
finalOutput = andOutput XOR B
```

Truth table:

| A | B | AND(A,B) | Final output |
|---:|---:|---:|---:|
| 0 | 0 | 0 | 0 |
| 0 | 1 | 0 | 1 |
| 1 | 0 | 0 | 0 |
| 1 | 1 | 1 | 0 |

Member 2 renders the output returned by `evaluateCircuit`; Member 1 renders it in the Test sheet; no other module recalculates it.

### 3.3 Interaction contract — Members 2 and 3 share ownership

Member 3 produces normalized hand observations. Member 2 owns scene hit testing and world transforms. Neither may directly write into the other's internal service state.

Suggested conceptual types:

```ts
export type InteractionTarget =
  | { kind: "component"; id: string }
  | { kind: "workspace-handle"; id: "workspace-perimeter" };

export interface HandInteractionFrame {
  source: "hand";
  normalizedPointer: { x: number; y: number };
  pinchActive: boolean;
  palmQuaternion?: [number, number, number, number];
  confidence: number;
  timestamp: number;
}

export interface TransformCommand {
  target: InteractionTarget;
  position?: [number, number, number];
  quaternion?: [number, number, number, number];
  phase: "start" | "move" | "release" | "cancel";
}
```

The final interface must also support pointer/touch input through the same scene controller. Hand and touch are input sources; the scene controller is the authority for target selection, transforms, snap preview and commit.

### 3.4 AI tutor contract — Member 4 owns API, Member 1 owns UI

```ts
export type Language = "en" | "ms";
export type TutorIntent = "explain-state" | "placement-hint" | "step-help" | "user-question";

export interface TutorRequest {
  language: Language;
  intent: TutorIntent;
  objectiveId: string;
  gate1: "AND" | null;
  gate2: "XOR" | null;
  inputA: 0 | 1;
  inputB: 0 | 1;
  andOutput: 0 | 1;
  finalOutput: 0 | 1;
  recentMistake?: string;
  userMessage?: string;
}

export interface TutorResponse {
  reply: string;
  model?: string;
  error?: string;
}
```

The browser sends structured circuit facts, not camera frames or raw hand landmarks. The Worker validates all fields and constructs system instructions server-side. The AI may explain only the supplied state; it cannot write lesson progress or circuit values.

### 3.5 State management rules

- Zustand (or the selected agreed state library) stores low-frequency global state: preferences, language, current objective, circuit inputs/results, camera/tracking status, and tutor panel state.
- Do not publish 30 FPS hand landmarks or per-frame transforms through React global state. Use refs, callbacks, or a small event channel for high-frequency data.
- Keep the pure circuit evaluator independent of React, Three.js, MediaPipe, and network APIs.
- Keep provider credentials and model endpoint configuration out of client state.

### 3.6 Integration lead owns the contract freeze

The technical lead maintains a short `INTEGRATION_CONTRACTS.md` containing final exported names, prop types, event payloads, ownership, and sample usage. Freeze it by the end of Day 1. Any later contract change requires a short written note and approval from impacted owners.

---

## 4. Repository ownership map

Use the consolidated SDD's repository structure, with ownership boundaries like this:

```text
src/
  app/                 # Member 1: shell, navigation, route/page composition
  components/ui/       # Member 1: shared UI and screen components
  components/lab/      # Member 1: objective, bottom sheet, tutor presentation
  design/              # Member 1: design tokens and Figma handoff notes
  scenes/              # Member 2: R3F canvas, procedural board, asset/mesh objects
  interaction/         # Member 2: scene controller, raycasting, snapping, transforms
  vision/              # Member 3: CameraService, MediaPipe, filters, recognizer
  logic/               # Member 4: evaluator and lesson progression
  services/            # Member 4: TutorClient and request validation types
  store/               # Integration lead coordinates; individual owners submit slices
  types/               # Integration lead coordinates; frozen shared contracts
  i18n/                # Member 1 owns UI strings; Member 4 reviews lesson/tutor terminology
worker/                # Member 4: tutor API proxy
public/                # Integration lead approves shared static assets
```

Root/config files (`package.json`, lockfile, `vite.config.ts`, `wrangler.jsonc`, `tsconfig*.json`, root app entry, CI workflow) have a single owner: the technical integration lead. Others must request dependency/config changes rather than independently editing these files.

Avoid a large monolithic component. Each module should expose a small, typed API with a basic test or manual verification path.

---

## 5. Git, agent, and collaboration protocol

### 5.1 Branch model

- `main`: always buildable; deployable preview when possible.
- `feature/design-frontend`
- `feature/spatial-scene`
- `feature/vision-gestures`
- `feature/logic-ai`

Use pull requests or reviewed merges. If ILMUcode supports isolated worktrees, give each member/agent its own worktree. If it does not, do not run concurrent agents that modify the same directory; sequence file changes and integrate one branch at a time.

### 5.2 Definition of ready for a task

A task may start when:
- The SDD section and expected behavior are identified.
- The folder/file owner is known.
- Required shared interfaces exist or are stubbed.
- The task has a clear acceptance test.
- Dependencies are installed by the integration lead.

### 5.3 Definition of done for a task

A task is done only when:
- The agreed behavior is implemented.
- TypeScript passes.
- Relevant unit/browser tests pass.
- No unrelated files were changed.
- The owner has checked the feature in the browser or on a device where relevant.
- The PR includes screenshots/video for UI or spatial interaction changes where useful.
- The owner reports limitations and follow-up issues.

### 5.4 Daily stand-up format

Each member posts a compact update at the start and end of each day:

```text
Yesterday completed:
Today I will deliver:
Files/modules I will change:
Contract or dependency needed:
Blocker / risk:
Proof (commit, screenshot, test output, device result):
```

### 5.5 Integration cadence

- Integrate at least twice per day: one midday checkpoint and one end-of-day checkpoint.
- Keep PRs small and focused.
- Never merge unverified generated code directly into `main`.
- The integration lead resolves conflicts and runs the full build after merges.
- If a feature is behind schedule, protect the end-to-end touch experience first; hand tracking enhancements are reduced before the core lesson is compromised.

---

## 6. Coding-agent prompt templates

Use these as starting prompts in ILMUcode. Attach or reference the consolidated SDD and the relevant task brief. One agent should have one owner and one bounded scope.

### 6.1 Shared instruction for every agent

```text
You are implementing one assigned workstream for Spatial AR Logic Lab.
Read Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md first and treat it as the source of truth.
Do not reintroduce removed features or change agreed product decisions.
Work only in your assigned files/folders. Do not edit root configuration, shared contracts, or another member's files without approval from the integration lead.
Use the frozen shared TypeScript interfaces. Do not create duplicate types or recalculate circuit outputs outside the deterministic evaluator.
Do not expose API secrets in frontend code, logs, source maps, or committed files.
Keep the application usable with touch controls if camera or hand tracking fails.
Write or update tests for your module. Before finishing, run the appropriate typecheck/tests/build and report exact commands and results. Never claim a check passed if it was not run.
Return: summary, files changed, exports/contracts, test evidence, screenshots/device evidence where relevant, known limitations, and any integration request.
```

### 6.2 Member 1 prompt — Product design and frontend

```text
Own Figma design and the mobile-first React UI for Spatial AR Logic Lab.
Complete the SDD Section 5 Figma deliverables: verify Figma MCP availability, create/reuse the correct project without overwriting unrelated work, design the required frames, create reusable tokens/components, connect the clickable user journey, and provide a real Figma URL only if the file exists.
Implement Home, Laboratory Selection, setup states, gesture tutorial UI, Settings, main HUD/objective card, Build/Test bottom sheet, floating AI tutor UI, completion screen, and error states.
Use the approved hybrid futuristic-minimal visual direction and the camera-first portrait layout. Do not implement 3D meshes, gesture inference, circuit computation, or provider calls. Consume shared typed props/events. Provide responsive screenshots and verify all labels have EN/BM copy.
```

### 6.3 Member 2 prompt — 3D scene and spatial interaction

```text
Own the Three.js/React Three Fiber circuit scene and 3D manipulation layer.
Implement a desk-style camera-relative board, procedural AND/XOR gates, sockets, signal traces, inputs/LED visual state, component staging area, snap preview, placement feedback, and dedicated perimeter handle.
Selecting a component in the inventory spawns a 3D object in staging; the user must manipulate that 3D object into the correct socket. Support component pinch/drag/rotation and workspace-handle move/rotation through the shared scene interaction API. Implement touch/pointer input using the same scene controller.
Do not implement MediaPipe or own the authoritative circuit evaluator. Consume circuit state from the logic contract. Include deterministic hit-target priority, cancellation, transform clamping, disposal, and low-end rendering behavior. First make all behavior testable by mouse/touch before integrating hand input.
```

### 6.4 Member 3 prompt — Camera and hand tracking

```text
Own the camera lifecycle and MediaPipe hand input pipeline.
Implement rear-camera startup, permission/error/interruption handling, clean track shutdown, one-hand tracking, inference throttling, GPU delegate attempt with supported fallback, pinch hysteresis, pinch midpoint, confidence gating, smoothing, wrist orientation/quaternion delta, hand reticle observations, and tracking-loss recovery.
Emit normalized hand interaction frames through the frozen interface. Do not import or mutate Three.js scene objects. Coordinate camera coordinate transforms and front-camera mirror behavior with Member 2. Provide deterministic test fixtures for landmark sequences and manual test instructions for at least one real phone. Ensure touch interaction is not disabled when tracking is absent.
```

### 6.5 Member 4 prompt — Logic, learning, AI/Worker, tests

```text
Own deterministic digital-logic evaluation, guided lesson progression, session metrics, and the ILMU GLM 5.3 Worker integration.
Implement and exhaustively test Y = (A AND B) XOR B for all four A/B combinations. Implement the two required guided input challenges and placement objective conditions. The LLM must never calculate outputs, validate placements, or advance progress.
Implement the typed tutor endpoint, confirm the exact hackathon endpoint/model identifier from the environment, keep secrets server-side, allowlist the upstream origin, validate payload and output size/schema, add timeout/error handling and appropriate abuse controls, and return bilingual tutor explanations with local fallback behavior.
Create integration tests for evaluator, objective flow, request validation, provider failure, and end-to-end lesson completion. Coordinate tutor UI props with Member 1; do not build the UI panel itself.
```

### 6.6 Integration lead prompt

```text
You are the technical integration lead for the four-member Spatial AR Logic Lab team.
Own the source-of-truth repository, dependency resolution, package lock, Vite/Cloudflare/Wrangler configuration, tsconfig, root app composition, shared types, Zustand boundaries, CI scripts, branch/PR rules, preview deployment, and release checklist.
Before parallel work, create minimal typed stubs and INTEGRATION_CONTRACTS.md. Resolve a peer-compatible dependency set and commit the lockfile. Review each module against the SDD before merging. Run typecheck, unit tests, production build, and smoke tests after every integration checkpoint. Keep main buildable. Do not silently rewrite another member's module; request a focused fix from its owner. Maintain a live blocker list and cut stretch scope early if needed.
```

---

## 7. Seven-day execution and integration schedule

Workstreams run in parallel, but dependencies determine merge order. The day-by-day plan below expands the SDD roadmap into member-specific deliverables.

### Day 1 — Design lock, contracts, scaffold, camera shell

| Owner | Work |
|---|---|
| Member 1 | Verify Figma MCP, create file, design main AR screen first, derive tokens, then Home/Lab Selection/tutorial/settings/error frames; prototype primary path |
| Member 2 | Create R3F scene shell, coordinate axes/camera conventions, placeholder desk-style board, staging area and interaction API stubs |
| Member 3 | Verify target phone camera/browser, implement camera service shell, permission states, MediaPipe feasibility spike and tracking status contract |
| Member 4 | Implement evaluator tests and lesson schema; verify ILMU endpoint/model ID and draft tutor request/response contract; scaffold Worker stub |
| Integration lead | Create repo, lock dependency versions after peer checks, add app shell, shared types, Zustand boundaries, Vite/Cloudflare config, CI/build scripts and first HTTPS preview |

**Day 1 gate:** Figma direction exists (or documented fallback); app builds and deploys; camera path works or presents a graceful fallback; shared contracts are frozen; no uncertain API/model ID is hard-coded.

### Day 2 — Circuit scene and deterministic logic

| Owner | Work |
|---|---|
| Member 1 | Implement Home, Laboratory Selection, navigation and responsive base styles |
| Member 2 | Procedural board, sockets, AND/XOR gate meshes, traces, input/LED visual components, perimeter handle geometry |
| Member 3 | Complete camera lifecycle and MediaPipe load/probe; verify inference on target phone; implement normalized pointer output |
| Member 4 | Finish evaluator, all-four-case truth table tests, objective state machine, metric definitions |
| Integration lead | Integrate scene and evaluator; keep state flow pure and typed; deploy Day 2 preview |

**Day 2 gate:** Logic output is correct for all inputs; circuit scene renders on target phone; touch/pointer testing harness can spawn/select objects.

### Day 3 — Touch-first end-to-end guided lesson

| Owner | Work |
|---|---|
| Member 1 | Main HUD, objective card, Build/Test bottom sheet, component inventory UI, completion summary |
| Member 2 | Component spawn, touch drag, socket raycast, snap preview, correct/incorrect release, perimeter-handle touch manipulation |
| Member 3 | Pinch state machine, hysteresis, filters, hand reticle; keep hand input behind a feature flag until scene integration |
| Member 4 | Connect objectives to placement events; build required test cases, output/truth table data contract and session metrics |
| Integration lead | Integrate complete touch lesson on preview URL; add browser-level smoke flow |

**Day 3 gate:** A tester can complete the entire lesson with touch/mouse. This is the most important fallback milestone and must not slip.

### Day 4 — Hand-driven spatial manipulation

| Owner | Work |
|---|---|
| Member 1 | Add selected/grabbed/snap-preview/success states and refine bottom sheet/AI bubble positioning |
| Member 2 | Connect hand interaction frames to component/workspace hit testing, scene raycasts and transforms; tune transform clamps |
| Member 3 | Connect pinch-to-grab, drag mapping, wrist rotation, loss/reacquisition and camera-mirror handling on a real device |
| Member 4 | Add placement and gesture event test coverage; prepare contextual mistake objects for tutor |
| Integration lead | Pair-test on device; merge only after touch flow remains intact; deploy preview |

**Day 4 gate:** Pinch/drag, wrist rotation and workspace perimeter-handle manipulation work on at least one actual target phone, or a clearly documented reduced gesture fallback is approved. No hand-tracking failure may corrupt placement state.

### Day 5 — Tutorial, AI tutor, settings, bilingual copy

| Owner | Work |
|---|---|
| Member 1 | Gesture tutorial screens, free cube playground UI, floating AI panel, Settings, language and font-size preferences |
| Member 2 | Tutorial cube scene; visual polish for placement, traces, LEDs, workspace handle and camera-relative desk composition |
| Member 3 | Finish tutorial gesture detection, calibration sensitivity presets, tracking help and graceful touch switch |
| Member 4 | Worker tutor endpoint, ILMU integration, response validation, timeouts, fallback text, bilingual prompts, request/response tests |
| Integration lead | Connect tutor UI/API and first-entry tutorial persistence; verify production secrets and no client leakage |

**Day 5 gate:** First-time/returning tutorial flows work. AI can explain actual supplied circuit state in EN and BM. AI outages do not block the lesson.

### Day 6 — Hardening and visual fidelity; feature freeze

| Owner | Work |
|---|---|
| Member 1 | Compare all screens with Figma; responsive, safe-area, readable text, error states and Clean Demo Mode |
| Member 2 | Performance, rendering quality, geometry/material disposal, context-loss recovery and hit-target tuning |
| Member 3 | Test lighting/background/hand distance, inference throttling, lifecycle pause/resume and loss recovery |
| Member 4 | Full regression tests for circuit, scoring, tutor validation and error/failure paths; review AI prompt behavior |
| Integration lead | Device/browser matrix, CI/release automation, production preview, dependency audit and scope freeze |

**Day 6 gate:** All core acceptance criteria pass on the available test devices. Two-hand scaling remains excluded unless everything else is stable.

### Day 7 — Release, demo rehearsal, contingency

All members:
- Freeze features. Only fix bugs, performance blockers, and demo-critical polish.
- Run typecheck, tests, production build and production smoke test.
- Verify HTTPS camera permission, secrets, CORS/origin policy, tutor timeout/fallback, and touch fallback.
- Test the complete journey on the demo phone.
- Rehearse the script: Home → Start Lab → tutorial → AND placement → XOR placement → test inputs → AI explanation → completion.
- Prepare a no-hand-tracking contingency using touch controls.
- Record tested browsers/devices and known limitations.

**Day 7 release gate:** Production URL works, core lesson can be completed by touch, gesture path has been tested or its limitations are disclosed, AI failure is graceful, and the presentation is rehearsed.

---

## 8. Daily integration gates and stop/go decisions

| Gate | Required evidence | If it fails |
|---|---|---|
| G1 — End Day 1 | Build + HTTPS preview + shared contracts + Figma handoff | Cut visual extras; resolve scaffold/contracts before features |
| G2 — End Day 2 | Correct evaluator + scene renders | Simplify geometry, keep procedural assets low-poly |
| G3 — End Day 3 | Full touch lesson works | Stop new UI features; focus all available effort on lesson completion |
| G4 — End Day 4 | Hand manipulation works on real phone | Reduce hand gestures to stable pinch/drag; keep rotation through touch if necessary and disclose it |
| G5 — End Day 5 | Tutorial and AI endpoint integrated | Use local tutor content if upstream/model integration is blocked |
| G6 — End Day 6 | Responsive device-tested release candidate | Remove stretch goals and freeze design changes |
| G7 — Day 7 | Production demo rehearsed | Use touch-first contingency; no risky last-minute refactors |

---

## 9. Token and model usage strategy

The team reports 700 million code tokens per member. That is an unusually large allowance, but it should be treated as capacity for iteration and review—not as a target to consume and not as a reason to make the application larger.

Recommended use:

1. Ask the model to read only the consolidated SDD sections relevant to the task, plus the shared contracts. Keep project context current rather than repeatedly pasting every source document.
2. Generate a small implementation plan before code for each non-trivial task. Require the agent to list files it intends to change.
3. Implement in bounded modules and ask for tests alongside code.
4. Use a separate review pass: ask another member/agent to inspect correctness, edge cases, mobile behavior, security, and deviations from the SDD.
5. Use the model for debugging from exact compiler/test/browser logs, not speculative rewrites.
6. Ask for concise change reports and preserve decisions in `DECISIONS.md`.
7. Track actual allocation/reset/throughput behavior in ILMUcode; do not assume the team's quotas are pooled or transferable unless the platform confirms that.
8. Keep prompts efficient. More generated code is not better if it increases integration and debugging cost.

**Quality loop:** Plan → implement a small slice → typecheck/test → review diff → browser/device verify → merge → update contracts/docs.

---

## 10. Testing ownership matrix

| Test area | Primary owner | Supporting owner |
|---|---|---|
| Home/navigation/tutorial/settings UI | Member 1 | Integration lead |
| Figma fidelity and responsive layout | Member 1 | All members review their screens |
| R3F scene rendering and disposal | Member 2 | Integration lead |
| Component snapping and workspace transform | Member 2 | Member 3 |
| Camera permissions/lifecycle | Member 3 | Member 1 |
| Pinch, wrist rotation, tracking loss | Member 3 | Member 2 |
| Circuit evaluator/truth table | Member 4 | Member 2 |
| Guided lesson progression/metrics | Member 4 | Member 1 |
| Tutor API security/failure handling | Member 4 | Integration lead |
| Full lesson end-to-end | Integration lead | All members |
| Production deployment and release | Integration lead | Member 4 |

### Minimum automated tests

- Four circuit truth-table combinations.
- Placement compatibility and invalid-target handling.
- Objective progression cannot advance on invalid placement.
- Placement attempt denominator and score semantics.
- Gesture hysteresis, cancellation, loss, and reacquisition using synthetic landmark fixtures.
- Camera service stops media tracks on exit/unmount.
- Tutor endpoint rejects malformed/oversized requests and unsupported intent/language.
- Tutor upstream timeout/failure returns a controlled fallback error.
- Client does not include provider credentials.
- UI smoke path: Home → Lab Selection → tutorial/skip → lab → Build → Test → completion.

### Manual device checks

- Camera permission granted/denied/interrupted.
- Rear camera and front camera if enabled.
- Tracking under bright, dim, and cluttered backgrounds.
- Component drag, wrist rotation, workspace handle movement.
- Tracking lost while holding a component; verify no accidental snap or lost object.
- Bottom sheet and floating AI panel do not cover active target or overflow viewport.
- Portrait, landscape, safe areas, dynamic browser chrome.
- Touch-only completion with camera/tracking unavailable.

---

## 11. Dependency and integration risk register

| Risk | Owner | Mitigation |
|---|---|---|
| Figma MCP unavailable in ILMUcode | Member 1 | Produce annotated design handoff; never fabricate Figma deliverables |
| Shared filesystem conflicts between agents | Integration lead | Separate branches/worktrees and strict file ownership |
| React/R3F/Three peer mismatch | Integration lead | Resolve one compatible version set first; lock package file |
| MediaPipe slow/inconsistent on Safari | Member 3 | Real-device spike early; degrade to touch; lower inference resolution/rate |
| Hand-to-world coordinate mismatch | Members 2 + 3 | Freeze normalized pointer and scene raycasting contract; calibrate together |
| Gesture collision (component vs board) | Members 2 + 3 | Dedicated perimeter handle; target priority and clear hover feedback |
| AI endpoint/model ID uncertain | Member 4 | Verify from hackathon credentials on Day 1; local fallback content |
| LLM returns incorrect explanation | Member 4 | Supply deterministic facts; restrict prompt; never use model output as logic state |
| Worker rate abuse / endpoint exposure | Member 4 + integration lead | Endpoint allowlist, request limits, size limits, timeout, origin policy, secrets |
| Scope growth | All; integration lead arbitrates | Feature freeze Day 6; two-hand scale and all optional polish are cut first |
| 3D/GPU memory pressure | Member 2 | Reuse geometry/materials, dispose resources, cap DPR and complexity |
| Demo camera/tracking failure | Member 3 | Touch-first demo path and rehearsed fallback |

---

## 12. Definition of a successful team handoff

Before submission, the team should have:

- A live production app URL over HTTPS.
- A repository with clean source history and committed lockfile.
- Figma file/prototype URL and handoff notes if Figma MCP worked; otherwise annotated design specification.
- `INTEGRATION_CONTRACTS.md` and `DECISIONS.md`.
- Updated consolidated SDD only for approved implementation deviations.
- `TECH_STACK.md` with exact installed dependency versions and verified peer compatibility.
- Automated test output and manual device matrix.
- `.dev.vars.example` with placeholders only and secret setup instructions.
- A short demo script and a list of known limitations.
- Clear disclosure that the board is camera-relative rather than world-anchored.

---

## 13. One-minute demo script

1. Open the Home screen and show the three clear actions.
2. Tap Start Lab and enter Digital Logic Lab.
3. Show the brief gesture tutorial: detect hand, pinch, move, rotate, and use the perimeter handle; show touch fallback.
4. Enter the lesson. Select AND from the inventory; show the gate spawning beside the board.
5. Pinch and move the gate into the highlighted socket; rotate it and release to snap.
6. Repeat for XOR.
7. Switch to Test and demonstrate A=0, B=1 producing AND=0 and final output=1, with the LED/truth table updating.
8. Ask the floating AI tutor why the LED is on; show a short contextual explanation.
9. Complete the second required test case and show the summary.
10. If hand tracking is unreliable at the venue, switch immediately to touch without changing the rest of the demo.

---

## Final instruction to the team

Deliver the smallest complete version of the product described in the Consolidated Master SDD. Keep the architecture and ownership boundaries clear, integrate continuously, and protect the touch-first end-to-end lesson. Use the large model allocation to improve implementation quality, review, and testing—not to expand the seven-day scope.
