# G0659 — Coral Thermophile

Single-screen 2D survival game built with HTML5 Canvas (`960 × 540` logical resolution) and vanilla JavaScript.

Route thermal energy from cooling embers through a two-node bioluminescent thermophile network (`NODE A` and `NODE B`) to generate energy charges and power all three auxiliary doors (`AUX-1`, `AUX-2`, `AUX-3`, 1 charge per door).

## Controls

- `1` / `2` / `3`: Stoke Cooling Ember A / B / C (+heat)
- `Q` / `E` (or `ArrowUp` / `ArrowDown`): Select collector `NODE A` / `NODE B`
- `Space` / `Enter`: Toggle selected collector channel (`CH 1` / `CH 2`)
- `R`: Reset / Retry from a fresh start
- **Mouse:** Hover to highlight interactive objects, click embers to stoke, click collectors to select and toggle channel

## Level 1 Verification Results

| Check | Result | Notes |
| --- | --- | --- |
| Hints & key bindings | PASS | On-canvas hint pill and footer `<kbd>` bindings verified in `game.js` and `index.html`. |
| Incorrect actions (near miss & held input) | PASS | Clicks outside hit radius (`r + 10`) are ignored; `if (event.repeat) return;` blocks held-key repeats and double credits. |
| Restart / Reset (`R` & `RETRY`) | PASS | Restores `score = 0`, `elapsed = 0`, `charges = 1`, `PROGRESS = 0/3`, and `INITIAL_RELAYS` positions/channels. |
| Complete winning sequence | PASS | Powering `AUX-1`, `AUX-2`, and `AUX-3` (1 charge each) reaches `3/3`, `SCORE = 300`, freezes HUD timer/score, and triggers `NETWORK COMPLETED`. |

## Running Locally

```powershell
python -m http.server 8065 --directory "c:\coral thermophile\G0659"
```

Open `http://localhost:8065/index.html` in a browser.
