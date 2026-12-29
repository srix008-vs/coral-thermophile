# Changelog — G0659 Coral Thermophile

## v1.0.0 (2026-12-29)

- Added `960 × 540` logical HTML5 Canvas playfield with responsive bounding-rect pointer mapping.
- Built glowing bioluminescent reef backdrop with two-node thermophile relays (`NODE A` hex, `NODE B` diamond) and heat-gradient conduits.
- Added keyboard (`1`/`2`/`3`, `Q`/`E`, `ArrowUp`/`ArrowDown`, `Space`/`Enter`, `R`) and mouse controls with held-key guard and focus-loss input clearing.
- Added energy charge generation and 1-charge-per-door powering with double-credit prevention.
- Added compact live HUD (`LEVEL`, `TIDE`, `PROGRESS`, `SCORE`, `ELAPSED`) that freezes on completion.
- Added Level 2 with moving calcifying tide barriers (`RECOVERY`, `WARNING`, `ACTIVE` on a balanced `7.5s` cycle) and moving auxiliary doors.
- Added exact failure reasons, animated conduit pulses, success/invalid action effects, aligned collision radii, and `prefers-reduced-motion` support.
- Added Web Audio API SFX (`valid`, `warning`, `victory`) with `SFX: ON/OFF` mute toggle.
- Added 20 FPS frame cap (`TARGET_FPS = 20`) and standalone verification script (`test.js`).
