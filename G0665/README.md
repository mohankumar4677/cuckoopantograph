# G0665 — Cuckoo Pantograph

Single-screen 2D survival/precision game in a carved clockmaker's attic using HTML5 Canvas (`960 × 548`) and vanilla JS.

## Controls
- `WASD` / `Arrow Keys` or `Pointer` drag — Move pantograph rig (dragging over the miniature desk maps to the giant wall)
- `Space` or `Hold Click` — Engage brass stylus & trace selected blueprint node
- `Q` / `E` — Fine-tune linkage scale (`0.70x` – `1.45x`)
- `R` / `RETRY` — Clean reset of the current run

## Level 1 Playthrough Verification (Fresh Load)

Verified via Node `vm` execution against `G0665/game.js`:

| Step | Input / Action | Observed Result |
| --- | --- | --- |
| 1. Fresh Load & Start | Click `#start-btn` | `running: true`, `weights: 0` (inactive), `GOAL: "0 / 2"`, first-interaction hint active (`firstInteractionDone: false`). |
| 2. Incorrect Action (Near Miss) | Stylus positioned `32px` outside Node 0 (`contactRadius: 28px`), `tracing: true` | `attemptTrace()` returned `false`; `GOAL` remained `"0 / 2"`, `score: 0`, first hint remained visible. |
| 3. Restart | Press `KeyR` | Clean reset: `running: true`, `GOAL: "0 / 2"`, `score: 0`, `weights: 0`. |
| 4. Trace Node 0 | Move stylus onto Node 0 (`deviation: 0px`), `tracing: true` | `attemptTrace()` returned `true`; `GOAL` updated to `"1 / 2"`, `firstInteractionDone: true` (hint removed), Node 0 `"completed"`, Node 1 `"selected"`. |
| 5. Trace Node 1 (Win) | Release input, move stylus onto Node 1, `tracing: true` | `attemptTrace()` returned `true`; `GOAL` updated to `"2 / 2"`, `hudFrozen: true`, `running: false`, overlay displayed `LEVEL 1 COMPLETE` with reason `"Reason: All 2 pantograph nodes traced onto the attic wall."` and `Score: 702`. |
