# TECH_STACK.md

Resolved, locked versions (npm; originally installed 2026-12-01, table re-checked
against `package-lock.json` with `npm ls --depth=0` on 2026-12-07). Node v22.16.0 for
development tooling. Versions verified against peer dependencies at install
time; peer-check reported no conflicts (`npm ls` clean).

| Package | Version | Notes |
|---|---|---|
| react / react-dom | 19.3.1 | R3F v9 requires React 19 (SDD 12.2 pairing rule) |
| three | 0.187.0 | Procedural geometry only; no external 3D model files |
| @react-three/fiber | 9.8.2 | Pairs with React 19 |
| @react-three/drei | 10.7.9 | Peers: react ^19, fiber ^9, three >=0.159 |
| vite | 8.4.0 | Node engines ^20.19 \|\| >=22.12 — satisfied |
| @cloudflare/vite-plugin | 1.72.1 | Peers vite ^6 \|\| ^7 \|\| ^8, wrangler ^4.168 |
| wrangler | 4.171.0 | Cloudflare CLI + types (dev dependency) |
| tailwindcss + @tailwindcss/vite | 4.3.5 | Tailwind v4 Vite integration (SDD 12.2) |
| zustand | 5.1.0 | Low-frequency global state only |
| typescript | 5.9.3 | v7.0.2 exists but 5.9.x chosen for ecosystem stability (SDD 12.2.8) |
| vitest | 5.1.2 | Peers vite ^6.4 \|\| ^7 \|\| ^8 — satisfied |
| @vitejs/plugin-react | 6.3.0 | |
| @mediapipe/tasks-vision | 1.2.3 | Member 3 pins WASM/model assets to this version |
| lucide-react | 1.84.0 | |
| @radix-ui/react-dialog, @radix-ui/react-popover | 1.3.1 | Accessible dialog/popover primitives (UI) |

Compatibility decisions:

- React 19 + R3F 9 + Drei 10 confirmed as a matching set by `npm ls` (no
  UNMET/invalid peers).
- Vite 8 is supported by both the Cloudflare plugin (peer range includes ^8)
  and Vitest 5 (peer range includes ^8).
- TypeScript deliberately stays on the 5.9.x line per SDD 12.2.8: prefer the
  stable release with complete ecosystem support, not the newest major.
- Cloudflare plugin must load AFTER the React plugin in `vite.config.ts`
  (SDD 12.3) — plugin order there is `react(), tailwindcss(), cloudflare()`.

## Committed runtime assets (2026-12-03)

| Asset | Version / source | Notes |
|---|---|---|
| hand_landmarker.task | MediaPipe Hand Landmarker v1, float16, ~7.8 MB | Google official model storage; validated TFL3 bundle |
| vision_wasm_*.js/.wasm (4 files) | matched to `@mediapipe/tasks-vision@1.2.3` | copied from node_modules; one pinned tested set (SDD §12.2) |

Committed to `public/vision/` by owner decision (DECISIONS.md D023) so
fresh clones/deploys serve hand tracking instead of 404ing. Refresh the
WASM set together with the package version if it ever bumps.
