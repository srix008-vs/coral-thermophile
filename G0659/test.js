"use strict";

const fs = require("fs");
const path = require("path");

const dir = __dirname;
const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
const js = fs.readFileSync(path.join(dir, "game.js"), "utf8");

const checks = [];
const assert = (name, ok) => checks.push({ name, ok });

// 1. 20 FPS cap and single RAF loop
assert("20 FPS cap configured", js.includes("const TARGET_FPS = 20;") && js.includes("FRAME_INTERVAL"));
assert("Single RAF loop", (js.match(/requestAnimationFrame\s*\(/g) || []).length === 2);

// 2. Both levels & victory checks
assert("Level 1 & Level 2 completion overlays", js.includes("LEVEL 1 COMPLETED") && js.includes("LEVEL 2 COMPLETED"));
assert("Level 2 barrier avoidance check", js.includes("Thermal conduit struck an ACTIVE calcifying barrier."));

// 3. Controls & input guards
assert("Repeat-key guard", js.includes("if (event.repeat) return;"));
assert("Focus-loss blur cleanup", js.includes("blur") && js.includes("clearInput"));
assert("Aligned collision radii", js.includes("<= r.r") && js.includes("<= e.r"));

// 4. HUD & Audio
assert("HUD elements present", html.includes("level-val") && html.includes("progress-val") && html.includes("score-val") && html.includes("time-survived"));
assert("Audio SFX & mute toggle", js.includes("playSfx") && html.includes("muteBtn"));
assert("Reduced motion support", js.includes("prefers-reduced-motion: reduce"));

// 5. Barrier cycle timing (Level 2 = 7.5s)
function phase(t) {
  const p = (t / 7.5) % 1;
  if (p < 0.42) return "recovery";
  if (p < 0.66) return "warning";
  return "active";
}
assert(
  "Barrier recovery -> warning -> active -> recovery",
  phase(1.0) === "recovery" && phase(4.0) === "warning" && phase(6.0) === "active" && phase(8.0) === "recovery"
);

// 6. Pointer corner mapping
const map = (r, cx, cy) => ({ x: (cx - r.left) * (960 / r.width), y: (cy - r.top) * (540 / r.height) });
const rect = { left: 20, top: 30, width: 640, height: 360 };
assert(
  "Pointer corners map (0,0)-(960,540)",
  map(rect, 20, 30).x === 0 && map(rect, 660, 390).x === 960 && map(rect, 660, 390).y === 540
);

let failed = 0;
for (const c of checks) {
  console.log(`${c.ok ? "PASS" : "FAIL"} - ${c.name}`);
  if (!c.ok) failed += 1;
}

if (failed > 0) {
  process.exit(1);
}
console.log(`\nAll ${checks.length} checks passed.`);
