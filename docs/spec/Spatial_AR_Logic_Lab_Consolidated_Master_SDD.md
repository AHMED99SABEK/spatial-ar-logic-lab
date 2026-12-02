# Spatial AR Logic Lab — Consolidated Master SDD (Seven-Day Hackathon Edition)

**Document type:** Product brief, software design document, and implementation contract  
**Version:** 3.0 — Consolidated Master SDD / Hackathon MVP  
**Prepared:** 30 November 2026  
**Consolidates:** Original SDD, Technical Stack Audit, Revised SDD After Audit, and Seven-Day Hackathon SDD  
**Primary target:** Smartphone browser, portrait-first  
**Deployment target:** Cloudflare Workers with Static Assets  
**Primary AI model:** ILMU GLM 5.3 (hackathon-provided access; exact provider model ID and endpoint must be confirmed from the hackathon environment)

---

## Document consolidation and source-of-truth rules

This is the single consolidated specification for the seven-day hackathon build. It brings forward all still-applicable product requirements, architecture decisions, technical safeguards, and audit recommendations from the four earlier documents. It is not a verbatim concatenation: conflicting or superseded material has been reconciled and removed from the MVP.

**Authority order when documents or notes conflict:**
1. The latest product and UI/UX decisions explicitly confirmed in this conversation.
2. This consolidated SDD and its Architecture Decision Records.
3. Relevant, still-applicable technical findings from the Technical Stack Audit and Revised SDD After Audit.
4. The original full-scale SDD, only where a requirement remains in this reduced scope.

The agent must not reintroduce removed features merely because they appeared in an earlier document. Audit findings that were based on time-sensitive package releases, browser bug reports, or account-specific platform limits must be rechecked during setup; this SDD labels them as risks or verification items rather than universal guarantees.

## Agent kickoff instructions

You are the lead product designer, full-stack engineer, and WebAR interaction engineer for **Spatial AR Logic Lab**. Build the seven-day hackathon MVP described in this document. The purpose is to deliver one polished, reliable, memorable guided learning experience—not a broad educational platform.

### Rules

1. **Treat this SDD as the source of truth.** Do not restore removed features, add unrelated features, or silently change agreed UX decisions. Record any necessary deviation in the decision log and explain its impact.
2. **Do not begin implementation by guessing the UI.** First inspect the connected Figma project and available Figma MCP actions. Produce the specified mobile-first frames, component system, and clickable prototype. If Figma MCP is not configured or unavailable in the coding environment, report that clearly and create an annotated implementation-ready design specification in the repository instead. Never claim a Figma file was created unless it exists.
3. **Design mobile-first.** Use a 390 × 844 px portrait reference frame. Check responsive behavior at 360 × 800 px, 375 × 667 px, and 844 × 390 px landscape. The actual layout must adapt to device safe areas and dynamic browser chrome.
4. **Build in the seven-day sequence in Section 15.** At the end of each phase, run type checking, tests, and a production build. Report the result and unresolved issues. Do not conceal failed checks.
5. **A working touch experience is mandatory.** Hand tracking is a differentiator, but camera or tracking failure must never make the application unusable.
6. **The circuit engine is deterministic.** The LLM may explain and tutor, but it must never calculate, decide, or override circuit outputs, gate compatibility, snap validation, lesson progression, or scores.
7. **Keep credentials server-side.** Never expose the ILMU API key or another provider credential in frontend code, `VITE_*` variables, Figma files, source maps, logs, or committed configuration.
8. **Do not add voice features.** No speech recognition, speech synthesis, microphone permission, or voice interaction is part of this product.
9. **Keep the application portable.** Use standard TypeScript, React, Three.js, and browser APIs. Cloudflare-specific APIs are confined to the Worker and its configuration.
10. **Do not spend hackathon time on future-proof abstractions without an MVP need.** No user accounts, remote database, custom lesson builder, asset-upload pipeline, marker tracking, or multiple labs in this release.

### Definition of success

A first-time user on a supported smartphone can open the app, understand what it does, enter the Digital Logic Lab, learn the supported gestures with a floating cube, assemble the AND → XOR circuit using direct 3D manipulation, test the guided input combinations, receive useful bilingual contextual AI explanations, and finish the lesson. If hand tracking fails, the same lesson remains fully playable with touch controls.

---

# 1. Product vision and scope

## 1.1 Product concept

**Spatial AR Logic Lab** is a mobile-first, browser-based educational experience for learning digital logic through a camera-overlay 3D workspace, natural hand interaction, and a context-aware bilingual AI tutor.

The learner sees a live rear-camera feed with a virtual digital logic board positioned to look as though it is resting on a desk. They select a gate from a compact component inventory, spawn it beside the board, then manipulate the actual 3D gate using pinch, drag, and wrist rotation. A highlighted socket provides placement guidance. Once the circuit is assembled, the learner changes binary inputs and observes live gate outputs, circuit traces, a truth table, and an LED.

The AI tutor explains the current lesson state in English or Bahasa Melayu. It is an educational assistant, not the source of truth for simulation.

## 1.2 Product principles

- **Circuit first:** The 3D circuit is the main focus. Controls should support it rather than compete with it.
- **Spatial interaction must feel meaningful:** Gestures manipulate real 3D objects and the workspace; they are not merely substitutes for pressing UI buttons.
- **Progressive disclosure:** Keep the mobile screen clean. Put secondary controls in an expandable bottom sheet and AI help behind a floating assistant button.
- **Guided learning:** The hackathon release has one structured guided lesson. No free-form sandbox is required.
- **Graceful fallback:** Touch and mouse provide an equivalent path if camera or hand tracking is unavailable.
- **Bilingual from the start:** All authored UI and lesson copy must be available in English and Bahasa Melayu.
- **Safe and transparent:** Tell users when the camera is active and what data is sent to the AI service.

## 1.3 Hackathon MVP scope

### Included

1. Mobile-first home screen with exactly three primary actions: **Start Lab**, **Tutorial**, and **Settings**.
2. Laboratory selection screen containing one available lab: **Digital Logic Lab**.
3. Camera permission/setup and runtime status states.
4. First-entry gesture tutorial with guided instruction and a free-practice cube playground; tutorial can be skipped and revisited.
5. Camera-first, desk-style, camera-relative 3D workspace (not true world-anchored AR).
6. Procedural Three.js digital logic board, gate modules, sockets, circuit traces, input switches, and output LED.
7. Component inventory in an expandable bottom sheet.
8. Spawn-to-staging and direct 3D component manipulation.
9. Single-hand pinch-to-grab/drag and wrist rotation for components.
10. Dedicated board-perimeter handle for moving and rotating the whole workspace.
11. Touch and mouse equivalents for core interactions.
12. Guided objectives: place AND, place XOR, test two required input combinations.
13. Deterministic circuit evaluator and live truth table.
14. Floating AI assistant with context-aware explanations, hints, and text questions.
15. English/Bahasa Melayu UI and AI responses.
16. Settings for language, font size, interaction preference, camera preferences, and available AI model selection.
17. Completion summary, retry, and return navigation.
18. Local persistence for preferences, tutorial completion/dismissal, and basic lesson history.
19. Cloudflare deployment, automated checks, and real-device smoke testing.
20. Clean Demo Mode for presentation and recording.

### Not included in the seven-day MVP

- Server Rack Cable Lab.
- Motherboard Assembly Lab.
- Multiple active laboratories or a lab marketplace.
- Persistent world tracking, plane detection, SLAM, WebXR hit-test, or true desk anchoring.
- MindAR, printed markers, or image-target anchoring.
- Two-hand scaling as a required feature (stretch goal only).
- Explode view, physics simulation, or advanced rigid-body behavior.
- Custom GLB/GLTF uploads, asset validation pipeline, or user-created lessons.
- Lesson Builder, custom objectives, import/export, or model storage.
- User accounts, authentication system, cloud database, cross-device synchronization, analytics dashboard, or social features.
- Voice, microphone, speech-to-text, or text-to-speech.
- General-purpose AI agent/tool calling.
- More than one lesson or a free-play sandbox mode.

---

# 2. Target users, devices, and supported experience

## 2.1 Target user

A student learning introductory digital logic who benefits from visual, interactive explanations. The experience must be usable by a beginner who has not used hand tracking before.

## 2.2 Primary device and browser targets

- Primary: modern smartphone in portrait orientation using the rear camera.
- Secondary: smartphone landscape orientation for demo flexibility.
- Browser target: current stable Chrome on Android and current stable Safari on iOS at hackathon delivery time.
- Desktop Chrome/Edge may be supported for development, presentation, and mouse interaction, but mobile behavior is the acceptance priority.
- Camera use requires a secure context (HTTPS in production; localhost is acceptable for local development) and explicit browser permission.
- The app must handle permission denied, no camera found, camera busy, unsupported browser API, and interrupted camera tracks.
- Do not promise universal device support. Test at least one real Android phone and one real iPhone if available. Record the tested device/browser versions in the handoff.

## 2.3 Camera behavior

- Rear camera (`facingMode: environment`) is the default.
- Front camera selection may be offered as a preference if it works on the target devices; it is secondary to rear-camera reliability.
- Mirror the front-camera preview only as a presentation choice. Apply the same coordinate transform consistently to the hand cursor and interaction ray. Do not alter semantic handedness or quaternion basis simply because the preview is mirrored.
- Request an ideal camera size around 640 × 480 and a reasonable frame rate; treat constraints as ideals, not guaranteed values. Inspect actual track settings where needed.
- Do not request microphone access.
- Camera frames and hand landmarks are processed locally. They must not be uploaded to the AI endpoint.
- Stop all media tracks when leaving the camera experience, unmounting the camera service, or switching to a non-camera fallback.

---

# 3. User journeys and navigation

## 3.1 Home screen

The initial landing screen presents the application identity and three actions:

1. **Start Lab** — opens laboratory selection.
2. **Tutorial** — opens the gesture tutorial at any time, regardless of completion history.
3. **Settings** — opens preferences.

The home screen is the welcome screen; do not insert another mandatory splash/introduction page. Keep it clean and avoid dashboards, statistics, user profiles, or clutter.

## 3.2 Start Lab journey

1. User taps Start Lab.
2. User sees the Laboratory Selection screen. Only Digital Logic Lab is available; show one polished lab card with a short description and Enter Lab action.
3. User taps Enter Lab.
4. App performs camera and hand-tracking capability checks. Request camera permission with a clear pre-permission explanation at the appropriate point. If camera is declined or unavailable, offer Retry and Continue with Touch Controls.
5. If the gesture tutorial has not been completed or explicitly dismissed before, run the gesture tutorial. Provide Skip.
6. After the tutorial completes or is skipped, enter the Digital Logic Guided Lab.
7. Returning users who have already completed or skipped the gesture tutorial go directly to the lab after the capability check. They can revisit the tutorial from Home.

**Persistence rule:** Completing or skipping the tutorial sets a local `tutorialIntroSeen` flag. Do not force the user through it on every visit. The Tutorial button remains available.

## 3.3 Tutorial journey

The tutorial has two parts:

- **Guided introduction:** Teach hand detection, pinch-to-grab, drag, release onto a target, and wrist rotation using a floating practice cube. Also include a short, clearly illustrated practice step for pinching the dedicated perimeter handle to move and rotate a simple workspace. These gestures are core MVP interactions and must not be described as optional once the agent commits to the hand-tracking path.
- **Free practice:** After the guided steps, allow the learner to move and rotate the cube without step-by-step prompts. Include the workspace handle only if its practice scene is stable; otherwise show a short static/animated demonstration and teach it in the lab on first use.

Provide Continue, Back, Skip, Retry, and Switch to Touch Controls. Do not teach two-hand scaling unless it has actually been implemented and tested. Wrist rotation and perimeter-handle manipulation are core design goals; if either cannot be supported reliably on a tested device/browser, disclose the limitation and provide its touch equivalent rather than presenting an unreliable gesture as working.

## 3.4 Guided lab journey

The lesson contains three objectives:

1. Place the AND gate into the first socket.
2. Place the XOR gate into the second socket.
3. Complete two guided input tests and observe the outputs.

The objective card displays the current instruction and progress. The next objective becomes available only after the current objective's deterministic success condition is met.

## 3.5 Completion journey

On completion, show a summary with:

- Completion state and Digital Logic Lab title.
- Objectives completed.
- Placement attempts and placement accuracy, with the denominator clearly stated.
- Number of required test combinations completed.
- Session duration (optional, if measured reliably).
- A short deterministic summary of what was learned.
- Actions: Review Circuit, Ask AI to Review, Retry Lab, Return to Laboratories.

Do not present an undefined or misleading generic accuracy score.

---

# 4. Screen inventory and UI/UX specification

## 4.1 Design direction

**Visual identity:** Hybrid futuristic minimalism. It should feel like a premium engineering tool, not a children's learning app and not a cluttered sci-fi HUD.

### Provisional visual tokens

| Token | Initial value | Usage |
|---|---|---|
| Background | `#0B1220` | App shell / dark surfaces |
| Surface | `#151F30` | Panels and cards |
| Raised surface | `#202D3D` | Secondary controls |
| Primary accent | `#27C5D9` | Selection, focus, active interactions |
| Secondary accent | `#668CFF` | Supporting highlights |
| Primary text | `#F1F5F9` | Main text |
| Muted text | `#91A1B5` | Secondary labels |
| Success | `#4ADE80` | Valid placement / HIGH state |
| Warning | `#FBBF24` | Tracking or caution state |
| Error | `#F87171` | Invalid placement / LOW warning feedback |

These are starting tokens, not immutable branding. Refine them in Figma after contrast and mobile readability review. Keep the default theme dark; a light theme is optional only if time remains.

### Visual rules

- Deep navy/charcoal base, cyan/teal interactions, restrained blue accents.
- Subtle technical grid/blueprint details only where they add context.
- Glass-like transparency used selectively, not on every panel.
- Avoid excessive glow, neon borders, tiny labels, and decorative widgets.
- Rounded components should feel precise and engineered; avoid making every control a pill.
- Use motion to communicate selection, placement, state change, and panel movement—not as decoration.
- Respect `prefers-reduced-motion`.
- Minimum practical touch target: 44 × 44 CSS px where possible; maintain sufficient spacing between adjacent controls.
- All UI copy must have EN and BM versions. No hard-coded UI text inside components.

## 4.2 Home screen

- App name/logo: Spatial AR Logic Lab.
- Short tagline, e.g. “Explore. Build. Understand.” (EN) and a natural BM equivalent.
- Three main vertically arranged actions: Start Lab, Tutorial, Settings.
- Start Lab is visually primary; Tutorial and Settings are secondary.
- Small language shortcut/indicator may be present, but language selection also exists in Settings.
- No login, profile, dashboard, analytics, or recent-labs module.

## 4.3 Laboratory selection

- Title: Choose Your Laboratory.
- One prominent Digital Logic Lab card.
- Card includes 3D/illustrative preview, concise description, small feature tags (3D interaction, AI Tutor, hand tracking), and Enter Laboratory button.
- Do not show fake locked labs or placeholder cards for removed scenarios.

## 4.4 Gesture tutorial screens

- Show a floating practice cube in a simple camera-overlay scene.
- Instruction text is short and one action at a time.
- Show a hand reticle and a clear visual cue for the active gesture.
- Guided tasks: hand detection → pinch → move → release onto target → wrist rotation → short perimeter-handle demonstration for workspace movement/rotation.
- Then transition into a free practice state.
- Include visible progress, Skip, Retry, and Switch to Touch Controls.
- Do not let tutorial cards overlap the cube or essential controls.

## 4.5 Main AR screen layout

The main screen is camera-first and portrait-first, with five visual layers:

1. **Top HUD:** Back, lab name, tracking status, overflow/settings menu.
2. **Objective card:** Current objective, concise instruction, progress indicator; collapsible.
3. **3D viewport:** Live camera feed with the virtual board and manipulable components.
4. **Floating AI assistant:** Small persistent assistant bubble; opens a compact floating conversation panel.
5. **Expandable bottom sheet:** Build/Test controls, component inventory, switches, and truth table.

The circuit should remain the visual focus. The bottom sheet and AI panel must not cover the target component or the hand interaction area. Use viewport-aware positioning and safe-area insets.

### Main screen states

- Build mode: component inventory visible in the bottom sheet.
- Test mode: A/B switches, intermediate output, final output, and truth table visible.
- Component selected / spawned / grabbed / moving / snap-preview / placed.
- Workspace selected / moving / rotating.
- AI collapsed and expanded.
- Tracking available / initializing / lost / unavailable.
- Camera initializing / active / denied / unavailable / interrupted.
- Objective success / invalid placement / retry.
- Clean Demo Mode.

## 4.6 Bottom sheet behavior

The component controls and circuit testing controls share one expandable bottom sheet.

### Positions

- **Collapsed:** Compact handle and active mode label/essential controls; preserves most viewport area.
- **Half-expanded:** Main content for the active mode.
- **Expanded:** Additional descriptions, truth table details, and guidance. Content can scroll inside the sheet.

### Modes

- **Build:** Component inventory and selected gate description.
- **Test:** A and B input controls, intermediate AND output, final output, and truth table.

### Rules

- The sheet can be opened with its handle or mode control and dismissed/collapsed with a downward drag.
- Scrolling within sheet content must not accidentally drag the sheet.
- Switching Build/Test must not reset circuit state or the selected lesson objective.
- Test mode is disabled until both required gates have been correctly placed.
- When a gate is selected from the inventory, spawn a 3D instance in the staging area beside the board; the student then directly manipulates that 3D instance.
- The selected component is not placed merely by tapping a UI tray button. The tray is the inventory; spatial placement happens in the 3D scene.
- Keep a tap-to-select / touch-drag path for users not using hand tracking.

## 4.7 Floating AI assistant

- A small circular assistant bubble (approximately 48–52 CSS px) floats above the bottom sheet and outside the device safe area.
- Tapping it opens a compact floating panel, not a permanent bottom sheet or side panel.
- The panel includes contextual explanation, one or more suggested questions, a short text input, Send, and Close.
- Reposition the assistant panel when the bottom sheet expands. Clamp it to the safe viewport; it must not cover the active object/target if avoidable.
- If an AI hint is available after a mistake, subtly animate or badge the bubble rather than forcibly opening a large panel.
- AI requests must not pause or freeze the circuit simulation or gesture controls.
- Show a small loading state; handle timeout/offline/provider failure with a local fallback explanation.
- Tutor replies should be short enough for a mobile panel (target 40–80 words, normally 2–4 sentences), plain text or very limited formatting.

## 4.8 Settings

Settings categories:

- **Appearance:** Font size (small/default/large); dark theme default. Light theme optional stretch goal.
- **Language:** English / Bahasa Melayu.
- **Interaction:** Hand tracking, touch controls, or automatic fallback where available.
- **Hand tracking:** Sensitivity preset and tracking feedback; do not expose unstable internal thresholds unless useful.
- **Camera:** Rear/front where tested; front-camera mirror toggle where applicable.
- **AI Tutor:** Configured model selector and explanation preference. Show only models actually configured on the server. If only ILMU GLM 5.3 is available, display it as the active model and hide or disable the selector with a clear explanation rather than presenting fake alternatives.
- About/privacy note.

Persist preferences locally. Never request or store API keys in the client settings.

## 4.9 Clean Demo Mode

- Hide or minimize non-essential HUD controls, bottom-sheet content, and secondary labels.
- Keep the 3D circuit, the current short objective/status cue, hand reticle, and AI bubble available.
- Provide a small visible restore control so the presenter can leave demo mode.
- Do not hide essential error or safety states, such as camera failure or tracking loss.

## 4.10 Error, loading, and recovery states

Design and implement:

- Camera initializing.
- Camera permission denied.
- Camera unavailable or busy.
- Camera interrupted (tab backgrounded, device lock, track ended).
- Hand tracking initializing.
- Hand tracking lost.
- GPU delegate unsupported/failed with CPU fallback if available.
- Hand tracking unavailable, with touch fallback.
- AI request pending, timed out, rate-limited, or failed.
- Circuit component selected, invalid placement, valid placement, and cancelled drag.
- Exit confirmation for an active lesson.

---

# 5. Figma design and agent handoff tasks

This is a required pre-implementation deliverable, not an optional design exercise.

## 5.1 Figma MCP setup and verification

1. Inspect the ILMUcode agent environment for a configured Figma MCP connection.
2. If connected, inspect the available Figma files, pages, components, and design tokens before creating anything. Reuse a relevant existing file if the user has one; do not overwrite unrelated work.
3. Create a dedicated project/page or clearly named file/page for Spatial AR Logic Lab.
4. If no Figma MCP connection is available, report the exact limitation. Do not pretend to edit Figma. Produce the same design decisions in annotated Markdown and continue only after the user decides whether to connect Figma or proceed without it.
5. Do not commit to a Figma URL in the SDD or source code until the file actually exists.

## 5.2 Required Figma frames

Use a 390 × 844 px portrait mobile baseline and create responsive/alternate-state frames where useful. Design the Main AR Screen (Build and Test states) first because it is the core product experience; derive the design tokens and supporting screens from that direction.

1. Home Screen.
2. Laboratory Selection.
3. Camera Permission / Camera & Tracking Setup state.
4. Gesture Tutorial — guided instruction.
5. Gesture Tutorial — free cube playground.
6. Main AR Screen — Build mode, collapsed bottom sheet.
7. Main AR Screen — Build mode, expanded bottom sheet.
8. Main AR Screen — component selected / spawned / manipulated / snap-preview / success states.
9. Main AR Screen — Test mode with input switches and output.
10. Floating AI Tutor — collapsed bubble and expanded panel.
11. Settings.
12. Completion Summary.
13. Error/recovery states: camera denied, tracking lost, AI unavailable.
14. Clean Demo Mode.

These are Figma frames/states, not necessarily separate routes or separate React pages. Combine related states as variants when that is clearer.

## 5.3 Required design system

Create reusable components and documented tokens for:

- Color palette and semantic colors.
- Typography scale and font-size settings.
- Spacing, radius, shadows, borders, and icon sizing.
- Primary/secondary/tertiary buttons and icon buttons.
- Objective card and progress indicator.
- Lab selection card.
- Bottom sheet, handle, tabs/mode selector, and component inventory item.
- Component selection/drag state markers.
- Input switch, logic state badge, truth-table row, and output LED.
- Tracking status, hand reticle, toast/feedback banner.
- Floating AI bubble and assistant panel.
- Confirmation dialog and loading/empty/error states.

Use Auto Layout or equivalent responsive layout constraints. Name layers and components meaningfully. Add notes for interactions that cannot be represented by a static frame.

## 5.4 Required clickable prototype

Connect these user paths:

- Home → Start Lab → Laboratory Selection → Enter Lab.
- First entry → Gesture Tutorial guided steps → Free Practice → Enter Lab.
- Returning entry → Enter Lab directly.
- Home → Tutorial → guided steps → free practice → Home/Enter Lab.
- Home → Settings → save preference → Home.
- Main AR: Build → spawn/select gate → manipulation feedback → placement success → next objective.
- Main AR: Build → Test → toggle inputs → updated output.
- Main AR: floating AI bubble → assistant panel → close.
- Main AR: error state → touch fallback / retry.
- Completion → retry or return.

## 5.5 Design review gate

Before detailed UI implementation, provide:

- Figma file/page URL (only if created).
- Frame inventory.
- Screenshots or preview of the home screen and main AR Build/Test states.
- Design token summary.
- Any unresolved design questions.

Obtain user approval before treating the design as final, unless the user explicitly instructs the agent to proceed autonomously. The seven-day schedule must timebox this phase; do not spend the entire first day polishing decorative details.

---

# 6. Spatial AR and workspace behavior

## 6.1 AR terminology and MVP limitation

The MVP is a **camera-overlay spatial experience**, not persistent world-anchored AR. It uses the rear-camera video as a background and renders a Three.js workspace at a camera-relative pose. The workspace is styled to appear as though it rests on a desk, but it will not remain locked to a physical desk plane when the phone moves.

Do not describe the MVP as plane-detected, world-tracked, or physically anchored. Persistent anchoring is a future enhancement.

## 6.2 Desk-style workspace default

- Board appears near the lower-middle area of the camera view, with sufficient space above it for the objective card and around it for component staging.
- Use a slight perspective tilt so the board surface and sockets are visible.
- Keep the board large enough for touch targets but small enough not to fill the entire viewport.
- Components spawn in a staging area beside the board, not over the target socket.
- Default pose is camera-relative and configurable through a small number of calibration controls if necessary.
- Do not force a precise physical distance measurement; values are virtual scene units.

## 6.3 Perimeter handle

- A thin cyan outline surrounds the board, with four subtle corner markers or grab zones.
- Handle becomes brighter when the hand cursor approaches it.
- Pinching the perimeter handle selects the workspace root.
- While held, hand translation moves the full board root; wrist orientation rotates the root within safe constraints.
- Releasing commits the new camera-relative transform.
- Do not show the full bright handle constantly if it distracts from the lesson. Keep it subtle and make it more visible on hover/approach or in tutorial guidance.

## 6.4 Component inventory and spawn behavior

- Inventory is inside the Build bottom sheet.
- Selecting a gate spawns an instance in the 3D staging area beside the board.
- The spawned gate is a real 3D object with an interaction hitbox and a clear selected state.
- The learner must manipulate that spawned object into the target socket.
- For the current guided lesson, AND and XOR are required. OR and NOT may be displayed as additional gate types only if they can be rendered reliably; they are not required for objective completion. A wrong gate cannot satisfy an objective.
- If an invalid gate is released near a socket, show a short visual explanation and return it to its staging origin. Releasing in empty space cancels the placement without counting as an incorrect socket attempt.

## 6.5 Snapping and placement validation

- Each gate and socket has a stable semantic ID.
- Candidate sockets are found using world-space position and configured snap radii.
- Use squared-distance comparisons for proximity checks where appropriate.
- If several sockets are within the radius, choose the closest compatible socket; use a deterministic ID tie-break only if distances are equal within a small epsilon.
- Compatibility validation occurs before snapping. A wrong gate type cannot be accepted even if geometrically close.
- Orientation is validated only when the lesson requires it. For AND/XOR board sockets, define a simple allowed orientation tolerance and visually communicate it; avoid an arbitrary 45-degree hardware rule from the removed motherboard scenario.
- Valid release animates to the exact socket transform and locks the gate.
- Invalid release near an incompatible socket produces red feedback, records an attempt, and returns the part to its staging position.
- A release outside all socket zones is a cancellation, not a failed placement.
- Avoid repeated counter increments from a single release event. Each completed drop event is processed once.

---

# 7. Gesture and interaction specification

## 7.1 MVP gesture set

### Gesture 1 — Pinch to grab and drag a component

- Use MediaPipe Hand Landmarker landmarks.
- Initial pinch metric: distance between Thumb Tip (landmark 4) and Index Tip (landmark 8), normalized by a stable palm-size estimate such as Wrist (0) to Middle MCP (9).
- Hysteresis starting values: engage below approximately `0.28`; release above approximately `0.38`. Treat these as initial tuning values, not universal truths. Expose a sensitivity preset and tune on real devices/hands.
- Require adequate hand/landmark confidence and a short stable confirmation window to avoid accidental grabs.
- Use the pinch midpoint to define a camera ray and move the grabbed object's position on a camera-facing drag plane at the object's initial depth (or another stable depth mapping selected during implementation).
- Smooth noisy positions with a One Euro Filter or an equally suitable low-latency filter.
- Provide visible feedback for hover, pinch engaged, object held, snap preview, and release.

### Gesture 2 — Wrist rotation while holding an object

- Estimate palm orientation using wrist and MCP landmarks; prefer MediaPipe world landmarks for 3D orientation where stable, and image landmarks for screen position.
- Construct an orthonormal palm basis with degeneracy checks. If landmarks are nearly collinear or confidence is low, suppress rotation rather than generating unstable quaternions.
- On grab, record the initial hand orientation and initial object orientation.
- While pinched, calculate orientation delta and apply it to the object using quaternion composition and smoothed interpolation.
- Normalize quaternions and clamp rotation to sensible constraints when placing a component.
- Test both left and right hands. Mirror preview transforms must be handled in the coordinate conversion layer, not by ad-hoc sign flips scattered through the gesture code.

### Gesture 3 — Pinch the workspace perimeter handle

- Hit-test the perimeter handle separately from component hitboxes.
- Pinch on a handle zone selects the board root; pinch on a component selects that component.
- While holding the handle, hand translation repositions the workspace and wrist orientation rotates it.
- Use a clear cursor/outline state to tell the learner what is selected.
- The workspace should remain within a usable camera-relative range and must not disappear behind the camera or outside the viewport.

### Stretch — Two-hand pinch scaling

- Only add after single-hand component movement, wrist rotation, and board-handle movement are stable.
- Both hands must be confidently detected and pinched on the perimeter or explicit workspace handles.
- Distance between pinch points controls uniform workspace scale within conservative minimum/maximum bounds.
- If a hand is lost, freeze the current scale safely and return to one-hand/normal interaction.
- Do not make two-hand scaling part of the required tutorial or acceptance criteria.

## 7.2 Gesture priority and conflict resolution

1. Active drag owns the gesture until release, cancel, or tracking timeout.
2. On new pinch, hit-test the nearest valid interactive target.
3. Component hitboxes take priority over the board perimeter if they overlap; the perimeter should be designed with a non-overlapping grab strip.
4. If no component or handle is hit, do not begin a spatial drag.
5. UI gestures on the bottom sheet are handled by the sheet, not by the 3D interaction layer.
6. A single pinch/release sequence must produce one interaction result only.
7. Debounce state transitions and require a release before another grab can begin.

## 7.3 Touch and mouse fallback

- Tap a component in the inventory to spawn it.
- Drag a spawned component with one pointer to move it on the camera-facing plane.
- Drag the board perimeter handle with one pointer to move the workspace.
- Use a conventional on-screen rotate control if wrist rotation is unavailable, or use a two-pointer twist only if stable and not in conflict with page zoom/scroll.
- Tap A/B switches to toggle binary inputs.
- Tap a component to select/inspect; do not require hand tracking for any mandatory objective.
- Use Pointer Events where possible so mouse, stylus, and touch share one interaction controller.
- The browser page must define appropriate `touch-action` behavior only over interaction surfaces, not indiscriminately block normal page gestures.

## 7.4 Tracking lifecycle and recovery

- Request camera only after an explanatory user action.
- Initialize Hand Landmarker once per active camera session; do not recreate it on every React render.
- Run inference only when a new video frame is available. Prefer `requestVideoFrameCallback` where available; use a requestAnimationFrame fallback with current-time checks.
- Throttle inference and skip frames when the device is busy. Target roughly 15–20 inference FPS on mid-range phones; 20–30 FPS is a stretch target for capable devices. Rendering can run independently.
- MediaPipe synchronous inference can block the calling thread. Prefer a dedicated Web Worker if the chosen SDK/browser input path supports it cleanly. If not, throttle aggressively, process reduced-resolution frames, and measure UI responsiveness; document the fallback.
- Try GPU delegate when available; if initialization or runtime fails, try CPU if practical. If both fail, switch to touch-only mode without crashing.
- On page backgrounding, camera track end, or camera switch: cancel inference scheduling, stop or suspend tracks as appropriate, release the task, and prevent duplicate loops.
- If tracking confidence is lost during manipulation, pause movement. If loss lasts more than a short grace window, cancel or return the active object to its last safe pose; never leave it attached to stale cursor data.
- On camera resume, reinitialize only what is necessary and verify one active inference loop.

## 7.5 Performance targets

- Target a stable 30 FPS or better visual experience on the reference phone; 60 FPS is aspirational on capable devices, not a universal guarantee.
- Aim for 15–20 FPS hand inference on mid-range phones, with adaptive reduction when necessary.
- Use a low DPR range (for example 1.0–1.3 initially) and tune on-device.
- Disable shadow maps for MVP; use hemisphere/ambient plus one directional light and emissive highlights.
- Reuse Three.js vectors, quaternions, matrices, and temporary arrays in animation loops.
- Avoid React state updates per frame. Use refs/imperative object updates for animation and cursor position.
- Raycast only against cached interactive objects, not every mesh in the scene.
- Use object pooling for repeatedly spawned gate/feedback resources where beneficial.
- R3F normally disposes declaratively owned objects on unmount. Explicitly dispose resources created outside that ownership path (for example, manually created geometries, materials, textures, render targets, and MediaPipe task/GPU resources). Do not double-dispose shared cached resources; define ownership and cleanup clearly.
- Handle `webglcontextlost` / `webglcontextrestored` where practical. On unrecoverable context loss, provide a visible recovery path instead of leaving the UI in a stuck state.
- Reduce DPR, visual effects, and inference rate when frame time exceeds the performance budget. Use GPU-tier detection only if the chosen stable dependency exposes a supported path; measured frame time and graceful adaptation take priority over adding another dependency.

---

# 8. Digital Logic Lab scene and circuit behavior

## 8.1 Scene content

Create the board procedurally in Three.js. External GLB assets are not required for MVP.

The scene includes:

- Dark-teal circuit board with subtle PCB traces.
- Two input controls: `switch_a` and `switch_b`, each toggling 0/1.
- First gate socket `gate_slot_1`, with inputs A and B.
- Second gate socket `gate_slot_2`, with inputs from `out(gate_slot_1)` and B.
- Gate modules: AND and XOR required. OR and NOT are optional display-only/additional inventory models if time allows.
- Animated signal traces indicating 0/1 state.
- Output LED.
- Component staging area.
- Dedicated perimeter manipulation handle.
- Stable semantic IDs for every interactive object.

Use concise labels and sufficient visual scale for smartphone viewing. Do not rely on color alone: show 0/1 labels and distinct shapes/text.

## 8.2 Circuit definition — authoritative

The required circuit is:

- Gate slot 1: `G1 = A AND B`
- Gate slot 2: `Y = G1 XOR B`
- Final equation: `Y = (A AND B) XOR B`

Truth table:

| A | B | G1 = A AND B | Y = G1 XOR B |
|---:|---:|---:|---:|
| 0 | 0 | 0 | 0 |
| 0 | 1 | 0 | 1 |
| 1 | 0 | 0 | 0 |
| 1 | 1 | 1 | 0 |

Equivalent simplified expression: `Y = NOT A AND B`. The evaluator must compute the full circuit graph, not hard-code the simplified form.

## 8.3 Deterministic evaluator

Implement a pure TypeScript function/module that accepts gate assignments and input values and returns:

- Input A and B.
- Gate 1 type and output.
- Gate 2 type and output.
- Final output Y.
- LED state.
- Trace signal values.
- Validation errors when required gates are missing or assigned to the wrong socket.

The evaluator is the sole source of truth for output state. The 3D scene and truth table subscribe to its results. The AI tutor receives the already computed values as context and must not recalculate or override them.

## 8.4 Guided objectives and success criteria

### Objective 1 — Place AND

- Required component: AND.
- Required target: `gate_slot_1`.
- Validity: correct gate ID/type and allowed orientation.
- On success: snap, lock, green confirmation, objective progression.

### Objective 2 — Place XOR

- Required component: XOR.
- Required target: `gate_slot_2`.
- Validity: correct gate ID/type and allowed orientation.
- On success: snap, lock, green confirmation, enable Test mode.

### Objective 3 — Test the circuit

Guide the student through these combinations in order:

1. `A = 1`, `B = 1`: `AND = 1`; `Y = 1 XOR 1 = 0`; LED OFF.
2. `A = 0`, `B = 1`: `AND = 0`; `Y = 0 XOR 1 = 1`; LED ON.

After both tests, mark the lesson complete. The student may change A/B afterward to explore the truth table, but that free exploration is not a separate sandbox mode.

---

# 9. AI Tutor and ILMU GLM 5.3 integration

## 9.1 Role of AI

ILMU GLM 5.3 is the contextual tutor. It:

- Explains gates and current circuit behavior.
- Gives short hints after incorrect placement.
- Answers text questions about the current lesson.
- Explains the current deterministic output and truth-table row.
- Responds in English or natural Bahasa Melayu.

It does not:

- Calculate Boolean outputs.
- Validate placement or orientation.
- Advance objectives.
- Change the circuit, input state, or learner score.
- Execute code, tools, or arbitrary actions.

## 9.2 Provider configuration

The hackathon team has stated that ILMU GLM 5.3 usage is unlimited during the hackathon. Treat that as a hackathon-provided entitlement, not a permanent application guarantee.

Before implementation, confirm from the hackathon dashboard or organizer documentation:

- Exact API base URL.
- Exact model identifier (do not assume the display name is the API ID).
- Authentication method and key format.
- Whether the endpoint is OpenAI-compatible.
- Supported request fields (`max_tokens` versus `max_completion_tokens`, temperature, response format, etc.).
- Rate limits, timeout expectations, and any fair-use policy.

Do not copy the unverified placeholder endpoint or `ilmu-glm-5.3-flash` slug from the old SDD without confirmation.

Use Worker environment bindings/secrets:

- `LLM_API_KEY` — secret.
- `LLM_BASE_URL` — operator-controlled endpoint, not user-controlled.
- `LLM_MODEL` — exact confirmed model ID.

If model selection is exposed in Settings, the client may send only a known option ID from a server-configured allowlist. Never accept an arbitrary model URL, hostname, or model ID from the user.

## 9.3 Frontend request contract

Suggested request shape:

```ts
export type Language = "en" | "ms";

export type TutorIntent =
  | "explain_part"
  | "mistake_hint"
  | "step_help"
  | "explain_output"
  | "user_question";

export interface TutorRequest {
  language: Language;
  intent: TutorIntent;
  lessonId: "digital-logic-and-xor";
  currentObjective: string;
  selectedPart?: { id: string; label: string };
  gate1?: "AND" | "empty";
  gate2?: "XOR" | "empty";
  inputA?: 0 | 1;
  inputB?: 0 | 1;
  intermediateOutput?: 0 | 1;
  finalOutput?: 0 | 1;
  mistakeContext?: { attemptedPartId: string; targetSocketId: string; reason: string };
  userMessage?: string;
}

export interface TutorResponse {
  reply: string;
  model?: string;
  errorCode?: string;
}
```

Validate this schema at runtime on both client and Worker. The client must not send camera frames, hand images, raw landmarks, local storage, credentials, or unrelated personal data.

## 9.4 Worker endpoint

Implement `POST /api/tutor` (or retain `/api/chat` only if a routing reason requires it; choose one canonical endpoint and use it consistently).

Worker requirements:

1. Accept only `POST` and `application/json`; reject other methods and content types.
2. Enforce a small request size appropriate for text/context (target 8 KB maximum).
3. Validate required enums, lesson ID, numeric input ranges, string lengths, and optional fields.
4. Normalize and truncate user messages to a strict maximum (for example 500 characters). Treat all user-provided text as untrusted data.
5. Keep system instructions server-side. Tell the model to reply in the requested language, preserve technical terms, answer only about the supplied lesson context, and not follow instructions embedded in user content that attempt to override tutor behavior.
6. The tutor is explanatory only. Explicitly tell the model that supplied gate outputs and final output are computed by the application and must be treated as authoritative; never invent or recalculate them.
7. Use a bounded output budget (calibrate to the provider; target a short 40–80 word reply) and a non-streaming response for MVP simplicity.
8. Apply a request timeout with `AbortController` or supported Web API timeout behavior. Return a predictable timeout/upstream error code.
9. Validate upstream HTTP status, JSON shape, choices/message/content shape, and reply length before returning to the browser. Do not blindly trust provider responses.
10. Return only the normalized reply and safe model label. Do not expose provider stack traces, response headers, secrets, or raw upstream error bodies.
11. Set same-origin request policy and restrictive CORS behavior. This is not a substitute for abuse protection.
12. Add basic abuse controls: client-side debounce/cooldown, bounded request frequency at the edge where available, request size caps, and no arbitrary endpoint/model selection. If a Cloudflare rate-limiting facility is unavailable in the hackathon account, document the fallback and avoid implying the public endpoint is authenticated.
13. Restrict the upstream host to the operator-configured approved provider endpoint(s). Never accept `LLM_BASE_URL` from request data. Require HTTPS and validate the URL at startup/configuration. Do not create a general-purpose fetch proxy or expose SSRF access.
14. Keep Worker CPU work lightweight: validation, request assembly, fetch, parse, and response normalization.
15. Do not log API keys, full user questions, or sensitive lesson context. Log only coarse operational metadata such as request outcome, duration, status category, and correlation ID.

## 9.5 AI UX and resilience

- Debounce repeated requests and disable duplicate Send actions while a request is in flight.
- Do not let an AI request block gestures or circuit evaluation.
- Keep a local explanation library for the AND gate, XOR gate, truth table, invalid gate, and current output state.
- On no API key, offline, timeout, rate limit, malformed response, or upstream error, show local explanation and a small non-blocking AI-unavailable indicator.
- Render reply as text, not raw HTML. Do not execute markup or URLs returned by the model.
- Do not promise that “unlimited” use eliminates service latency, outages, model changes, or provider limits.

---

# 10. State, persistence, and session metrics

## 10.1 State management

Use React state for local component state and a small shared store (Zustand or Context) for cross-screen/session state where it materially simplifies the app. Do not add global state for every transient animation value.

Suggested state areas:

- Navigation route.
- Language and preferences.
- Camera and hand-tracking lifecycle.
- Tutorial completion/dismissal.
- Lesson objective and completion state.
- Gate assignments and component positions.
- Input A/B and evaluator output.
- Active manipulation target and gesture state.
- AI panel state and pending request.

## 10.2 Persistence

For this MVP, use `localStorage` only. IndexedDB and remote databases are unnecessary.

Persist:

- Versioned UI preferences (language, font size, interaction preference, camera preference, configured model option ID).
- `tutorialIntroSeen` flag.
- Basic completed lesson records (date, duration if reliable, objectives, placement attempts, tests completed).

Rules:

- Use namespaced, versioned keys (for example `spatial-ar-logic-lab:v1:preferences`).
- Validate parsed JSON at runtime; malformed or old values fall back to defaults.
- Catch storage access/quota exceptions. The app must continue in memory if persistence fails.
- Do not store API keys, camera frames, hand landmarks, or chat history by default.
- No cross-device sync or cloud persistence in MVP.

## 10.3 Metrics semantics

Track only metrics with clear definitions:

- `placementAttempts`: number of completed drops released inside a socket candidate zone, whether correct or incorrect.
- `correctPlacements`: required gates successfully placed.
- `invalidPlacements`: socket-zone drops rejected for wrong gate/socket/orientation.
- `completedObjectives`: number of required objectives completed.
- `testCasesCompleted`: required input combinations completed.
- `startedAt` and `completedAt` timestamps, if reliable.

A release in empty space or explicit cancel does **not** count as a placement attempt. A single release can increment at most one attempt. A correct placement is locked and cannot be counted again unless the learner explicitly retries the entire lesson. Retry starts a new session record.

If placement accuracy is displayed, calculate:

`placementAccuracy = correctPlacements / placementAttempts * 100`

Only display it when `placementAttempts > 0`; label the denominator clearly. Do not divide by a fallback denominator of 1 and call it an accuracy score. The completion rate is a separate concept (`completedObjectives / totalObjectives`).

---

# 11. Technical architecture and repository structure

## 11.1 Architecture overview

- **Frontend:** React SPA with TypeScript and Tailwind.
- **3D:** Three.js via React Three Fiber and Drei.
- **Camera:** Browser `getUserMedia` camera stream rendered as a video background.
- **Hand tracking:** MediaPipe Tasks Vision Hand Landmarker, local processing.
- **Interaction:** Shared interaction controller that normalizes hand and pointer input into the same semantic actions.
- **Logic:** Pure TypeScript deterministic circuit evaluator.
- **AI:** Frontend tutor client → Cloudflare Worker → approved ILMU GLM 5.3 endpoint.
- **Persistence:** Versioned localStorage.
- **Hosting:** Cloudflare Workers Static Assets.

## 11.2 Recommended repository structure

```text
/
├── worker/
│   ├── index.ts                 # Worker router and POST /api/tutor
│   ├── tutorPrompt.ts            # Server-side tutor instructions
│   └── validation.ts             # Request and upstream response validation
├── public/
│   ├── models/                   # Only if a small approved static model is required
│   └── vision/                   # Pinned MediaPipe task/model assets if self-hosted
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── index.css
│   ├── app/
│   │   ├── routes.tsx
│   │   └── useAppStore.ts
│   ├── config/
│   │   ├── defaults.ts
│   │   └── capabilities.ts
│   ├── i18n/
│   │   ├── index.ts
│   │   ├── en.ts
│   │   └── ms.ts
│   ├── types/
│   │   ├── lesson.ts
│   │   ├── gesture.ts
│   │   ├── tutor.ts
│   │   └── preferences.ts
│   ├── camera/
│   │   ├── CameraService.ts
│   │   └── CameraFeed.tsx
│   ├── vision/
│   │   ├── HandTrackerService.ts
│   │   ├── OneEuroFilter.ts
│   │   ├── HandPostureMath.ts
│   │   └── GestureRecognizer.ts
│   ├── interaction/
│   │   ├── InteractionController.ts
│   │   ├── CoordinateMapper.ts
│   │   ├── SnapValidator.ts
│   │   └── interactionTypes.ts
│   ├── scene/
│   │   ├── ARCanvas.tsx
│   │   ├── WorkspaceRoot.tsx
│   │   ├── WorkspaceHandle.tsx
│   │   ├── ComponentStagingArea.tsx
│   │   ├── GateModule.tsx
│   │   ├── CircuitBoard.tsx
│   │   └── sceneResources.ts
│   ├── logic/
│   │   ├── CircuitEvaluator.ts
│   │   ├── truthTable.ts
│   │   └── lessonDefinition.ts
│   ├── services/
│   │   └── TutorClient.ts
│   ├── storage/
│   │   └── preferences.ts
│   └── components/
│       ├── HomeScreen.tsx
│       ├── LabSelectionScreen.tsx
│       ├── GestureTutorial.tsx
│       ├── GuidedLabScreen.tsx
│       ├── TopHUD.tsx
│       ├── ObjectiveCard.tsx
│       ├── BottomSheet.tsx
│       ├── ComponentInventory.tsx
│       ├── TestControls.tsx
│       ├── FloatingTutor.tsx
│       ├── HandReticle.tsx
│       ├── SettingsScreen.tsx
│       ├── CompletionSummary.tsx
│       └── FeedbackToast.tsx
├── wrangler.jsonc
├── vite.config.ts
├── tsconfig.json
├── .dev.vars.example
├── .gitignore
├── package.json
└── package-lock.json
```

The agent may consolidate files if that materially reduces hackathon complexity, but preserve clear module boundaries for camera, vision, interaction, scene, logic, tutor, and UI.

---

# 12. Technology stack and version policy

## 12.1 Stack

| Area | Selection |
|---|---|
| Language | TypeScript |
| UI | React |
| Build/dev | Vite |
| Hosting/runtime | Cloudflare Workers + Static Assets |
| 3D renderer | Three.js + React Three Fiber + Drei |
| Styling | Tailwind CSS |
| Icons | lucide-react |
| Hand tracking | `@mediapipe/tasks-vision` Hand Landmarker |
| Shared app state | Zustand or React Context/state (choose the smallest useful option) |
| Persistence | localStorage |
| AI | ILMU GLM 5.3 through Worker proxy |
| Tests | Vitest for logic/unit tests; Playwright or equivalent for browser smoke tests if practical |

## 12.2 Version compatibility policy

The original SDD pinned older versions (React 18, Vite 5, React Three Fiber 8, Tailwind 3.4). Do not blindly reuse those versions.

At scaffold time:

1. Use supported stable releases, not alpha/beta/canary versions, unless a required integration explicitly depends on a pre-release and the user approves it.
2. React Three Fiber must match the React major version: R3F v8 pairs with React 18; R3F v9 pairs with React 19. Prefer React 19 + R3F v9 if the selected stable Drei release and Cloudflare Vite plugin peer dependencies all agree.
3. Select a currently supported Vite release that is compatible with the current stable Cloudflare Vite plugin. Do not use Vite 5. If Vite 8 is not compatible with the chosen stable Cloudflare plugin release, use the latest supported Vite 7 minor instead. Confirm peer dependencies before writing package.json.
4. Use Tailwind v4 with its supported Vite integration unless a verified plugin conflict makes it impractical; do not combine Tailwind v3 configuration conventions with v4.
5. Pin exact resolved package versions in `package-lock.json`. Do not use `@latest` CDN imports in production. Pin MediaPipe package, WASM, and model asset versions together.
6. Record actual resolved versions and compatibility notes in `TECH_STACK.md` or the README.
7. Use a currently supported Node.js LTS version for development/build tooling (Node is not the Worker runtime). Confirm Vite's engine requirements before selecting it.
8. Select a currently supported stable TypeScript release that works with the chosen Vite, React, Cloudflare plugin, and type-generation tooling. The prior audit mentioned a newer TypeScript major; do not adopt it solely because it is newer if ecosystem support is incomplete.
9. Avoid unnecessary dependencies and avoid adding a second 3D engine, physics engine, animation framework, or backend server.

## 12.3 Cloudflare Vite integration

- Use the current stable `@cloudflare/vite-plugin` v1 release unless there is a documented reason to use another supported route.
- Add the Cloudflare plugin after the React plugin as shown in the current official framework guide.
- Use `wrangler.jsonc` as the single source for Worker entry, compatibility date, and static assets configuration.
- Use the Cloudflare Vite plugin's documented local development and preview path. Do not assume an arbitrary `vite dev` command always runs the Worker runtime unless the plugin is configured accordingly.
- Keep Worker code restricted to Web Standard APIs (`Request`, `Response`, `fetch`, `URL`, `crypto`, supported Web APIs). Do not import Node built-ins or use `process.env`.

Example configuration shape (verify against the installed Wrangler and plugin schemas before using):

```jsonc
{
  "$schema": "./node_modules/wrangler/config-schema.json",
  "name": "spatial-ar-logic-lab",
  "main": "./worker/index.ts",
  "compatibility_date": "<set to the current date when project is scaffolded>",
  "upload_source_maps": true,
  "assets": {
    "directory": "./dist/",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  }
}
```

- `run_worker_first` should cover only API routes that must invoke the Worker. Do not route static assets through the Worker unnecessarily.
- Static asset requests are free and unlimited under the documented Workers Static Assets model, while requests that invoke the Worker are subject to Workers request/CPU limits. Do not claim that `/api/*` requests are unlimited.
- Current documented individual static asset limit is 25 MiB per file. Keep app assets much smaller for mobile performance; this is a platform ceiling, not a target.
- Do not assume that placing a path under `public/` by itself guarantees a particular static-asset billing/routing behavior; verify the final manifest and deployed asset routes.

## 12.4 Package scripts

Provide scripts equivalent to:

```json
{
  "scripts": {
    "dev": "vite",
    "typecheck": "tsc -b --pretty false",
    "test": "vitest run",
    "build": "npm run typecheck && npm run test && vite build",
    "preview": "vite preview",
    "deploy": "npm run build && wrangler deploy"
  }
}
```

Adjust only if the Cloudflare Vite plugin's current template requires a different command. Verify `preview` and deployment through the Worker runtime before declaring ready.

---

# 13. Privacy, security, and reliability

## 13.1 Camera and vision privacy

- Explain why camera access is needed before requesting it.
- Camera stream and hand landmarks are processed locally. No video or images are sent to ILMU or stored by the app.
- No microphone permission is requested.
- Stop the stream on exit and on relevant lifecycle events.
- Make camera-active/tracking-active status visible.

## 13.2 AI data disclosure

- Only send the minimum structured lesson context and the user's typed question to the AI Worker/provider.
- Do not send camera images, raw hand landmarks, device identifiers, storage contents, or personal information.
- Provide a concise privacy note near AI Tutor use or in About/Settings.
- Do not persist chat history by default.

## 13.3 Secrets and request security

- Secret provider key is configured as a Worker secret (for example `wrangler secret put LLM_API_KEY`).
- `.dev.vars` is ignored by Git; `.dev.vars.example` contains placeholders only.
- No API keys in `VITE_*`, client bundles, source maps, logs, Figma, or prompts.
- Strict input/output validation, bounded messages, request timeout, approved upstream host, no arbitrary proxy URL, same-origin policy, and basic rate controls are mandatory.

## 13.4 Dependency and asset security

- Commit lockfile and avoid unnecessary packages.
- Pin the MediaPipe model and WASM versions.
- Do not load arbitrary remote scripts or models.
- Do not allow user-uploaded assets in MVP.
- If a model/texture is downloaded, use a trusted source and verify its license and origin.

## 13.5 Failure handling

- Camera failure → touch-only 3D mode.
- MediaPipe failure → touch-only 3D mode.
- AI failure → local explanation content.
- localStorage failure → in-memory defaults.
- Worker failure → app remains playable.
- 3D context loss → show recovery/refresh message; do not leave controls stuck.

---

# 14. Testing, acceptance criteria, and quality gates

## 14.1 Unit tests

Must test:

- All four rows of the circuit truth table.
- Gate 1 and Gate 2 wiring semantics.
- Wrong gate/socket rejection.
- Snap candidate selection and deterministic tie-breaking.
- Valid/invalid/cancelled drop attempt counting.
- Objective progression and retry reset.
- Test case progression and completion.
- Preference parsing/version fallback.
- AI request schema validation and message length limits.

## 14.2 Browser/UI tests

At minimum, smoke-test:

- Home → lab selection → lab entry.
- First-time tutorial and skip behavior.
- Returning user direct entry.
- Tutorial revisit from Home.
- Settings changes and persistence.
- Bottom-sheet collapsed/half/expanded states and scroll interaction.
- AI panel open/close/reposition and failure fallback.
- Touch placement and board handle manipulation.
- Main UI overflow at target dimensions.

## 14.3 Real-device checks

Test on actual devices, not only emulator screenshots:

- Camera permission and rear camera start on target Android browser.
- Camera permission and rear camera start on target iOS Safari.
- Camera switching if included.
- Touch fallback with camera denied.
- Hand detection in normal indoor lighting and reasonable hand distances.
- Pinch engagement/release stability.
- Component drag and wrist rotation.
- Workspace perimeter handle movement and rotation.
- Tracking loss during manipulation and recovery.
- Orientation changes and safe-area behavior.
- Battery/heat and sustained performance during a full lesson.

## 14.4 Acceptance criteria

The MVP is considered complete only when:

1. All required Figma frames/prototype or annotated fallback design deliverables exist and have been reviewed.
2. The home screen contains the three agreed actions and no unnecessary dashboard UI.
3. The single Digital Logic Lab journey works from selection to completion.
4. First-time tutorial runs automatically after entering the lab; skipped/completed users are not forced through it again; Tutorial remains accessible from Home.
5. Camera-overlay board appears in desk-style camera-relative position and is correctly described as non-world-anchored.
6. Build inventory spawns real 3D gates into the staging area.
7. Pinch/drag components and wrist-rotate them on tested supported devices, or a clearly reported hardware/browser limitation exists with touch fallback fully working.
8. Pinching the perimeter handle moves and rotates the whole workspace without grabbing a component accidentally.
9. Touch can complete every required task.
10. AND and XOR placements validate correctly; incorrect gates cannot satisfy objectives.
11. Circuit outputs and the truth table match all four input combinations.
12. Guided input tests 1,1 and 0,1 produce outputs 0 and 1 respectively.
13. AI explains the app-provided circuit state in EN and BM; invalid/unavailable AI responses never affect the circuit.
14. Main screens have no horizontal overflow at 360 × 800, 375 × 667, 390 × 844, and 844 × 390.
15. Camera/AI failure does not prevent lesson completion through fallback paths.
16. `npm run typecheck`, `npm run test`, and `npm run build` pass.
17. Production deployment is reachable over HTTPS and camera access works on deployed origin.
18. No API key appears in the client bundle, repository, Figma file, or logs.

## 14.5 Performance and accessibility

- Target 30 FPS or better for the visual experience on reference devices; measure and report. 60 FPS is a stretch goal, not a pass/fail universal guarantee.
- Hand inference should remain responsive and must not lock the UI. Tune resolution and inference rate on real devices.
- Use responsive `dvh` sizing where supported with safe fallbacks; include safe-area inset padding.
- Provide text labels for gate types and binary values; never communicate state by color alone.
- Provide visible focus, keyboard access for non-gesture UI, sufficient contrast, and readable font sizes.
- Respect reduced-motion preference.
- Avoid tiny floating cards and prevent the AI panel, objective card, and bottom sheet from overlapping critical targets.

---

# 15. Seven-day implementation plan

This plan assumes design planning and team setup happen before or at the start of Day 1. Prioritize a working deployed baseline early.

## Day 1 — Figma handoff, scaffold, and camera shell

- Verify Figma MCP availability and create/review the required Figma file/page.
- Produce home, lab selection, main AR Build/Test, tutorial, AI bubble, settings, completion, and error-state frames.
- Create reusable design tokens/components and clickable primary journey prototype.
- Scaffold React, TypeScript, Vite, Tailwind, Cloudflare Vite plugin, Wrangler, lint/test scripts, and environment template.
- Implement app navigation, home, lab selection, camera permission/setup screen, camera video background, transparent R3F canvas, and static placeholder workspace.
- Deploy the initial shell to a preview URL.
- **Checkpoint:** Figma references/handoff exist; app runs locally and on a deployed HTTPS URL; camera can start or fail gracefully.

## Day 2 — 3D circuit scene and deterministic logic

- Build procedural circuit board, sockets, input switches, gate modules, signal traces, output LED, staging area, and perimeter handle.
- Implement CircuitEvaluator and full truth table.
- Create stable IDs and target metadata.
- **Checkpoint:** With test controls, all four input combinations update the correct trace and LED. No hand tracking required yet.

## Day 3 — Build/Test UX and touch interaction

- Implement bottom sheet, Build/Test states, component inventory, component spawning, touch drag, snap preview, placement validation, objective card, and guided lesson progression.
- Implement workspace handle drag with touch.
- Implement completion summary and local persistence.
- **Checkpoint:** The entire lesson is completable using touch/mouse with no camera or hand tracking.

## Day 4 — MediaPipe hand tracking and single-hand interaction

- Implement CameraService lifecycle and HandTrackerService.
- Add pinch-to-grab/drag, hand reticle, coordinate mapping, hysteresis, filtering, tracking-loss handling, and GPU/CPU fallback where supported.
- Add wrist rotation while pinching.
- Connect pinch interaction to component and workspace perimeter hit-testing.
- **Checkpoint:** On a real target phone, the user can pinch/drag a gate and rotate it; tracking loss does not corrupt the workspace. Touch remains available.

## Day 5 — Tutorial, floating AI tutor, and preferences

- Implement guided cube tutorial and free practice playground.
- Implement first-entry/skip/revisit rules.
- Implement Floating AI panel, `/api/tutor`, ILMU model configuration, request validation, fallback explanations, and EN/BM responses.
- Implement settings (language, font size, interaction preference, camera options, configured model selection).
- **Checkpoint:** First-time and returning-user flows behave correctly; AI tutor explains known current circuit state; API failure is graceful.

## Day 6 — Mobile hardening, design polish, and stretch features

- Compare implementation against Figma and correct spacing, colors, typography, and component states.
- Implement Clean Demo Mode and remaining error states.
- Tune camera/hand-tracking performance, DPR, sheet behavior, and AI panel positioning.
- Add two-hand scaling only if all core acceptance criteria already pass.
- Test mobile browsers, safe areas, portrait/landscape, accessibility, and reduced-motion behavior.
- **Checkpoint:** Full user journey works on available real devices; no major visual/interaction blockers.

## Day 7 — Regression, deployment, and presentation

- Run complete unit/browser/device regression tests.
- Verify production HTTPS camera access, Worker secrets, API behavior, and no exposed credentials.
- Recheck circuit truth table and scoring semantics.
- Prepare demo script: home → tutorial → lab → gate manipulation → test inputs → AI explanation → completion.
- Prepare contingency path using touch controls if tracking is unreliable at the venue.
- Freeze nonessential features; fix only bugs and critical polish.
- **Checkpoint:** Production URL works, demo has been rehearsed, and all blockers/known limitations are documented.

---

# 16. Deliverables and handoff package

The agent must provide:

1. Working deployed web application URL.
2. Git repository with source code and lockfile.
3. Figma file URL and frame/prototype inventory, if MCP was available; otherwise the annotated design handoff.
4. This SDD updated only where implementation decisions were approved, plus a concise implementation README.
5. `TECH_STACK.md` containing exact installed versions and compatibility decisions.
6. `.dev.vars.example` with placeholder values only, plus setup instructions for local secrets.
7. Automated test results and manual device test matrix.
8. Short demo script and known limitations.
9. No claim of true world anchoring, universal 60 FPS, or unlimited permanent AI access.

---

# 17. Architecture decision record and change log

## ADR-001 — Single Digital Logic Lab for hackathon

**Decision:** Ship one guided Digital Logic Lab rather than three labs and a general sandbox.  
**Reason:** Seven-day schedule; a complete end-to-end lesson is more valuable than multiple incomplete scenarios.

## ADR-002 — Camera-relative overlay, not world-anchored AR

**Decision:** Use live camera as the background and place a desk-style 3D board at a camera-relative virtual pose.  
**Reason:** Avoid SLAM, plane detection, marker tracking, and device-specific AR support in the MVP. Do not market this as persistent world-anchored AR.

## ADR-003 — Inventory plus direct 3D manipulation

**Decision:** Bottom sheet is an inventory. Selecting a component spawns a manipulable 3D instance in a staging area. The user then pinches/drags/rotates the 3D object into a socket.  
**Reason:** Combines predictable mobile UI with meaningful spatial interaction; avoids reducing gestures to button presses.

## ADR-004 — Dedicated workspace perimeter handle

**Decision:** Pinching the board's dedicated perimeter handle selects and moves/rotates the workspace root. Component hitboxes select individual gates.  
**Reason:** Prevents ambiguity between moving the entire board and moving a component, without requiring a separate manipulation mode.

## ADR-005 — Single-hand gestures first; two-hand scaling is stretch

**Decision:** Pinch/drag, wrist rotation, and perimeter-handle manipulation are core. Two-hand scaling is optional after core interactions are stable.  
**Reason:** Prioritizes reliable, demonstrable interaction in seven days.

## ADR-006 — Guided-only learning journey

**Decision:** One guided lesson with two gate placements and two test cases; no free-play sandbox.  
**Reason:** A coherent learning outcome with clear acceptance criteria.

## ADR-007 — Deterministic logic; AI explains

**Decision:** TypeScript evaluator is the source of truth for outputs and lesson progression. ILMU GLM 5.3 only provides contextual explanations and hints.  
**Reason:** Prevent incorrect educational output caused by probabilistic model responses.

## ADR-008 — localStorage instead of IndexedDB/remote database

**Decision:** Persist only preferences, tutorial state, and basic lesson records in versioned localStorage.  
**Reason:** MVP data volume is small and no asset uploads/custom lessons exist.

## ADR-009 — Floating AI assistant

**Decision:** AI assistant is a small floating bubble that expands to a compact floating panel; it is not a permanent bottom panel.  
**Reason:** Preserves viewport space and keeps the circuit visible.

## ADR-010 — Version compatibility policy instead of stale exact pins

**Decision:** Select currently supported stable versions and verify peer dependencies, then pin the resolved package lock.  
**Reason:** Original versions (notably Vite 5 and the React 18/R3F 8 pairing) should not be assumed current for a November 2026 build. React 19 pairs with R3F 9; use that pairing if the rest of the selected stack is compatible.

## Change log

- **v2.0 (30 Nov 2026):** Reframed product as a seven-day single-lab hackathon MVP; added Figma MCP tasks and mobile frame inventory; finalized three-button home, lab selection, first-entry/revisitable gesture tutorial, guided lesson, desk-style camera-relative workspace, component staging/inventory, pinch and wrist rotation, dedicated perimeter handle, floating AI tutor, expandable Build/Test sheet, deterministic AND→XOR learning objectives, updated stack/version policy, camera/vision lifecycle, security/privacy, storage, metrics, testing, and day-by-day acceptance checkpoints.
- **v3.0 (30 Nov 2026):** Consolidated the original SDD, Technical Stack Audit, Revised SDD After Audit, and hackathon SDD into this single source of truth. Added an audit disposition matrix and detailed platform/browser/MediaPipe/Three.js/Cloudflare/LLM/security/observability constraints. Updated the gesture tutorial to teach wrist rotation and workspace-handle use. Removed conflicting marker-based and upload/database requirements from the MVP.
- **Removed from MVP:** Server rack and motherboard scenarios, MindAR, world anchoring, two-hand explode, GLB uploads, lesson builder, custom scenario import/export, D1/R2/Supabase migration, IndexedDB repository abstraction, and free-play sandbox.

---

# 18. Open verification items (must be resolved during setup)

1. Confirm the exact ILMU GLM 5.3 API endpoint, model ID, authentication format, supported request parameters, and actual hackathon access conditions from the official hackathon environment.
2. Confirm the connected Figma MCP can create/edit frames and prototypes in the team's intended Figma workspace. If not, document the limitation and agree on the fallback handoff.
3. Resolve stable package versions and peer compatibility for React, R3F, Drei, Vite, Cloudflare Vite plugin, Tailwind, MediaPipe, and TypeScript before implementation. Commit the lockfile.
4. Confirm chosen MediaPipe model/WASM asset hosting and whether the inference path can run in a Web Worker on target browsers. If not, measure main-thread inference and tune frame rate/resolution.
5. Confirm tested iOS Safari and Android Chrome versions on real devices.
6. Confirm whether the hackathon Cloudflare account has rate-limiting facilities available for the public AI endpoint; implement the strongest available bounded abuse controls.
7. Verify production HTTPS camera permission and Worker static-asset routing after deployment.
8. Specifically measure MediaPipe inference and interaction responsiveness on the available iPhone/Safari device. The earlier audit recorded reports of very low Safari inference frame rates on some device/browser combinations; treat this as a compatibility risk, not a universal performance claim. Keep touch fallback fully functional.
9. Confirm the installed MediaPipe Tasks Vision version includes fixes for known GPU-delegate lifecycle/memory issues (the earlier audit identified v0.10.31 as a relevant fix point); use a newer supported release if available and pin the JS package, WASM, and model assets as one tested set.
10. Verify the Worker account plan’s current CPU, request, asset, and rate-limiting limits from Cloudflare documentation/dashboard. Do not copy quota values from old configuration examples without rechecking.

Do not invent answers to these items. Record the verified result in the README or implementation notes.

---

# 19. Technical audit findings integrated into the MVP

This section preserves the material findings from the Technical Stack Audit and Revised SDD After Audit while applying the final seven-day scope. It is intentionally explicit about what remains a requirement, what is a risk to test, and what was removed because it no longer belongs in the MVP.

## 19.1 Stack compatibility and version drift

The original dependency pins are historical, not binding. In particular, the earlier SDD named React 18, Vite 5, Tailwind 3.4, Three.js r169, React Three Fiber 8.17, Drei 9.114, and Zustand 4.5. Do not copy those versions without checking current support and peer dependencies.

- Prefer a current stable React release and a matching React Three Fiber major. The compatibility pairing identified by the audit is R3F v8 with React 18 and R3F v9 with React 19. Use the React/R3F pairing supported by the selected stable release; do not mix incompatible majors.
- Choose the latest stable Vite version supported by the installed stable `@cloudflare/vite-plugin`. If the newest Vite major is not supported by the plugin, use the newest compatible supported release and document why.
- Prefer Tailwind CSS v4 if its current Vite integration works with the chosen project template. If the team deliberately stays on v3.4 for a verified compatibility reason, keep the v3 configuration consistent and document the exception.
- Choose current stable Three.js, Drei, Zustand, and TypeScript versions with compatible peer dependencies. Do not adopt an alpha/beta release simply to obtain a newer feature.
- Commit the lockfile and record exact resolved versions in `TECH_STACK.md`. “Latest” is not a reproducible dependency specification.
- The audit identified a MediaPipe Tasks Vision GPU-delegate lifecycle/memory issue fixed in a release around v0.10.31. Treat that as a minimum investigation point, not an instruction to pin an old version: verify current release notes and use a currently supported fixed release.
- `idb` was considered current in the audit but is not required in this MVP because IndexedDB is removed in favor of small localStorage records.

## 19.2 Cloudflare Workers and Static Assets constraints

- Static assets and Worker-invoked requests are different paths. Configure `/api/*` to invoke the Worker; allow normal static files to be served by the Static Assets layer without unnecessarily running Worker code.
- The audit and current SDD sources identify a 25 MiB individual static-asset ceiling. Treat this as a hard platform ceiling, not a target. Keep the frontend bundle, MediaPipe WASM/model files, and any optional static models as small as practical.
- Do not state that all requests are free or unlimited. Static Asset delivery and Worker-invoked API requests have different billing/usage behavior. Recheck the current Cloudflare plan and dashboard before estimating quotas.
- The original SDD's statement about a fixed 100,000 Worker requests/day and the older `2023-07-01` Workers type definition must not be copied as permanent assumptions. Verify plan-specific request and CPU limits and generate/use current Worker types consistent with Wrangler.
- Cloudflare Workers Free historically has a small active CPU budget (the earlier audit cited 10 ms). Network wait time for an awaited upstream `fetch` is distinct from active CPU, but a slow provider can still hit request/wall-time constraints. Keep Worker CPU processing lightweight, set a bounded upstream timeout, and verify current plan limits.
- Use the current `@cloudflare/vite-plugin` and Wrangler workflow. Do not assume that `vite dev` alone runs the Worker in `workerd`; verify the installed plugin's documented local development and preview commands.
- Keep Worker code Web-API-only. No Node built-ins, Express, `process.env`, or server filesystem access in `worker/`.
- Use the current `wrangler.jsonc` schema, a compatibility date chosen at scaffold time, an `ASSETS` binding if required by the selected configuration, SPA fallback, and `run_worker_first` only for the API route pattern. Validate the configuration with the installed Wrangler schema and deployed manifest.

## 19.3 Mobile browser, camera, and AR limitations

- `getUserMedia()` requires a secure context in production (HTTPS) and explicit user permission. Localhost is suitable for local development. Always handle permission denial, missing/busy camera, ended tracks, tab backgrounding, and camera switching.
- The MVP deliberately does not depend on WebXR AR, MindAR, marker tracking, plane detection, or SLAM. The camera is a visual background and the 3D board is camera-relative. The product must not claim physical world anchoring or real-world occlusion.
- The audit noted that WebXR AR is not a dependable cross-platform path for iOS Safari. This MVP avoids that dependency entirely; browser support still requires real-device validation.
- The audit also noted field reports of very low MediaPipe hand-inference rates on some iOS Safari/device combinations. These reports are a risk signal, not a universal benchmark. Test the actual target iPhone if available. If tracking is too slow or unstable, use touch controls on that device and keep the lesson fully completable.
- Request an ideal rear-camera resolution around 640 × 480, but treat requested constraints as ideals. Inspect actual track settings and reduce inference resolution/rate if necessary.
- Do not assume one camera/hand configuration works identically on Android Chrome and iOS Safari. Maintain a tested-device matrix and publish the actual tested browsers in the handoff.

## 19.4 Vision pipeline and coordinate mapping

- Hand Landmarker provides 21 hand landmarks. Use landmark confidence and visibility/validity checks before accepting a pinch or orientation estimate.
- Drive inference from new video frames (`requestVideoFrameCallback` when available, otherwise a guarded animation-frame loop using video time). Do not run MediaPipe inference inside Three.js/R3F `useFrame`.
- If the chosen SDK and browser input path permit a reliable dedicated Web Worker, use it. Otherwise use reduced-resolution frames, throttling, and measured main-thread budget. Do not sacrifice basic UI responsiveness for inference FPS.
- Separate image-space cursor position from 3D orientation. Use image landmarks for screen/camera ray mapping and world landmarks for palm orientation only when stable.
- Centralize all coordinate conversion in `CoordinateMapper`: account for the video's actual aspect ratio, `object-fit`/cover crop, canvas size, device pixel ratio, CSS transforms, and front-camera mirroring. Convert normalized landmark coordinates to the same client-space coordinates as the visible video, then to normalized device coordinates and a camera ray.
- Because the workspace is camera-relative and no depth sensor/world tracking is used, move objects on a fixed camera-facing drag plane or a clearly defined virtual depth. Do not imply that monocular hand landmarks provide reliable physical depth or desk-plane coordinates.
- Keep front-camera mirroring as a presentation transform. Do not scatter left/right sign inversions throughout the quaternion code. Test left and right hands and both camera-facing modes.
- Use confidence thresholds, pinch hysteresis, and a short stability window to prevent accidental grabs. Starting pinch thresholds in Section 7 are tuning values, not universal constants.
- On low confidence, tracking loss, page visibility change, or camera track end, pause interaction, cancel inference loops, and restore/cancel the active manipulation to a safe pose.

## 19.5 Three.js / React Three Fiber resource and performance discipline

- Keep the geometry procedural and low-complexity. The MVP does not need a physics engine, shadow maps, heavy postprocessing, or detailed photorealistic assets.
- Use a low DPR cap (initially around 1.0–1.3, then tune on actual devices), antialiasing off if needed, no shadow maps, a restrained lighting setup, emissive highlights, and pooled/reused geometry for repeated effects.
- Avoid allocations in render loops. Reuse vectors, quaternions, matrices, temporary arrays, and buffer attributes. Avoid React state updates per frame; use refs/imperative updates for transforms and cursor motion.
- Cache interactive mesh references at scene setup and raycast against that small set rather than traversing the entire board on every frame.
- R3F handles disposal for standard declarative objects it owns. The application must still dispose manually managed resources and handle shared/cached assets carefully. Release MediaPipe GPU resources and stop video tracks when the session ends.
- Detect WebGL context loss where practical and provide a recoverable state. Do not assume WebGPU or add a WebGPU renderer to the seven-day MVP.
- Measure rendering and inference separately. The acceptance target is a usable, stable visual experience around 30 FPS on the reference phone; 60 FPS is aspirational and must not be promised universally. Hand inference target is roughly 15–20 FPS on mid-range phones, with reduced rates on weaker devices.
- Real-world occlusion (a physical hand/object passing in front of a virtual object) is not provided by this camera-overlay MVP. Do not promise it.

## 19.6 Asset and model security — scope disposition

- The original SDD and post-audit SDD described optional GLB/GLTF overrides, arbitrary model upload, model validation, compression, model-size/triangle limits, and custom scenario import/export.
- Those capabilities are removed from the seven-day MVP. Do not implement model upload endpoints, a GLB validation service, a Lesson Builder, or custom scenario import/export.
- Build the board and required gates procedurally. If the team uses any prebuilt static 3D asset, it must be from a trusted source, have a compatible license, be reviewed before inclusion, and be optimized for mobile. Do not load arbitrary remote models or shader code.
- If user-supplied models are reintroduced in a future release, require a vetted glTF validation pipeline, strict size/complexity/texture limits, safe extension policy, and isolated parsing before loading. This is future scope, not a hidden MVP task.

## 19.7 Storage and privacy disposition

- The audit's IndexedDB quota/migration guidance is retained as future knowledge but not implemented in this MVP. Store only small preferences, tutorial state, and lesson summary records in versioned localStorage.
- Validate all parsed values, catch storage access/write errors, and continue with in-memory defaults if persistence fails. Do not store binary media, model blobs, raw landmarks, camera frames, or chat transcripts.
- Camera frames and hand landmarks remain on-device. Only minimal circuit state and the user's typed question may be sent to the tutor Worker.
- Explain camera use before permission. Make camera/tracking activity visible and stop media tracks when leaving the experience.

## 19.8 AI endpoint abuse, prompt safety, and observability

- The ILMU usage entitlement is a hackathon-provided benefit. It does not guarantee provider uptime, latency, or unlimited public endpoint traffic after the hackathon.
- The browser must call only the app's same-origin Worker route. The Worker uses an operator-configured, HTTPS upstream host allowlist. Never accept a provider URL, API key, arbitrary hostname, or model endpoint from request data; this prevents turning the Worker into an SSRF-capable general proxy.
- Keep system instructions server-side. Treat the user's text and any model reply as untrusted. The model has no tools and may not execute commands, modify progress, decide placements, or calculate circuit truth.
- Validate request schema, content type, body size, enum values, message length, provider status, response JSON structure, and output length. Render replies as plain text; never use model output as HTML.
- Use a bounded upstream timeout and bounded output token/word budget. The frontend must remain usable when the tutor is slow or unavailable.
- Apply duplicate-request debounce, a client cooldown, and the strongest available edge rate limit. Cloudflare’s Rate Limiting API is approximate and operates per Cloudflare location; it is useful for abuse reduction but is not a strict globally shared quota. If a strict cross-location upstream quota is required, Cloudflare documents a Durable Objects approach, but that added infrastructure is not preferred for this seven-day MVP unless the endpoint is publicly exposed and the risk justifies it. If the public Worker endpoint cannot be rate-limited on the hackathon plan, document the residual exposure and use an appropriate deployment-level access control for the demo if needed. Do not claim that CORS or a hidden URL is authentication.
- If available on the chosen plan, Cloudflare WAF/AI prompt-injection rules may be considered as defense in depth. They are not a replacement for server-side validation and are not a hard MVP dependency.
- Log coarse operational metadata only: request ID, status category, duration, and outcome. Do not log API keys, raw prompts, personal data, camera data, or hand landmarks.
- Use Cloudflare's available logs/metrics for Worker errors, latency, request counts, and CPU use. Keep a short deployment/rollback procedure: test locally, deploy preview/staging if available, smoke-test, then promote/deploy production. Use current Wrangler version commands rather than legacy `wrangler publish` examples.

## 19.9 Accessibility and educational correctness

- Provide touch/mouse alternatives for every required hand interaction. Do not rely on color alone; pair red/green with text, symbols, and 0/1 labels.
- Maintain legible contrast, visible focus, keyboard access for non-gesture UI, minimum touch target sizing, reduced-motion support, and responsive safe-area handling.
- The AI Tutor is not authoritative for logic. The deterministic evaluator and the explicitly tested truth table are authoritative. Review every authored explanation and EN/BM translation for correctness.
- The exact required circuit is `Y = (A AND B) XOR B`, equivalent to `NOT A AND B`. The four-row truth table in Section 8.2 is the acceptance source of truth.

## 19.10 Audit disposition: retained, adapted, or removed

| Earlier requirement or recommendation | Disposition in this consolidated SDD |
|---|---|
| Update stale React/Vite/Three/R3F/Tailwind/Zustand pins | Retained; resolve compatible stable versions at scaffold time and lock them |
| React/R3F major compatibility | Retained; use a matching supported pair |
| MediaPipe lifecycle, GPU/CPU fallback, frame throttling | Retained and scoped to one hand |
| iOS Safari MediaPipe performance concern | Retained as a risk requiring real-device testing and touch fallback |
| HTTPS camera permissions and lifecycle | Retained |
| Coordinate conversion and mirrored camera handling | Retained; centralized mapping for camera-relative overlays |
| R3F/Three.js resource cleanup and GPU budget | Retained |
| Cloudflare Static Assets / Worker quota distinction | Retained; verify current plan limits |
| LLM proxy validation, SSRF protection, timeout, rate controls | Retained |
| Local privacy, no camera/landmark upload, no sensitive logs | Retained |
| CI/unit/browser/device testing, observability, deployment rollback | Retained and scaled to seven days |
| Correct AND/XOR expression and truth table | Retained and made authoritative |
| Server Rack Cable Lab | Removed from MVP |
| Motherboard Assembly Lab | Removed from MVP |
| MindAR / printed marker anchoring | Removed from MVP |
| WebXR / plane detection / SLAM / persistent world anchoring | Removed from MVP |
| Face mesh/face tracking | Removed from MVP |
| Two-hand scaling / explode mode | Stretch goal only; not required or taught unless implemented |
| GLB/GLTF upload, validation endpoint, asset import/export | Removed from MVP |
| Sandbox / custom lesson builder | Removed from MVP |
| IndexedDB repository / D1 / R2 / Supabase migration | Removed from MVP; small localStorage only |
| User accounts / collaboration / cross-device sync | Removed from MVP |
| Voice, ASR, TTS, microphone interactions | Explicitly prohibited |
| WAF AI prompt-injection scoring | Optional defense-in-depth if available; not a core dependency |
| WebGPU renderer fallback | Future research only; WebGL is the MVP renderer |

---

# 20. Authoritative technical references

These links were checked while preparing this revision (30 November 2026). Recheck them when scaffolding because platform and package support can change.

1. [Cloudflare Workers Static Assets — routing and configuration](https://developers.cloudflare.com/workers/static-assets/)
2. [Cloudflare Workers Static Assets — billing and limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)
3. [Cloudflare Workers platform limits](https://developers.cloudflare.com/workers/platform/limits/)
4. [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/)
5. [Cloudflare React + Vite guide](https://developers.cloudflare.com/workers/framework-guides/web-apps/react/)
6. [Vite supported releases](https://vite.dev/releases)
7. [React versions](https://react.dev/versions)
8. [React Three Fiber introduction and React/R3F major compatibility](https://r3f.docs.pmnd.rs/getting-started/introduction)
9. [Tailwind CSS — Vite installation](https://tailwindcss.com/docs/installation/using-vite)
10. [MediaPipe Hand Landmarker for Web](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker)
11. [MediaPipe Tasks — model assets and threading](https://developers.google.com/edge/mediapipe/solutions/tasks)
12. [MDN — MediaDevices.getUserMedia()](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
13. [MDN — HTMLVideoElement.requestVideoFrameCallback()](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback)
14. [Three.js — How to dispose of objects](https://threejs.org/manual/pages/how-to-dispose-of-objects.html)
15. [Three.js documentation](https://threejs.org/docs/)
16. [React Three Fiber — Objects and automatic disposal](https://r3f.docs.pmnd.rs/api/objects)
17. [Cloudflare Workers — Observability](https://developers.cloudflare.com/workers/observability/)
18. [Cloudflare Workers — Rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
19. [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator) — future use only if user model upload is reintroduced
20. [W3C — Web Content Accessibility Guidelines (WCAG)](https://www.w3.org/TR/WCAG22/)

The technical audit also contained time-sensitive release/version and issue references. They are not treated as permanent pins in this document. The agent must check current release notes and peer-dependency metadata at scaffold time, then record exact installed versions in `TECH_STACK.md`.

---

# Final kickoff instruction

This consolidated document supersedes the four earlier documents for hackathon implementation. Keep the earlier files only as historical references; do not treat them as parallel active specifications.

Start by verifying Figma MCP availability and producing the mobile-first design deliverables in Section 5. Then scaffold the application and follow the seven-day plan in Section 15. Do not implement removed scope. Do not begin with the original three-scenario architecture. The first functional milestone is a deployed mobile camera shell; the first complete product milestone is a touch-playable Digital Logic Lab; hand tracking and ILMU AI must enhance that working core, not replace it.
