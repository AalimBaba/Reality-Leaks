# REALITY LEAK

> *"Phase between four overlapping dimensions to survive."*

A polished, production-quality browser platformer demonstrating advanced gameplay engineering skills. Built entirely in client-side JavaScript with zero external assets — all textures are procedurally generated at runtime.

---

## Game Overview

You are a dimensional traveller trapped between four overlapping realities. Each reality has its own physics, geometry, and visual style. By phasing between them, you unlock new paths, avoid hazards, and reach the exit portal.

The core design challenge: **the same space contains four completely different worlds simultaneously** — and mastering when to switch is the entire game.

---

## Features

### Gameplay
- **10 handcrafted levels** with progressive difficulty from Tutorial to Singularity
- **Double jump** with coyote-time feel
- **4 distinct realities** with unique physics and mechanics
- **Moving platforms** (Fractured reality)
- **Inverted gravity** (Inverted reality)
- **Void glitch zones** (hazard spikes + visual corruption)
- **Emergent strategy** — players discover their own routing

### Visuals & Audio
- Procedural textures — zero image files
- Particle systems for trails, death bursts, and portal aura
- Screen shake, camera flash, chromatic aberration simulation on reality shift
- Reality transition effects: crack, flash, particle burst
- 60 FPS target with Phaser 3's optimised renderer
- Procedural Web Audio API sound engine — jump, double-jump, shift, death, portal, win
- High contrast mode

### Technical
- Phaser 3.60 game engine
- Web Audio API procedural sound synthesis
- `localStorage` save system: best times per level, deaths, settings
- Object pooling via Phaser static groups
- Responsive layout — desktop & mobile
- Touch controls with virtual buttons
- Portrait & landscape support
- Single `index.html` / `style.css` / `main.js` — deploys directly to GitHub Pages

### UI / UX
- Main menu with animated starfield
- Instructions screen
- Settings: SFX volume slider, high contrast toggle, progress reset
- Credits
- In-game HUD: reality name, level number, death count, level timer
- Pause menu: Resume / Restart / Main Menu
- Victory screen: time, deaths, letter rating (S/A/B/C/D), best time tracking

---

## Controls

### Desktop
| Input         | Action                |
|---------------|-----------------------|
| `A` / `←`    | Move Left             |
| `D` / `→`    | Move Right            |
| `Space`       | Jump / Double Jump    |
| `E`           | Next Reality          |
| `Q`           | Previous Reality      |
| `Esc`         | Pause                 |

### Mobile (Touch)
| Button | Action              |
|--------|---------------------|
| `◀`   | Move Left           |
| `▶`   | Move Right          |
| `▲`   | Jump / Double Jump  |
| `⟳`  | Cycle Reality       |

---

## The Four Realities

| ID | Name       | Theme                           | Special Rule              |
|----|------------|---------------------------------|---------------------------|
| 0  | PRIME      | Stable, blue platforms          | Normal gravity (600)      |
| 1  | VOID       | Dark, missing platforms, glitch | Void hazard zones, trails |
| 2  | INVERTED   | Cyan, walk the ceiling          | Gravity reversed (−600)   |
| 3  | FRACTURED  | Red, broken geometry            | Moving platforms, 0.65× time scale |

---

## Architecture Overview

```
main.js
├── Constants & Reality Definitions
├── Save (localStorage wrapper)
├── Audio (Web Audio API procedural engine)
├── Level Definitions (buildLevels — 10 levels)
└── Phaser Scenes
    ├── BootScene       — Procedural texture generation
    ├── MenuScene       — Main menu, instructions, settings, credits
    ├── GameScene       — Core gameplay loop
    │   ├── Level build (platforms, hazards, moving platforms)
    │   ├── Reality switching (_doShift, _applyReality)
    │   ├── Player physics (movement, jump, double-jump)
    │   ├── Collision management (per-reality static groups)
    │   ├── Moving platform update
    │   ├── VOID glitch timer
    │   ├── Death / Win handlers
    │   └── Touch control binding
    ├── UIScene         — Parallel HUD scene
    ├── PauseScene      — Pause overlay
    └── VictoryScene    — Level complete / game complete
```

### Key Design Patterns

- **Reality mask system**: Each platform has a 4-bit reality mask (`r` field). A platform with `r: 0x3` exists in both PRIME and VOID. The engine enables/disables Phaser collider groups per active reality.
- **Gravity inversion**: Phaser's `world.gravity.y` is negated for INVERTED. Ground checks test `body.blocked.up` instead of `.down`.
- **Time distortion**: FRACTURED uses `this.time.timeScale` + `this.physics.world.timeScale` compensation so physics remain stable at 0.65× speed.
- **Procedural audio**: Each sound is synthesised using Web Audio API oscillators with custom ADSR envelopes — no audio files required.

---

## How To Run Locally

```bash
# Clone the repo
git clone https://github.com/YOUR_USERNAME/reality-leak.git
cd reality-leak

# Option A: Python HTTP server
python3 -m http.server 8080

# Option B: Node.js (if installed)
npx serve .

# Option C: VS Code Live Server extension
# Right-click index.html → "Open with Live Server"
```

Then open `http://localhost:8080` in your browser.

> **Note:** The game must be served via HTTP(S), not opened as a `file://` URL, due to Phaser's module loading behaviour.

---

## GitHub Pages Deployment

1. Push the repository to GitHub:
   ```bash
   git init
   git add .
   git commit -m "Initial commit — Reality Leak v1.0"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/reality-leak.git
   git push -u origin main
   ```

2. In your GitHub repository, go to **Settings → Pages**.

3. Under **Source**, select **Deploy from a branch**, choose `main`, folder `/ (root)`.

4. Click **Save**. Your game will be live at:
   ```
   https://YOUR_USERNAME.github.io/reality-leak/
   ```

No build step, no bundler, no CI required. The game is pure static HTML/CSS/JS.

---

## Technical Highlights

### Procedural Asset Generation
Every visual asset is generated at runtime in `BootScene` using Phaser's Graphics API. This results in:
- Zero HTTP requests for images
- Instant load time
- Consistent visual style that can be modified programmatically

### Per-Reality Physics Architecture
Rather than rebuilding the level on each switch, all four reality's platform groups exist simultaneously. The engine:
1. Toggles `collider.active` per reality group
2. Toggles `group.setVisible()` per reality group
3. Updates `world.gravity.y` and `time.timeScale`

This makes switching near-instantaneous and allows blended transition effects.

### Web Audio Synthesis
The `Audio` module creates oscillator chains with:
- Sawtooth waves for death/danger sounds
- Square waves for jumps (classic 8-bit feel)
- Sine waves for ambient/portal sounds
- Exponential ramps for pitch slides on reality shifts

### Mobile Touch Input
Touch controls are bound to DOM elements (not Phaser canvas) for native touch responsiveness. Events are `passive: false` with `preventDefault()` to suppress scroll and pinch-zoom during gameplay.

---

## Why This Project Demonstrates Gameplay Engineering Skills

| Skill Area | Implementation |
|------------|---------------|
| **Physics Systems** | Multi-reality gravity, inverted physics, time scaling |
| **State Management** | Reality mask system, per-group collider toggling |
| **Level Design** | 10 handcrafted levels with emergent mechanics |
| **Procedural Generation** | Runtime texture synthesis, Web Audio synthesis |
| **Performance** | Object pooling (static groups), collider toggling |
| **Cross-Platform** | Desktop keyboard + touch controls, responsive scaling |
| **Persistence** | localStorage save system with best times |
| **Polish** | Screen shake, particles, chromatic aberration, transitions |
| **Clean Architecture** | Modular scene system, zero placeholder code |

---

## Screenshots

> *(Replace with actual screenshots after deployment)*

| Menu | Gameplay — PRIME | Gameplay — VOID | Gameplay — INVERTED |
|------|-----------------|-----------------|---------------------|
| ![Menu](screenshots/menu.png) | ![Prime](screenshots/prime.png) | ![Void](screenshots/void.png) | ![Inverted](screenshots/inverted.png) |

---

## Future Improvements

- [ ] Level editor / community levels (JSON-driven)
- [ ] Additional realities (QUANTUM — split-screen duality)
- [ ] Speedrun leaderboard via serverless backend
- [ ] Custom player skins (unlocked by S-rating levels)
- [ ] Soundtrack — chiptune ambient per reality
- [ ] Replay system — record and playback runs
- [ ] Accessibility: screen reader narration, colourblind palette modes
- [ ] WebGL particle shaders for richer visual effects
- [ ] Controller support (Gamepad API)
- [ ] Level checkpoints for longer stages

---

## License

MIT License — free to use, modify, and distribute.

See [LICENSE](LICENSE) for full text.

---

## Author

Built as a portfolio project demonstrating browser game engineering for AAA game development roles.

Technologies: **HTML5 · CSS3 · JavaScript ES6+ · Phaser 3 · Web Audio API · localStorage**

---

*"The realities don't fight each other. They coexist. The player just has to learn to see them all."*
