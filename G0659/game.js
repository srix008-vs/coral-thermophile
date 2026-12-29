(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("startOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const startBtn = document.getElementById("startBtn");
  const restartBtn = document.getElementById("restartBtn");
  const retryFooterBtn = document.getElementById("retryFooterBtn");
  const pointerCoordsEl = document.getElementById("pointerCoords");

  const tidePhaseEl = document.getElementById("tide-phase");
  const cycleCountEl = document.getElementById("cycle-count");
  const timeSurvivedEl = document.getElementById("time-survived");
  const gameOverReasonEl = document.getElementById("gameOverReason");
  const finalTimeEl = document.getElementById("finalTime");
  const finalCyclesEl = document.getElementById("finalCycles");

  const WIDTH = canvas.width;
  const HEIGHT = canvas.height;

  const TIDE_DURATION = 12; // seconds per ebb or flood interval

  const state = {
    running: false,
    gameOver: false,
    lastTime: 0,
    elapsed: 0,
    tideTimer: TIDE_DURATION,
    tidePhase: "EBB", // "EBB" (left->right) or "FLOOD" (right->left)
    cycle: 1,
    embers: [],
    relays: [],
    barriers: [],
    doors: [],
    particles: [],
    pulses: []
  };

  function resetGame() {
    state.running = true;
    state.gameOver = false;
    state.elapsed = 0;
    state.tideTimer = TIDE_DURATION;
    state.tidePhase = "EBB";
    state.cycle = 1;
    state.pulses = [];

    // Cooling embers on the left reef shelf
    state.embers = [
      { id: 0, x: 130, y: 140, r: 28, heat: 88, cooldown: 0, label: "EMBER A" },
      { id: 1, x: 130, y: 270, r: 28, heat: 88, cooldown: 0, label: "EMBER B" },
      { id: 2, x: 130, y: 400, r: 28, heat: 88, cooldown: 0, label: "EMBER C" }
    ];

    // Thermophile relay nodes: route 0 = upper/straight, route 1 = cross/lower
    state.relays = [
      { id: 0, x: 370, y: 140, r: 22, channel: 0, targets: [0, 1] },
      { id: 1, x: 370, y: 270, r: 22, channel: 0, targets: [1, 2] },
      { id: 2, x: 370, y: 400, r: 22, channel: 0, targets: [2, 0] }
    ];

    // Calcifying tide barriers along the middle-right shelf
    state.barriers = [
      { id: 0, x: 585, y: 140, w: 22, h: 82, phaseOffset: 0.0, calcified: false, progress: 0 },
      { id: 1, x: 585, y: 270, w: 22, h: 82, phaseOffset: 2.1, calcified: false, progress: 0 },
      { id: 2, x: 585, y: 400, w: 22, h: 82, phaseOffset: 4.2, calcified: false, progress: 0 }
    ];

    // Auxiliary doors on the right reef wall
    state.doors = [
      { id: 0, x: 820, y: 140, w: 46, h: 72, power: 75, label: "AUX-1" },
      { id: 1, x: 820, y: 270, w: 46, h: 72, power: 75, label: "AUX-2" },
      { id: 2, x: 820, y: 400, w: 46, h: 72, power: 75, label: "AUX-3" }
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
    tidePhaseEl.textContent = state.tidePhase;
    tidePhaseEl.className = `value ${state.tidePhase.toLowerCase()}`;
    cycleCountEl.textContent = String(state.cycle);
    timeSurvivedEl.textContent = formatTime(state.elapsed);
  }

  function triggerGameOver(reason) {
    state.running = false;
    state.gameOver = true;
    gameOverReasonEl.textContent = reason;
    finalTimeEl.textContent = formatTime(state.elapsed);
    finalCyclesEl.textContent = String(state.cycle);
    gameOverOverlay.classList.remove("hidden");
  }

  function update(dt) {
    state.elapsed += dt;

    // Tide reversal timer
    state.tideTimer -= dt;
    if (state.tideTimer <= 0) {
      state.tideTimer = TIDE_DURATION;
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

    // Update calcifying barriers (oscillate between open and calcified)
    const barrierSpeed = 0.75 + Math.min(state.cycle * 0.06, 0.75);
    for (const b of state.barriers) {
      const wave = Math.sin(state.elapsed * barrierSpeed + b.phaseOffset);
      b.progress = (wave + 1) * 0.5; // 0..1
      b.calcified = wave > 0.35;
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
      if (ember.heat <= 2) continue;

      const targetDoorIdx = relay.targets[relay.channel];
      const barrier = state.barriers[targetDoorIdx];

      if (!barrier.calcified) {
        doorGain[targetDoorIdx] += (ember.heat / 100) * 14.5 * tideBonus;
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

    // Update click pulses
    for (let i = state.pulses.length - 1; i >= 0; i--) {
      const pulse = state.pulses[i];
      pulse.r += 70 * dt;
      pulse.alpha -= 1.8 * dt;
      if (pulse.alpha <= 0) state.pulses.splice(i, 1);
    }

    updateHud();

    if (poweredDoors === 0) {
      triggerGameOver("All auxiliary doors lost thermal power.");
    } else if (state.embers.every((e) => e.heat <= 0)) {
      triggerGameOver("All cooling embers extinguished.");
    }
  }

  function drawReefBackground() {
    const grad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    grad.addColorStop(0, "#03121c");
    grad.addColorStop(0.5, "#061e2e");
    grad.addColorStop(1, "#04131f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Bioluminescent reef shelves
    ctx.fillStyle = "rgba(14, 116, 144, 0.12)";
    ctx.beginPath();
    ctx.roundRect(45, 75, 175, 410, 18);
    ctx.roundRect(305, 75, 130, 410, 18);
    ctx.roundRect(760, 75, 145, 410, 18);
    ctx.fill();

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
    const pct = Math.max(0, state.tideTimer / TIDE_DURATION);
    ctx.fillStyle = "rgba(15, 23, 42, 0.7)";
    ctx.fillRect(24, 18, WIDTH - 48, 8);
    ctx.fillStyle = state.tidePhase === "EBB" ? "#22d3ee" : "#34d399";
    ctx.fillRect(24, 18, (WIDTH - 48) * pct, 8);
  }

  function drawNetworkConnections() {
    for (let i = 0; i < state.relays.length; i++) {
      const ember = state.embers[i];
      const relay = state.relays[i];
      const targetIdx = relay.targets[relay.channel];
      const door = state.doors[targetIdx];
      const barrier = state.barriers[targetIdx];

      // Ember -> Relay
      ctx.strokeStyle = ember.heat > 20 ? "rgba(245, 158, 11, 0.75)" : "rgba(100, 116, 139, 0.35)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ember.x + ember.r, ember.y);
      ctx.lineTo(relay.x - relay.r, relay.y);
      ctx.stroke();

      // Relay -> Door (through barrier)
      const blocked = barrier.calcified || ember.heat <= 2;
      ctx.strokeStyle = blocked ? "rgba(251, 113, 133, 0.35)" : "rgba(34, 211, 238, 0.85)";
      ctx.lineWidth = blocked ? 2.5 : 4.5;
      ctx.setLineDash(blocked ? [6, 6] : []);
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
      const glow = 8 + (e.heat / 100) * 18;
      ctx.save();
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = glow;
      ctx.fillStyle = e.heat > 25 ? "#f59e0b" : "#78350f";
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = "#fffbeb";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${Math.round(e.heat)}%`, e.x, e.y + 4);
      ctx.fillStyle = "#93c5fd";
      ctx.fillText(e.label, e.x, e.y + e.r + 16);
    }

    // Relays
    for (const r of state.relays) {
      ctx.save();
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "#083344";
      ctx.strokeStyle = r.channel === 0 ? "#22d3ee" : "#34d399";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`CH ${r.channel + 1}`, r.x, r.y + 4);
    }

    // Calcifying Barriers
    for (const b of state.barriers) {
      ctx.fillStyle = b.calcified ? "rgba(251, 113, 133, 0.85)" : "rgba(56, 189, 248, 0.2)";
      ctx.strokeStyle = b.calcified ? "#fb7185" : "#38bdf8";
      ctx.lineWidth = 2;
      ctx.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
      ctx.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);

      ctx.fillStyle = b.calcified ? "#ffe4e6" : "#bae6fd";
      ctx.font = "10px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.calcified ? "CALCIFIED" : "OPEN", b.x, b.y - b.h / 2 - 8);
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
      ctx.fillText(`${Math.round(d.power)}%`, d.x + d.w / 2, d.y + d.h / 2 + 16);
    }

    // Click pulses
    for (const p of state.pulses) {
      ctx.strokeStyle = `rgba(34, 211, 238, ${p.alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function render() {
    drawReefBackground();
    drawNetworkConnections();
    drawEntities();
  }

  function loop(timestamp) {
    if (!state.lastTime) state.lastTime = timestamp;
    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.1);
    state.lastTime = timestamp;

    if (state.running) {
      update(dt);
    }
    render();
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
  }

  function handleCanvasClick(event) {
    const pt = mapPointerToCanvas(event.clientX, event.clientY);
    const mx = pt.x;
    const my = pt.y;

    if (!state.running) return;

    // Check relays
    for (const r of state.relays) {
      if (Math.hypot(mx - r.x, my - r.y) <= r.r + 8) {
        r.channel = (r.channel + 1) % r.targets.length;
        state.pulses.push({ x: r.x, y: r.y, r: r.r, alpha: 0.9 });
        return;
      }
    }

    // Check embers
    for (const e of state.embers) {
      if (Math.hypot(mx - e.x, my - e.y) <= e.r + 8) {
        if (e.cooldown <= 0) {
          e.heat = Math.min(100, e.heat + 24);
          e.cooldown = 1.2;
          state.pulses.push({ x: e.x, y: e.y, r: e.r, alpha: 0.9 });
        }
        return;
      }
    }
  }

  startBtn.addEventListener("click", () => {
    startOverlay.classList.add("hidden");
    resetGame();
  });

  restartBtn.addEventListener("click", () => {
    gameOverOverlay.classList.add("hidden");
    resetGame();
  });

  if (retryFooterBtn) {
    retryFooterBtn.addEventListener("click", () => {
      startOverlay.classList.add("hidden");
      gameOverOverlay.classList.add("hidden");
      resetGame();
    });
  }

  canvas.addEventListener("pointermove", handleCanvasMove);
  canvas.addEventListener("click", handleCanvasClick);

  window.__G0659__ = { WIDTH, HEIGHT, mapPointerToCanvas };

  resetGame();
  state.running = false;
  requestAnimationFrame(loop);
})();
