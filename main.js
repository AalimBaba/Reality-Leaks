/**
 * REALITY LEAK
 * A dimension-shifting browser platformer
 * Built with Phaser 3 — fully self-contained, no external assets required.
 *
 * Architecture:
 *   BootScene        → Preload & asset generation
 *   MenuScene        → Main menu, instructions, credits
 *   GameScene        → Core gameplay loop
 *   UIScene          → Heads-up display (runs in parallel)
 *   PauseScene       → Pause overlay
 *   VictoryScene     → Level/game complete screen
 *
 * Realities (indices 0–3):
 *   0 = PRIME      – Normal gravity, stable
 *   1 = VOID       – Missing platforms, glitch hazards
 *   2 = INVERTED   – Gravity reversed
 *   3 = FRACTURED  – Moving platforms, slow-motion
 */

'use strict';

// ─────────────────────────────────────────────────────────────────────────────
//  CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

const GAME_W = 800;
const GAME_H = 500;
const TILE   = 32;

const REALITIES = [
  {
    id: 0, name: 'PRIME',
    bg: 0x0a0e1f, platform: 0x4a9eff, platformAlt: 0x2255cc,
    player: 0x7dd4ff, text: '#4a9eff',
    gravity: 600, timeScale: 1.0,
    glitch: false, invertGravity: false, movingPlatforms: false,
  },
  {
    id: 1, name: 'VOID',
    bg: 0x0a0010, platform: 0x6a1aaa, platformAlt: 0x3a0066,
    player: 0xcc66ff, text: '#9b30ff',
    gravity: 700, timeScale: 1.0,
    glitch: true, invertGravity: false, movingPlatforms: false,
  },
  {
    id: 2, name: 'INVERTED',
    bg: 0x001520, platform: 0x00e5ff, platformAlt: 0x005577,
    player: 0x80ffff, text: '#00e5ff',
    gravity: -600, timeScale: 1.0,
    glitch: false, invertGravity: true, movingPlatforms: false,
  },
  {
    id: 3, name: 'FRACTURED',
    bg: 0x1a0500, platform: 0xff6600, platformAlt: 0xcc3300,
    player: 0xffaa66, text: '#ff4400',
    gravity: 600, timeScale: 0.65,
    glitch: false, invertGravity: false, movingPlatforms: true,
  },
];

// Pixel-art palette for procedural textures
const COLORS = {
  primePlatform: 0x4a9eff, voidPlatform: 0x7722cc,
  invertedPlatform: 0x00ccee, fracturedPlatform: 0xff5500,
  hazard: 0xff2233, portal: 0x00ffaa,
  playerBody: 0xffffff, spike: 0xff2233,
};

// ─────────────────────────────────────────────────────────────────────────────
//  SAVE / SETTINGS  (localStorage wrapper)
// ─────────────────────────────────────────────────────────────────────────────

const Save = {
  KEY: 'realityleak_v1',
  defaults() {
    return { completed: [], bestTimes: {}, deaths: 0, sfxVol: 0.6, musicVol: 0.4, highContrast: false };
  },
  load() {
    try {
      const raw = localStorage.getItem(this.KEY);
      return raw ? Object.assign(this.defaults(), JSON.parse(raw)) : this.defaults();
    } catch { return this.defaults(); }
  },
  save(data) {
    try { localStorage.setItem(this.KEY, JSON.stringify(data)); } catch { /* incognito */ }
  },
};

let saveData = Save.load();

// ─────────────────────────────────────────────────────────────────────────────
//  AUDIO ENGINE (Web Audio API — procedural sounds, zero external files)
// ─────────────────────────────────────────────────────────────────────────────

const Audio = {
  ctx: null,
  masterGain: null,

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = saveData.sfxVol;
      this.masterGain.connect(this.ctx.destination);
    } catch { /* safari fallback */ }
  },

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },

  _play(freq, type, duration, attack, decay, pitchEnd) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain); gain.connect(this.masterGain);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (pitchEnd) osc.frequency.exponentialRampToValueAtTime(pitchEnd, now + duration);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.3, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, now + decay);
    osc.start(now); osc.stop(now + duration + 0.05);
  },

  jump() {
    this._play(200, 'square', 0.15, 0.01, 0.15, 400);
  },
  doubleJump() {
    this._play(300, 'square', 0.15, 0.01, 0.15, 600);
    setTimeout(() => this._play(450, 'sine', 0.1, 0.01, 0.1), 60);
  },
  shift() {
    // Dramatic sweep for reality shift
    this._play(100, 'sawtooth', 0.4, 0.02, 0.4, 800);
    setTimeout(() => this._play(800, 'sine', 0.3, 0.01, 0.3, 200), 120);
    setTimeout(() => this._play(440, 'square', 0.2, 0.01, 0.2, 880), 240);
  },
  die() {
    this._play(440, 'sawtooth', 0.4, 0.01, 0.4, 80);
    setTimeout(() => this._play(220, 'sawtooth', 0.3, 0.01, 0.3, 55), 150);
  },
  portal() {
    for (let i = 0; i < 5; i++) {
      setTimeout(() => this._play(300 + i * 150, 'sine', 0.3, 0.01, 0.3), i * 80);
    }
  },
  win() {
    const notes = [261, 329, 392, 523, 659, 784];
    notes.forEach((n, i) => setTimeout(() => this._play(n, 'sine', 0.4, 0.02, 0.4), i * 120));
  },
  land() {
    this._play(120, 'square', 0.08, 0.005, 0.08, 80);
  },
};

// ─────────────────────────────────────────────────────────────────────────────
//  LEVEL DEFINITIONS  (10 handcrafted levels)
//  Each level is a 25×15 tile grid (800×480 px) per reality layer.
//  Format:  [ [ platformRects ], [ voidHazards ], spawnX, spawnY, portalX, portalY ]
//  platformRects: { x, y, w, h, reality: [0,1,2,3] or null=all }
//  voidHazards: { x, y, w, h }  — only in VOID
//  movingDef: { x, y, w, h, dx, dy, rangeX, rangeY, reality } (FRACTURED only)
// ─────────────────────────────────────────────────────────────────────────────

function buildLevels() {
  const T = TILE; // 32

  return [
    // ── LEVEL 1 – TUTORIAL ──────────────────────────────────────────────────
    {
      title: 'AWAKENING',
      spawn: { x: 80, y: 350 },
      portal: { x: 720, y: 80 },
      // Static platforms per reality  [x, y, w, h, realityMask]  mask=0xF=all
      platforms: [
        // Ground — all realities
        { x: 0,   y: 448, w: 800, h: 32, r: 0xF },
        // Mid ledges
        { x: 160, y: 352, w: 128, h: 16, r: 0xF },
        { x: 352, y: 272, w: 128, h: 16, r: 0xF },
        { x: 544, y: 192, w: 128, h: 16, r: 0xF },
        { x: 640, y: 112, w: 128, h: 16, r: 0xF },
        // VOID only — floating dangers
        { x: 256, y: 320, w: 64,  h: 16, r: 0x2 }, // void
      ],
      hazards: [
        { x: 256, y: 432, w: 64, h: 16 },  // void spikes on ground
      ],
      moving: [],
      tip: 'Use A/D to move, SPACE to jump, E to shift reality',
    },

    // ── LEVEL 2 ─────────────────────────────────────────────────────────────
    {
      title: 'FRACTURE',
      spawn: { x: 64, y: 380 },
      portal: { x: 736, y: 128 },
      platforms: [
        { x: 0,   y: 448, w: 256, h: 32, r: 0xF },
        { x: 352, y: 448, w: 256, h: 32, r: 0x1 }, // prime only
        { x: 352, y: 448, w: 256, h: 32, r: 0x4 }, // inverted only
        { x: 544, y: 448, w: 256, h: 32, r: 0xF },
        { x: 128, y: 352, w: 128, h: 16, r: 0xF },
        { x: 320, y: 288, w: 128, h: 16, r: 0xF },
        { x: 512, y: 224, w: 128, h: 16, r: 0xF },
        { x: 640, y: 160, w: 160, h: 16, r: 0xF },
        { x: 256, y: 320, w: 80,  h: 16, r: 0x2 }, // void bridge
      ],
      hazards: [
        { x: 256, y: 432, w: 96, h: 16 },
      ],
      moving: [
        { x: 400, y: 300, w: 96, h: 16, dx: 2, dy: 0, rangeX: 100, rangeY: 0, r: 0x8 },
      ],
      tip: 'The GAP between platforms can be bridged in VOID reality',
    },

    // ── LEVEL 3 ─────────────────────────────────────────────────────────────
    {
      title: 'INVERSION',
      spawn: { x: 64, y: 380 },
      portal: { x: 736, y: 400 },
      platforms: [
        // Floor
        { x: 0,   y: 448, w: 800, h: 32, r: 0x9 }, // prime+frac
        // Ceiling (floor in inverted)
        { x: 0,   y: 0,   w: 800, h: 32, r: 0xF },
        // Normal ledges
        { x: 128, y: 352, w: 96,  h: 16, r: 0x9 },
        { x: 320, y: 256, w: 96,  h: 16, r: 0x9 },
        { x: 512, y: 160, w: 96,  h: 16, r: 0x9 },
        // Inverted platforms (hang from ceiling)
        { x: 128, y: 80,  w: 96,  h: 16, r: 0x4 },
        { x: 320, y: 160, w: 96,  h: 16, r: 0x4 },
        { x: 512, y: 240, w: 96,  h: 16, r: 0x4 },
        { x: 640, y: 320, w: 160, h: 16, r: 0x4 },
        // Shared
        { x: 640, y: 352, w: 160, h: 32, r: 0xF },
      ],
      hazards: [
        { x: 256, y: 432, w: 64, h: 16 },
        { x: 448, y: 432, w: 64, h: 16 },
      ],
      moving: [],
      tip: 'In INVERTED reality, gravity pulls you UP — use the ceiling!',
    },

    // ── LEVEL 4 ─────────────────────────────────────────────────────────────
    {
      title: 'GHOST PATH',
      spawn: { x: 64, y: 200 },
      portal: { x: 720, y: 380 },
      platforms: [
        // Ceiling + floor for inverted
        { x: 0, y: 0,   w: 800, h: 16, r: 0xF },
        { x: 0, y: 448, w: 800, h: 32, r: 0xF },
        // Left column
        { x: 0,   y: 320, w: 80,  h: 16, r: 0xF },
        // Fragmented path
        { x: 128, y: 288, w: 80,  h: 16, r: 0x1 }, // prime
        { x: 128, y: 288, w: 80,  h: 16, r: 0x8 }, // frac
        { x: 256, y: 256, w: 80,  h: 16, r: 0x2 }, // void only
        { x: 384, y: 224, w: 80,  h: 16, r: 0x1 }, // prime
        { x: 512, y: 256, w: 80,  h: 16, r: 0x2 }, // void
        { x: 384, y: 200, w: 80,  h: 16, r: 0x4 }, // inverted
        { x: 512, y: 160, w: 80,  h: 16, r: 0x4 }, // inverted
        { x: 640, y: 320, w: 160, h: 16, r: 0xF },
      ],
      hazards: [
        { x: 208, y: 432, w: 144, h: 16 },
        { x: 432, y: 432, w: 112, h: 16 },
      ],
      moving: [],
      tip: 'Some platforms exist ONLY in specific realities',
    },

    // ── LEVEL 5 ─────────────────────────────────────────────────────────────
    {
      title: 'SHATTERED',
      spawn: { x: 64, y: 380 },
      portal: { x: 720, y: 64 },
      platforms: [
        { x: 0,   y: 448, w: 160, h: 32, r: 0xF },
        { x: 0,   y: 0,   w: 800, h: 16, r: 0x4 }, // ceiling for inverted
        { x: 640, y: 80,  w: 160, h: 32, r: 0xF },
        // Climb
        { x: 160, y: 352, w: 96,  h: 16, r: 0x9 },
        { x: 296, y: 288, w: 80,  h: 16, r: 0x9 },
        { x: 160, y: 240, w: 80,  h: 16, r: 0x2 }, // void
        { x: 296, y: 192, w: 80,  h: 16, r: 0x2 }, // void
        { x: 432, y: 240, w: 80,  h: 16, r: 0x4 }, // inverted
        { x: 544, y: 176, w: 80,  h: 16, r: 0x4 }, // inverted
        { x: 432, y: 160, w: 96,  h: 16, r: 0x8 }, // frac
        { x: 544, y: 96,  w: 96,  h: 16, r: 0x8 }, // frac
      ],
      hazards: [
        { x: 160, y: 432, w: 480, h: 16 },
      ],
      moving: [
        { x: 400, y: 330, w: 80, h: 16, dx: 1.5, dy: 0, rangeX: 80, rangeY: 0, r: 0x8 },
      ],
      tip: 'Chain realities like gears — VOID→INVERTED→FRACTURED',
    },

    // ── LEVEL 6 ─────────────────────────────────────────────────────────────
    {
      title: 'LABYRINTH',
      spawn: { x: 48, y: 380 },
      portal: { x: 736, y: 380 },
      platforms: [
        { x: 0,   y: 448, w: 160, h: 32, r: 0xF },
        { x: 640, y: 448, w: 160, h: 32, r: 0xF },
        { x: 0,   y: 0,   w: 800, h: 16, r: 0x4 }, // inv ceiling
        // Upper route
        { x: 160, y: 352, w: 80,  h: 16, r: 0x1 },
        { x: 304, y: 288, w: 80,  h: 16, r: 0x1 },
        { x: 448, y: 224, w: 80,  h: 16, r: 0x1 },
        { x: 576, y: 320, w: 80,  h: 16, r: 0x1 },
        // Void shortcut
        { x: 200, y: 420, w: 80,  h: 16, r: 0x2 },
        { x: 360, y: 400, w: 80,  h: 16, r: 0x2 },
        { x: 520, y: 420, w: 80,  h: 16, r: 0x2 },
        // Inverted route
        { x: 160, y: 96,  w: 80,  h: 16, r: 0x4 },
        { x: 300, y: 160, w: 80,  h: 16, r: 0x4 },
        { x: 440, y: 96,  w: 80,  h: 16, r: 0x4 },
        { x: 560, y: 160, w: 96,  h: 16, r: 0x4 },
        // Fractured
        { x: 240, y: 320, w: 80,  h: 16, r: 0x8 },
        { x: 400, y: 352, w: 80,  h: 16, r: 0x8 },
        { x: 550, y: 300, w: 80,  h: 16, r: 0x8 },
      ],
      hazards: [
        { x: 156, y: 432, w: 484, h: 16 },
      ],
      moving: [
        { x: 240, y: 320, w: 80, h: 16, dx: 1, dy: 0, rangeX: 60, rangeY: 0, r: 0x8 },
      ],
      tip: 'Multiple routes exist — find which reality reveals the path',
    },

    // ── LEVEL 7 ─────────────────────────────────────────────────────────────
    {
      title: 'CLOCKWORK',
      spawn: { x: 48, y: 380 },
      portal: { x: 736, y: 200 },
      platforms: [
        { x: 0,   y: 448, w: 160, h: 32, r: 0xF },
        { x: 640, y: 240, w: 160, h: 32, r: 0xF },
        { x: 0,   y: 0,   w: 800, h: 16, r: 0x4 },
        // Static steps
        { x: 160, y: 400, w: 64,  h: 16, r: 0x9 },
        { x: 300, y: 340, w: 64,  h: 16, r: 0x9 },
        { x: 440, y: 280, w: 64,  h: 16, r: 0x9 },
        // Void bridges
        { x: 224, y: 420, w: 76,  h: 16, r: 0x2 },
        { x: 364, y: 360, w: 76,  h: 16, r: 0x2 },
        { x: 504, y: 300, w: 80,  h: 16, r: 0x2 },
        // Inverted steps
        { x: 160, y: 80,  w: 64,  h: 16, r: 0x4 },
        { x: 300, y: 140, w: 64,  h: 16, r: 0x4 },
        { x: 440, y: 200, w: 64,  h: 16, r: 0x4 },
      ],
      hazards: [
        { x: 160, y: 432, w: 480, h: 16 },
      ],
      moving: [
        { x: 200, y: 320, w: 80, h: 16, dx: 2, dy: 0, rangeX: 80,  rangeY: 0, r: 0x8 },
        { x: 360, y: 256, w: 80, h: 16, dx: 0, dy: 2, rangeX: 0,   rangeY: 64, r: 0x8 },
        { x: 500, y: 220, w: 80, h: 16, dx: 2, dy: 0, rangeX: 100, rangeY: 0, r: 0x8 },
      ],
      tip: 'FRACTURED platforms move — time your jumps carefully',
    },

    // ── LEVEL 8 ─────────────────────────────────────────────────────────────
    {
      title: 'PARADOX',
      spawn: { x: 48, y: 100 },
      portal: { x: 736, y: 380 },
      platforms: [
        { x: 0,   y: 80,  w: 160, h: 32, r: 0xF },
        { x: 640, y: 448, w: 160, h: 32, r: 0xF },
        { x: 0,   y: 0,   w: 800, h: 16, r: 0x4 },
        { x: 0,   y: 448, w: 160, h: 32, r: 0x4 }, // inv floor for landing
        // Descending platforms — prime
        { x: 160, y: 128, w: 80,  h: 16, r: 0x1 },
        { x: 300, y: 192, w: 80,  h: 16, r: 0x1 },
        { x: 440, y: 256, w: 80,  h: 16, r: 0x1 },
        { x: 560, y: 320, w: 80,  h: 16, r: 0x1 },
        // Void bridges (low)
        { x: 220, y: 416, w: 180, h: 16, r: 0x2 },
        { x: 460, y: 416, w: 180, h: 16, r: 0x2 },
        // Inverted descent (ceiling steps)
        { x: 160, y: 352, w: 80,  h: 16, r: 0x4 },
        { x: 300, y: 288, w: 80,  h: 16, r: 0x4 },
        { x: 440, y: 224, w: 80,  h: 16, r: 0x4 },
        { x: 560, y: 160, w: 80,  h: 16, r: 0x4 },
      ],
      hazards: [
        { x: 160, y: 432, w: 480, h: 16 },
        { x: 320, y: 432, w: 32,  h: 16 },
      ],
      moving: [
        { x: 300, y: 320, w: 96, h: 16, dx: 2, dy: 0, rangeX: 120, rangeY: 0, r: 0x8 },
        { x: 460, y: 240, w: 96, h: 16, dx: 0, dy: 1.5, rangeX: 0, rangeY: 80, r: 0x8 },
      ],
      tip: 'Spawn is at the TOP — you must descend! In INVERTED it\'s the opposite',
    },

    // ── LEVEL 9 ─────────────────────────────────────────────────────────────
    {
      title: 'ENTROPY',
      spawn: { x: 48, y: 380 },
      portal: { x: 736, y: 64 },
      platforms: [
        { x: 0,   y: 448, w: 96,  h: 32, r: 0xF },
        { x: 608, y: 80,  w: 192, h: 32, r: 0xF },
        { x: 0,   y: 0,   w: 800, h: 16, r: 0x4 },
        // Narrow path
        { x: 96,  y: 416, w: 48,  h: 16, r: 0x9 },
        { x: 200, y: 384, w: 48,  h: 16, r: 0x2 },
        { x: 304, y: 352, w: 48,  h: 16, r: 0x9 },
        { x: 408, y: 320, w: 48,  h: 16, r: 0x2 },
        { x: 512, y: 288, w: 48,  h: 16, r: 0x8 },
        { x: 560, y: 224, w: 48,  h: 16, r: 0x8 },
        { x: 512, y: 160, w: 48,  h: 16, r: 0x4 },
        { x: 560, y: 112, w: 48,  h: 16, r: 0x4 },
        // Extra void
        { x: 144, y: 352, w: 56,  h: 16, r: 0x2 },
        { x: 256, y: 288, w: 56,  h: 16, r: 0x2 },
        { x: 368, y: 240, w: 56,  h: 16, r: 0x4 },
        { x: 464, y: 176, w: 56,  h: 16, r: 0x1 },
      ],
      hazards: [
        { x: 96,  y: 432, w: 512, h: 16 },
        { x: 416, y: 432, w: 32,  h: 16 },
      ],
      moving: [
        { x: 200, y: 300, w: 64, h: 16, dx: 1.5, dy: 0,   rangeX: 60, rangeY: 0,  r: 0x8 },
        { x: 380, y: 250, w: 64, h: 16, dx: 0,   dy: 1.5, rangeX: 0,  rangeY: 50, r: 0x8 },
        { x: 510, y: 200, w: 64, h: 16, dx: 1.8, dy: 0,   rangeX: 70, rangeY: 0,  r: 0x8 },
      ],
      tip: 'Reality switches must be perfectly timed — breathe, think, then jump',
    },

    // ── LEVEL 10 – THE FINAL LEAK ────────────────────────────────────────────
    {
      title: 'SINGULARITY',
      spawn: { x: 48, y: 380 },
      portal: { x: 736, y: 380 },
      platforms: [
        { x: 0,   y: 448, w: 80,  h: 32, r: 0xF },
        { x: 720, y: 448, w: 80,  h: 32, r: 0xF },
        { x: 0,   y: 0,   w: 800, h: 16, r: 0x4 },
        // Gauntlet
        { x: 80,  y: 416, w: 48,  h: 16, r: 0x1 },
        { x: 176, y: 384, w: 48,  h: 16, r: 0x2 },
        { x: 272, y: 352, w: 48,  h: 16, r: 0x4 },
        { x: 368, y: 320, w: 48,  h: 16, r: 0x8 },
        { x: 464, y: 288, w: 48,  h: 16, r: 0x1 },
        { x: 560, y: 256, w: 48,  h: 16, r: 0x2 },
        { x: 368, y: 200, w: 48,  h: 16, r: 0x8 },
        { x: 464, y: 160, w: 48,  h: 16, r: 0x4 },
        { x: 560, y: 128, w: 48,  h: 16, r: 0x2 },
        // Final approach
        { x: 608, y: 320, w: 112, h: 16, r: 0x1 },
        { x: 608, y: 320, w: 112, h: 16, r: 0x8 },
        { x: 624, y: 416, w: 80,  h: 32, r: 0x4 },
        // Void bridges
        { x: 128, y: 400, w: 48,  h: 16, r: 0x2 },
        { x: 224, y: 368, w: 48,  h: 16, r: 0x2 },
        { x: 416, y: 304, w: 48,  h: 16, r: 0x2 },
        { x: 512, y: 272, w: 48,  h: 16, r: 0x2 },
      ],
      hazards: [
        { x: 80,  y: 432, w: 640, h: 16 },
        { x: 256, y: 432, w: 32,  h: 16 },
        { x: 448, y: 432, w: 32,  h: 16 },
      ],
      moving: [
        { x: 300, y: 360, w: 64, h: 16, dx: 2,   dy: 0,   rangeX: 60,  rangeY: 0,  r: 0x8 },
        { x: 400, y: 280, w: 64, h: 16, dx: 0,   dy: 2,   rangeX: 0,   rangeY: 80, r: 0x8 },
        { x: 480, y: 240, w: 64, h: 16, dx: 2.5, dy: 0,   rangeX: 80,  rangeY: 0,  r: 0x8 },
        { x: 560, y: 190, w: 64, h: 16, dx: 0,   dy: 1.5, rangeX: 0,   rangeY: 60, r: 0x8 },
      ],
      tip: 'Each platform exists in EXACTLY ONE reality. Master them all.',
    },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
//  SCENE: BOOT – Generate all procedural textures
// ─────────────────────────────────────────────────────────────────────────────

class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  preload() {
    this._makeRect('px_platform_0', 96, 16, REALITIES[0].platform, REALITIES[0].platformAlt);
    this._makeRect('px_platform_1', 96, 16, REALITIES[1].platform, REALITIES[1].platformAlt);
    this._makeRect('px_platform_2', 96, 16, REALITIES[2].platform, REALITIES[2].platformAlt);
    this._makeRect('px_platform_3', 96, 16, REALITIES[3].platform, REALITIES[3].platformAlt);
    this._makeRect('px_ground_0',   96, 32, REALITIES[0].platform, REALITIES[0].platformAlt);
    this._makeRect('px_ground_1',   96, 32, REALITIES[1].platform, REALITIES[1].platformAlt);
    this._makeRect('px_ground_2',   96, 32, REALITIES[2].platform, REALITIES[2].platformAlt);
    this._makeRect('px_ground_3',   96, 32, REALITIES[3].platform, REALITIES[3].platformAlt);
    this._makePlayer();
    this._makeHazard();
    this._makePortal();
    this._makeParticle();
    this._makeStar();
    this._makeGridBg();
  }

  _makeRect(key, w, h, col, alt) {
    const g = this.make.graphics({ add: false });
    g.fillStyle(col, 1);
    g.fillRect(0, 0, w, h);
    g.fillStyle(alt, 1);
    // Top highlight
    g.fillRect(0, 0, w, 2);
    // Bottom shadow
    g.fillStyle(0x000000, 0.4);
    g.fillRect(0, h - 2, w, 2);
    // Left highlight
    g.fillStyle(alt, 0.5);
    g.fillRect(0, 0, 2, h);
    g.generateTexture(key, w, h);
    g.destroy();
  }

  _makePlayer() {
    const g = this.make.graphics({ add: false });
    // Body
    g.fillStyle(0xffffff, 1);
    g.fillRect(4, 6, 16, 18);
    // Head
    g.fillRect(6, 0, 12, 10);
    // Eyes
    g.fillStyle(0x000000, 1);
    g.fillRect(8, 3, 3, 3);
    g.fillRect(13, 3, 3, 3);
    // Visor glow
    g.fillStyle(0x4af0ff, 0.8);
    g.fillRect(7, 2, 10, 2);
    g.generateTexture('player', 24, 24);
    g.destroy();
  }

  _makeHazard() {
    const g = this.make.graphics({ add: false });
    // Spikes
    for (let i = 0; i < 4; i++) {
      g.fillStyle(0xff2233, 1);
      g.fillTriangle(i * 16, 16, i * 16 + 8, 0, i * 16 + 16, 16);
      g.fillStyle(0xff6677, 0.5);
      g.fillTriangle(i * 16 + 2, 16, i * 16 + 8, 4, i * 16 + 14, 16);
    }
    g.generateTexture('hazard', 64, 16);
    g.destroy();
  }

  _makePortal() {
    const g = this.make.graphics({ add: false });
    // Outer ring
    g.fillStyle(0x00ffaa, 0.3);
    g.fillCircle(24, 24, 24);
    g.fillStyle(0x00ffaa, 0.6);
    g.fillCircle(24, 24, 18);
    // Inner core
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(24, 24, 10);
    g.fillStyle(0x00ffaa, 1);
    g.fillCircle(24, 24, 6);
    g.generateTexture('portal', 48, 48);
    g.destroy();
  }

  _makeParticle() {
    const g = this.make.graphics({ add: false });
    g.fillStyle(0xffffff, 1);
    g.fillCircle(4, 4, 4);
    g.generateTexture('particle', 8, 8);
    g.destroy();
  }

  _makeStar() {
    const g = this.make.graphics({ add: false });
    g.fillStyle(0xffffff, 1);
    g.fillCircle(2, 2, 2);
    g.generateTexture('star', 4, 4);
    g.destroy();
  }

  _makeGridBg() {
    const g = this.make.graphics({ add: false });
    g.fillStyle(0x111122, 1);
    g.fillRect(0, 0, TILE, TILE);
    g.lineStyle(1, 0x223355, 0.3);
    g.strokeRect(0, 0, TILE, TILE);
    g.generateTexture('gridbg', TILE, TILE);
    g.destroy();
  }

  create() {
    this.scene.start('Menu');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  SCENE: MENU
// ─────────────────────────────────────────────────────────────────────────────

class MenuScene extends Phaser.Scene {
  constructor() { super('Menu'); }

  create() {
    Audio.init();
    this._page = 'main'; // 'main' | 'instructions' | 'credits' | 'settings'
    this._buildStars();
    this._buildUI();

    // Pulsing background animation
    this._bgTimer = this.time.addEvent({
      delay: 50,
      callback: this._tickBg,
      callbackScope: this,
      loop: true,
    });
  }

  _buildStars() {
    this._stars = [];
    for (let i = 0; i < 80; i++) {
      const s = this.add.image(
        Phaser.Math.Between(0, GAME_W),
        Phaser.Math.Between(0, GAME_H),
        'star',
      );
      s.setAlpha(Math.random() * 0.8 + 0.2);
      s._speed = Math.random() * 0.3 + 0.05;
      this._stars.push(s);
    }
  }

  _tickBg() {
    this._stars.forEach(s => {
      s.x -= s._speed;
      if (s.x < -4) s.x = GAME_W + 4;
    });
  }

  _buildUI() {
    this._uiContainer = this.add.container(0, 0);

    // Background gradient overlay
    const bg = this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x050510, 0.85);
    this._uiContainer.add(bg);

    if (this._page === 'main') {
      this._buildMainMenu();
    } else if (this._page === 'instructions') {
      this._buildInstructions();
    } else if (this._page === 'credits') {
      this._buildCredits();
    } else if (this._page === 'settings') {
      this._buildSettings();
    }
  }

  _clearUI() {
    this._uiContainer.destroy(true);
  }

  _buildMainMenu() {
    const cx = GAME_W / 2;

    // Title
    const title = this.add.text(cx, 90, 'REALITY LEAK', {
      font: 'bold 52px "Courier New"',
      fill: '#4a9eff',
      stroke: '#001133',
      strokeThickness: 6,
    }).setOrigin(0.5);
    this._uiContainer.add(title);

    // Animated subtitle
    const sub = this.add.text(cx, 148, 'A DIMENSION SHIFT PLATFORMER', {
      font: '13px "Courier New"',
      fill: '#7aaccc',
      letterSpacing: 4,
    }).setOrigin(0.5);
    this._uiContainer.add(sub);

    // Reality color strip
    const strip = this.add.graphics();
    const colors = [0x4a9eff, 0x9b30ff, 0x00e5ff, 0xff4400];
    colors.forEach((c, i) => {
      strip.fillStyle(c, 0.7);
      strip.fillRect(cx - 120 + i * 60, 170, 56, 4);
    });
    this._uiContainer.add(strip);

    // Menu items
    const items = [
      { label: '▶  PLAY',         action: () => this._startGame() },
      { label: '?  INSTRUCTIONS', action: () => this._goto('instructions') },
      { label: '♪  SETTINGS',    action: () => this._goto('settings') },
      { label: '★  CREDITS',     action: () => this._goto('credits') },
    ];

    items.forEach((item, i) => {
      const btn = this._makeBtn(cx, 240 + i * 56, item.label, item.action);
      this._uiContainer.add(btn);
    });

    // Saved progress
    const done = saveData.completed.length;
    const prog = this.add.text(cx, GAME_H - 28, `LEVELS COMPLETED: ${done}/10   TOTAL DEATHS: ${saveData.deaths}`, {
      font: '10px "Courier New"',
      fill: '#446688',
    }).setOrigin(0.5);
    this._uiContainer.add(prog);

    // Pulse title
    this.tweens.add({ targets: title, scaleX: 1.03, scaleY: 1.03, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  _buildInstructions() {
    const cx = GAME_W / 2;
    const title = this.add.text(cx, 40, 'HOW TO PLAY', {
      font: 'bold 28px "Courier New"', fill: '#4a9eff',
    }).setOrigin(0.5);
    this._uiContainer.add(title);

    const lines = [
      ['THE FOUR REALITIES', '#aaaaaa'],
      ['PRIME    Blue  — Normal gravity, stable platforms', REALITIES[0].text],
      ['VOID     Purple — Missing platforms, glitch zones', REALITIES[1].text],
      ['INVERTED Cyan  — Gravity reversed, walk the ceiling', REALITIES[2].text],
      ['FRACTURED Red  — Moving platforms, slow motion', REALITIES[3].text],
      ['', ''],
      ['KEYBOARD CONTROLS', '#aaaaaa'],
      ['A / ← D / →  — Move left / right', '#cccccc'],
      ['SPACE        — Jump (double-jump in air)', '#cccccc'],
      ['E            — Next Reality', '#cccccc'],
      ['Q            — Previous Reality', '#cccccc'],
      ['Esc          — Pause', '#cccccc'],
      ['', ''],
      ['MOBILE CONTROLS', '#aaaaaa'],
      ['On-screen buttons appear on touch devices', '#cccccc'],
      ['TAP ⟳ to cycle through realities', '#cccccc'],
      ['', ''],
      ['GOAL: Reach the green portal to advance!', '#00ffaa'],
    ];

    let y = 80;
    lines.forEach(([text, color]) => {
      if (!text) { y += 6; return; }
      const t = this.add.text(64, y, text, { font: '12px "Courier New"', fill: color }).setOrigin(0, 0);
      this._uiContainer.add(t);
      y += 20;
    });

    const back = this._makeBtn(cx, GAME_H - 50, '← BACK', () => this._goto('main'));
    this._uiContainer.add(back);
  }

  _buildCredits() {
    const cx = GAME_W / 2;
    const title = this.add.text(cx, 60, 'CREDITS', {
      font: 'bold 32px "Courier New"', fill: '#ff4400',
    }).setOrigin(0.5);
    this._uiContainer.add(title);

    const lines = [
      'REALITY LEAK  v1.0',
      '',
      'Game Design & Engineering',
      'Built with Phaser 3',
      '',
      'Procedural Audio via Web Audio API',
      'Zero external assets — 100% code-generated',
      '',
      '10 Handcrafted Levels',
      'Cross-Platform: Desktop + Mobile',
      '',
      'Built as a portfolio demo for',
      'AAA Game Engineering roles',
      '',
      'Technologies: HTML5 · CSS3 · JavaScript ES6',
      'Phaser 3 · Web Audio API · localStorage',
    ];

    let y = 110;
    lines.forEach(line => {
      const t = this.add.text(cx, y, line, {
        font: line.startsWith('REALITY') ? 'bold 16px "Courier New"' : '12px "Courier New"',
        fill: line.startsWith('Built as') ? '#9b30ff' : '#aaaaaa',
      }).setOrigin(0.5);
      this._uiContainer.add(t);
      y += line ? 22 : 10;
    });

    const back = this._makeBtn(cx, GAME_H - 50, '← BACK', () => this._goto('main'));
    this._uiContainer.add(back);
  }

  _buildSettings() {
    const cx = GAME_W / 2;
    const title = this.add.text(cx, 50, 'SETTINGS', {
      font: 'bold 28px "Courier New"', fill: '#00e5ff',
    }).setOrigin(0.5);
    this._uiContainer.add(title);

    // SFX Volume slider
    this.add.text(100, 120, 'SFX VOLUME', { font: '13px "Courier New"', fill: '#aaaaaa' });
    this._makeSlider(100, 160, 'sfxVol');

    // High Contrast toggle
    const hcLabel = this.add.text(100, 220, 'HIGH CONTRAST MODE', { font: '13px "Courier New"', fill: '#aaaaaa' });
    this._uiContainer.add(hcLabel);

    const hcBtn = this._makeBtn(280, 255, saveData.highContrast ? '[ON]' : '[OFF]', () => {
      saveData.highContrast = !saveData.highContrast;
      Save.save(saveData);
      document.body.classList.toggle('high-contrast', saveData.highContrast);
      hcBtn.getAt(0).setText(saveData.highContrast ? '[ON]' : '[OFF]');
    });
    hcBtn.setSize(80, 32);
    this._uiContainer.add(hcBtn);

    // Reset progress
    const resetBtn = this._makeBtn(cx, 330, '⚠ RESET ALL PROGRESS', () => {
      saveData = Save.defaults();
      Save.save(saveData);
    }, '#ff4444');
    this._uiContainer.add(resetBtn);

    const back = this._makeBtn(cx, GAME_H - 50, '← BACK', () => this._goto('main'));
    this._uiContainer.add(back);
  }

  _makeSlider(x, y, key) {
    const track = this.add.rectangle(x + 150, y, 300, 6, 0x334466).setOrigin(0.5);
    const fill  = this.add.rectangle(x, y, saveData[key] * 300, 6, 0x4a9eff).setOrigin(0, 0.5);
    const thumb = this.add.circle(x + saveData[key] * 300, y, 10, 0xffffff);
    [track, fill, thumb].forEach(o => this._uiContainer.add(o));

    thumb.setInteractive({ cursor: 'pointer' });
    this.input.setDraggable(thumb);
    this.input.on('drag', (ptr, obj, dx) => {
      if (obj !== thumb) return;
      const nx = Phaser.Math.Clamp(dx, x, x + 300);
      obj.x = nx;
      fill.width = nx - x;
      saveData[key] = (nx - x) / 300;
      if (Audio.masterGain) Audio.masterGain.gain.value = saveData[key];
      Save.save(saveData);
    });
  }

  _makeBtn(x, y, label, cb, color = '#ffffff') {
    const container = this.add.container(x, y);
    const bg   = this.add.rectangle(0, 0, 280, 40, 0x112244, 0.9).setStrokeStyle(1, 0x334466);
    const text = this.add.text(0, 0, label, {
      font: 'bold 14px "Courier New"', fill: color,
    }).setOrigin(0.5);

    container.add([bg, text]);
    container.setSize(280, 40);
    container.setInteractive({ cursor: 'pointer' });

    container.on('pointerover', () => {
      bg.setFillStyle(0x224488, 0.95);
      text.setStyle({ fill: '#4af0ff' });
      this.tweens.add({ targets: container, scaleX: 1.04, scaleY: 1.04, duration: 80 });
    });
    container.on('pointerout', () => {
      bg.setFillStyle(0x112244, 0.9);
      text.setStyle({ fill: color });
      this.tweens.add({ targets: container, scaleX: 1, scaleY: 1, duration: 80 });
    });
    container.on('pointerdown', () => {
      Audio.resume();
      this.tweens.add({
        targets: container, scaleX: 0.95, scaleY: 0.95, duration: 60, yoyo: true,
        onComplete: cb,
      });
    });

    return container;
  }

  _goto(page) {
    this._clearUI();
    this._page = page;
    this._buildUI();
  }

  _startGame() {
    this._bgTimer.remove();
    this.scene.start('Game', { level: 0 });
    this.scene.start('UI');
  }

  update() {
    // Parallax star drift handled by timer
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  SCENE: GAME – Core gameplay
// ─────────────────────────────────────────────────────────────────────────────

class GameScene extends Phaser.Scene {
  constructor() { super('Game'); }

  init(data) {
    this._levelIndex  = data.level ?? 0;
    this._deaths      = data.deaths ?? 0;
    this._totalTime   = data.totalTime ?? 0;
    this._levels      = buildLevels();
    this._reality     = 0;    // current reality index
    this._jumping     = false;
    this._doubleJump  = false;
    this._wasOnGround = false;
    this._levelTime   = 0;
    this._dead        = false;
    this._won         = false;
    this._transitioning = false;
    this._moveX       = 0; // touch input
    this._doJump      = false;
    this._jumpHeld    = false;
  }

  create() {
    Audio.init();

    const W = GAME_W, H = GAME_H;

    // ── Background ──────────────────────────────────────────────────────────
    this._bgRect = this.add.rectangle(W / 2, H / 2, W, H, REALITIES[0].bg);
    this._buildGridBg();

    // ── Physics world ────────────────────────────────────────────────────────
    this.physics.world.gravity.y = REALITIES[0].gravity;
    this.physics.world.setBounds(0, -500, W, H + 600);

    // ── Static platform groups (one per reality) ──────────────────────────
    this._platformGroups = [
      this.physics.add.staticGroup(),
      this.physics.add.staticGroup(),
      this.physics.add.staticGroup(),
      this.physics.add.staticGroup(),
    ];

    this._hazardGroups = [
      this.physics.add.staticGroup(),
      this.physics.add.staticGroup(),
      this.physics.add.staticGroup(),
      this.physics.add.staticGroup(),
    ];

    // ── Moving platforms group ────────────────────────────────────────────
    this._movingGroups = [
      this.physics.add.group(),
      this.physics.add.group(),
      this.physics.add.group(),
      this.physics.add.group(),
    ];

    // ── Build level geometry ───────────────────────────────────────────────
    this._buildLevel();

    // ── Player ───────────────────────────────────────────────────────────
    const lvl = this._levels[this._levelIndex];
    this._player = this.physics.add.sprite(lvl.spawn.x, lvl.spawn.y, 'player');
    this._player.setDepth(10);
    this._player.setCollideWorldBounds(true);
    this._player.setMaxVelocity(260, 800);
    this._player.setDragX(1200);

    // ── Portal ────────────────────────────────────────────────────────────
    this._portal = this.physics.add.staticSprite(lvl.portal.x, lvl.portal.y, 'portal');
    this._portal.setDepth(8);
    this.tweens.add({
      targets: this._portal,
      angle: 360,
      duration: 3000,
      repeat: -1,
      ease: 'Linear',
    });
    this.tweens.add({
      targets: this._portal,
      scaleX: 1.15, scaleY: 1.15,
      duration: 900, yoyo: true, repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // ── Particle systems ─────────────────────────────────────────────────
    this._trailEmitter = this.add.particles(0, 0, 'particle', {
      speed: { min: 10, max: 40 },
      lifespan: 350,
      scale: { start: 0.5, end: 0 },
      alpha: { start: 0.7, end: 0 },
      blendMode: 'ADD',
      frequency: 40,
      follow: this._player,
    });
    this._trailEmitter.setDepth(9);

    this._burstEmitter = this.add.particles(0, 0, 'particle', {
      speed: { min: 80, max: 200 },
      lifespan: 500,
      scale: { start: 0.8, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: 'ADD',
      emitting: false,
      quantity: 20,
    });
    this._burstEmitter.setDepth(15);

    // ── Collision setup ───────────────────────────────────────────────────
    this._buildColliders();

    // ── Camera ────────────────────────────────────────────────────────────
    this.cameras.main.setBackgroundColor(REALITIES[0].bg);

    // ── Keyboard ─────────────────────────────────────────────────────────
    this._keys = this.input.keyboard.createCursorKeys();
    this._keyA  = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this._keyD  = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this._keyQ  = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this._keyE  = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this._keyEsc = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    this._keySpace = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    // One-shot press tracking
    this._qDown = false;
    this._eDown = false;
    this._escDown = false;
    this._spaceDown = false;

    // ── Touch controls ───────────────────────────────────────────────────
    this._setupTouchControls();

    // ── Apply initial reality ─────────────────────────────────────────────
    this._applyReality(0, false);

    // ── Glitch overlay (VOID) ─────────────────────────────────────────────
    this._glitchOverlay = this.add.graphics().setDepth(20).setAlpha(0);

    // ── Level tip ────────────────────────────────────────────────────────
    this._showTip(lvl.tip);

    // ── Update HUD ────────────────────────────────────────────────────────
    this._emitHUD();

    // ── Level start flash ────────────────────────────────────────────────
    this.cameras.main.flash(400, 255, 255, 255, true);

    // ── VOID hazard ambient glitch timer ─────────────────────────────────
    this._glitchTimer = this.time.addEvent({
      delay: 200,
      callback: this._tickGlitch,
      callbackScope: this,
      loop: true,
    });
  }

  // ─── Level build ────────────────────────────────────────────────────────

  _buildGridBg() {
    for (let r = 0; r < GAME_H / TILE; r++) {
      for (let c = 0; c < GAME_W / TILE; c++) {
        this.add.image(c * TILE + TILE / 2, r * TILE + TILE / 2, 'gridbg').setAlpha(0.3);
      }
    }
  }

  _buildLevel() {
    const lvl = this._levels[this._levelIndex];

    // Static platforms
    lvl.platforms.forEach(p => {
      for (let r = 0; r < 4; r++) {
        if (!(p.r & (1 << r))) continue;
        const tilesW = Math.ceil(p.w / 96);
        const tilesH = p.h === 32 ? 1 : 0;  // ground vs ledge
        const texKey = tilesH ? `px_ground_${r}` : `px_platform_${r}`;

        for (let t = 0; t < Math.ceil(p.w / 96); t++) {
          const tw = Math.min(96, p.w - t * 96);
          const sprite = this._platformGroups[r].create(
            p.x + t * 96 + tw / 2,
            p.y + p.h / 2,
            texKey,
          );
          sprite.setDisplaySize(tw, p.h);
          sprite.refreshBody();
        }
      }
    });

    // Hazards — appear in all realities (death zones)
    lvl.hazards.forEach(h => {
      for (let r = 0; r < 4; r++) {
        const tilesW = Math.ceil(h.w / 64);
        for (let t = 0; t < tilesW; t++) {
          const tw = Math.min(64, h.w - t * 64);
          const sprite = this._hazardGroups[r].create(
            h.x + t * 64 + tw / 2,
            h.y + h.h / 2,
            'hazard',
          );
          sprite.setDisplaySize(tw, h.h);
          sprite.setAlpha(0.9);
          sprite.refreshBody();
        }
      }
    });

    // Moving platforms (FRACTURED = reality 3)
    lvl.moving.forEach(m => {
      const r = 3; // always fractured
      const plat = this.physics.add.image(m.x, m.y, 'px_platform_3');
      plat.setDisplaySize(m.w, m.h);
      plat.setImmovable(true);
      plat.body.allowGravity = false;
      plat._startX = m.x; plat._startY = m.y;
      plat._dx = m.dx; plat._dy = m.dy;
      plat._rangeX = m.rangeX; plat._rangeY = m.rangeY;
      plat._dir = 1;
      plat.setDepth(2);
      this._movingGroups[r].add(plat);
    });
  }

  _buildColliders() {
    for (let r = 0; r < 4; r++) {
      // We store the colliders so we can enable/disable them
      const col = this.physics.add.collider(this._player, this._platformGroups[r]);
      const haz = this.physics.add.overlap(this._player, this._hazardGroups[r], () => this._killPlayer());
      const mov = this.physics.add.collider(this._player, this._movingGroups[r]);
      col._realityId = r;
      haz._realityId = r;
      mov._realityId = r;
      if (r !== 0) {
        col.active = false;
        haz.active = false;
        mov.active = false;
      }
      this['_col' + r] = col;
      this['_haz' + r] = haz;
      this['_mov' + r] = mov;
    }

    // Portal overlap — all realities
    this.physics.add.overlap(this._player, this._portal, () => this._winLevel(), null, this);
  }

  // ─── Reality switching ───────────────────────────────────────────────────

  _shiftReality(dir) {
    if (this._transitioning || this._dead || this._won) return;
    const next = (this._reality + dir + 4) % 4;
    this._doShift(next);
  }

  _doShift(next) {
    if (this._transitioning) return;
    this._transitioning = true;

    Audio.resume();
    Audio.shift();

    const prev = this._reality;
    this._reality = next;

    // Screen crack / flash effect
    this.cameras.main.flash(120, 255, 255, 255, true);
    this.cameras.main.shake(200, 0.01);

    // Chromatic aberration simulation via tint
    this._player.setTint(REALITIES[next].platform);
    this.time.delayedCall(300, () => this._player.clearTint());

    // Particle burst at player position
    const col = REALITIES[next].platform;
    this._burstEmitter.setTint(col);
    this._burstEmitter.explode(20, this._player.x, this._player.y);

    // Apply the new reality
    this._applyReality(next, true);

    // Update DOM HUD
    this._emitHUD();

    this.time.delayedCall(150, () => { this._transitioning = false; });
  }

  _applyReality(idx, animate) {
    const R = REALITIES[idx];

    // Background color
    const bgColor = new Phaser.Display.Color();
    Phaser.Display.Color.IntegerToColor(R.bg, bgColor);
    if (animate) {
      this.tweens.add({
        targets: this._bgRect,
        fillColor: R.bg,
        duration: 300,
      });
    } else {
      this._bgRect.setFillStyle(R.bg);
    }
    this.cameras.main.setBackgroundColor(R.bg);

    // Gravity
    this.physics.world.gravity.y = R.gravity;

    // Time scale (FRACTURED = slow motion)
    this.time.timeScale    = R.timeScale;
    this.tweens.timeScale  = R.timeScale;
    this.physics.world.timeScale = 1 / R.timeScale; // compensate for world

    // Enable / disable colliders per reality
    for (let r = 0; r < 4; r++) {
      const active = (r === idx);
      this['_col' + r].active = active;
      this['_haz' + r].active = active;
      this['_mov' + r].active = active;

      // Show / hide sprites
      this._platformGroups[r].setVisible(active);
      this._hazardGroups[r].setVisible(active);
      this._movingGroups[r].setVisible(active);
    }

    // Player tint
    this._player.setTint(R.player);
    this._trailEmitter.setTint(R.player);

    // Update HTML HUD reality name color
    const nameEl = document.getElementById('reality-name');
    if (nameEl) {
      nameEl.textContent = R.name;
      nameEl.style.color = R.text;
      nameEl.style.textShadow = `0 0 12px ${R.text}`;
    }
    document.getElementById('game-container').className = `reality-${idx}`;
  }

  // ─── Player physics & update ─────────────────────────────────────────────

  update(time, delta) {
    if (this._dead || this._won) return;

    const R    = REALITIES[this._reality];
    const body = this._player.body;

    // ── One-shot key checks ──
    const qNow  = this._keyQ.isDown;
    const eNow  = this._keyE.isDown;
    const escNow = this._keyEsc.isDown;
    const spaceNow = this._keySpace.isDown || this._keys.up.isDown || this._doJump;

    if (qNow && !this._qDown) this._shiftReality(-1);
    if (eNow && !this._eDown) this._shiftReality(1);
    if (escNow && !this._escDown) this._pauseGame();

    this._qDown   = qNow;
    this._eDown   = eNow;
    this._escDown = escNow;

    // ── Horizontal movement ──
    const left  = this._keys.left.isDown  || this._keyA.isDown  || this._moveX < 0;
    const right = this._keys.right.isDown || this._keyD.isDown  || this._moveX > 0;
    const speed = 220;

    if (left)       this._player.setVelocityX(-speed);
    else if (right) this._player.setVelocityX(speed);

    // ── Ground check (accounts for inverted gravity) ──
    const inverted  = R.invertGravity;
    const onGround  = inverted
      ? body.blocked.up
      : body.blocked.down;

    if (onGround) {
      if (!this._wasOnGround) { Audio.land(); }
      this._doubleJump = false;
    }
    this._wasOnGround = onGround;

    // ── Jump ──
    if (spaceNow && !this._spaceDown) {
      if (onGround) {
        const jumpVel = inverted ? 500 : -500;
        this._player.setVelocityY(jumpVel);
        this._jumping = true;
        Audio.jump();
      } else if (!this._doubleJump) {
        const jumpVel = inverted ? 400 : -400;
        this._player.setVelocityY(jumpVel);
        this._doubleJump = true;
        Audio.doubleJump();
        this._burstEmitter.explode(8, this._player.x, this._player.y);
      }
    }
    this._spaceDown = spaceNow;
    this._doJump = false; // consume touch jump

    // ── Flip sprite based on direction ──
    if (left)       this._player.setFlipX(true);
    else if (right) this._player.setFlipX(false);

    // ── Moving platforms ──
    this._updateMovingPlatforms(delta);

    // ── Void out-of-bounds death ──
    if (this._player.y > GAME_H + 60 || this._player.y < -60) {
      this._killPlayer();
    }

    // ── VOID reality glitch trail ──
    if (this._reality === 1) {
      this._trailEmitter.setFrequency(20);
      this._trailEmitter.setAlpha({ start: 0.9, end: 0 });
    } else {
      this._trailEmitter.setFrequency(40);
      this._trailEmitter.setAlpha({ start: 0.4, end: 0 });
    }

    // ── Level timer ──
    this._levelTime += delta / 1000;
    const timerEl = document.getElementById('timer-val');
    if (timerEl) timerEl.textContent = this._levelTime.toFixed(1);
  }

  _updateMovingPlatforms(delta) {
    const dt = (delta / 1000);
    this._movingGroups[3].getChildren().forEach(plat => {
      const body = plat.body;
      if (plat._rangeX > 0) {
        body.x += plat._dx * plat._dir * 60 * dt;
        if (Math.abs(body.x - plat._startX) >= plat._rangeX) plat._dir *= -1;
      }
      if (plat._rangeY > 0) {
        body.y += plat._dy * plat._dir * 60 * dt;
        if (Math.abs(body.y - plat._startY) >= plat._rangeY) plat._dir *= -1;
      }
      body.reset(body.x, body.y);
    });
  }

  // ─── VOID ambient glitch ──────────────────────────────────────────────────

  _tickGlitch() {
    if (this._reality !== 1) {
      this._glitchOverlay.clear().setAlpha(0);
      return;
    }
    if (Math.random() < 0.25) {
      this._glitchOverlay.clear();
      this._glitchOverlay.setAlpha(0.08);
      this._glitchOverlay.fillStyle(0x9b30ff, 0.5);
      for (let i = 0; i < 3; i++) {
        const y  = Phaser.Math.Between(0, GAME_H);
        const h  = Phaser.Math.Between(2, 6);
        const ox = Phaser.Math.Between(-20, 20);
        this._glitchOverlay.fillRect(ox, y, GAME_W, h);
      }
    } else {
      this._glitchOverlay.clear().setAlpha(0);
    }
  }

  // ─── Death & win ─────────────────────────────────────────────────────────

  _killPlayer() {
    if (this._dead || this._won) return;
    this._dead = true;
    this._deaths++;
    saveData.deaths++;
    Save.save(saveData);

    Audio.resume(); Audio.die();
    this.cameras.main.shake(300, 0.02);
    this.cameras.main.flash(80, 255, 50, 50, true);

    this._burstEmitter.setTint(0xff2233);
    this._burstEmitter.explode(30, this._player.x, this._player.y);
    this._player.setVisible(false);
    this._player.setActive(false);

    document.getElementById('death-num').textContent = this._deaths;

    this.time.delayedCall(900, () => {
      this.scene.restart({
        level: this._levelIndex,
        deaths: this._deaths,
        totalTime: this._totalTime,
      });
    });
  }

  _winLevel() {
    if (this._won || this._dead) return;
    this._won = true;

    Audio.resume(); Audio.portal();

    this.cameras.main.flash(500, 0, 255, 180, true);
    this.cameras.main.shake(150, 0.008);

    this._burstEmitter.setTint(0x00ffaa);
    this._burstEmitter.explode(40, this._portal.x, this._portal.y);

    // Save best time
    const levelKey = `level_${this._levelIndex}`;
    const prevBest = saveData.bestTimes[levelKey] || Infinity;
    if (this._levelTime < prevBest) saveData.bestTimes[levelKey] = this._levelTime;
    if (!saveData.completed.includes(this._levelIndex)) saveData.completed.push(this._levelIndex);
    Save.save(saveData);

    this.time.delayedCall(800, () => {
      const isLast = this._levelIndex >= this._levels.length - 1;
      this.scene.stop('UI');
      this.scene.start('Victory', {
        level: this._levelIndex,
        time: this._levelTime,
        deaths: this._deaths,
        totalTime: this._totalTime + this._levelTime,
        isLast,
      });
    });
  }

  _pauseGame() {
    if (this._dead || this._won) return;
    this.scene.pause();
    this.scene.launch('Pause');
  }

  // ─── Touch controls ───────────────────────────────────────────────────────

  _setupTouchControls() {
    const bindBtn = (id, downCb, upCb) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('touchstart', e => { e.preventDefault(); Audio.resume(); downCb(); }, { passive: false });
      el.addEventListener('touchend',   e => { e.preventDefault(); if (upCb) upCb(); },   { passive: false });
      el.addEventListener('mousedown',  e => { e.preventDefault(); downCb(); });
      el.addEventListener('mouseup',    e => { e.preventDefault(); if (upCb) upCb(); });
    };

    bindBtn('btn-left',    () => { this._moveX = -1; }, () => { if (this._moveX < 0) this._moveX = 0; });
    bindBtn('btn-right',   () => { this._moveX = 1;  }, () => { if (this._moveX > 0) this._moveX = 0; });
    bindBtn('btn-jump',    () => { this._doJump = true; this._spaceDown = false; });
    bindBtn('btn-reality', () => { this._shiftReality(1); });
  }

  // ─── HUD helpers ──────────────────────────────────────────────────────────

  _emitHUD() {
    const lvlEl = document.getElementById('level-num');
    if (lvlEl) lvlEl.textContent = this._levelIndex + 1;
    const deathEl = document.getElementById('death-num');
    if (deathEl) deathEl.textContent = this._deaths;
  }

  _showTip(text) {
    if (!text) return;
    const tip = this.add.text(GAME_W / 2, GAME_H - 30, `TIP: ${text}`, {
      font: '11px "Courier New"',
      fill: '#667799',
      wordWrap: { width: GAME_W - 40 },
      align: 'center',
    }).setOrigin(0.5).setDepth(20);

    this.tweens.add({
      targets: tip, alpha: 0,
      delay: 4000, duration: 1500,
      onComplete: () => tip.destroy(),
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  SCENE: UI  (parallel scene for HUD elements drawn in canvas)
// ─────────────────────────────────────────────────────────────────────────────

class UIScene extends Phaser.Scene {
  constructor() { super('UI'); }
  create() { /* HUD is in DOM — this scene is a placeholder for future canvas-drawn HUD */ }
}

// ─────────────────────────────────────────────────────────────────────────────
//  SCENE: PAUSE
// ─────────────────────────────────────────────────────────────────────────────

class PauseScene extends Phaser.Scene {
  constructor() { super('Pause'); }

  create() {
    const cx = GAME_W / 2;

    // Dim overlay
    const overlay = this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x000000, 0.6);

    this.add.text(cx, 140, 'PAUSED', {
      font: 'bold 44px "Courier New"', fill: '#ffffff',
    }).setOrigin(0.5);

    const items = [
      { label: '▶  RESUME',      action: () => this._resume() },
      { label: '↺  RESTART LEVEL', action: () => this._restart() },
      { label: '⌂  MAIN MENU',   action: () => this._menu() },
    ];

    items.forEach((item, i) => {
      const btn = this._makeBtn(cx, 240 + i * 60, item.label, item.action);
    });

    // ESC to resume
    this.input.keyboard.once('keydown-ESC', () => this._resume());
  }

  _makeBtn(x, y, label, cb) {
    const bg   = this.add.rectangle(x, y, 260, 44, 0x112244, 0.9).setStrokeStyle(1, 0x334466);
    const text = this.add.text(x, y, label, {
      font: 'bold 16px "Courier New"', fill: '#ffffff',
    }).setOrigin(0.5);

    bg.setInteractive({ cursor: 'pointer' });
    bg.on('pointerover', () => { bg.setFillStyle(0x224488); text.setStyle({ fill: '#4af0ff' }); });
    bg.on('pointerout',  () => { bg.setFillStyle(0x112244); text.setStyle({ fill: '#ffffff' }); });
    bg.on('pointerdown', cb);
    return bg;
  }

  _resume() {
    this.scene.stop();
    this.scene.resume('Game');
  }

  _restart() {
    this.scene.stop();
    const game = this.scene.get('Game');
    game.scene.restart({ level: game._levelIndex, deaths: game._deaths, totalTime: game._totalTime });
  }

  _menu() {
    this.scene.stop();
    this.scene.stop('Game');
    this.scene.stop('UI');
    this.scene.start('Menu');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  SCENE: VICTORY
// ─────────────────────────────────────────────────────────────────────────────

class VictoryScene extends Phaser.Scene {
  constructor() { super('Victory'); }

  init(data) {
    this._level    = data.level;
    this._time     = data.time;
    this._deaths   = data.deaths;
    this._totalTime = data.totalTime;
    this._isLast   = data.isLast;
  }

  create() {
    Audio.init(); Audio.resume(); Audio.win();

    const cx = GAME_W / 2;
    const levels = buildLevels();

    // Background
    this.add.rectangle(cx, GAME_H / 2, GAME_W, GAME_H, 0x020810);

    // Stars
    for (let i = 0; i < 60; i++) {
      const s = this.add.image(Phaser.Math.Between(0, GAME_W), Phaser.Math.Between(0, GAME_H), 'star');
      s.setAlpha(Math.random() * 0.6 + 0.2);
      this.tweens.add({ targets: s, alpha: 0, duration: Phaser.Math.Between(800, 2000), yoyo: true, repeat: -1 });
    }

    const header = this._isLast ? 'REALITY STABILISED' : 'LEVEL COMPLETE';
    const headerColor = this._isLast ? '#00ffaa' : '#4a9eff';

    const title = this.add.text(cx, 80, header, {
      font: 'bold 36px "Courier New"', fill: headerColor,
    }).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets: title, alpha: 1, duration: 600, ease: 'Power2' });

    const lvlTitle = levels[this._level]?.title || '';
    this.add.text(cx, 120, `${this._level + 1}. ${lvlTitle}`, {
      font: '14px "Courier New"', fill: '#667799',
    }).setOrigin(0.5);

    // Stats
    const rating = this._calcRating();
    const stats = [
      ['TIME',    `${this._time.toFixed(2)}s`],
      ['DEATHS',  `${this._deaths}`],
      ['RATING',  rating.label],
    ];

    stats.forEach(([k, v], i) => {
      const col = k === 'RATING' ? rating.color : '#aaaaaa';
      this.add.text(cx - 80, 190 + i * 44, k, { font: '14px "Courier New"', fill: '#556677' }).setOrigin(1, 0.5);
      this.add.text(cx - 60, 190 + i * 44, v,  { font: 'bold 20px "Courier New"', fill: col }).setOrigin(0, 0.5);
    });

    // Best time badge
    const levelKey = `level_${this._level}`;
    const best = saveData.bestTimes[levelKey];
    if (best) {
      this.add.text(cx, 320, `★ BEST TIME: ${best.toFixed(2)}s`, {
        font: '12px "Courier New"', fill: '#aaaa00',
      }).setOrigin(0.5);
    }

    // Buttons
    if (this._isLast) {
      this._makeBtn(cx, 390, '↺  PLAY AGAIN', () => this._restart());
      this._makeBtn(cx, 440, '⌂  MAIN MENU',  () => this._menu());
    } else {
      this._makeBtn(cx, 380, '▶  NEXT LEVEL', () => this._next());
      this._makeBtn(cx, 430, '⌂  MAIN MENU',  () => this._menu());
    }

    // Particle celebration
    const emitter = this.add.particles(cx, 60, 'particle', {
      speed: { min: 60, max: 200 },
      angle: { min: 0, max: 360 },
      lifespan: 1200,
      scale: { start: 0.8, end: 0 },
      tint: [0x00ffaa, 0x4a9eff, 0xff4400, 0x9b30ff],
      blendMode: 'ADD',
      frequency: 80,
    });
    this.time.delayedCall(3000, () => emitter.stop());
  }

  _calcRating() {
    if (this._deaths === 0 && this._time < 30) return { label: 'S — PERFECT!', color: '#00ffaa' };
    if (this._deaths <= 2 && this._time < 60)  return { label: 'A — GREAT',    color: '#4a9eff' };
    if (this._deaths <= 5)                      return { label: 'B — GOOD',     color: '#aaaa00' };
    if (this._deaths <= 10)                     return { label: 'C — OK',       color: '#ff8800' };
    return                                             { label: 'D — SURVIVED', color: '#ff4444' };
  }

  _makeBtn(x, y, label, cb) {
    const bg   = this.add.rectangle(x, y, 260, 44, 0x112244, 0.9).setStrokeStyle(1, 0x334466);
    const text = this.add.text(x, y, label, { font: 'bold 16px "Courier New"', fill: '#ffffff' }).setOrigin(0.5);
    bg.setInteractive({ cursor: 'pointer' });
    bg.on('pointerover', () => { bg.setFillStyle(0x224488); text.setStyle({ fill: '#4af0ff' }); });
    bg.on('pointerout',  () => { bg.setFillStyle(0x112244); text.setStyle({ fill: '#ffffff' }); });
    bg.on('pointerdown', cb);
  }

  _next() {
    this.scene.start('Game', {
      level: this._level + 1,
      deaths: this._deaths,
      totalTime: this._totalTime,
    });
    this.scene.start('UI');
  }

  _restart() {
    this.scene.start('Game', { level: 0, deaths: 0, totalTime: 0 });
    this.scene.start('UI');
  }

  _menu() {
    this.scene.start('Menu');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
//  PHASER CONFIG & INIT
// ─────────────────────────────────────────────────────────────────────────────

function getCanvasSize() {
  const maxW = window.innerWidth;
  const maxH = window.innerHeight;
  const ratio = GAME_W / GAME_H;
  let w = maxW, h = maxW / ratio;
  if (h > maxH) { h = maxH; w = maxH * ratio; }
  return { width: Math.floor(w), height: Math.floor(h) };
}

// Detect WebGL support safely (works on file:// and http://)
const _hasWebGL = (function () {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext &&
      (c.getContext('webgl') || c.getContext('experimental-webgl')));
  } catch { return false; }
}());

const config = {
  type: _hasWebGL ? Phaser.WEBGL : Phaser.CANVAS,
  width:  GAME_W,
  height: GAME_H,
  parent: 'game-container',   // let Phaser create its own canvas inside this div
  backgroundColor: '#0a0a1a',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { y: 600 },
      debug: false,
    },
  },
  scene: [BootScene, MenuScene, GameScene, UIScene, PauseScene, VictoryScene],
  render: {
    antialias: false,
    pixelArt: false,
    roundPixels: true,
  },
  fps: {
    target: 60,
    forceSetTimeOut: false,
  },
};

const game = new Phaser.Game(config);

// ─────────────────────────────────────────────────────────────────────────────
//  RESIZE HANDLER
// ─────────────────────────────────────────────────────────────────────────────

window.addEventListener('resize', () => {
  game.scale.refresh();
});

// ─────────────────────────────────────────────────────────────────────────────
//  MOBILE DETECTION  – Show touch controls
// ─────────────────────────────────────────────────────────────────────────────

(function detectMobile() {
  const isMobile = /Android|iPhone|iPad|iPod|Touch/i.test(navigator.userAgent)
    || window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  if (isMobile) {
    document.getElementById('touch-controls').style.display = 'flex';
  }
  // Re-check on orientation change
  window.addEventListener('orientationchange', () => {
    setTimeout(() => game.scale.refresh(), 100);
  });
})();

// ─────────────────────────────────────────────────────────────────────────────
//  PREVENT DEFAULT TOUCH BEHAVIORS (no scroll, no zoom)
// ─────────────────────────────────────────────────────────────────────────────

document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());

// ─────────────────────────────────────────────────────────────────────────────
//  HIGH CONTRAST — apply on startup if saved
// ─────────────────────────────────────────────────────────────────────────────

if (saveData.highContrast) document.body.classList.add('high-contrast');
