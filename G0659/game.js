(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("startOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const retryFooterBtn = document.getElementById("retryFooterBtn");
  const muteBtn = document.getElementById("muteBtn");
  const pointerCoordsEl = document.getElementById("pointerCoords");

  const levelValEl = document.getElementById("level-val");
  const tidePhaseEl = document.getElementById("tide-phase");
  const progressValEl = document.getElementById("progress-val");
  const scoreValEl = document.getElementById("score-val");
  const timeSurvivedEl = document.getElementById("time-survived");
  const gameOverReasonEl = document.getElementById("gameOverReason");
  const finalTimeEl = document.getElementById("finalTime");
  const finalCyclesEl = document.getElementById("finalCycles");

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const TIDE_DURATION = 12; // seconds per ebb or flood interval
  const TARGET_FPS = 20;
  const FRAME_INTERVAL = 1000 / TARGET_FPS;

  const INITIAL_RELAYS = [
    { id: 0, x: 370, y: 185, r: 26, shape: "hex", channel: 0, targets: [0, 1], label: "NODE A" },
    { id: 1, x: 370, y: 355, r: 26, shape: "diamond", channel: 0, targets: [1, 2], label: "NODE B" }
  ];

  const state = {
    running: false,
    gameOver: false,
    completed: false,
    level: 1,
    level1Completed: false,
    barrierHits: 0,
    shakeTimer: 0,
    muted: false,
    audioCtx: null,
    lastTime: 0,
    elapsed: 0,
    score: 0,
    tideTimer: TIDE_DURATION,
    tidePhase: "EBB", // "EBB" (left->right) or "FLOOD" (right->left)
    cycle: 1,
    embers: [],
    relays: [],
    barriers: [],
    doors: [],
    particles: [],
    pulses: [],
    hoverTarget: null,
    hazardsActive: false,
    keys: new Set(),
    charges: 0,
    chargeBuffer: 0
  };

  function resetGame() {
    state.running = true;
    state.gameOver = false;
    state.completed = false;
    state.elapsed = 0;
    state.score = 0;
    state.tideTimer = state.level === 2 ? 10 : TIDE_DURATION;
    state.tidePhase = "EBB";
    state.cycle = 1;
    state.pulses = [];
    state.charges = 1;
    state.chargeBuffer = 0;
    state.barrierHits = 0;
    state.hazardsActive = state.level === 2;
    if (nextLevelBtn) nextLevelBtn.style.display = "none";

    // Cooling embers on the left reef shelf
    state.embers = [
      { id: 0, x: 130, y: 140, r: 28, heat: 88, cooldown: 0, label: "EMBER A" },
      { id: 1, x: 130, y: 270, r: 28, heat: 88, cooldown: 0, label: "EMBER B" },
      { id: 2, x: 130, y: 400, r: 28, heat: 88, cooldown: 0, label: "EMBER C" }
    ];

    // Two-node thermophile relay network (cloned from INITIAL_RELAYS so reset restores layout)
    state.relays = INITIAL_RELAYS.map((r) => ({
      ...r,
      homeX: r.x,
      homeY: r.y,
      status: "idle" // "idle" | "selected" | "completed"
    }));
    state.selectedRelayId = null;

    // Calcifying tide barriers (dormant in Level 1, warning/active/recovery in Level 2)
    state.barriers = [
      { id: 0, x: 585, y: 140, baseY: 140, w: 22, h: 82, phaseOffset: 0.0, calcified: false, progress: 0, hazardState: "recovery" },
      { id: 1, x: 585, y: 270, baseY: 270, w: 22, h: 82, phaseOffset: 0.33, calcified: false, progress: 0, hazardState: "recovery" },
      { id: 2, x: 585, y: 400, baseY: 400, w: 22, h: 82, phaseOffset: 0.66, calcified: false, progress: 0, hazardState: "recovery" }
    ];

    // Auxiliary doors on the right reef wall (1 charge per door; moving in Level 2)
    state.doors = [
      { id: 0, x: 820, y: 140, baseY: 140, w: 46, h: 72, power: 75, charged: false, credited: false, label: "AUX-1" },
      { id: 1, x: 820, y: 270, baseY: 270, w: 46, h: 72, power: 75, charged: false, credited: false, label: "AUX-2" },
      { id: 2, x: 820, y: 400, baseY: 400, w: 46, h: 72, power: 75, charged: false, credited: false, label: "AUX-3" }
    ];

    // Bioluminescent current particles
    state.particles = Array.from({ length: 65 }, () => ({
      x: Math.random() * WIDTH,
      y: 40 + Math.random() * (HEIGHT - 80),
      speed: 35 + Math.random() * 55,
      size: 1.5 + Math.random() * 2.5,
      alpha: 0.25 + Math.random() * 0.55
    }));

    updateHud();
  }

  function formatTime(sec) {
    const total = Math.floor(sec);
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function updateHud() {
    const chargedCount = state.doors.filter((d) => d.charged).length;
    const totalDoors = state.doors.length || 3;
    if (levelValEl) levelValEl.textContent = String(state.level);
    tidePhaseEl.textContent = state.tidePhase;
    tidePhaseEl.className = `value ${state.tidePhase.toLowerCase()}`;
    if (progressValEl) progressValEl.textContent = `${chargedCount}/${totalDoors}`;
    if (scoreValEl) scoreValEl.textContent = String(Math.floor(state.score));
    timeSurvivedEl.textContent = formatTime(state.elapsed);
  }

  function playSfx(type) {
    if (state.muted) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.audioCtx) state.audioCtx = new AudioCtx();
      const ctxA = state.audioCtx;
      if (ctxA.state === "suspended") ctxA.resume();

      const now = ctxA.currentTime;
      const tone = (freq, start, dur, wave = "sine", gainVal = 0.08) => {
        const osc = ctxA.createOscillator();
        const gain = ctxA.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(gainVal, now + start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.connect(gain);
        gain.connect(ctxA.destination);
        osc.start(now + start);
        osc.stop(now + start + dur);
      };

      if (type === "valid") {
        tone(520, 0, 0.06, "sine", 0.07);
        tone(660, 0.05, 0.08, "sine", 0.06);
      } else if (type === "warning") {
        tone(320, 0, 0.12, "triangle", 0.08);
      } else if (type === "victory") {
        tone(523, 0, 0.12, "sine", 0.09);
        tone(659, 0.11, 0.12, "sine", 0.09);
        tone(784, 0.22, 0.22, "sine", 0.1);
      }
    } catch (_) {
      // Ignore audio errors when autoplay is blocked
    }
  }

  function triggerCompleted() {
    state.running = false;
    state.completed = true;
    playSfx("victory");
    if (state.level === 1) state.level1Completed = true;
    updateHud();
    const heading = gameOverOverlay.querySelector("h2");
    if (heading) heading.textContent = state.level === 1 ? "LEVEL 1 COMPLETED" : "LEVEL 2 COMPLETED";
    gameOverReasonEl.textContent = state.level === 2
      ? `Both stages completed & all barriers avoided! Final Score: ${Math.floor(state.score)}`
      : `All ${state.doors.length} auxiliary doors powered! Final Score: ${Math.floor(state.score)}`;
    finalTimeEl.textContent = formatTime(state.elapsed);
    finalCyclesEl.textContent = String(state.cycle);
    if (nextLevelBtn) nextLevelBtn.style.display = state.level === 1 ? "inline-block" : "none";
    gameOverOverlay.classList.remove("hidden");
  }

  function triggerGameOver(reason) {
    state.running = false;
    state.gameOver = true;
    const heading = gameOverOverlay.querySelector("h2");
    if (heading) heading.textContent = "REEF HABITAT COLD";
    gameOverReasonEl.textContent = reason;
    finalTimeEl.textContent = formatTime(state.elapsed);
    finalCyclesEl.textContent = String(state.cycle);
    gameOverOverlay.classList.remove("hidden");
  }

  function update(dt) {
    state.elapsed += dt;

    // Tide reversal timer (Level 1 = 12s, Level 2 = 10s balanced pacing)
    state.tideTimer -= dt;
    if (state.tideTimer <= 0) {
      state.tideTimer = state.level === 2 ? 10 : TIDE_DURATION;
      if (state.tidePhase === "EBB") {
        state.tidePhase = "FLOOD";
      } else {
        state.tidePhase = "EBB";
        state.cycle += 1;
      }
    }

    // Update current particles
    const dir = state.tidePhase === "EBB" ? 1 : -1;
    for (const p of state.particles) {
      p.x += dir * p.speed * dt;
      if (p.x > WIDTH + 10) p.x = -10;
      if (p.x < -10) p.x = WIDTH + 10;
    }

    // Calcifying barriers & doors move in Level 2 with balanced WARNING -> ACTIVE -> RECOVERY periods
    if (state.hazardsActive) {
      const cycleDuration = 7.5;
      for (const b of state.barriers) {
        const p = ((state.elapsed / cycleDuration) + b.phaseOffset) % 1;
        b.progress = p;
        if (p < 0.42) {
          b.hazardState = "recovery";
          b.calcified = false;
        } else if (p < 0.66) {
          b.hazardState = "warning";
          b.calcified = false;
        } else {
          b.hazardState = "active";
          b.calcified = true;
        }
        b.y = b.baseY + Math.sin(state.elapsed * 0.85 + b.phaseOffset * Math.PI * 2) * 20;
      }
      for (const d of state.doors) {
        d.y = d.baseY + Math.sin(state.elapsed * 0.7 + d.id * 1.7) * 16;
      }
    } else {
      for (const b of state.barriers) {
        b.progress = 0;
        b.hazardState = "recovery";
        b.calcified = false;
        b.y = b.baseY;
      }
      for (const d of state.doors) {
        d.y = d.baseY;
      }
    }

    // Update embers (cool down over time)
    const coolRate = 3.2 + Math.min(state.cycle * 0.25, 3.0);
    for (const e of state.embers) {
      e.heat = Math.max(0, e.heat - coolRate * dt);
      if (e.cooldown > 0) e.cooldown = Math.max(0, e.cooldown - dt);
    }

    // Reset door incoming power tracking
    const doorGain = [0, 0, 0];
    const tideBonus = state.tidePhase === "EBB" ? 1.15 : 0.85;

    for (let i = 0; i < state.relays.length; i++) {
      const relay = state.relays[i];
      const ember = state.embers[i];
      if (!ember || ember.heat <= 2) continue;

      const targetDoorIdx = relay.targets[relay.channel];
      const barrier = state.barriers[targetDoorIdx];

      if (!barrier.calcified) {
        doorGain[targetDoorIdx] += (ember.heat / 100) * 18.0 * tideBonus;
        state.chargeBuffer += (ember.heat / 100) * 0.28 * dt;
      } else if (state.hazardsActive) {
        state.barrierHits += 1;
      }
    }

    // Generate whole energy charges from connected cooling embers
    while (state.chargeBuffer >= 1) {
      state.chargeBuffer -= 1;
      state.charges = Math.min(9, state.charges + 1);
    }

    // Spend one charge per uncharged door that is actively connected
    for (let i = 0; i < state.relays.length; i++) {
      const relay = state.relays[i];
      const ember = state.embers[i];
      if (!ember || ember.heat <= 2) continue;
      const targetDoor = state.doors[relay.targets[relay.channel]];
      const barrier = state.barriers[relay.targets[relay.channel]];
      if (targetDoor && !targetDoor.charged && !targetDoor.credited && !barrier.calcified && state.charges >= 1) {
        state.charges -= 1;
        targetDoor.charged = true;
        targetDoor.credited = true;
        targetDoor.power = 100;
        state.score += 100;
        state.pulses.push({ x: targetDoor.x + targetDoor.w / 2, y: targetDoor.y, r: 22, alpha: 0.95, color: "#34d399" });
      }
    }

    // Update auxiliary doors
    const doorDrain = 7.8 + Math.min(state.cycle * 0.3, 3.5);
    let poweredDoors = 0;
    for (let i = 0; i < state.doors.length; i++) {
      const d = state.doors[i];
      d.power = Math.max(0, Math.min(100, d.power + (doorGain[i] - doorDrain) * dt));
      if (d.power > 0) poweredDoors += 1;
    }

    // Update thermophile relay completion state
    for (const r of state.relays) {
      const targetDoor = state.doors[r.targets[r.channel]];
      if (targetDoor && targetDoor.power >= 90) {
        r.status = "completed";
      } else if (state.selectedRelayId === r.id) {
        r.status = "selected";
      } else {
        r.status = "idle";
      }
    }

    // Update click pulses & brief shake
    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    for (let i = state.pulses.length - 1; i >= 0; i--) {
      const pulse = state.pulses[i];
      pulse.r += (reducedMotion ? 20 : 70) * dt;
      pulse.alpha -= 1.8 * dt;
      if (pulse.alpha <= 0) state.pulses.splice(i, 1);
    }

    updateHud();

    if (state.level === 2 && state.barrierHits > 0) {
      triggerGameOver("Failure: Thermal conduit struck an ACTIVE calcifying barrier.");
    } else if (state.doors.length > 0 && state.doors.every((d) => d.charged)) {
      if (state.level === 2 && !state.level1Completed) {
        triggerGameOver("Failure: Complete Level 1 before claiming Level 2 victory.");
      } else {
        triggerCompleted();
      }
    } else if (poweredDoors === 0) {
      triggerGameOver("Failure: All auxiliary doors lost thermal power.");
    } else if (state.embers.every((e) => e.heat <= 0)) {
      triggerGameOver("Failure: All cooling embers extinguished.");
    }
  }

  function drawReefBackground() {
    // Glowing underwater reef backdrop
    const grad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    grad.addColorStop(0, "#02101a");
    grad.addColorStop(0.45, "#052236");
    grad.addColorStop(1, "#031320");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Soft bioluminescent light shafts from above
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const sx = 180 + i * 300;
      const shaft = ctx.createLinearGradient(sx, 0, sx + 40, HEIGHT);
      shaft.addColorStop(0, "rgba(34, 211, 238, 0.09)");
      shaft.addColorStop(0.6, "rgba(16, 185, 129, 0.04)");
      shaft.addColorStop(1, "rgba(2, 16, 26, 0)");
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(sx - 50, 0);
      ctx.lineTo(sx + 80, 0);
      ctx.lineTo(sx + 180, HEIGHT);
      ctx.lineTo(sx - 10, HEIGHT);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Glowing coral shelf silhouettes along bottom edge
    const coralColors = ["rgba(34, 211, 238, 0.14)", "rgba(52, 211, 153, 0.12)", "rgba(14, 165, 233, 0.1)"];
    for (let i = 0; i < 7; i++) {
      const cx = 80 + i * 135;
      const cr = 55 + (i % 3) * 20;
      ctx.fillStyle = coralColors[i % coralColors.length];
      ctx.beginPath();
      ctx.arc(cx, HEIGHT + 18, cr, Math.PI, 0);
      ctx.fill();
    }

    // Bioluminescent reef shelves
    ctx.fillStyle = "rgba(14, 116, 144, 0.13)";
    ctx.strokeStyle = "rgba(34, 211, 238, 0.18)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(45, 70, 175, 400, 18);
    ctx.roundRect(305, 110, 130, 320, 18);
    ctx.roundRect(760, 70, 145, 400, 18);
    ctx.fill();
    ctx.stroke();

    // Current particles
    for (const p of state.particles) {
      ctx.fillStyle = state.tidePhase === "EBB"
        ? `rgba(34, 211, 238, ${p.alpha})`
        : `rgba(52, 211, 153, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tide progress bar at top of canvas
    const maxTide = state.level === 2 ? 10 : TIDE_DURATION;
    const pct = Math.max(0, state.tideTimer / maxTide);
    ctx.fillStyle = "rgba(15, 23, 42, 0.7)";
    ctx.fillRect(24, 18, WIDTH - 48, 8);
    ctx.fillStyle = state.tidePhase === "EBB" ? "#22d3ee" : "#34d399";
    ctx.fillRect(24, 18, (WIDTH - 48) * pct, 8);

    // Energy charges readout badge
    ctx.fillStyle = "rgba(8, 28, 40, 0.85)";
    ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(24, 34, 180, 26, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`CHARGES: ${state.charges}  (1 / door)`, 36, 51);

    // Brief on-canvas hint pill
    ctx.fillStyle = "rgba(8, 28, 40, 0.78)";
    ctx.strokeStyle = "rgba(34, 211, 238, 0.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(WIDTH / 2 - 210, HEIGHT - 38, 420, 26, 13);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#bae6fd";
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Hint: Click embers to stoke & nodes to route heat — hazards dormant", WIDTH / 2, HEIGHT - 21);
  }

  function drawNetworkConnections() {
    for (let i = 0; i < state.relays.length; i++) {
      const ember = state.embers[i];
      const relay = state.relays[i];
      if (!ember) continue;
      const targetIdx = relay.targets[relay.channel];
      const door = state.doors[targetIdx];
      const barrier = state.barriers[targetIdx];

      // Ember -> Relay heat gradient conduit
      const eGrad = ctx.createLinearGradient(ember.x + ember.r, ember.y, relay.x - relay.r, relay.y);
      if (ember.heat > 20) {
        eGrad.addColorStop(0, "#fb923c");
        eGrad.addColorStop(0.5, "#f59e0b");
        eGrad.addColorStop(1, "#22d3ee");
      } else {
        eGrad.addColorStop(0, "rgba(120, 53, 15, 0.5)");
        eGrad.addColorStop(1, "rgba(100, 116, 139, 0.35)");
      }
      ctx.strokeStyle = eGrad;
      ctx.lineWidth = ember.heat > 20 ? 5.5 : 3.5;
      if (!reducedMotion && ember.heat > 20) {
        ctx.setLineDash([12, 8]);
        ctx.lineDashOffset = -state.elapsed * 44;
      }
      ctx.beginPath();
      ctx.moveTo(ember.x + ember.r, ember.y);
      ctx.lineTo(relay.x - relay.r, relay.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Relay -> Door heat gradient conduit (through barrier)
      const blocked = barrier.calcified || ember.heat <= 2;
      const dGrad = ctx.createLinearGradient(relay.x + relay.r, relay.y, door.x, door.y);
      if (blocked) {
        dGrad.addColorStop(0, "rgba(251, 113, 133, 0.45)");
        dGrad.addColorStop(1, "rgba(251, 113, 133, 0.2)");
      } else {
        dGrad.addColorStop(0, "#f59e0b");
        dGrad.addColorStop(0.55, "#22d3ee");
        dGrad.addColorStop(1, "#34d399");
      }
      ctx.strokeStyle = dGrad;
      ctx.lineWidth = blocked ? 2.5 : 5.5;
      if (blocked) {
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = 0;
      } else if (!reducedMotion) {
        ctx.setLineDash([14, 8]);
        ctx.lineDashOffset = -state.elapsed * 52;
      }
      ctx.beginPath();
      ctx.moveTo(relay.x + relay.r, relay.y);
      ctx.lineTo(door.x, door.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawEntities() {
    // Embers
    for (const e of state.embers) {
      const isHover = state.hoverTarget && state.hoverTarget.type === "ember" && state.hoverTarget.id === e.id;
      const glow = 10 + (e.heat / 100) * 20 + (isHover ? 10 : 0);
      ctx.save();
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = glow;
      const eRad = ctx.createRadialGradient(e.x - 6, e.y - 6, 4, e.x, e.y, e.r);
      if (e.heat > 25) {
        eRad.addColorStop(0, "#fef08a");
        eRad.addColorStop(0.55, "#f59e0b");
        eRad.addColorStop(1, "#c2410c");
      } else {
        eRad.addColorStop(0, "#b45309");
        eRad.addColorStop(1, "#451a03");
      }
      ctx.fillStyle = eRad;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + (isHover ? 2 : 0), 0, Math.PI * 2);
      ctx.fill();
      if (isHover) {
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = "#fffbeb";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${Math.round(e.heat)}%`, e.x, e.y + 4);
      ctx.fillStyle = "#93c5fd";
      ctx.fillText(e.label, e.x, e.y + e.r + 16);
    }

    // Two-node Thermophile Relays with shape + idle/selected/completed states
    for (const r of state.relays) {
      const isHover = state.hoverTarget && state.hoverTarget.type === "relay" && state.hoverTarget.id === r.id;
      const drawR = r.r + (isHover ? 2 : 0) + (r.status === "selected" ? 3 : 0);

      let strokeColor = "#22d3ee";
      let glowColor = "#22d3ee";
      let statusText = "IDLE";
      let statusColor = "#7dd3fc";

      if (r.status === "selected") {
        strokeColor = "#fde047";
        glowColor = "#facc15";
        statusText = "SELECTED";
        statusColor = "#fef08a";
      } else if (r.status === "completed") {
        strokeColor = "#34d399";
        glowColor = "#10b981";
        statusText = "COMPLETED";
        statusColor = "#6ee7b7";
      } else if (r.channel === 1) {
        strokeColor = "#38bdf8";
      }

      ctx.save();
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = isHover || r.status === "selected" ? 24 : 14;
      const rRad = ctx.createRadialGradient(r.x, r.y, 4, r.x, r.y, drawR);
      rRad.addColorStop(0, r.status === "completed" ? "#065f46" : "#155e75");
      rRad.addColorStop(1, r.status === "completed" ? "#022c22" : "#082f49");
      ctx.fillStyle = rRad;
      ctx.strokeStyle = isHover ? "#f8fafc" : strokeColor;
      ctx.lineWidth = r.status === "selected" || isHover ? 3.5 : 3;

      ctx.beginPath();
      if (r.shape === "hex") {
        for (let k = 0; k < 6; k++) {
          const angle = (Math.PI / 3) * k - Math.PI / 6;
          const px = r.x + Math.cos(angle) * drawR;
          const py = r.y + Math.sin(angle) * drawR;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else {
        ctx.moveTo(r.x, r.y - drawR);
        ctx.lineTo(r.x + drawR, r.y);
        ctx.lineTo(r.x, r.y + drawR);
        ctx.lineTo(r.x - drawR, r.y);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();

      // Selected outer ring
      if (r.status === "selected") {
        ctx.strokeStyle = "rgba(253, 224, 71, 0.55)";
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(r.x, r.y, drawR + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();

      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(r.status === "completed" ? `✓ CH ${r.channel + 1}` : `CH ${r.channel + 1}`, r.x, r.y + 4);
      ctx.fillStyle = statusColor;
      ctx.font = "bold 9px Segoe UI, sans-serif";
      ctx.fillText(`${r.label} · ${statusText}`, r.x, r.y + drawR + 16);
    }

    // Calcifying Barriers (dormant when hazardsActive is false)
    for (const b of state.barriers) {
      if (!state.hazardsActive) {
        ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
        ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        ctx.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(186, 230, 253, 0.65)";
        ctx.font = "10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("DORMANT", b.x, b.y - b.h / 2 - 8);
      } else if (b.hazardState === "warning") {
        ctx.fillStyle = "rgba(245, 158, 11, 0.32)";
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 3]);
        ctx.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        ctx.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        ctx.setLineDash([]);
        ctx.fillStyle = "#fef08a";
        ctx.font = "bold 10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("WARNING", b.x, b.y - b.h / 2 - 8);
      } else {
        ctx.fillStyle = b.calcified ? "rgba(251, 113, 133, 0.85)" : "rgba(56, 189, 248, 0.2)";
        ctx.strokeStyle = b.calcified ? "#fb7185" : "#38bdf8";
        ctx.lineWidth = 2;
        ctx.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        ctx.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        ctx.fillStyle = b.calcified ? "#ffe4e6" : "#bae6fd";
        ctx.font = "bold 10px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(b.calcified ? "ACTIVE" : "RECOVERY", b.x, b.y - b.h / 2 - 8);
      }
    }

    // Auxiliary Doors
    for (const d of state.doors) {
      const alive = d.power > 0;
      ctx.fillStyle = alive ? "rgba(16, 185, 129, 0.22)" : "rgba(244, 63, 94, 0.2)";
      ctx.strokeStyle = alive ? "#34d399" : "#fb7185";
      ctx.lineWidth = 2.5;
      ctx.fillRect(d.x, d.y - d.h / 2, d.w, d.h);
      ctx.strokeRect(d.x, d.y - d.h / 2, d.w, d.h);

      // Power fill
      const fillH = (d.power / 100) * (d.h - 8);
      ctx.fillStyle = d.power > 30 ? "#34d399" : "#f59e0b";
      ctx.fillRect(d.x + 4, d.y + d.h / 2 - 4 - fillH, d.w - 8, fillH);

      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(d.label, d.x + d.w / 2, d.y - d.h / 2 - 8);
      ctx.fillText(d.charged ? "1/1 CHG" : `${Math.round(d.power)}%`, d.x + d.w / 2, d.y + d.h / 2 + 16);
    }

    // Click / success / invalid pulses
    for (const p of state.pulses) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.strokeStyle = p.color || "#22d3ee";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function render() {
    ctx.save();
    if (!reducedMotion && state.shakeTimer > 0) {
      const mag = state.shakeTimer * 18;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }
    drawReefBackground();
    drawNetworkConnections();
    drawEntities();
    ctx.restore();
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const elapsedMs = timestamp - state.lastTime;

    if (elapsedMs >= FRAME_INTERVAL) {
      const dt = Math.min(elapsedMs / 1000, 0.1);
      state.lastTime = timestamp - (elapsedMs % FRAME_INTERVAL);
      if (state.running) {
        update(dt);
      }
      render();
    }
    requestAnimationFrame(loop);
  }

  function mapPointerToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? WIDTH / rect.width : 1;
    const scaleY = rect.height > 0 ? HEIGHT / rect.height : 1;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  function handleCanvasMove(event) {
    const pt = mapPointerToCanvas(event.clientX, event.clientY);
    if (pointerCoordsEl) {
      pointerCoordsEl.textContent = `PTR: ${Math.round(pt.x)}, ${Math.round(pt.y)}`;
    }

    let found = null;
    for (const r of state.relays) {
      if (Math.hypot(pt.x - r.x, pt.y - r.y) <= r.r + 8) {
        found = { type: "relay", id: r.id };
        break;
      }
    }
    if (!found) {
      for (const e of state.embers) {
        if (Math.hypot(pt.x - e.x, pt.y - e.y) <= e.r + 8) {
          found = { type: "ember", id: e.id };
          break;
        }
      }
    }
    state.hoverTarget = found;
    canvas.style.cursor = found ? "pointer" : "default";
  }

  function stokeEmber(index) {
    const e = state.embers[index];
    if (!e) return;
    if (e.cooldown > 0) {
      playSfx("warning");
      state.pulses.push({ x: e.x, y: e.y, r: e.r, alpha: 0.9, color: "#fb7185" });
      if (!reducedMotion) state.shakeTimer = 0.16;
      return;
    }
    e.heat = Math.min(100, e.heat + 24);
    e.cooldown = 1.2;
    playSfx("valid");
    state.pulses.push({ x: e.x, y: e.y, r: e.r, alpha: 0.9, color: "#34d399" });
  }

  function selectRelay(index) {
    const r = state.relays[index];
    if (!r) return;
    state.selectedRelayId = r.id;
    state.pulses.push({ x: r.x, y: r.y, r: r.r, alpha: 0.7 });
  }

  function toggleSelectedRelay() {
    if (state.selectedRelayId === null) {
      state.selectedRelayId = 0;
    }
    const r = state.relays.find((item) => item.id === state.selectedRelayId);
    if (!r) return;
    r.channel = (r.channel + 1) % r.targets.length;
    state.pulses.push({ x: r.x, y: r.y, r: r.r, alpha: 0.9 });
  }

  function clearInput() {
    state.keys.clear();
    state.hoverTarget = null;
    canvas.style.cursor = "default";
  }

  function handleKeyDown(event) {
    if (event.repeat) return; // Ignore held-key repeats to prevent double credits
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", " "].includes(key)) {
      event.preventDefault();
    }

    if (key === "r") {
      startOverlay.classList.add("hidden");
      gameOverOverlay.classList.add("hidden");
      resetGame();
      return;
    }

    if (!state.running) return;
    state.keys.add(key);

    if (key === "1") stokeEmber(0);
    else if (key === "2") stokeEmber(1);
    else if (key === "3") stokeEmber(2);
    else if (key === "q" || key === "arrowup") selectRelay(0);
    else if (key === "e" || key === "arrowdown") selectRelay(1);
    else if (key === " " || key === "enter") toggleSelectedRelay();
  }

  function handleKeyUp(event) {
    state.keys.delete(event.key.toLowerCase());
  }

  function handleCanvasClick(event) {
    const pt = mapPointerToCanvas(event.clientX, event.clientY);
    const mx = pt.x;
    const my = pt.y;

    if (!state.running) return;

    // Check relays: aligned with visual radius r.r
    for (const r of state.relays) {
      if (Math.hypot(mx - r.x, my - r.y) <= r.r) {
        if (state.selectedRelayId === r.id) {
          r.channel = (r.channel + 1) % r.targets.length;
        } else {
          state.selectedRelayId = r.id;
        }
        state.pulses.push({ x: r.x, y: r.y, r: r.r, alpha: 0.9, color: "#22d3ee" });
        return;
      }
    }

    // Check embers: aligned with visual radius e.r
    for (const e of state.embers) {
      if (Math.hypot(mx - e.x, my - e.y) <= e.r) {
        stokeEmber(e.id);
        return;
      }
    }
  }

  startBtn.addEventListener("click", () => {
    startOverlay.classList.add("hidden");
    resetGame();
  });

  if (nextLevelBtn) {
    nextLevelBtn.addEventListener("click", () => {
      state.level = 2;
      gameOverOverlay.classList.add("hidden");
      resetGame();
    });
  }

  restartBtn.addEventListener("click", () => {
    gameOverOverlay.classList.add("hidden");
    resetGame();
  });

  if (muteBtn) {
    muteBtn.addEventListener("click", () => {
      state.muted = !state.muted;
      muteBtn.textContent = state.muted ? "SFX: OFF" : "SFX: ON";
    });
  }

  if (retryFooterBtn) {
    retryFooterBtn.addEventListener("click", () => {
      startOverlay.classList.add("hidden");
      gameOverOverlay.classList.add("hidden");
      resetGame();
    });
  }

  canvas.addEventListener("pointermove", handleCanvasMove);
  canvas.addEventListener("click", handleCanvasClick);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", clearInput);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearInput();
  });

  window.__G0659__ = { WIDTH, HEIGHT, mapPointerToCanvas };

  resetGame();
  state.running = false;
  requestAnimationFrame(loop);
})();
