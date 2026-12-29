(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const overlay = document.getElementById("overlay");
  const startBtn = document.getElementById("start-btn");
  const nextBtn = document.getElementById("next-btn");
  const retryBtn = document.getElementById("retry-btn");
  const muteBtn = document.getElementById("mute-btn");
  const hudGoal = document.getElementById("hud-goal");
  const hudScore = document.getElementById("hud-score");
  const hudTime = document.getElementById("hud-time");
  const hudPhase = document.getElementById("hud-phase");
  const hudIntegrity = document.getElementById("hud-integrity");

  const W = canvas.width;
  const H = canvas.height;
  const PIVOT = { x: 180, y: H * 0.5 };
  const prefersReducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const LEVEL2_CONSTRAINTS = {
    activeWeights: true,
    weightBlockRadius: 48,
    stylusCollision: true,
    hazardDurations: { warning: 1.1, active: 1.6, recovery: 1.3 },
  };

  const LEVEL_CONFIGS = {
    0: {
      label: "LEVEL 1 // INTRO",
      constraints: null,
      limits: null,
      nodes: [
        { x: 380, y: H * 0.58 },
        { x: 700, y: H * 0.36 },
      ],
      weights: [],
    },
    1: {
      label: "LEVEL 2 // ATTIC RIG",
      constraints: LEVEL2_CONSTRAINTS,
      limits: {
        timeLimit: 36,
        maxIntegrity: 3,
      },
      nodes: [
        { x: 310, y: H * 0.72 },
        { x: 430, y: H * 0.28 },
        { x: 575, y: H * 0.68 },
        { x: 720, y: H * 0.24 },
        { x: 860, y: H * 0.54 },
      ],
      weights: [
        { anchorX: 370, baseY: H * 0.5, ampY: 145, swayAmp: 22, speed: 1.85, phase: 0.2, radius: 18, hazardOffset: 0.0 },
        { anchorX: 505, baseY: H * 0.48, ampY: 155, swayAmp: 26, speed: 2.15, phase: 1.9, radius: 20, hazardOffset: 1.1 },
        { anchorX: 650, baseY: H * 0.52, ampY: 150, swayAmp: 24, speed: 2.35, phase: 3.4, radius: 18, hazardOffset: 2.2 },
        { anchorX: 790, baseY: H * 0.46, ampY: 140, swayAmp: 20, speed: 2.05, phase: 4.8, radius: 20, hazardOffset: 3.1 },
      ],
    },
  };

  const keys = new Set();
  let pointerDown = false;
  let pointerPos = null;
  let rafId = null;
  let lastTime = 0;
  let audioCtx = null;
  let audioUnlocked = false;

  function unlockAudio() {
    audioUnlocked = true;
    if (state.muted) return;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playTone(freqStart, freqEnd, duration, type, gainPeak) {
    if (state.muted || !audioUnlocked || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playCue(kind) {
    if (state.muted || !audioUnlocked) return;
    if (kind === "valid") {
      playTone(660, 880, 0.14, "triangle", 0.14);
    } else if (kind === "warning") {
      playTone(240, 180, 0.12, "sawtooth", 0.09);
    } else if (kind === "completion") {
      playTone(523.25, 659.25, 0.16, "triangle", 0.14);
      setTimeout(() => playTone(659.25, 783.99, 0.22, "triangle", 0.14), 110);
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    muteBtn.textContent = state.muted ? "SOUND: OFF" : "SOUND: ON";
    if (!state.muted && audioUnlocked) {
      unlockAudio();
    }
  }

  function getScaledStylusPos() {
    const thermalScale = state.tempCycle >= 0 ? 1.06 : 0.94;
    const effectiveScale = state.player.linkageScale * thermalScale;
    return {
      x: PIVOT.x + (state.player.x - PIVOT.x) * effectiveScale,
      y: PIVOT.y + (state.player.y - PIVOT.y) * effectiveScale,
    };
  }

  function attemptTrace() {
    if (!state.running || state.gameOver) return false;
    const targetNode = state.nodes[state.nextNodeIndex];
    if (!targetNode || targetNode.state !== "selected" || targetNode.traced) return false;
    if (!state.player.tracing || state.player.traceLatch) return false;

    const stylus = getScaledStylusPos();
    const nodeRadius = targetNode.shape ? targetNode.shape.radius : 11;
    const contactRadius = state.player.radius + nodeRadius;
    const deviation = Math.hypot(stylus.x - targetNode.x, stylus.y - targetNode.y);
    state.lastDeviation = deviation;

    // Level 2 constraint: active cuckoo weights block the checkpoint during their active interval
    if (state.activeConstraints && state.activeConstraints.weightBlockRadius) {
      const blocked = state.weights.some(
        (w) =>
          w.hazardState === "active" &&
          Math.hypot(w.x - targetNode.x, w.y - targetNode.y) < state.activeConstraints.weightBlockRadius
      );
      if (blocked) {
        state.blockedReason = "Cuckoo weight blocking checkpoint";
        state.invalidCue = { x: stylus.x, y: stylus.y, timer: 0.35 };
        playCue("warning");
        return false;
      }
    }
    state.blockedReason = null;

    if (deviation <= contactRadius) {
      targetNode.traced = true;
      targetNode.state = "completed";
      state.player.traceLatch = true;
      state.firstInteractionDone = true;
      state.nextNodeIndex += 1;
      if (state.nodes[state.nextNodeIndex]) {
        state.nodes[state.nextNodeIndex].state = "selected";
      }
      const precisionBonus = Math.max(0, Math.round((contactRadius - deviation) * 2));
      state.score += 120 + precisionBonus;
      state.chimePulse = 1.0;
      state.invalidCue = null;
      playCue("valid");
      if (!prefersReducedMotion) {
        emitParticles(targetNode.x, targetNode.y, "#f2cf83", 14);
        state.chimeRings.push({ x: targetNode.x, y: targetNode.y, radius: nodeRadius, maxRadius: 56, life: 0.45, maxLife: 0.45 });
      }
      updateHud();

      const allNodesTraced =
        state.nodes.length > 0 && state.nodes.every((n) => n.traced && n.state === "completed");
      const withinTimeLimit =
        !state.activeLimits || !state.activeLimits.timeLimit || state.levelTime <= state.activeLimits.timeLimit;
      const hasIntegrity = state.integrity > 0;

      if (allNodesTraced && withinTimeLimit && hasIntegrity && !state.gameOver && !state.resultShown) {
        const wasIntro = state.blueprintsCompleted === 0;
        state.blueprintsCompleted += 1;
        state.score += 350;
        if (wasIntro) {
          triggerLevelComplete();
        } else if (state.blueprintsCompleted === 2) {
          triggerLevelComplete(
            "LEVEL 2 COMPLETE",
            "All 5 attic pantograph nodes traced within thermal cycle and integrity limits."
          );
        } else {
          spawnBlueprint(state.blueprintsCompleted);
          spawnWeights(state.blueprintsCompleted);
        }
      }
      return true;
    }
    state.invalidCue = { x: stylus.x, y: stylus.y, timer: 0.35 };
    playCue("warning");
    return false;
  }

  function clearHeldInputs() {
    keys.clear();
    pointerDown = false;
    pointerPos = null;
    state.player.tracing = false;
    state.player.traceLatch = false;
  }

  function getCanvasPointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(W, ((e.clientX - rect.left) / rect.width) * W)),
      y: Math.max(0, Math.min(H, ((e.clientY - rect.top) / rect.height) * H)),
    };
  }

  const state = {
    running: false,
    gameOver: false,
    time: 0,
    score: 0,
    blueprintsCompleted: 0,
    integrity: 3,
    maxIntegrity: 3,
    invulnTimer: 0,
    tempCycle: 0, // -1 (contraction) .. +1 (expansion)
    chimePulse: 0,
    firstInteractionDone: false,
    hudFrozen: false,
    pendingNextLevel: false,
    resultShown: false,
    activeConstraints: null,
    activeLimits: null,
    levelTime: 0,
    blockedReason: null,
    invalidCue: null,
    muted: false,
    lastDeviation: null,
    player: {
      x: 220,
      y: H * 0.55,
      vx: 0,
      vy: 0,
      radius: 15,
      linkageScale: 1.0,
      tracing: false,
      traceLatch: false,
    },
    nodes: [],
    nextNodeIndex: 0,
    weights: [],
    particles: [],
    chimeRings: [],
  };

  function spawnBlueprint(level) {
    const cfg = LEVEL_CONFIGS[level];
    state.activeConstraints = cfg ? cfg.constraints : LEVEL2_CONSTRAINTS;
    state.activeLimits = cfg ? cfg.limits : null;
    state.levelTime = 0;
    state.blockedReason = null;
    const nodes = [];

    if (cfg) {
      cfg.nodes.forEach((pos, idx) => {
        const initState = idx === 0 ? "selected" : "idle";
        nodes.push({
          x: pos.x,
          y: pos.y,
          shape: { type: "circle", radius: level === 0 ? 13 : 11 },
          state: initState,
          traced: false,
          pulse: idx * Math.PI * 0.6,
          reset: { x: pos.x, y: pos.y, state: initState, traced: false },
        });
      });
    } else {
      const count = Math.min(8, 4 + Math.floor(level / 2));
      const marginX = 280;
      const usableW = W - marginX - 70;
      const minY = 95;
      const maxY = H - 85;
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.5 : i / (count - 1);
        const x = Math.max(marginX, Math.min(W - 60, marginX + t * usableW + (Math.random() - 0.5) * 44));
        const y = minY + Math.random() * (maxY - minY);
        const initState = i === 0 ? "selected" : "idle";
        nodes.push({
          x,
          y,
          shape: { type: "circle", radius: 11 },
          state: initState,
          traced: false,
          pulse: Math.random() * Math.PI * 2,
          reset: { x, y, state: initState, traced: false },
        });
      }
    }
    state.nodes = nodes;
    state.nextNodeIndex = 0;
  }

  function computeHazardState(timer) {
    const d = LEVEL2_CONSTRAINTS.hazardDurations;
    const total = d.warning + d.active + d.recovery;
    const t = ((timer % total) + total) % total;
    if (t < d.warning) return "warning";
    if (t < d.warning + d.active) return "active";
    return "recovery";
  }

  function spawnWeights(level) {
    const cfg = LEVEL_CONFIGS[level];
    if (cfg) {
      state.weights = cfg.weights.map((w) => {
        const hazardTimer = w.hazardOffset || 0;
        return {
          ...w,
          x: w.anchorX,
          y: w.baseY + Math.sin(w.phase) * w.ampY,
          hazardTimer,
          hazardState: computeHazardState(hazardTimer),
          reset: {
            phase: w.phase,
            hazardTimer,
            hazardState: computeHazardState(hazardTimer),
          },
        };
      });
      return;
    }

    const count = Math.min(9, 3 + level);
    const weights = [];
    for (let i = 0; i < count; i++) {
      const laneX = 250 + ((W - 310) * (i + 0.5)) / count;
      const phase = Math.random() * Math.PI * 2;
      const hazardTimer = i * 0.9;
      weights.push({
        anchorX: laneX,
        x: laneX,
        y: 80 + Math.random() * (H - 180),
        baseY: 110 + Math.random() * (H - 220),
        ampY: 90 + Math.random() * 110,
        swayAmp: 18 + Math.random() * 24,
        speed: 1.3 + Math.random() * 1.4 + level * 0.12,
        phase,
        radius: 17 + (i % 2) * 4,
        hazardTimer,
        hazardState: computeHazardState(hazardTimer),
      });
    }
    state.weights = weights;
  }

  function emitParticles(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 45 + Math.random() * 110;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color,
        size: 2 + Math.random() * 2.5,
      });
    }
  }

  function resetGame() {
    state.running = true;
    state.gameOver = false;
    state.time = 0;
    state.levelTime = 0;
    state.tempCycle = 0;
    state.score = 0;
    state.blueprintsCompleted = 0;
    state.integrity = state.maxIntegrity;
    state.invulnTimer = 0;
    state.chimePulse = 0;
    state.firstInteractionDone = false;
    state.hudFrozen = false;
    state.pendingNextLevel = false;
    state.resultShown = false;
    state.invalidCue = null;
    state.particles = [];
    state.chimeRings = [];
    state.player.x = 180;
    state.player.y = H * 0.55;
    state.player.linkageScale = 1.0;
    state.player.tracing = false;
    state.player.traceLatch = false;

    nextBtn.classList.add("hidden");
    startBtn.classList.remove("hidden");
    startBtn.textContent = "START RIG";

    spawnBlueprint(0);
    spawnWeights(0);
    updateHud();
  }

  function updateHud() {
    if (state.hudFrozen) return;
    const tracedCount = state.nodes.filter((n) => n.traced).length;
    hudGoal.textContent = `${tracedCount} / ${state.nodes.length}`;
    hudScore.textContent = String(Math.floor(state.score));
    if (state.activeLimits && state.activeLimits.timeLimit) {
      const rem = Math.max(0, state.activeLimits.timeLimit - state.levelTime);
      hudTime.textContent = `${rem.toFixed(1)}s`;
    } else {
      hudTime.textContent = `${state.time.toFixed(1)}s`;
    }
    hudIntegrity.textContent = `${state.integrity} / ${state.maxIntegrity}`;

    const isExpansion = state.tempCycle >= 0;
    hudPhase.textContent = isExpansion ? "EXPANSION" : "CONTRACTION";
    hudPhase.classList.toggle("phase-expansion", isExpansion);
    hudPhase.classList.toggle("phase-contraction", !isExpansion);
  }

  function update(dt) {
    if (!state.running) return;

    state.time += dt;
    state.levelTime += dt;
    if (state.activeLimits && state.activeLimits.timeLimit && state.levelTime >= state.activeLimits.timeLimit) {
      triggerGameOver("Thermal cycle limit expired before completing the blueprint.");
      return;
    }
    state.tempCycle = Math.sin(state.time * 0.45);
    if (state.invulnTimer > 0) state.invulnTimer = Math.max(0, state.invulnTimer - dt);
    if (state.chimePulse > 0) state.chimePulse = Math.max(0, state.chimePulse - dt * 1.6);

    // Linkage scale control (Q / E)
    if (keys.has("KeyQ")) state.player.linkageScale = Math.max(0.7, state.player.linkageScale - dt * 0.8);
    if (keys.has("KeyE")) state.player.linkageScale = Math.min(1.45, state.player.linkageScale + dt * 0.8);

    // Movement affected by thermal phase
    const thermalSpeedMod = state.tempCycle >= 0 ? 1.12 : 0.88;
    const speed = 240 * thermalSpeedMod;
    let dx = 0;
    let dy = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) dy -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) dy += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) dx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) dx += 1;

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    } else if (pointerDown && pointerPos) {
      // Dragging the tracer over the miniature guide maps to the giant wall
      let targetX = pointerPos.x;
      let targetY = pointerPos.y;
      if (pointerPos.x >= 16 && pointerPos.x <= 176 && pointerPos.y >= 40 && pointerPos.y <= H - 40) {
        targetX = 240 + ((pointerPos.x - 32) / 128) * (W - 240);
        targetY = ((pointerPos.y - 110) / (H - 180)) * H;
      }
      const pdx = targetX - state.player.x;
      const pdy = targetY - state.player.y;
      const pdist = Math.hypot(pdx, pdy);
      if (pdist > 4) {
        dx = pdx / pdist;
        dy = pdy / pdist;
      }
    }

    state.player.x = Math.max(40, Math.min(W - 40, state.player.x + dx * speed * dt));
    state.player.y = Math.max(60, Math.min(H - 50, state.player.y + dy * speed * dt));
    state.player.tracing = keys.has("Space") || pointerDown;
    if (!state.player.tracing) {
      state.player.traceLatch = false;
    }

    // Unified trace action for both keyboard (Space) and pointer (drag/click)
    attemptTrace();

    // Update unsynchronized cuckoo weights
    const chimeSlow = state.chimePulse > 0 ? 0.55 : 1.0;
    for (const w of state.weights) {
      const prevHazard = w.hazardState;
      w.hazardTimer += dt;
      w.hazardState = computeHazardState(w.hazardTimer);
      if (prevHazard !== "warning" && w.hazardState === "warning") {
        playCue("warning");
      }
      const speedMod = w.hazardState === "active" ? 1.2 : w.hazardState === "recovery" ? 0.5 : 0.85;
      w.phase += w.speed * speedMod * chimeSlow * dt;
      w.y = Math.max(70, Math.min(H - 55, w.baseY + Math.sin(w.phase) * w.ampY));
      w.x = w.anchorX + Math.cos(w.phase * 0.7) * w.swayAmp;

      if (w.hazardState === "active" && state.invulnTimer <= 0) {
        const hitPos =
          state.activeConstraints && state.activeConstraints.stylusCollision
            ? getScaledStylusPos()
            : state.player;
        const hitDist = Math.hypot(hitPos.x - w.x, hitPos.y - w.y);
        if (hitDist < state.player.radius + w.radius - 3) {
          state.integrity -= 1;
          state.invulnTimer = 1.4;
          emitParticles(hitPos.x, hitPos.y, "#d9534f", 18);
          if (state.integrity <= 0) {
            triggerGameOver("Unsynchronized cuckoo weights damaged the rig (0 / 3 integrity).");
            return;
          }
        }
      }
    }

    // Update particles & chime rings
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.chimeRings.length - 1; i >= 0; i--) {
      const r = state.chimeRings[i];
      r.life -= dt;
      if (r.life <= 0) state.chimeRings.splice(i, 1);
    }
    if (state.invalidCue) {
      state.invalidCue.timer -= dt;
      if (state.invalidCue.timer <= 0) state.invalidCue = null;
    }

    state.score += dt * 10;
    updateHud();
  }

  function triggerLevelComplete(heading = "LEVEL 1 COMPLETE", reason = "All 2 pantograph nodes traced onto the attic wall.") {
    if (state.resultShown) return;
    state.resultShown = true;
    playCue("completion");
    updateHud();
    state.hudFrozen = true;
    state.running = false;
    state.pendingNextLevel = heading === "LEVEL 1 COMPLETE";

    const title = overlay.querySelector("h1");
    const subtitle = overlay.querySelector(".subtitle");
    title.textContent = heading;
    subtitle.innerHTML = `Reason: ${reason}<br><strong>Score:</strong> ${Math.floor(state.score)} &nbsp;|&nbsp; <strong>Time:</strong> ${state.levelTime.toFixed(1)}s`;
    if (state.pendingNextLevel) {
      startBtn.classList.add("hidden");
      nextBtn.classList.remove("hidden");
    } else {
      nextBtn.classList.add("hidden");
      startBtn.classList.remove("hidden");
      startBtn.textContent = "PLAY AGAIN";
    }
    overlay.classList.remove("hidden");
  }

  function triggerGameOver(reason = "Unsynchronized cuckoo weights blocked the route.") {
    if (state.resultShown) return;
    state.resultShown = true;
    updateHud();
    state.hudFrozen = true;
    state.running = false;
    state.gameOver = true;

    const title = overlay.querySelector("h1");
    const subtitle = overlay.querySelector(".subtitle");
    title.textContent = "RIG JAMMED";
    subtitle.innerHTML = `Reason: ${reason}<br><strong>Blueprints Traced:</strong> ${state.blueprintsCompleted} &nbsp;|&nbsp; <strong>Final Score:</strong> ${Math.floor(state.score)}`;
    nextBtn.classList.add("hidden");
    startBtn.classList.remove("hidden");
    startBtn.textContent = "RESTART RIG";
    overlay.classList.remove("hidden");
  }

  function drawBackground() {
    // Attic timber & blueprint wall
    ctx.fillStyle = "#18120e";
    ctx.fillRect(0, 0, W, H);

    // Thermal tint
    const isExp = state.tempCycle >= 0;
    ctx.fillStyle = isExp
      ? `rgba(232, 141, 79, ${0.06 + Math.abs(state.tempCycle) * 0.06})`
      : `rgba(104, 181, 216, ${0.06 + Math.abs(state.tempCycle) * 0.06})`;
    ctx.fillRect(0, 0, W, H);

    // Carved attic rafters (low-contrast background)
    ctx.strokeStyle = "rgba(212, 166, 86, 0.07)";
    ctx.lineWidth = 2;
    for (let x = 80; x < W; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }

    // Miniature blueprint desk on left (high-contrast usable object)
    ctx.fillStyle = "rgba(52, 40, 31, 0.92)";
    ctx.fillRect(16, 40, 160, H - 80);
    ctx.strokeStyle = "#d4a656";
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 40, 160, H - 80);

    ctx.fillStyle = "#f2cf83";
    ctx.font = "600 11px Segoe UI, sans-serif";
    const stageLabel = LEVEL_CONFIGS[state.blueprintsCompleted]
      ? LEVEL_CONFIGS[state.blueprintsCompleted].label
      : `LEVEL ${state.blueprintsCompleted + 1}`;
    ctx.fillText(stageLabel, 28, 62);
    ctx.fillText(`SCALE: ${state.player.linkageScale.toFixed(2)}x`, 28, 80);
    if (state.lastDeviation !== null) {
      ctx.fillText(`DEV: ${state.lastDeviation.toFixed(1)}px`, 28, 98);
    }

    // Miniature guide of the giant wall blueprint
    if (state.nodes.length > 0) {
      ctx.beginPath();
      state.nodes.forEach((n, idx) => {
        const mx = 32 + ((n.x - 240) / (W - 240)) * 128;
        const my = 110 + (n.y / H) * (H - 180);
        if (idx === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      });
      ctx.strokeStyle = "rgba(104, 181, 216, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      state.nodes.forEach((n) => {
        const mx = 32 + ((n.x - 240) / (W - 240)) * 128;
        const my = 110 + (n.y / H) * (H - 180);
        ctx.beginPath();
        ctx.arc(mx, my, 4, 0, Math.PI * 2);
        ctx.fillStyle = n.state === "completed" ? "#d4a656" : n.state === "selected" ? "#f2cf83" : "#68b5d8";
        ctx.fill();
      });
    }
  }

  function drawBlueprint() {
    if (state.nodes.length === 0) return;

    // Connecting lines
    ctx.beginPath();
    state.nodes.forEach((n, idx) => {
      if (idx === 0) ctx.moveTo(n.x, n.y);
      else ctx.lineTo(n.x, n.y);
    });
    ctx.strokeStyle = "rgba(104, 181, 216, 0.35)";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Nodes with distinct idle, selected, and completed states
    state.nodes.forEach((n) => {
      const r = n.shape ? n.shape.radius : 11;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.state === "selected" ? r + 2 : r, 0, Math.PI * 2);
      if (n.state === "completed") {
        ctx.fillStyle = "#d4a656";
        ctx.fill();
        ctx.strokeStyle = "#f2cf83";
        ctx.lineWidth = 2;
        ctx.stroke();
        // Clear success outline
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 5, 0, Math.PI * 2);
        ctx.strokeStyle = "#7dd3fc";
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (n.state === "selected") {
        ctx.fillStyle = "rgba(242, 207, 131, 0.3)";
        ctx.fill();
        ctx.strokeStyle = "#f2cf83";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = "rgba(104, 181, 216, 0.18)";
        ctx.fill();
        ctx.strokeStyle = "rgba(104, 181, 216, 0.65)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    });
  }

  function drawWeights() {
    for (const w of state.weights) {
      // Chain from rafter
      ctx.beginPath();
      ctx.moveTo(w.anchorX, 0);
      ctx.lineTo(w.x, w.y);
      ctx.strokeStyle =
        w.hazardState === "warning"
          ? "rgba(242, 207, 131, 0.7)"
          : w.hazardState === "active"
          ? "rgba(217, 83, 79, 0.75)"
          : "rgba(166, 152, 130, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Warning halo
      if (w.hazardState === "warning") {
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.radius + 9, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(242, 207, 131, 0.85)";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Cuckoo weight body
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.fillStyle = w.hazardState === "recovery" ? "#2a211b" : "#3b2c23";
      ctx.fill();
      ctx.strokeStyle =
        w.hazardState === "active" ? "#d9534f" : w.hazardState === "warning" ? "#f2cf83" : "#7a6a58";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  function drawPlayerRig() {
    const p = state.player;
    const blink = state.invulnTimer > 0 && Math.floor(state.invulnTimer * 12) % 2 === 0;
    if (blink) return;

    const stylus = getScaledStylusPos();
    const chimeSwing =
      !prefersReducedMotion && state.chimePulse > 0
        ? Math.sin(state.chimePulse * Math.PI * 4) * 6 * state.chimePulse
        : 0;

    // Fixed pivot & pantograph linkage arm
    ctx.beginPath();
    ctx.arc(PIVOT.x, PIVOT.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#d4a656";
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(PIVOT.x, PIVOT.y);
    ctx.lineTo((PIVOT.x + stylus.x) * 0.5 + chimeSwing, stylus.y - 36 * p.linkageScale);
    ctx.lineTo(stylus.x, stylus.y);
    ctx.strokeStyle = p.tracing ? "#f2cf83" : "rgba(212, 166, 86, 0.7)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Stylus head
    ctx.beginPath();
    ctx.arc(stylus.x, stylus.y, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = p.tracing ? "#f2cf83" : "#d4a656";
    ctx.fill();
    ctx.strokeStyle = "#18120e";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawParticles() {
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHint() {
    if (state.firstInteractionDone || !state.running) return;
    const firstNode = state.nodes[0];
    if (!firstNode) return;

    ctx.save();
    ctx.font = "600 13px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(20, 16, 13, 0.85)";
    ctx.fillRect(firstNode.x - 145, firstNode.y - 46, 290, 26);
    ctx.strokeStyle = "#f2cf83";
    ctx.lineWidth = 1;
    ctx.strokeRect(firstNode.x - 145, firstNode.y - 46, 290, 26);
    ctx.fillStyle = "#f2cf83";
    ctx.fillText("Hold SPACE or Click on the glowing node", firstNode.x, firstNode.y - 29);
    ctx.restore();
  }

  function drawMotionCues() {
    // Expanding pendulum-chime rings
    for (const r of state.chimeRings) {
      const progress = 1 - r.life / r.maxLife;
      const rad = r.radius + (r.maxRadius - r.radius) * progress;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(125, 211, 252, ${Math.max(0, 1 - progress)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Distinct invalid-action cue
    if (state.invalidCue) {
      const shake = !prefersReducedMotion ? Math.sin(state.invalidCue.timer * 50) * 3 : 0;
      const ix = state.invalidCue.x + shake;
      const iy = state.invalidCue.y;
      ctx.save();
      ctx.beginPath();
      ctx.arc(ix, iy, state.player.radius + 6, 0, Math.PI * 2);
      ctx.strokeStyle = "#d9534f";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ix - 6, iy - 6);
      ctx.lineTo(ix + 6, iy + 6);
      ctx.moveTo(ix + 6, iy - 6);
      ctx.lineTo(ix - 6, iy + 6);
      ctx.stroke();
      ctx.restore();
    }
  }

  function render() {
    drawBackground();
    drawBlueprint();
    drawWeights();
    drawPlayerRig();
    drawParticles();
    drawMotionCues();
    drawHint();
  }

  function loop(timestamp) {
    const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
    lastTime = timestamp;

    update(dt);
    render();

    rafId = requestAnimationFrame(loop);
  }

  window.addEventListener("keydown", (e) => {
    unlockAudio();
    keys.add(e.code);
    if (e.code === "Space") e.preventDefault();
    if (e.code === "KeyM") toggleMute();
    if (e.code === "KeyR") {
      clearHeldInputs();
      startOrRestart(false);
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  canvas.addEventListener("pointerdown", (e) => {
    unlockAudio();
    pointerDown = true;
    pointerPos = getCanvasPointerPos(e);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (pointerDown) {
      pointerPos = getCanvasPointerPos(e);
    }
  });

  window.addEventListener("pointerup", () => {
    pointerDown = false;
    pointerPos = null;
  });

  window.addEventListener("blur", clearHeldInputs);

  function startOrRestart(advanceNext = false) {
    overlay.classList.add("hidden");
    clearHeldInputs();
    if (advanceNext && state.pendingNextLevel) {
      state.pendingNextLevel = false;
      state.resultShown = false;
      state.hudFrozen = false;
      state.running = true;
      state.invulnTimer = 0;
      state.chimePulse = 0;
      state.lastDeviation = null;
      state.particles = [];
      state.player.x = 180;
      state.player.y = H * 0.55;
      state.player.linkageScale = 1.0;
      nextBtn.classList.add("hidden");
      startBtn.classList.remove("hidden");
      spawnBlueprint(state.blueprintsCompleted);
      spawnWeights(state.blueprintsCompleted);
      updateHud();
    } else {
      resetGame();
    }
    if (!rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  }

  startBtn.addEventListener("click", () => {
    unlockAudio();
    startOrRestart(false);
  });
  nextBtn.addEventListener("click", () => {
    unlockAudio();
    startOrRestart(true);
  });
  retryBtn.addEventListener("click", () => {
    unlockAudio();
    startOrRestart(false);
  });
  muteBtn.addEventListener("click", toggleMute);

  // Initial static render before Start is clicked
  render();

  globalThis.__G0665__ = {
    state,
    PIVOT,
    LEVEL_CONFIGS,
    getScaledStylusPos,
    getCanvasPointerPos,
    computeHazardState,
    attemptTrace,
    update,
    resetGame,
    clearHeldInputs,
    toggleMute,
  };
})();
