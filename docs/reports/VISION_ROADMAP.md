# VISION_ROADMAP.md — gap analysis vs Simulon-style "reality-aware" reference

Reference benchmark: Simulon (per verified summary — Al Jazeera Tech reel): digital objects composited
into the real environment with realistic lighting/grounding, reacting to speech/motion/surroundings (AI + MR).

## Current state (verified in code + live)

| Dimension | Reference feel | Current app (SHA 525ebf7) | Gap |
|---|---|---|---|
| Lighting | Scene lighting estimated from real environment; objects shaded to match | Fixed 3-light rig (`SceneLights`, LabScene.tsx:356-365: hemisphere + 2 directionals), no shadows ("No shadows, SDD 7.5 perf budget") | Large |
| Grounding | Contact shadows anchor objects on the real surface | Gates float on a virtual board with no shadow; board itself unanchored to the table | Large |
| Occlusion | Real hands/objects pass in front of virtual content | Camera feed is a flat backdrop (`VideoBackdrop`); 3D gates always render on top — hand passes *behind* the board visually | Large |
| Material realism | PBR surfaces responding to environment | Flat/unlit-look procedural materials, stylized aesthetic | Medium |
| Spatial HUD | Content fixed to world points | DOM overlay chips/objective cards pinned to screen, not to world | Medium |
| Gesture UX | Direct manipulation feels physical | Pinch grab unreliable (G-2 in GUI report); status chip lies when hand lost (G-1) | UX-blocking bug first |
| Onboarding | Polished, spatially explained | Strong already: intro → camera setup → gesture tutorial → lesson, all bilingual | Small |

Honest constraints: browser AR (no ARKit/ARCore depth, no plane detection, no environment probes).
WebXR hit-test/light-estimation exist on Android Chrome but require an XR session, which this
camera-overlay design deliberately avoids — it's the right call for iOS Safari compatibility.

## Quick wins (<1 week, demo-visible)

1. **Fix G-1 ("Hand tracking active" lie) and tune G-2 pinch grab.** Trust in gestures precedes any "reality" feel. (~half day)
2. **Contact shadows via drei `<ContactShadows>`** under the board and gates only (single small render target; disable during hand-drag if frame budget bites). Reverses the "no shadows" perf decision for one cheap effect — biggest single realism win. (~1 day)
3. **Camera-feed color matching:** sample the video's average luminance/color per second (canvas drawImage + downscale) and lerp `SceneLights` intensity/ambient color toward it. Gates then visibly "belong" to the room lighting. (~1–2 days)
4. **Fake occlusion via depth-lite:** MediaPipe already gives hand landmarks — render a low-poly hand-occluder mesh (or a depth-biased ellipse at palm position, depth-tested before gates) so the hand can pass in front of the board. Crude but reads as MR. (~2 days)
5. **World-anchored objective marker:** project the highlighted socket's 3D position to screen and pin the objective tooltip there instead of top-left. (~half day)

## Longer term (post-hackathon)

- **WebXR optional mode** (Android Chrome): real plane anchoring + `light-estimation` feature; keep the camera-overlay mode as the fallback.
- **Proper environment map:** capture a tiny cubemap from the feed periodically for PBR `scene.environment` (material realism).
- **MediaPipe segmentation mask** for true hand occlusion (tasks-vision supports image segmentation; costs ~ms/frame).
- **Scene anchoring UX:** let the user tap to place the board on the table (raycast to a virtual ground plane), so the board doesn't hover.
- **Code splitting + `frameloop="demand"`** for the perf headroom these features need (bundle already 425 kB gzip).

## Sequencing note
Member 1's UI is actually far along (docs say otherwise), so none of the above is blocked on UI work.
Order: G-1/G-2 fixes → contact shadows → color matching → hand occluder → world-pinned HUD.
