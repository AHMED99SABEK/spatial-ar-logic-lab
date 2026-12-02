# Home Screen — Annotated Design Specification (Page 01, D020)

**Status:** Implemented. **Figma limitation:** no Figma MCP connection is
available in this coding environment (verified — no Figma tools exist in
the session), so this in-repo annotated specification serves as the design
deliverable per the SDD's fallback rule ("create an annotated
implementation-ready design specification in the repository instead").
No Figma file was created or edited.

Reference frame: 390 × 844 px portrait (SDD §4.2). Acceptance-checked at
360 × 800, 375 × 667, 844 × 390 landscape, and desktop presentation.

## Layout (top → bottom)

| Zone | Contents | Notes |
|---|---|---|
| A. Brand | Cube logo mark (34px, cyan/blue outline) + wordmark "Spatial AR Logic Lab" + tagline; right: language shortcut + Settings icon buttons | Clean, 44px targets |
| B. Centerpiece | 3D glass cube cluster (R3F): central translucent cube with cyan edges, inner counter-rotating cube (blue edges), faint wire shell, two elliptical orbit lines | Procedural geometry only — no textures, no post-processing, DPR ≤ 1.3, rotation stops under `prefers-reduced-motion` |
| C. Introduction | H1 "Spatial AR Logic Lab", tagline (cyan, medium), one supporting line (38ch max) | EN + BM, no marketing paragraphs |
| D. Navigation | Exactly three actions: **Start Lab** (primary, cyan), **Tutorial** (secondary), **Settings** (ghost) | 48px height, full-width, 10px gaps |

Backdrop: subtle blueprint grid (`#27C5D9` at 5% opacity, 44px cells) —
"technical grid details where they add context" (SDD §4.1).

## Token mapping (SDD §4.1 → app tokens)

Background `#0B1220` · Surface `#151F30` · Raised `#202D3D` ·
Primary accent `#27C5D9` (Start Lab, selected, logo edges) ·
Secondary `#668CFF` (inner-cube edges, logo inner lines) ·
Text `#F1F5F9` / muted `#91A1B5`.

## Interactions

- Start Lab → Laboratory Selection (primary route)
- Tutorial → gesture tutorial flow (intro → onboarding)
- Settings → Settings screen (also the header icon)
- Language shortcut toggles EN/BM instantly (persisted per SDD §10.2)
- Hover/press/focus states via the shared Button variants; visible
  focus rings throughout

## Button states

- Primary: `--color-primary` bg, hover `primary-strong`, focus ring,
  disabled 50% opacity, loading spinner slot
- Secondary: surface bg + border, hover border-strong
- Ghost: transparent, hover surface-raised

## Responsive behavior verified

| Viewport | Result |
|---|---|
| 390 × 844 (reference) | All zones fit; actions at y=656/714/772, 48px tall, fully in view |
| 375 × 667 | No horizontal overflow |
| 360 × 800 | No horizontal overflow |
| 844 × 390 landscape | No horizontal overflow; actions remain reachable |
| Desktop | Phone column centered (max-w-md) on dark canvas |

## BM strings

Brand tagline "Terokai. Bina. Fahami." / description "Alami logik digital
melalui persekitaran 3D interaktif, gerakan semula jadi dan panduan
pintar." / actions "Mula Makmal", "Tutorial", "Tetapan".
