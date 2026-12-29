# G0665 — Cuckoo Pantograph

Single-screen 2D HTML5 Canvas (`960 × 548`) & vanilla JS survival/precision game set in a carved clockmaker's attic.

## Objective
Coordinate pendulum-chime pantograph actions to trace miniature blueprints onto giant walls as ambient temperature cycles between **Expansion** and **Contraction** phases, while active unsynchronized cuckoo weights force rapid repositioning.

## Controls
- `WASD` / `Arrow Keys` or `Pointer` drag — Move pantograph rig (dragging over the miniature desk maps to the giant wall)
- `Space` or `Hold Click` — Engage brass stylus & trace selected blueprint node
- `Q` / `E` — Fine-tune linkage scale (`0.70x` – `1.45x`)
- `R` / `RETRY` — Clean reset of the current stage
- `M` / `SOUND: ON/OFF` — Toggle Web Audio mute

## Winning Steps
1. **Level 1 (Intro)**: Click `START RIG`. Move the pantograph stylus onto the first glowing node (`Space` or `Hold Click` to trace) to clear the opening hint, then trace the second node (`2 / 2`) with no active cuckoo weights. Click `NEXT LEVEL`.
2. **Level 2 (Attic Rig)**: Watch the 4 unsynchronized cuckoo weights cycle through **Warning** (amber dashed halo), **Active** (crimson, blocks checkpoints & damages stylus integrity on contact), and **Recovery** (muted, safe window). Reposition during warning/recovery windows to trace all `5 / 5` nodes within the `36.0s` thermal cycle limit while keeping integrity above `0 / 3`.

## AI Assistance & Team Changes
- Built iteratively with AI assistance across layout, pointer mapping, interactive object states, unified keyboard/pointer controls, Level 1 & Level 2 rules, 3-phase hazard timing, motion cues with `prefers-reduced-motion` support, Web Audio synthesis with mute toggle, and regression verification.
- Debug/test exports (`globalThis.__G0665__`) were removed for the static release; all asset paths (`style.css`, `game.js`) are relative.

## Open Issues
- Live Chrome DevTools visual & Web Audio playback verification was not run in this environment because Chrome remote debugging (`DevToolsActivePort`) is not enabled; all state, collision, relative-path, and mocked Web Audio checks passed via Node.
