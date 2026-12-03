# CODE_REVIEW.md — Spatial AR Logic Lab `main`

- **Reviewed SHA:** `525ebf7cd36e9af7d0fcd91c52dcf07a48e09e8b` (merge of PR #10, "feat(tutor): persistent distributed API protection")
- **Working tree:** clean clone from GitHub; local `spatial-ar-logic-lab` folder in the workspace is 3 commits behind (`e3caa7a`).
- **Commands run (exact):** `npm install` (239 pkgs, OK) · `npm run typecheck` → pass · `npm run test` → **18 files, 551/551 tests passing** · `npm run build` → pass · `npm audit --json`.

## 1. Verification matrix (Task 0 results)

| Check | Claimed | Actual | Verdict |
|---|---|---|---|
| Tests passing | README: 138 | **551** (18 files) | README drift (claim outdated, tests exceed it) |
| Typecheck | clean | `tsc -b` clean | ✅ |
| Build | clean | clean; bundle 1,519 kB JS / 32 kB CSS (425 kB gzip), warning >500 kB, no code splitting | ✅ w/ perf note |
| Tutor = 501 stub | README | Full implementation in `worker/tutorRoute.ts` (648 lines) + ILMU provider | **README drift** |
| Deployment | "no deployment" | Live at `...workers.dev` (verified in Task 2) | **README drift** |
| Member 1 UI | "0%, not started" | ~30 components + full EN/BM i18n in `src/components/`, `src/i18n/` | **AGENTS.md/README drift** — UI/i18n substantially done (via `member4/...` merge a92b0b1) |
| localStorage persistence (SDD 10.2) | "zero in codebase" | Implemented: `src/services/localPersistence.ts`, hydrated in `src/store/useAppStore.ts:63` | **docs drift** |
| Hand tracking proven | unproven | NOT TESTED (no real camera in this environment) | unchanged |

## 2. Architecture & contract compliance

- **`evaluateCircuit` single-source:** only implementation in `src/types/circuit.ts`. UI consumes it (`src/components/lab/WorkspaceView.tsx:128`, `TutorPanel.tsx:91`); `src/logic/CircuitEvaluator.ts` wraps/extends without reimplementing. ✅
- **No provider credentials client-side:** no `VITE_*` vars anywhere; `.gitignore` excludes `.dev.vars`; only `.dev.vars.example` committed (placeholders only). Git history sweep (65 commits, regex for key shapes + `api_key=` literals, excluding tests/examples) found **no live secrets**. ✅
- **Touch fallback:** every camera/tracker failure path degrades to `touch-only` (`HandInputBridge.tsx:126-140`); lesson never depends on camera. ✅
- **Zustand:** low-frequency state only; high-frequency frames flow via refs (`latestFrameRef`), reticle sampled at 10 Hz (`HandInputBridge.tsx:146-150`). ✅
- **Frozen types respected** across `scene/interaction/camera/vision/logic/services/components`. ✅

## 3. Worker deep-dive

### tutorRoute.ts — strong
- POST-only (405 + `Allow`), strict RFC-9110 Content-Type grammar (415), exact same-origin check incl. backslash/credentials/path-traversal bypass hardening (`isSameOrigin`, tutorRoute.ts:461-513).
- Body: real streamed byte cap 8192 (ignores lying Content-Length), 1000 ms bounded read, full reader cleanup (`readBodyWithLimit`).
- Fail-closed chain: provider → limiter binding → HMAC secret (≥16 chars, trimmed) → hash failure → all 503 **before** upstream. Invalid requests consume no quota (limiter after validation). ✅
- Opaque error codes only; no upstream details, stacks, or provider info leak.

### llmProvider.ts — strong
- Key only via `Authorization: Bearer ${env.LLM_API_KEY}` server-side; endpoint pinned to HTTPS + `APPROVED_LLM_HOSTS = {api.ilmu.ai}`, no credentials/fragment/non-443 port, `redirect: "manual"` + `response.redirected` double-check (llmProvider.ts:334-353).
- 6 s upstream ceiling further tightened to remaining 7 s Worker budget (W-01 arithmetic); client abort propagated; bounded 64 KB response read; JSON shape strictly validated.
- System prompt built server-side only; learner text embedded as JSON data in user message; prompt-injection resistance documented as reduced, not eliminated (honest).

### tutorRateLimiter.ts + distributedLimiter.ts — solid
- Single `idFromName("global")` DO; SQLite counters; all four limits (per-IP 5/min, global 20/min, global 200/day, lifetime from `TUTOR_LIFETIME_LIMIT`) checked-then-incremented under the DO input gate → no TOCTOU interleave. Lifetime parses only positive safe integers (no default → fail closed).
- RL-01: HMAC-SHA256(CF-Connecting-IP) keyed by deployment secret; raw IPs never stored. CF-Connecting-IP is edge-set and not spoofable on orange-cloud routes; X-Forwarded-For etc. never read. Identity is unforgeable for browser clients but note: **anyone can obtain fresh identities by rotating source IPs** (residential proxies) — inherent to IP-based limiting, mitigated by global + lifetime caps.
- Limiter round-trip bounded 1500 ms covering fetch AND json (RL-03); invalid decision bodies → fail closed.
- Correctness nit (Low): `maybePrune` last-prune marker stores epoch ms while minute cutoffs compare as string-prefixed buckets — comparisons are lexicographic on `"global:<ms>"`; both sides share the same format and ms strings are monotonic in length until year 2286 (`String(now)` is 13 digits for both insert and cutoff), so ordering holds today. Verified consistent, no bug found.
- Honest limitation preserved from `rateLimit.ts` (per-isolate, documented as superseded by D024; the old module remains but is not wired into the route).

### index.ts / wrangler.jsonc
- Only `/api/tutor` handled; everything else → ASSETS. `run_worker_first: ["/api/*"]` ensures unknown `/api/*` paths go to the worker → `handleTutorRoute` returns null → `ASSETS.fetch` → SPA fallback serves `index.html` for `/api/whatever` with 200 text/html. Cosmetic (Low/Info): unknown API paths should 404 JSON, not the SPA shell.
- `upload_source_maps: true`: `index.js.map` (106 kB) is uploaded to Cloudflare. Worker source maps are **not** served publicly under `/.maps` on Workers assets deployments (that's a Pages feature); Task 3 verified live behavior — see PENTEST_REPORT.md. Worker code itself is not client-readable. Main risk would be error traces, which the route already suppresses.
- `worker/test-worker-entry.ts` verified **excluded from the deploy bundle** (`dist/spatial_ar_logic_lab/index.js` contains no test strings/routes; built config confirms `main` is only the bundled entry).

## 4. Frontend hygiene

- Render loop: `dpr={[1, 1.3]}`; no `frameloop="demand"` — canvas renders continuously even when idle; acceptable for demo, noted in Vision roadmap.
- Disposal: explicit single-owner registry (`sceneResources.ts`, never double-dispose); R3F handles declarative objects. Camera lifecycle: `CameraService.stop()` stops every track (CameraService.ts:123-129); bridge stop path clears video ref + frames. MediaPipe tracker `stop()` invoked on `active=false`. ✅
- Minor (Info): `HandInputBridge` uses `setInterval` + `void reticleTick` to force reticle re-render — works, but a subscription-based tick would be cleaner.
- Client timeout `TUTOR_REQUEST_TIMEOUT_MS = 8000` matches the Worker 7000 ms budget + margin (W-01 arithmetic verified).

## 5. Dependencies (npm audit)

| Package | Severity | CVE/Advisory | Range | Notes |
|---|---|---|---|---|
| `ws` | High (7.5) | GHSA-37g9-w4hg-h9qr — memory-exhaustion DoS via unbounded auto-pong | >=8.0.0 <8.23.0 | via miniflare/wrangler → **dev-only** (local dev tooling, not shipped to the client bundle). Upgrade wrangler/miniflare. |
| `@cloudflare/vite-plugin`, `miniflare`, `wrangler` | High (transitive) | same `ws` | — | dev-only |

No runtime (client-shipped) vulnerabilities. 0 critical.

## 6. Docs drift summary

1. README "Status" section predates PR #10 (stub/no-deploy/138-tests all wrong).
2. AGENTS.md snapshot table says Member 1 = 0% and Member 4 = 45% — both substantially outdated.
3. `.dev.vars.example` documents the real confirmed ILMU endpoint/model (`api.ilmu.ai`, `ilmu-glm-5.3-flash`) — that's config, not a secret; fine, but the README quick-start still tells readers the endpoint is unconfirmed.
