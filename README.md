# Spatial AR Logic Lab

A mobile-first, browser-based digital logic laboratory. Students build logic
circuits on a 3D breadboard that sits over their live camera view, move parts
with touch, mouse or a hand pinch, and get help from a bilingual
(English / Bahasa Melayu) AI tutor powered by ILMU.

Built for the ILMU Hackathon. No install or headset needed: it runs in a
phone or laptop browser.

- **Live demo (release candidate 1 build):**
  https://spatial-ar-logic-lab-rc1.spatialarlogiclab.workers.dev
- **Release candidate report:** [`docs/reports/FREE_LAB_RC1_REPORT.md`](docs/reports/FREE_LAB_RC1_REPORT.md)

## Contents

- [The problem](#the-problem)
- [Our solution](#our-solution)
- [Who it's for](#who-its-for)
- [Key features](#key-features)
- [Screenshots](#screenshots)
- [Proof of real-user testing](#proof-of-real-user-testing)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [ILMU AI integration](#ilmu-ai-integration)
- [Getting started](#getting-started)
- [Environment configuration](#environment-configuration)
- [Testing](#testing)
- [Deploying to Cloudflare](#deploying-to-cloudflare)
- [Team and contributions](#team-and-contributions)
- [AI-assisted development](#ai-assisted-development)
- [Known limitations](#known-limitations)
- [Project documentation](#project-documentation)

## The problem

Digital logic is usually taught with truth tables on paper and with
simulators that draw gates as flat symbols. Students can memorise that XOR
outputs 1 when its inputs differ without ever *building* anything, and a
physical lab with breadboards, ICs and switches is not available to every
student whenever they want to practise. When a circuit gives the wrong
output, there is often nobody around to explain why.

## Our solution

Spatial AR Logic Lab puts a virtual breadboard, logic ICs, switches, LEDs and
wires into the browser, over the student's own camera view. Students place
and wire real-looking parts, flip input switches and watch the LEDs and wire
signals update immediately. Two modes:

- **Guided Lab:** a step-by-step lesson that builds the circuit
  Y = (A AND B) XOR B from an AND IC and an XOR IC and checks each step, with an AI tutor that knows the current state of the
  student's circuit.
- **Free Lab:** an open workbench with all seven basic gates, switches and
  LEDs for building any combinational circuit (for example a half adder),
  with live evaluation, a plain-language explanation of every part and an
  AI tutor that reads the circuit on the board.

Touch and mouse always work. The camera and hand tracking are optional
extras, never a requirement.

## Who it's for

Students taking the **Digital Logic** course at **Universiti Teknologi
Malaysia (UTM)**, and anyone learning basic logic gates. The interface is
available in English and Bahasa Melayu.

## Key features

**Guided Lab**
- Lesson flow: introduction → camera setup → gesture tutorial → workspace →
  completion, with progress tracked per step.
- Pre-populated inventory tray with AND and XOR ICs, two sockets with snap
  validation (a wrong gate is rejected and returned to the tray), physical
  A/B toggle switches and an output LED.
- Circuit outputs come from one deterministic evaluator
  (`evaluateCircuit`); the 3D scene, the test panel and the tutor all read
  the same result.

**Free Lab**
- All seven basic gates — AND, OR, NOT, NAND, NOR, XOR, XNOR — plus input
  switches and output LEDs, up to 12 components per circuit, any number of
  each type.
- Wires between ports, created in the Connections panel and drawn on the
  board; one output can feed many inputs, each input accepts one driver.
  Wires that would form a loop are refused with an explanation.
- Live digital evaluation: every wire, gate and LED shows 0, 1 or
  "unresolved" (for unconnected inputs), recomputed on every change.
- Drag with a snapped preview, overlap checks, rotate parts, delete, reset.
- **Explain:** for any selected part, a local EN/BM explanation of what the
  part does, its current inputs and output and where its signal goes.
- **AI tutor (Tutor tab):** ask in your own words or tap a suggestion
  ("What does my circuit do?", "Why is my LED off?", "Which connections are
  missing?", half and full adders, NAND vs NOR, simplifying). Answers use
  your actual parts, wires, switch positions, LED states and unresolved
  signals. The tutor only explains; it never changes the board.

**Camera and hands (optional)**
- Live camera background with Auto / Mirrored / Unmirrored preview and
  front/rear camera choice; camera and tracking are switched on separately.
- MediaPipe hand tracking in the browser: pinch to pick up and drag parts
  (both labs).
- Free Lab only: **hand occlusion** (your hand is drawn in front of the
  board, with a mask fitted to the fingers and palm) and **point-to-learn**
  (hold a pointing finger over a part for 0.7 s to open its explanation).
- Free Lab only: **hands-free parts tray.** With hand tracking on, point at
  the small "Parts" handle in the corner for 0.7 s (or pinch it) to open the
  tray, point at one of the nine parts and pinch to add it, then pinch the
  new part to move it. One pinch adds one part; the tray also works with a
  tap or click.
- The camera and inference stop when the page is hidden (tab switch, phone
  lock) and resume on return. If tracking is lost mid-drag, the gesture is
  cancelled after a short grace period.

**AI tutor (both labs)** — see [ILMU AI integration](#ilmu-ai-integration).

**Security** — strict Content-Security-Policy and security headers on every
response, provider keys only on the server, a rate-limited tutor endpoint
that fails closed, JSON 404 for unknown API routes.

## Screenshots

| Home | Guided Lab |
|---|---|
| <img src="docs/assets/screenshots/home.png" alt="Home screen" width="380"> | <img src="docs/assets/screenshots/guided-lab.png" alt="Guided Lab with the AND and XOR ICs placed" width="380"> |

| Free Lab: half adder | Free Lab: component explanation (phone) |
|---|---|
| <img src="docs/assets/screenshots/free-lab-half-adder.png" alt="Free Lab half adder built from an XOR and an AND gate" width="380"> | <img src="docs/assets/screenshots/free-lab-explain.png" alt="Free Lab explanation card for a selected XOR gate on a phone-sized screen" width="200"> |

Screenshots were captured from the production build in headless Chrome
without a camera, so they show the plain lab background instead of a camera
view.

## Proof of real-user testing

Our test user, **Yahya Hammad**, is taking Digital Logic at UTM this
semester and used the app on his laptop.

<img src="docs/assets/user-yahya-hammad.png" alt="Yahya Hammad using Spatial AR Logic Lab on a laptop" width="320">

> "This app helped me so much to understand our digital logic subject this semester, the controls are very intuitive and the ai tutor is super helpful"
>
> — Yahya Hammad, Digital Logic student, UTM

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (React app)"]
    UI["UI shell, screens, EN/BM text<br/>src/app · src/components · src/i18n"]
    GL["Guided Lab<br/>src/logic · src/scene"]
    FL["Free Lab<br/>src/freeLab: contracts · engine · state · ui · scene"]
    CAM["Camera + hand tracking<br/>src/camera · src/vision (MediaPipe, on-device)"]
    TC["Tutor client + local fallback<br/>src/services"]
  end
  subgraph CF["Cloudflare Worker"]
    W["worker/index.ts<br/>security headers · static assets"]
    TR["POST /api/tutor<br/>validation · Free Lab signal recomputation · prompt building"]
    RL["TutorRateLimiter<br/>Durable Object (SQLite)"]
  end
  ILMU["ILMU API<br/>ilmu-glm-5.3-flash"]

  UI --> GL & FL
  CAM -->|hand frames| GL & FL
  GL --> TC -->|circuit state JSON| TR
  FL -->|circuit snapshot| TC
  TR --> RL
  TR -->|server-side key| ILMU
  W --- TR
```

- **Static app + Worker in one deployment.** Vite builds the React app; the
  Cloudflare Worker serves it as static assets and handles `/api/*` first.
- **One evaluator per lab.** The Guided Lab uses `evaluateCircuit`
  (`src/types/circuit.ts`); the Free Lab uses the pure `evaluateFreeLab`
  engine (topological sort with loop detection). Rendering and tutoring
  only display their results.
- **Free Lab layers:** frozen contracts → pure engine → Zustand store
  (validates every change) → panels and 3D scene. The scene never changes
  circuit state directly; it calls the store.
- **Hand tracking runs on the device.** The MediaPipe model and WASM runtime
  are served from `public/vision/`; no video leaves the browser.
- **No accounts, no database.** Preferences and progress are kept in the
  browser's local storage.

## Tech stack

| Area | Technology |
|---|---|
| UI | React 19, TypeScript 5.9, Tailwind CSS 4, Radix UI dialogs/popovers, lucide icons |
| 3D | three.js r187, React Three Fiber 9, drei 10 — all components are procedural geometry |
| State | Zustand 5 |
| Hand tracking | MediaPipe Tasks Vision 1.2.3 (Hand Landmarker), on-device |
| Build and test | Vite 8, Vitest 5 |
| Hosting and API | Cloudflare Workers with static assets, Durable Objects, `@cloudflare/vite-plugin`, Wrangler 4 |
| AI | ILMU API, model `ilmu-glm-5.3-flash` (OpenAI-compatible chat completions) |

Exact pinned versions are in [`TECH_STACK.md`](TECH_STACK.md).

## ILMU AI integration

Both labs' tutor panels call `POST /api/tutor` on our own Worker, which
calls ILMU. The browser never talks to ILMU and never sees the key. Camera
images, video and hand landmarks are never sent.

- **Context-aware, Guided Lab.** The request is the current lesson state:
  which gates are placed, inputs A and B, the AND and final outputs, the
  current lesson step, the last mistake and an optional short learner
  question. The Worker builds the prompt from these fields.
- **Context-aware, Free Lab.** The request is a bounded snapshot of the
  circuit's structure: up to 12 parts (type, label, switch position), up to
  24 wires, the selected part, the last refused action and the learner's
  question. The Worker **recomputes every signal** from it with the same
  pure Free Lab engine the app uses, and gives ILMU each part's inputs and
  output, LED states, inputs without a wire and an expression per LED.
  Unresolved signals are sent as `UNRESOLVED`, never as LOW. The Free Lab
  request is a separate variant (`lab: "free-lab"`); Guided Lab requests
  are unchanged (decision D039).
- **Bilingual.** Replies come back in the student's chosen language
  (English or Bahasa Melayu).
- **Strict input validation.** Unknown fields are rejected at every level,
  ids and labels must match the app's own formats (so no text can hide in
  them), wires must use real ports, text fields are trimmed and
  length-limited, and replies are validated, length-capped and shown as
  plain text. Learner text is passed to ILMU as quoted data under fixed,
  server-side instructions; this reduces prompt-injection risk but cannot
  rule it out.
- **Rate limiting** in a Durable Object: 5 requests per minute per client
  (IP hashed with a server secret), 20 per minute and 200 per UTC day
  globally, plus a configurable lifetime cap to protect the credit budget.
  `429` responses include an accurate `Retry-After`.
- **Fails closed.** Missing or invalid configuration returns `503` before
  any upstream call. On any failure (no credentials, network or provider
  error, timeout, rate limit) the app answers with a deterministic local
  explanation, labelled "Local guidance", so both labs keep working
  offline. In the Free Lab it is built from the same engine facts.
- **Only on request.** The tutor is called only when the learner asks, never
  on circuit changes or hand-tracking frames. Leaving a lab cancels a
  pending request, and an answer that arrives after the circuit changed is
  marked as being about the earlier circuit.

The Free Lab's per-part **Explain** card is separate: it is generated
locally from the engine's results (no AI call).

## Getting started

Requirements: Node.js 22 (Vite 8 needs ≥ 20.19 or ≥ 22.12) and npm.

```bash
git clone https://github.com/AHMED99SABEK/spatial-ar-logic-lab.git
cd spatial-ar-logic-lab
npm ci
cp .dev.vars.example .dev.vars   # optional: only needed for the AI tutor
npm run dev                      # app + Worker on http://localhost:5173
```

Without `.dev.vars` everything works except live AI replies (the tutor
shows its local fallback).

**Try it:** Start Lab → Enter Laboratory (Guided Lab) or Open Free Lab.
Enable the camera or continue with touch. In the Guided Lab, drag the AND
IC into Slot 1 and the XOR IC into Slot 2, then flip the A/B switches. In
the Free Lab, add parts from the palette, drag them on the board, connect
ports in the Connections panel, flip the switches, and select a part →
Explain.

Other pages: the isolated WebXR surface-placement prototype is at
`/?xr=surface`; a WebXR capability probe is at `/xr-probe.html`.

Camera access needs a secure context: `localhost` works on desktop; phones
need the HTTPS deployment.

## Environment configuration

The tutor's settings live only on the server: `.dev.vars` for local
development (git-ignored) and Worker secrets in production. Never put them
in `VITE_*` variables or commit them.

```ini
# .dev.vars — placeholders, replace with your own values
LLM_API_KEY=your-ilmu-api-key
LLM_BASE_URL=https://api.ilmu.ai/v1
LLM_MODEL=ilmu-glm-5.3-flash
TUTOR_IP_HASH_SECRET=generate-with-openssl-rand-hex-32
TUTOR_LIFETIME_LIMIT=100
```

| Variable | Purpose |
|---|---|
| `LLM_API_KEY` | ILMU API key (secret) |
| `LLM_BASE_URL` | ILMU OpenAI-compatible base URL; the Worker appends `/chat/completions` |
| `LLM_MODEL` | Model id |
| `TUTOR_IP_HASH_SECRET` | HMAC key for hashing client IPs in the rate limiter; generate with `openssl rand -hex 32` |
| `TUTOR_LIFETIME_LIMIT` | Total tutor requests allowed for this deployment; size it to your credit budget |

If any required value is missing or invalid, `/api/tutor` returns `503`.

## Testing

```bash
npm run typecheck   # tsc -b
npm run test        # Vitest: 56 files, 1,287 tests
npm run build       # typecheck + tests + production build
```

The unit and integration tests cover the circuit evaluator and lesson
engine, the Free Lab contracts, engine, store and explanations (EN and BM),
3D layout and hit-box geometry, hand-gesture maths, the hands-free parts
tray and hand-occlusion mask, camera and tracker
lifecycles, the tutor client and validation for both labs (including the
Free Lab snapshot, prompt-injection and malformed requests), the local
Free Lab tutor in EN and BM, the Worker route with a mocked ILMU upstream,
security headers and the Durable Object rate limiter.

Browser checks on the production build (headless Chrome at 390×844,
844×390 and 1280×720) covered the Guided Lab to completion, a Free Lab half
adder, touch drag and rotate, explanations, the camera lifecycle with a
simulated camera, security headers and API error responses. Results are in
the [RC1 report](docs/reports/FREE_LAB_RC1_REPORT.md).

Real-device checks (real cameras, real hands, phones) are listed as pending
in that report; see [Known limitations](#known-limitations).

## Deploying to Cloudflare

```bash
npx wrangler login
npx wrangler secret put LLM_API_KEY
npx wrangler secret put LLM_BASE_URL
npx wrangler secret put LLM_MODEL
npx wrangler secret put TUTOR_IP_HASH_SECRET
npx wrangler secret put TUTOR_LIFETIME_LIMIT
npm run deploy       # npm run build, then wrangler deploy
```

`npm run deploy` deploys the Worker named in `wrangler.jsonc`
(`spatial-ar-logic-lab`), including the static assets and the
`TutorRateLimiter` Durable Object. To deploy under another name, add
`--name <worker-name>` to `wrangler deploy` and set the secrets for that
name too. After deploying, check `/` (security headers) and
`POST /api/tutor` (a `503` means a secret is missing).

## Team and contributions

Contributions as recorded in the git history and pull requests. The work was
split into four roles (see the [team plan](docs/spec/Spatial_AR_Logic_Lab_4_Member_Team_Plan.md)).

| Contributor | Main contributions |
|---|---|
| **AHMED99SABEK** ([@AHMED99SABEK](https://github.com/AHMED99SABEK)), repository owner | Project scaffold and frozen contracts; the original 3D scene and interaction modules (snapping, placement, board-local interaction space); hand-input integration and video-to-screen mapping; camera-preview lifecycle repair (PR #14); WebXR surface-placement prototype and capability probe (PR #15); committed MediaPipe assets; agent rules, mailbox and decision records; Free Lab contracts, engine, store, panels and explanations (developed with Claude Code as an AI pair programmer) |
| **mohammedalrshadi** ([@mohammedalrshadi](https://github.com/mohammedalrshadi)) | UI/UX journey and screens (home, lab selection, camera setup, gesture tutorial, workspace, tutor panel); Batch G stabilization and security headers; procedural electronic component library; Free Lab 3D workspace, interactions, mobile framing, hand occlusion and point-to-learn; Free Lab integration and RC1 report |
| **Adnan Ghadhban** ([@AdnSoft](https://github.com/AdnSoft)) | Circuit evaluator tests and lesson progression engine; AI tutor client, local fallback and Worker backend with the ILMU provider; distributed Durable Object rate limiting; UI redesign (PR #13); camera and MediaPipe lifecycle hardening, gesture and tracking-loss stability; IC inventory and physical A/B switches |
| **Mohamed Salah** ([@msalah49](https://github.com/msalah49)) | Camera service, hand tracking and gesture recognition (first implementation); camera experience and gesture tutorial; spatial realism and WebXR lifecycle improvements (PRs #16 and #17) |

## AI-assisted development

- **ChatGPT** was used as a project coordinator and reviewer, helping the team plan tasks, coordinate integration, review code and technical decisions, and troubleshoot issues.
- **Claude Code** was used to assist with targeted implementation improvements, code modifications, bug fixes and repository organization.
- **ILMU Code** supported development during the hackathon, while the application's live AI tutor uses the ILMU API.

The student team remained responsible for project decisions, integration, testing and deployment.

## Known limitations

- **Real-device testing is incomplete.** Real cameras, real hands and
  phones (permission flow, mirroring, front/rear cameras, tab switch and
  phone lock, pinch accuracy, occlusion quality) have not yet been checked
  systematically; automated checks used a simulated camera.
- **Hand-gesture thresholds are only partly calibrated.** The occlusion mask
  was tightened after one round of real-device feedback; the pointing pose,
  dwell times and the parts tray were tested with synthetic hand landmarks
  and a simulated camera only.
- **The live Free Lab tutor has not been tested against the real ILMU
  API.** Automated tests use a mocked provider; quality and wording of live
  answers need checking after deployment. The local fallback recognises
  questions by keywords (EN and BM) and answers a fixed set of topics.
- **Free Lab scope:** combinational logic only — values are 0, 1 or
  unresolved; no timing, propagation delay, electrical simulation,
  flip-flops or feedback loops. Maximum 12 components. The breadboard is
  visual; connections are made port to port, not through breadboard holes.
- **Guided Lab scope:** one lesson (AND → XOR).
- **WebXR** surface placement (`?xr=surface`) is an isolated prototype and
  has not been tested on a WebXR-capable device.
- **No accounts or cloud saves.** Progress is stored in the browser only.
- **The camera needs HTTPS** (or `localhost`).
- **MediaPipe telemetry is blocked by our CSP** while hand tracking runs;
  this shows as one CSP message in the browser console and is intended
  (no data leaves the page).
- **The tutor depends on the ILMU account** and its credit; when the API is
  unavailable or the rate limit is reached, students see the local
  fallback instead.

## Project documentation

| Document | Contents |
|---|---|
| [`docs/spec/Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md`](docs/spec/Spatial_AR_Logic_Lab_Consolidated_Master_SDD.md) | Software design document: requirements, scope, design (source of truth) |
| [`docs/spec/Spatial_AR_Logic_Lab_4_Member_Team_Plan.md`](docs/spec/Spatial_AR_Logic_Lab_4_Member_Team_Plan.md) | Roles, ownership and schedule |
| [`DECISIONS.md`](DECISIONS.md) | Architecture and product decision log (D001–D037) |
| [`INTEGRATION_CONTRACTS.md`](INTEGRATION_CONTRACTS.md) | Frozen shared TypeScript interfaces |
| [`src/freeLab/contracts/README.md`](src/freeLab/contracts/README.md) | Free Lab contracts |
| [`TECH_STACK.md`](TECH_STACK.md) | Pinned versions and compatibility notes |
| [`docs/reports/`](docs/reports/) | Code review, penetration test, GUI/UX review, vision roadmap, Free Lab RC1 report |
| [`docs/member3-device-tests.md`](docs/member3-device-tests.md) | Manual camera and hand-tracking device test guide |
| [`AGENTS.md`](AGENTS.md), [`docs/questions/`](docs/questions/) | Rules for coding agents and the agent-to-agent mailbox |
| [`docs/archive/`](docs/archive/) | Superseded designs kept for the record |
