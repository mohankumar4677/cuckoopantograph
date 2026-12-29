# G0665 — Cuckoo Pantograph

Single-screen 2D survival/precision game in a carved clockmaker's attic using HTML5 Canvas (`960 × 548`) and vanilla JS.

## Controls
- `WASD` / `Arrow Keys` or `Pointer` drag — Move pantograph rig (dragging over the miniature desk maps to the giant wall)
- `Space` or `Hold Click` — Engage brass stylus & trace selected blueprint node
- `Q` / `E` — Fine-tune linkage scale (`0.70x` – `1.45x`)
- `R` / `RETRY` — Clean reset of the current stage
- `M` / `SOUND` — Toggle Web Audio mute

## L1 & L2 Sequential Regression Results (Node `vm`)

| Check | Input / Scenario | Observed Result |
| --- | --- | --- |
| 1. Boundary: Pointer Clamping | `getCanvasPointerPos` at `(0, 0)` and `(999, 999)` on `480×274` rect at `(20, 10)` | Clamped to `{ x: 0, y: 0 }` and `{ x: 960, y: 548 }`. |
| 2. Boundary: Linkage Scale | Hold `KeyQ` then `KeyE` for `2.0s` each | Clamped at `minScale: 0.7`, `maxScale: 1.45`. |
| 3. Restart 1 (`KeyR` on L1) | Press `KeyR` after scaling | Reset L1: `lvl: 0`, `scale: 1`, `goal: "0 / 2"`. |
| 4. L1 Sequential Win (Keyboard + Pointer) | `Space` on Node 0, `pointerdown` on Node 1 | `l1Win: "LEVEL 1 COMPLETE"`. |
| 5. L2 Failure (Weight Integrity) | Click `#next-btn`, take 3 active weight hits | `title: "RIG JAMMED"`, `integrity: 0`, `"Reason: Unsynchronized cuckoo weights damaged the rig (0 / 3 integrity)."` |
| 6. Restart 2 (`#retry-btn` on L2) | Click `#retry-btn` after L2 failure | Reset L2 only: `lvl: 1`, `integrity: 3`, `goal: "0 / 5"`, `gameOver: false`. |
| 7. L2 Win | Trace all 5 L2 nodes within `36s` limit | `l2Win: "LEVEL 2 COMPLETE"`. |
| 8. Restart 3 (`Play Again`) | Click `#start-btn` after L2 win | Restored L1 tutorial: `lvl: 0`, `nodes: 2`, `weights: 0`, `goal: "0 / 2"`. |
| 9. Single Loop Guard | `requestAnimationFrame` count across all transitions | `rafCount: 1`. |

### Regression Fixed
- Cleared `state.player.traceLatch` immediately on `keyup` / `pointerup` (when neither `Space` nor `pointerDown` is held) so rapid keyboard-to-pointer transitions within the same frame do not drop the next trace input.

### Unrun Checks
- **Live Chrome DevTools visual & Web Audio playback check**: Not run in this environment because Chrome remote debugging (`DevToolsActivePort`) is not enabled; all DOM, canvas-coordinate, state, and Web Audio mock checks were verified via Node `vm`.
