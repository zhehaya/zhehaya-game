// 《疯狂水世界》核心游戏逻辑
import { CFG, COLORS as C, TEXT } from './config.js';
import {
  TAU, PI, clamp, clamp01, lerp, damp, grand, grandInt, gchance, gchoice, dist, fmt, fmtTime, getGameRandomCalls,
  closestOnSegment, gweightedPick, easeOutCubic, mulberry32, setGameRandom,
} from './utils.js';
import { Particles } from './particles.js';
import * as Sprites from './sprites.js';
import { UI } from './ui.js';
import { createPlayer, createEnemy, createPickup, resetEntityIds } from './entities.js';

const MUTED_KEY = CFG.storage.muted;
const MODE_KEYS = CFG.modeOrder || ['standard', 'hell', 'endless'];
const BEST_KEYS = {
  standard: CFG.storage.best,
  hell: CFG.storage.bestHell,
  endless: CFG.storage.bestEndless,
};
const normalizeMode = (m) => (MODE_KEYS.includes(m) ? m : 'standard');
const SOURCE_MUL = { spray: 1, dash: 1, boom: 1.2, wave: 1.4, endwave: 2.2 };

function loadJSON(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) { return fallback; }
}
function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
}

export class Game {
  constructor({ canvas, scenery, audio, options = {} }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.scenery = scenery;
    this.audio = audio;
    this.options = options;
    this.errors = [];
    this.speed = clamp(Number(options.speed) || 1, 1, CFG.debug.maxSpeed);
    this.profile = !!options.profile;
    this.perf = { water: 0, back: 0, world: 0, front: 0, fx: 0, ui: 0, total: 0, n: 0 };
    // 渲染画质：auto（按 fps 自适应 0..2）或固定 0/1/2（?quality=）
    this.qualityFixed = options.quality === 'auto' || options.quality === undefined ? null : clamp(Math.round(Number(options.quality)), 0, 2);
    this.quality = this.qualityFixed === null ? 2 : this.qualityFixed;
    this._qTimer = 0;
    this._qGoodT = 0;
    this._vignette = null;
    this.renderScale = 1; // 低画质时降低内部渲染分辨率（CSS 拉伸回全屏，减少光栅化像素量）
    this.autopilot = !!options.autopilot;
    this.touchMode = false;
    this.t = 0;
    this.fps = 60;
    this.frames = 0;
    this._lastTs = 0;

    // 模式（v1.1）：standard / hell / endless
    this.selectedMode = normalizeMode(options.mode);
    this.mode = this.selectedMode;
    this.modeCfg = CFG.modes[this.mode];
    this.roundTime = this.modeCfg.time;
    this.timed = this.modeCfg.timed !== false;
    this.bests = {
      standard: loadJSON(BEST_KEYS.standard, null),
      hell: loadJSON(BEST_KEYS.hell, null),
      endless: loadJSON(BEST_KEYS.endless, null),
    };
    this.best = this.bests[this.mode];

    // Agent / 程序化游玩接口（v1.1）
    this.agentMode = false;        // true：输入由 Agent 接管（覆盖键鼠/autopilot）
    this.agentControlled = false;  // true：模拟由 Agent.step() 手动推进（RAF 只渲染）
    this.agentInput = {
      mx: 0, my: 0, aimX: null, aimY: null, aimAngle: null,
      spray: false, dash: false, wave: false, dashX: null, dashY: null,
    };
    this.agentSeed = null;

    // 可复现随机：?seed= / agent.reset({seed}) 注入；默认 Math.random
    if (options.seed !== undefined && options.seed !== null && Number.isFinite(Number(options.seed))) {
      this.agentSeed = Number(options.seed) >>> 0;
      setGameRandom(mulberry32(this.agentSeed));
    }

    this.w = 1600;
    this.h = 900;
    this.pxScale = 1;

    this.muted = loadJSON(MUTED_KEY, false) === true || !!options.muted;
    try { this.audio?.setMuted?.(this.muted); } catch (e) { /* */ }

    // 输入
    this.keys = new Set();
    this.pointer = { x: 800, y: 420, wx: 1300, wy: 700, down: false, inside: false, type: 'mouse' };
    this.touch = { moveId: null, ox: 0, oy: 0, x: 0, y: 0, aimId: null, aimX: 0, aimY: 0 };
    this.hoverZone = null;
    this.auto = { mx: 0, my: 0, aimX: 1300, aimY: 700, spray: false, dash: false, wave: false, dashDirX: 0, dashDirY: 0 };
    this.autoStartT = 0;

    // 世界
    this.particles = new Particles();
    this.enemies = [];
    this.pickups = [];
    this.waves = [];
    this.explosions = [];
    this.ghosts = [];
    this.beams = [];
    this.cam = { x: CFG.world.w / 2, y: CFG.world.h / 2, w: 1600, h: 900, shakeX: 0, shakeY: 0, trauma: 0 };

    // 状态
    this.phase = 'menu';
    this.paused = false;
    this.player = createPlayer({ maxHearts: this.modeCfg.maxHearts });
    this.timeLeft = this.timed ? this.roundTime : 0;
    this.elapsed = 0;
    this.hellShieldGiven = false;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.kills = 0;
    this.ducks = 0;
    this.cratesBroken = 0;
    this.waveCasts = 0;
    this.waveMeter = CFG.player.startWave;
    this.bestCombo = 0;
    this.heartPity = 0;
    this.countdownT = 0;
    this.lastCountNum = -1;
    this.lastSec = this.timed ? this.roundTime : 0;
    this.endingReason = null;
    this.endingT = 0;
    this.endingDur = 2.6;
    this.resultsT = 0;
    this.results = null;
    this.rankSounded = false;
    this.recordSounded = false;
    this.banner = null;
    this.bigText = null;
    this.hintT = 0;
    this.hurtFlash = 0;
    this.flash = null;
    this.slowmoT = 0;
    this.slowmoScale = 1;
    this.hitstopT = 0;
    this.waveReadyPulse = 0;
    this.waveReadyNotified = false;
    this.scorePopT = 0;
    this.heartsPopT = 0;
    this.comboPopT = 0;
    this.eventIndex = 0;
    this.spawnAcc = 0;
    this.autoCollect = false;
    this.milestoneIndex = 0;
    this.sprayAudioOn = false;
    this._lastIntensity = -1;
    this._lastCursor = '';
    this.audioUnlocked = false;
    this.raf = 0;
    this._boundFrame = (ts) => this.frame(ts);

    // 统计
    this.stats = {
      seenEnemies: { sand: 0, fire: 0, mud: 0, king: 0, puffer: 0, crate: 0 },
      seenPickups: { duck: 0, heart: 0, rapid: 0, spread: 0, shield: 0, double: 0 },
      picked: { duck: 0, heart: 0, rapid: 0, spread: 0, shield: 0, double: 0 },
      events: [],
      spawned: 0,
      maxAlive: 0,
    };

    this.ui = new UI(this);
    this.resize();
    this.bindInput();
    this.applyQuality();
    this.goMenu(true);

    // 启动参数：?t= 直接开局；?skipmenu=1 倒计时开局；?autopilot=1 稍后自动开局；
    // ?agent=1 由 main.js 在暴露 __WW.agent 后手动 reset（这里不自动开局）。
    if (!options.agent && options.timeLeft !== undefined && options.timeLeft !== null) {
      // 限时模式：剩余秒；无尽模式：已存活秒（由 startGame 解释）
      this.startGame({ skipCountdown: true, timeLeft: Number(options.timeLeft) });
    } else if (!options.agent && options.skipMenu) {
      this.startGame({ skipCountdown: false });
    } else if (!options.agent && this.autopilot) {
      this.autoStartT = 0.6;
    }
  }

  // ================= 基础工具 =================
  sfx(name, opts) {
    try { this.audio?.sfx?.(name, opts); } catch (e) { /* ignore */ }
  }
  musicStart(mode) {
    try { this.audio?.startMusic?.(mode); } catch (e) { /* ignore */ }
  }
  musicStop(ms = 300) {
    try { this.audio?.stopMusic?.(ms); } catch (e) { /* ignore */ }
  }
  ensureAudio() {
    if (this.audioUnlocked) return Promise.resolve();
    this.audioUnlocked = true;
    try { this.audio?.setMuted?.(this.muted); } catch (e) { /* */ }
    let p;
    try { p = Promise.resolve(this.audio?.unlock?.()); } catch (e) { p = Promise.resolve(); }
    return p.then(() => {
      try { this.audio?.setMuted?.(this.muted); } catch (e) { /* */ }
      if (this.phase === 'menu') this.musicStart('menu');
      else if (this.phase === 'countdown' || this.phase === 'playing' || this.phase === 'ending') this.musicStart('game');
    }).catch(() => {});
  }
  setMuted(m) {
    this.muted = !!m;
    saveJSON(MUTED_KEY, this.muted);
    try { this.audio?.setMuted?.(this.muted); } catch (e) { /* */ }
  }
  toggleMute() {
    this.setMuted(!this.muted);
    this.sfx('ui_click');
  }
  toggleFullscreen() {
    try {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
      else document.exitFullscreen?.();
    } catch (e) { /* */ }
  }
  // v1.1.2：敌人过多时降低震动幅度并节流高频小震动
  //  - 幅度：按场上动态敌数分档缩放（18/32/50/70 只 → ×0.85/0.68/0.5/0.35）
  //  - 频率：小震动（<0.22）至少间隔 0.09s 模拟时间；敌数 ≥30 时直接省略小震动
  addTrauma(v) {
    const n = this._dynAlive || 0;
    const scale = n >= 70 ? 0.35 : n >= 50 ? 0.5 : n >= 32 ? 0.68 : n >= 18 ? 0.85 : 1;
    this._shakeScale = scale;
    if (v < 0.22) {
      if (n >= 30) return;
      if (this.simT - (this._lastSmallShake ?? -99) < 0.09) return;
      this._lastSmallShake = this.simT;
    }
    this.cam.trauma = clamp(this.cam.trauma + v * scale, 0, 1.1);
  }
  slowmo(dur, scale) {
    this.slowmoT = Math.max(this.slowmoT, dur);
    this.slowmoScale = Math.min(this.slowmoScale || 1, scale);
  }
  hitstop(dur) { this.hitstopT = Math.max(this.hitstopT, dur); }
  flashScreen(color, alpha, dur = 0.35) { this.flash = { color, alpha, t: 0, dur }; }
  addScoreDirect(pts) { this.score += pts; }
  comboMultiplier() { return Math.min(CFG.player.comboCap, 1 + this.combo * CFG.player.comboStep); }
  // 巨浪充能速率：每次释放后 ×decay，下限 min（第 1 次 1.0，第 2 次 0.8，第 3 次 0.64 …）
  waveChargeMul() {
    const c = CFG.player;
    return Math.max(c.waveChargeMin ?? 0.3, Math.pow(c.waveChargeDecay ?? 0.8, this.waveCasts));
  }
  doubleActive() {
    // 仅限时模式有「最后 60 秒双倍」；无尽模式没有自动双倍（双倍道具仍有效）
    if (!this.timed || !(this.modeCfg.doubleAt > 0)) return false;
    return this.timeLeft <= this.modeCfg.doubleAt && (this.phase === 'playing' || this.phase === 'ending' || this.phase === 'results');
  }
  scoreFactor(source) {
    const d = (this.doubleActive() || this.player.doubleT > 0) ? 2 : 1;
    return this.comboMultiplier() * d * (SOURCE_MUL[source] ?? 1) * (this.modeCfg.scoreMul ?? 1);
  }
  isEnding() { return this.phase === 'ending' || this.phase === 'results'; }

  // ================= 画质 / 性能 =================
  applyQuality() {
    try { this.scenery?.setQuality?.(this.quality); } catch (e) { /* */ }
    if (this.particles) this.particles.scale = this.quality === 0 ? 0.45 : this.quality === 1 ? 0.7 : 1;
    // v1.1.2：低画质同时降低内部渲染分辨率（q1 ×0.88、q0 ×0.72；CSS 拉伸回全屏）
    // 光栅化（尤其 SwiftShader/低端 GPU/高 DPR）是最大瓶颈，减少像素量比省 JS 更有效
    const rs = this.quality === 0 ? 0.72 : this.quality === 1 ? 0.88 : 1;
    if (this.renderScale !== rs) {
      this.renderScale = rs;
      this.resize();
    }
  }
  setQuality(q) {
    if (q === 'auto') { this.qualityFixed = null; return this.quality; }
    this.qualityFixed = clamp(Math.round(Number(q)), 0, 2);
    this.quality = this.qualityFixed;
    this.applyQuality();
    return this.quality;
  }
  // 按 fps 自适应画质（仅对局中、未固定画质时）：<30 持续 2s 降一档；>52 持续 6s 升一档
  _adaptQuality(dt) {
    if (this.qualityFixed !== null) return;
    if (this.phase !== 'playing' || this.paused) { this._qTimer = 0; this._qGoodT = 0; return; }
    this._qTimer += dt;
    if (this._qTimer < 2) return;
    this._qTimer = 0;
    const fps = this.fps;
    if (fps < 30 && this.quality > 0) {
      this.quality--;
      this.applyQuality();
      this._qGoodT = 0;
    } else if (fps > 52 && this.quality < 2) {
      this._qGoodT += 2;
      if (this._qGoodT >= 6) { this.quality++; this.applyQuality(); this._qGoodT = 0; }
    } else {
      this._qGoodT = 0;
    }
  }
  // 受击/低血红晕：预渲染暗角（避免每帧全屏径向渐变）
  _getVignette() {
    const w = this.w, h = this.h;
    const v = this._vignette;
    if (v && v.w === w && v.h === h) return v.canvas;
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.round(w / 2)); // 半分辨率足够（模糊暗角）
    c.height = Math.max(2, Math.round(h / 2));
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.32, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.72);
    grd.addColorStop(0, 'rgba(255,60,60,0)');
    grd.addColorStop(0.7, 'rgba(255,60,60,0.55)');
    grd.addColorStop(1, 'rgba(255,40,60,1)');
    g.fillStyle = grd;
    g.fillRect(0, 0, c.width, c.height);
    this._vignette = { w, h, canvas: c };
    return c;
  }

  // ================= 尺寸 / 相机 =================
  resize() {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const aspect = vw / vh;
    // 逻辑高度固定 900，宽度随宽高比（钳制 1200..2100）；竖屏按 1200x900 渲染并显示横屏提示
    this.h = 900;
    this.w = aspect < 1.15 ? 1200 : clamp(900 * aspect, 1200, 2100);
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * (this.renderScale || 1);
    const pw = Math.max(2, Math.round(vw * dpr));
    const ph = Math.max(2, Math.round(vh * dpr));
    this.canvas.width = pw;
    this.canvas.height = ph;
    this.pxScale = pw / this.w;
    this.cam.w = this.w; this.cam.h = this.h;
    this.ui?.onResize?.();
  }
  ox() { return this.w / 2 - this.cam.x + this.cam.shakeX; }
  oy() { return this.h / 2 - this.cam.y + this.cam.shakeY; }
  screenToWorld(lx, ly) { return { x: lx - this.w / 2 + this.cam.x, y: ly - this.h / 2 + this.cam.y }; }
  worldToScreen(wx, wy) { return { x: wx + this.ox(), y: wy + this.oy() }; }

  // ================= 输入 =================
  bindInput() {
    const canvas = this.canvas;
    const logical = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / r.width * this.w, y: (e.clientY - r.top) / r.height * this.h };
    };
    this._onPointerDown = (e) => {
      e.preventDefault();
      this.ensureAudio();
      const { x, y } = logical(e);
      if (e.pointerType === 'touch') this.markTouch();
      const zone = this.ui.hitTest(x, y);
      this.pointer.inside = true;
      if (zone) {
        this.hoverZone = zone;
        if (e.pointerType === 'touch') this.touch.aimId = null;
        this.press(zone);
        return;
      }
      if (e.pointerType === 'touch') {
        if (x < this.w * 0.5) {
          this.touch.moveId = e.pointerId;
          this.touch.ox = x; this.touch.oy = y; this.touch.x = x; this.touch.y = y;
          try { canvas.setPointerCapture?.(e.pointerId); } catch (err) { /* */ }
        } else {
          this.touch.aimId = e.pointerId;
          this.touch.aimX = x; this.touch.aimY = y;
          try { canvas.setPointerCapture?.(e.pointerId); } catch (err) { /* */ }
        }
        return;
      }
      // 鼠标
      this.pointer.x = x; this.pointer.y = y; this.pointer.inside = true;
      if (e.button === 2) {
        this.press('wave');
      } else if (e.button === 0) {
        if (this.phase === 'playing' || this.phase === 'countdown') this.pointer.down = true;
      }
    };
    this._onPointerMove = (e) => {
      const { x, y } = logical(e);
      this.pointer.inside = true;
      if (e.pointerType === 'touch') {
        this.markTouch();
        if (e.pointerId === this.touch.moveId) { this.touch.x = x; this.touch.y = y; }
        else if (e.pointerId === this.touch.aimId) { this.touch.aimX = x; this.touch.aimY = y; }
        return;
      }
      this.pointer.x = x; this.pointer.y = y;
      this.hoverZone = this.ui.hitTest(x, y);
    };
    this._onPointerUp = (e) => {
      if (e.pointerType === 'touch') {
        if (e.pointerId === this.touch.moveId) {
          this.touch.moveId = null; this.touch.ox = 0; this.touch.oy = 0;
        }
        if (e.pointerId === this.touch.aimId) this.touch.aimId = null;
        return;
      }
      if (e.button === 0) this.pointer.down = false;
    };
    this._onPointerLeave = (e) => {
      if (e.pointerType !== 'touch') { this.pointer.inside = false; this.hoverZone = null; }
    };
    this._onContextMenu = (e) => { e.preventDefault(); };
    this._onKeyDown = (e) => {
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) e.preventDefault();
      this.ensureAudio();
      this.keys.add(code);
      if (e.repeat) return;
      // 全局
      if (code === 'KeyM') { this.toggleMute(); return; }
      if (code === 'KeyF') { this.toggleFullscreen(); return; }
      // 按阶段
      if (this.phase === 'menu') {
        // 数字键 1/2/3 切换模式（顺序同 CFG.modeOrder）
        const numIdx = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(code);
        if (numIdx >= 0) {
          const key = CFG.modeOrder[numIdx % 3];
          if (key) this.selectMode(key);
          return;
        }
        if (code === 'Enter' || code === 'Space') { this.ensureAudio(); this.startGame(); }
        return;
      }
      if (this.phase === 'results') {
        if (code === 'KeyR' || code === 'Enter') { this.startGame(); }
        else if (code === 'Escape') { this.goMenu(); }
        return;
      }
      if (this.paused) {
        if (code === 'Escape' || code === 'KeyP') { this.togglePause(false); }
        else if (code === 'KeyR') { this.startGame(); }
        else if (code === 'KeyQ') { this.goMenu(); }
        return;
      }
      if (code === 'Escape' || code === 'KeyP') {
        if (this.phase === 'playing' || this.phase === 'countdown') this.togglePause(true);
        else if (this.phase === 'ending') { /* 结算演出中不暂停 */ }
        return;
      }
      if (code === 'KeyR' && (this.phase === 'playing' || this.phase === 'countdown')) { this.startGame(); return; }
      if (this.phase !== 'playing' && this.phase !== 'countdown') return;
      if (code === 'Space') { this.tryDash(); }
      else if (code === 'KeyE') { this.castWave(); }
    };
    this._onKeyUp = (e) => { this.keys.delete(e.code); };
    this._onBlur = () => {
      this.keys.clear();
      this.pointer.down = false;
      this.touch.moveId = null; this.touch.aimId = null;
      if (this.phase === 'playing' || this.phase === 'countdown') this.togglePause(true);
    };
    this._onVisibility = () => {
      if (document.hidden && (this.phase === 'playing' || this.phase === 'countdown') && !this.paused) this.togglePause(true);
    };
    canvas.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    canvas.addEventListener('pointerleave', this._onPointerLeave);
    canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('resize', () => this.resize());
    this._onFullscreen = () => this.ui?.onResize?.();
    document.addEventListener('fullscreenchange', this._onFullscreen);
  }
  markTouch() {
    if (this.touchMode) return;
    this.touchMode = true;
    this.ui.onTouchMode?.();
  }

  // ================= 状态切换 =================
  // 选择模式（仅首页）：切换后重置菜单态数据与最高分显示
  selectMode(mode, { silent = false } = {}) {
    if (!CFG.modes[mode] || this.phase !== 'menu') return false;
    this.selectedMode = mode;
    this.mode = mode;
    this.modeCfg = CFG.modes[mode];
    this.roundTime = this.modeCfg.time;
    this.timed = this.modeCfg.timed !== false;
    this.best = this.bests[mode];
    this.resetRound();
    if (!silent) this.sfx('ui_click');
    return true;
  }
  goMenu(first = false) {
    const wasAgent = this.agentMode;
    this.phase = 'menu';
    this.paused = false;
    this.pointer.down = false;
    this.keys.clear();
    this.mode = this.selectedMode;
    this.modeCfg = CFG.modes[this.mode];
    this.roundTime = this.modeCfg.time;
    this.timed = this.modeCfg.timed !== false;
    this.best = this.bests[this.mode];
    this.agentMode = false;
    this.agentControlled = false;
    if (wasAgent) {
      this.agentSeed = null;
      setGameRandom(null);
    }
    this.resetRound();
    this.phase = 'menu';
    this.musicStop(200);
    this.musicStart('menu');
    this.ui?.reset?.();
    try { this.audio?.setPaused?.(false); } catch (e) { /* */ }
    this.setCursor('default');
  }
  resetRound() {
    this.modeCfg = CFG.modes[this.mode] || CFG.modes.standard;
    this.roundTime = this.modeCfg.time;
    this.timed = this.modeCfg.timed !== false;
    this.best = this.bests[this.mode];
    this.particles.clear();
    this.enemies = [];
    this.pickups = [];
    this.waves = [];
    this.explosions = [];
    this.ghosts = [];
    this.beams = [];
    resetEntityIds();
    this.player = createPlayer({ maxHearts: this.modeCfg.maxHearts });
    this.cam.x = clamp(this.player.x, this.w / 2, CFG.world.w - this.w / 2);
    this.cam.y = clamp(this.player.y, this.h / 2, CFG.world.h - this.h / 2);
    this.cam.shakeX = 0; this.cam.shakeY = 0; this.cam.trauma = 0;
    this.timeLeft = this.timed ? this.roundTime : 0;
    this.elapsed = 0;
    this.simT = 0; // 模拟时钟归零（同 seed 复现前提）
    this._dynAlive = 0;
    this._lastSmallShake = -99;
    this.score = 0;
    this.combo = 0; this.comboTimer = 0; this.maxCombo = 0;
    this.kills = 0; this.ducks = 0; this.cratesBroken = 0;
    this.waveCasts = 0;
    this.waveMeter = CFG.player.startWave;
    this.heartPity = 0;
    this.hellShieldGiven = false;
    this.countdownT = CFG.round.countdown;
    this.lastCountNum = -1;
    this.lastSec = this.timed ? this.roundTime : 0;
    this.endingReason = null; this.endingT = 0; this.endingDur = 2.6;
    this.resultsT = 0; this.results = null;
    this.rankSounded = false; this.recordSounded = false;
    this.banner = null; this.bigText = null;
    this.hintT = 0;
    this.hurtFlash = 0; this.flash = null;
    this.slowmoT = 0; this.slowmoScale = 1; this.hitstopT = 0;
    this.waveReadyPulse = 0; this.waveReadyNotified = false;
    this.scorePopT = 0; this.heartsPopT = 0; this.comboPopT = 0;
    this.eventIndex = 0; this.spawnAcc = 0;
    this._endFxT = 0; // 水柱末端特效计时（必须在 reset 中归零，否则跨局影响 RNG 消耗 → 破坏同 seed 复现）
    this.autoCollect = false;
    this.milestoneIndex = 0;
    this.sprayAudioOn = false;
    this._lastIntensity = -1;
    this.auto = { mx: 0, my: 0, aimX: this.player.x + 200, aimY: this.player.y, spray: false, dash: false, wave: false, dashDirX: 0, dashDirY: 0 };
    this.agentInput = {
      mx: 0, my: 0, aimX: null, aimY: null, aimAngle: null,
      spray: false, dash: false, wave: false, dashX: null, dashY: null,
    };
    this.pointer.down = false;
    this.touch.moveId = null; this.touch.aimId = null;
    this.stats = {
      seenEnemies: { sand: 0, fire: 0, mud: 0, king: 0, puffer: 0, crate: 0 },
      seenPickups: { duck: 0, heart: 0, rapid: 0, spread: 0, shield: 0, double: 0 },
      picked: { duck: 0, heart: 0, rapid: 0, spread: 0, shield: 0, double: 0 },
      events: [],
      spawned: 0,
      maxAlive: 0,
    };
    this.startEndingGuard = false;
    this.finished = false;
  }
  startGame(opts = {}) {
    // 模式：opts.mode（Agent/调试）优先，否则用菜单当前选择
    const mode = normalizeMode(opts.mode ?? this.selectedMode ?? this.mode);
    this.selectedMode = mode;
    this.mode = mode;
    this.modeCfg = CFG.modes[mode];
    this.roundTime = this.modeCfg.time;
    this.timed = this.modeCfg.timed !== false;
    this.best = this.bests[mode];
    this.resetRound();
    this.paused = false;
    try { this.audio?.setPaused?.(false); } catch (e) { /* */ }
    this.ensureAudio();
    this.musicStart('game');
    this.ui?.reset?.();
    try { this.audio?.setIntensity?.(0); } catch (e) { /* */ }
    this._lastIntensity = 0;
    if (opts.skipCountdown) {
      if (this.timed) {
        const tl = (opts.timeLeft !== undefined && opts.timeLeft !== null)
          ? clamp(Number(opts.timeLeft), 0.5, Math.max(1, this.roundTime - 0.1))
          : this.roundTime;
        this.timeLeft = tl;
        this.elapsed = Math.max(0, this.roundTime - tl);
      } else {
        // 无尽模式：opts.elapsed 或 opts.timeLeft 都表示「已存活秒数」
        const rawEl = opts.elapsed !== undefined ? opts.elapsed : opts.timeLeft;
        const el = Number(rawEl);
        this.elapsed = clamp(Number.isFinite(el) ? el : 0, 0, 3600);
        this.timeLeft = 0;
      }
      this.phase = 'playing';
      this.lastSec = this.timed ? Math.ceil(this.timeLeft) : 0;
      this.setupRoundWorld(this.elapsed > 0.001);
      this.hintT = 0;
      this.sfx('go');
    } else {
      this.phase = 'countdown';
      this.countdownT = CFG.round.countdown;
      this.lastCountNum = -1;
      this.spawnInitialCrates();
      this.musicStart('game');
    }
    this.setCursor('none');
  }
  spawnInitialCrates() {
    for (const c of CFG.spawn.initialCrates) {
      this.spawnEnemy('crate', c.x, c.y, { spawnT: 0, spawnSplash: false });
    }
  }
  setupRoundWorld(prepop = false) {
    if (!this.enemies.some((e) => e.kind === 'crate')) this.spawnInitialCrates();
    if (prepop) {
      this.prepopulate();
      this.eventIndex = this.eventCountAt(this.elapsed);
      // 给快进开局补一点巨浪能量
      this.waveMeter = clamp(CFG.player.startWave + this.elapsed * 0.42, 0, 100);
      if (this.waveMeter >= 100) this.waveReadyNotified = true;
      this.hintT = 0;
    } else {
      this.waveMeter = CFG.player.startWave;
      this.hintT = 0;
    }
    // 开局先来一小波（地狱模式更多）
    const n0 = this.modeCfg.initialWave ?? 4;
    for (let i = 0; i < n0; i++) {
      const a = grand(TAU);
      const r = grand(380, 470);
      const x = clamp(this.player.x + Math.cos(a) * r, 80, CFG.world.w - 80);
      const y = clamp(this.player.y + Math.sin(a) * r, 80, CFG.world.h - 80);
      this.spawnEnemy('sand', x, y, { spawnT: 0.3 });
    }
    this.changed = true;
  }
  prepopulate() {
    const elapsed = this.elapsed;
    const p = this.player;
    const pools = elapsed < 25 ? ['sand'] : elapsed < 55 ? ['sand', 'sand', 'fire'] : elapsed < 90 ? ['sand', 'sand', 'fire', 'mud', 'puffer'] : ['sand', 'fire', 'fire', 'mud', 'puffer', 'puffer'];
    let n = Math.min(26, 7 + Math.floor(elapsed / 6));
    if (this.mode === 'hell') n = Math.min(40, Math.round(n * 1.5));
    else if (this.mode === 'endless') n = Math.min(32, n + 2);
    for (let i = 0; i < n; i++) {
      const a = grand(TAU);
      const r = grand(230, 620);
      const x = clamp(p.x + Math.cos(a) * r, 80, CFG.world.w - 80);
      const y = clamp(p.y + Math.sin(a) * r, 80, CFG.world.h - 80);
      const kind = gchoice(pools);
      if (dist(p.x, p.y, x, y) < 150) continue;
      this.spawnEnemy(kind, x, y, { spawnT: 0.08, spawnSplash: false });
    }
    if (elapsed >= 48) {
      const a = grand(TAU);
      this.spawnEnemy('king', clamp(p.x + Math.cos(a) * 360, 100, CFG.world.w - 100), clamp(p.y + Math.sin(a) * 360, 100, CFG.world.h - 100), { spawnT: 0.2 });
    }
    if (elapsed >= 88) {
      for (let i = 0; i < 5; i++) {
        const a = grand(TAU), r = grand(210, 330);
        this.spawnEnemy('puffer', clamp(p.x + Math.cos(a) * r, 90, CFG.world.w - 90), clamp(p.y + Math.sin(a) * r, 90, CFG.world.h - 90), { spawnT: 0.05, spawnSplash: false });
      }
    }
    // 掉几个鸭子/道具，画面更丰富
    for (let i = 0; i < 3; i++) {
      const a = grand(TAU), r = grand(130, 320);
      this.spawnPickup('duck', clamp(p.x + Math.cos(a) * r, 90, CFG.world.w - 90), clamp(p.y + Math.sin(a) * r, 90, CFG.world.h - 90), { expireT: 20 });
    }
  }
  togglePause(force) {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    const want = force === undefined ? !this.paused : !!force;
    if (want === this.paused) return;
    this.paused = want;
    this.uiPauseT = 0;
    this.pointer.down = false;
    this.touch.aimId = null; this.touch.moveId = null;
    this.keys.clear();
    this.player.sprayOn = false;
    this.beams = [];
    this.sprayAudioOff();
    try { this.audio?.setPaused?.(this.paused); } catch (e) { /* */ }
    this.sfx(this.paused ? 'pause' : 'resume');
    this.hoverZone = null;
    this.setCursor('default');
  }
  restart() { this.startGame(); }
  toMenu() {
    this.goMenu();
  }
  startEnding(reason) {
    if (this.phase === 'ending' || this.phase === 'results') return;
    this.phase = 'ending';
    this.endingReason = reason;
    this.endingT = 0;
    this.endingDur = reason === 'time' ? 2.7 : (this.mode === 'endless' ? 2.2 : 1.9);
    this.player.sprayOn = false;
    this.player.invulnT = 99;
    this.sprayAudioOff();
    this.beams = [];
    this.banner = null;
    this.hintT = 0;
    try { this.audio?.setIntensity?.(1); } catch (e) { /* */ }
    if (reason === 'time') {
      this.timeLeft = 0;
      this.autoCollect = true;
      this.bigText = { text: '时间到！', sub: '谢幕巨浪！！', t: 0, dur: 2.5, tone: 'time' };
      this.slowmo(0.55, 0.3);
      this.addTrauma(0.8);
      this.flashScreen('#d8ffff', 0.42, 0.45);
      this.hitstop(0.05);
      this.player.waveInvuln = 3;
      this.sfx('end_wave');
      this.waves.push({ x: this.player.x, y: this.player.y, age: 0, life: 1.55, maxR: 2100, type: 'end', hit: new Set() });
      this.particles.ring(this.player.x, this.player.y, { r0: 20, r1: 420, life: 0.9, width: 16, color: '#ffffff', alpha: 0.9 });
      this.particles.splash(this.player.x, this.player.y, { count: 26, speed: 520, size: 5 });
    } else {
      this.player.dead = true;
      const deadTitle = this.mode === 'endless' ? TEXT.results.titleEndless : TEXT.results.titleDied;
      const deadSub = this.mode === 'endless'
        ? `无尽模式 · 你坚持了 ${fmtTime(this.elapsed)}`
        : (this.mode === 'standard' ? '下次记得多喝水～' : this.modeCfg.diedSub);
      this.bigText = { text: deadTitle, sub: deadSub, t: 0, dur: this.mode === 'endless' ? 2.2 : 1.9, tone: 'died' };
      this.slowmo(0.4, 0.32);
      this.addTrauma(0.6);
      this.hurtFlash = 1;
      this.sfx('hurt');
    }
  }
  finishEnding() {
    if (this.finished) return;
    this.finished = true;
    if (this.endingReason === 'time') {
      // 谢幕：残余敌人全部清场
      for (const e of this.enemies.slice()) {
        if (!e.alive) continue;
        if (e.kind === 'puffer') {
          e.alive = false;
          this.registerKill(e, 30, 'endwave', { silent: false });
          this.kills += 1;
          this.particles.splash(e.x, e.y, { count: 18, speed: 420, size: 5 });
        } else {
          this.popEnemy(e, 'endwave', { noDrops: e.kind === 'crate' });
        }
      }
      for (const pk of this.pickups.slice()) {
        if (pk.alive) this.collectPickup(pk, true);
      }
      this.enemies = [];
      this.pickups = [];
      this.waves = [];
      this.explosions = [];
    } else {
      this.enemies = [];
      this.pickups = [];
      this.waves = [];
      this.explosions = [];
    }
    this.autoCollect = false;
    this.beams = [];
    this.computeResults();
    this.phase = 'results';
    this.resultsT = 0;
    this.rankSounded = false;
    this.recordSounded = false;
    this.banner = null;
    this.bigText = null;
    this.musicStop(400);
    this.sprayAudioOff();
    this.setCursor('default');
    this.ui?.onResults?.();
  }
  computeResults() {
    const r = this.player.hearts;
    const hearts = this.endingReason === 'time' ? r : 0;
    const heartBonus = hearts * CFG.bonuses.heart;
    const comboBonus = this.maxCombo * CFG.bonuses.maxCombo;
    const finalScore = Math.round(this.score) + heartBonus + comboBonus;
    const rank = CFG.ranks.find((rk) => finalScore >= rk.min) || CFG.ranks[CFG.ranks.length - 1];
    const mode = this.mode;
    const prevBest = this.bests[mode] || null;
    const newRecord = finalScore > ((prevBest && prevBest.score) || 0);
    if (newRecord) {
      this.bests[mode] = {
        score: finalScore,
        rank: rank.key,
        rankName: rank.name,
        maxCombo: this.maxCombo,
        kills: this.kills,
        mode,
        date: Date.now(),
      };
      saveJSON(BEST_KEYS[mode], this.bests[mode]);
    }
    this.best = this.bests[mode];
    this.results = {
      mode,
      modeKey: mode,
      modeName: this.modeCfg.name,
      reason: this.endingReason || 'time',
      score: Math.round(this.score),
      heartBonus,
      comboBonus,
      finalScore,
      hearts,
      rank,
      newRecord,
      best: this.best,
      kills: this.kills,
      maxCombo: this.maxCombo,
      ducks: this.ducks,
      waveCasts: this.waveCasts,
      cratesBroken: this.cratesBroken,
      elapsed: this.elapsed,
      timeLeft: this.timed ? +this.timeLeft.toFixed(2) : null,
      timeLimit: this.roundTime,
      timed: this.timed,
      prevBest,
    };
  }

  // ================= 主循环 =================
  start() {
    if (this.raf) return;
    this._lastTs = 0;
    this.raf = requestAnimationFrame(this._boundFrame);
  }
  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  frame(ts) {
    this.raf = requestAnimationFrame(this._boundFrame);
    const now = ts / 1000;
    let real = this._lastTs ? now - this._lastTs : 1 / 60;
    this._lastTs = now;
    if (!isFinite(real) || real <= 0) real = 1 / 60;
    const rawReal = Math.min(real, 0.25);
    const raw = Math.min(real, 0.1);
    this.t += raw;
    this.frames++;
    const inst = rawReal > 0.0001 ? 1 / rawReal : 60;
    this.fps = this.fps * 0.92 + inst * 0.08;

    this._adaptQuality(raw);
    // Agent 手动步进模式：模拟由 agent.step() 推进，RAF 只负责渲染与 UI 动画
    if (this.agentControlled) {
      this.ui.update(raw);
      this.updateCursor();
      this.render();
      return;
    }

    // UI 级计时器（真时间，不受速度影响）
    if (!this.paused) {
      this.tickUiTimers(raw);
    }
    if (this.paused) {
      // 冻结
    } else if (this.phase === 'menu') {
      if (this.autoStartT > 0) {
        this.autoStartT -= raw;
        if (this.autoStartT <= 0) this.startGame();
      }
    } else if (this.phase === 'results') {
      this.updateResults(raw);
    } else {
      // 子步进模拟
      let remaining = raw * this.speed;
      let steps = 0;
      const maxSteps = 14 + Math.ceil(this.speed * 4);
      while (remaining > 1e-5 && steps < maxSteps) {
        const h = Math.min(1 / 60, remaining);
        this.step(h);
        remaining -= h;
        steps++;
        if (this.phase === 'results') break;
      }
      if (remaining > 1e-5 && this.phase !== 'results') this.step(Math.min(remaining, 0.1));
    }
    this.ui.update(raw);
    this.updateCursor();
    this.render();
  }
  tickUiTimers(dt) {
    this.uiPauseT = (this.uiPauseT || 0) + dt;
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t >= this.banner.dur) this.banner = null;
    }
    if (this.bigText) {
      this.bigText.t += dt;
      if (this.bigText.t >= this.bigText.dur) this.bigText = null;
    }
    if (this.flash) {
      this.flash.t += dt;
      if (this.flash.t >= this.flash.dur) this.flash = null;
    }
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.4);
    if (this.hintT < 60 && (this.phase === 'playing')) this.hintT += dt;
    if (this.waveReadyPulse > 0) this.waveReadyPulse = Math.max(0, this.waveReadyPulse - dt * 1.2);
    if (this.scorePopT > 0) this.scorePopT = Math.max(0, this.scorePopT - dt * 4);
    if (this.heartsPopT > 0) this.heartsPopT = Math.max(0, this.heartsPopT - dt * 3.5);
    if (this.comboPopT > 0) this.comboPopT = Math.max(0, this.comboPopT - dt * 5);
    // 巨浪能量满后，稍等片刻再提示
    if (this.phase === 'playing' && this.waveMeter >= 100 && !this.waveReadyNotified) {
      this.waveReadyNotified = true;
      this.waveReadyPulse = 1;
      this.sfx('wave_ready');
      this.ui?.onWaveReady?.();
    }
  }
  updateResults(dt) {
    this.resultsT += dt;
    this.particles.update(dt * 0.6);
    if (!this.rankSounded && this.resultsT > 0.55) {
      this.rankSounded = true;
      this.sfx('rank');
    }
    if (this.results?.newRecord && !this.recordSounded && this.resultsT > 1.15) {
      this.recordSounded = true;
      this.sfx('new_record');
    }
  }

  // ================= 单步模拟 =================
  step(h) {
    if (this.phase === 'countdown') { this.updateCountdown(h); return; }
    if (this.phase === 'playing') {
      this.elapsed += h;
      if (this.timed) {
        this.timeLeft = Math.max(0, this.roundTime - this.elapsed);
        const sec = Math.ceil(this.timeLeft);
        if (sec !== this.lastSec) {
          this.lastSec = sec;
          if (sec <= CFG.round.lastTen && sec > 0) this.sfx('tick');
        }
      } else {
        // 无尽模式：没有倒计时，elapsed 持续增长
        this.timeLeft = 0;
        this.lastSec = 0;
      }
      this.runEvents();
      if (this.timed && this.timeLeft <= 0) {
        this.startEnding('time');
      }
    }
    if (this.hitstopT > 0 && this.phase !== 'ending') {
      this.hitstopT -= h;
      this.particles.update(h * 0.4);
      return;
    }
    let scale = 1;
    if (this.slowmoT > 0) {
      this.slowmoT -= h;
      scale = this.slowmoScale;
      if (this.slowmoT <= 0) this.slowmoScale = 1;
    }
    const wdt = h * scale;
    this.stepWorld(wdt, h);
    if (this.phase === 'ending') {
      this.endingT += h;
      if (this.endingT >= this.endingDur) this.finishEnding();
    }
  }
  updateCountdown(h) {
    const before = this.countdownT;
    this.countdownT -= h;
    // 倒计时数字 3,2,1,浪起来！
    const t = CFG.round.countdown - this.countdownT;
    const idx = Math.floor(t / 0.6);
    if (idx !== this.lastCountNum) {
      this.lastCountNum = idx;
      if (idx <= 2) this.sfx('countdown', { pitch: 1 + idx * 0.06 });
      else this.sfx('go');
    }
    // 允许移动/瞄准
    this.computeAim();
    this.updateCamera(h);
    this.updatePlayerMovement(h, { allowDash: false });
    this.particles.update(h);
    this.updateCamera(h);
    if (before > 0 && this.countdownT <= 0) {
      this.beginPlaying();
    }
  }
  beginPlaying() {
    this.phase = 'playing';
    this.elapsed = 0;
    if (this.timed) {
      this.timeLeft = this.roundTime;
      this.lastSec = Math.ceil(this.timeLeft);
    } else {
      this.timeLeft = 0;
      this.lastSec = 0;
    }
    this.hintT = 0.001;
    this.setupRoundWorld(false);
    try { this.audio?.setIntensity?.(0); } catch (e) { /* */ }
  }

  // ================= 世界更新 =================
  stepWorld(wdt, h) {
    this.simT = (this.simT || 0) + wdt; // 模拟时钟（可复现；与页面真实时间 this.t 分离）
    if (this.phase === 'playing') {
      this.autopilotThink(wdt);
    }
    this.updateTimers(wdt);
    this.updatePlayer(wdt);
    this.updateEnemies(wdt);
    this.updatePickups(wdt);
    this.updateWaves(wdt);
    this.updateExplosions(wdt);
    this.updateWavesFinish(wdt);
    if (this.phase === 'playing') {
      this.updateSpawning(wdt);
      this.updateSpray(wdt);
      this.heartPity += wdt;
    } else {
      this.beams = [];
      this.player.sprayOn = false;
    }
    this.updateParticles(wdt);
    this.updateCamera(h);
    this.updateAudioState();
    this.enemies = this.enemies.filter((e) => e.alive);
    this.pickups = this.pickups.filter((p) => p.alive);
    let dynAlive = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.alive && e.kind !== 'crate' && e.kind !== 'puffer') dynAlive++;
    }
    this._dynAlive = dynAlive;
    this.stats.maxAlive = Math.max(this.stats.maxAlive, dynAlive);
    // 相机震动
    if (this.cam.trauma > 0) {
      this.cam.trauma = Math.max(0, this.cam.trauma - h * 1.9);
      const amp = this.cam.trauma * this.cam.trauma * 24;
      this.cam.shakeX = grand(-1, 1) * amp;
      this.cam.shakeY = grand(-1, 1) * amp * 0.8;
    } else {
      this.cam.shakeX = 0; this.cam.shakeY = 0;
    }
  }
  updateTimers(wdt) {
    const p = this.player;
    p.invulnT = Math.max(0, p.invulnT - wdt);
    p.hurtT = Math.max(0, p.hurtT - wdt);
    p.dashCD = Math.max(0, p.dashCD - wdt);
    p.waveInvuln = Math.max(0, p.waveInvuln - wdt);
    p.heartPopT = Math.max(0, p.heartPopT - wdt);
    p.rapidT = Math.max(0, p.rapidT - wdt);
    p.spreadT = Math.max(0, p.spreadT - wdt);
    p.doubleT = Math.max(0, p.doubleT - wdt);
    if (p.shieldT > 0) {
      p.shieldT = Math.max(0, p.shieldT - wdt);
      if (p.shieldT <= 0) p.shieldCharges = 0;
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= wdt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.combo = 0;
      }
    }
  }
  updateParticles(wdt) {
    this.particles.update(wdt);
    // 残影
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      g.life -= wdt;
      if (g.life <= 0) this.ghosts.splice(i, 1);
    }
    // 飘字/闪光等
    if (this.flash) {
      this.flash.t += wdt * 0; // flash 由 tickUiTimers 管理
    }
  }
  updateAudioState() {
    const intensity = this.phase === 'ending' ? 1 : clamp01(this.elapsed / 140 + (this.waveMeter >= 100 ? 0.12 : 0));
    if (Math.abs(intensity - this._lastIntensity) > 0.04) {
      this._lastIntensity = intensity;
      try { this.audio?.setIntensity?.(intensity); } catch (e) { /* */ }
    }
  }
  updateCamera(h) {
    const p = this.player;
    const viewW = this.w, viewH = this.h;
    let tx = p.x + clamp((p.aimWorldX - p.x) * 0.1, -130, 130) + p.vx * 0.08;
    let ty = p.y + clamp((p.aimWorldY - p.y) * 0.1, -95, 95) + p.vy * 0.08;
    const minX = Math.min(viewW / 2, CFG.world.w / 2);
    const maxX = Math.max(CFG.world.w - viewW / 2, CFG.world.w / 2);
    const minY = Math.min(viewH / 2, CFG.world.h / 2);
    const maxY = Math.max(CFG.world.h - viewH / 2, CFG.world.h / 2);
    tx = clamp(tx, minX, maxX);
    ty = clamp(ty, minY, maxY);
    const k = 1 - Math.exp(-5.2 * h);
    this.cam.x += (tx - this.cam.x) * k;
    this.cam.y += (ty - this.cam.y) * k;
    this.cam.x = clamp(this.cam.x, minX, maxX);
    this.cam.y = clamp(this.cam.y, minY, maxY);
    this.cam.w = viewW; this.cam.h = viewH;
  }

  // ================= 玩家 =================
  readMoveInput() {
    if (this.agentMode) return { x: this.agentInput.mx, y: this.agentInput.my };
    if (this.autopilot) return { x: this.auto.mx, y: this.auto.my };
    if (this.touch.moveId !== null) {
      let dx = (this.touch.x - this.touch.ox) / 46;
      let dy = (this.touch.y - this.touch.oy) / 46;
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      if (l < 0.1) return { x: 0, y: 0 };
      return { x: dx, y: dy };
    }
    let x = 0, y = 0;
    const k = this.keys;
    if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) y -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y += 1;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  computeAim() {
    const p = this.player;
    // 鼠标世界坐标
    if (this.agentMode) {
      // Agent：世界坐标瞄准点优先；其次瞄准角（相对玩家，每帧重算）；都没给则保持上次瞄准
      const a = this.agentInput;
      if (a.aimX !== null && a.aimY !== null && Number.isFinite(a.aimX) && Number.isFinite(a.aimY)) {
        p.aimWorldX = a.aimX;
        p.aimWorldY = a.aimY;
      } else if (a.aimAngle !== null && Number.isFinite(a.aimAngle)) {
        p.aimWorldX = p.x + Math.cos(a.aimAngle) * 400;
        p.aimWorldY = p.y + Math.sin(a.aimAngle) * 400;
      }
    } else if (this.autopilot) {
      p.aimWorldX = this.auto.aimX;
      p.aimWorldY = this.auto.aimY;
    } else if (this.touch.aimId !== null) {
      // 触屏：自动锁定最近敌人；没有则朝触点方向
      let best = null, bd = 1e9;
      for (const e of this.enemies) {
        if (!e.alive || e.static) continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d < bd) { bd = d; best = e; }
      }
      if (best && bd < 720) {
        p.aimWorldX = best.x; p.aimWorldY = best.y;
      } else {
        const w = this.screenToWorld(this.touch.aimX, this.touch.aimY);
        p.aimWorldX = w.x; p.aimWorldY = w.y;
      }
    } else {
      const w = this.screenToWorld(this.pointer.x, this.pointer.y);
      p.aimWorldX = w.x; p.aimWorldY = w.y;
    }
    const dx = p.aimWorldX - p.x, dy = p.aimWorldY - p.y;
    const d = Math.hypot(dx, dy);
    if (d > 10) {
      p.aimX = dx / d; p.aimY = dy / d;
      p.aimAngle = Math.atan2(dy, dx);
    }
  }
  updatePlayer(wdt) {
    this.computeAim();
    if (this.phase === 'ending') {
      // 结算演出：玩家滑行减速
      const p = this.player;
      p.vx = damp(p.vx, 0, 6, wdt); p.vy = damp(p.vy, 0, 6, wdt);
      p.x = clamp(p.x + p.vx * wdt, CFG.world.margin + p.radius, CFG.world.w - CFG.world.margin - p.radius);
      p.y = clamp(p.y + p.vy * wdt, CFG.world.margin + p.radius, CFG.world.h - CFG.world.margin - p.radius);
      p.recoil = damp(p.recoil, 0, 14, wdt);
      p.sprayOn = false;
      return;
    }
    this.updatePlayerMovement(wdt, { allowDash: true });
    const p = this.player;
    // 喷水状态（Agent 输入优先于 autopilot 与键鼠）
    const wantSpray = this.phase === 'playing' && !p.dead && (
      this.agentMode ? this.agentInput.spray :
      this.autopilot ? this.auto.spray :
      (this.pointer.down || this.touch.aimId !== null)
    );
    p.sprayOn = !!wantSpray;
    if (p.sprayOn) p.recoil = damp(p.recoil, 1, 22, wdt);
    else p.recoil = damp(p.recoil, 0, 16, wdt);
    // 喷水音效开关
    if (p.sprayOn && !this.sprayAudioOn) {
      this.sprayAudioOn = true;
      try { this.audio?.startSpray?.(); } catch (e) { /* */ }
    } else if (!p.sprayOn && this.sprayAudioOn) {
      this.sprayAudioOff();
    }
    // 自动冲刺/巨浪（Agent 边沿触发优先）
    if (this.phase === 'playing') {
      if (this.agentMode) {
        if (this.agentInput.dash) {
          const dx = this.agentInput.dashX, dy = this.agentInput.dashY;
          this.agentInput.dash = false;
          if (dx !== null && dy !== null && Number.isFinite(dx) && Number.isFinite(dy)) this.tryDash(dx, dy);
          else this.tryDash();
        }
        if (this.agentInput.wave) {
          this.agentInput.wave = false;
          this.castWave();
        }
      } else if (this.autopilot) {
        if (this.auto.dash) {
          this.auto.dash = false;
          if (this.auto.dashDirX || this.auto.dashDirY) {
            this.tryDash(this.auto.dashDirX, this.auto.dashDirY);
          } else {
            this.tryDash();
          }
        }
        if (this.auto.wave) {
          this.auto.wave = false;
          this.castWave();
        }
      }
    }
  }
  updatePlayerMovement(wdt, { allowDash = true } = {}) {
    const p = this.player;
    let mv = this.readMoveInput();
    let mx = mv.x, my = mv.y;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    // 冲刺
    if (p.dashT > 0) {
      p.dashT = Math.max(0, p.dashT - wdt);
      const sp = CFG.player.dashSpeed;
      p.x += p.dashDirX * sp * wdt;
      p.y += p.dashDirY * sp * wdt;
      p.vx = p.dashDirX * sp * 0.7;
      p.vy = p.dashDirY * sp * 0.7;
      // 尾迹
      if (grand() < 0.85) {
        this.particles.foam(p.x - p.dashDirX * 20 + grand(-12, 12), p.y + 20 + grand(-8, 8), { size: grand(16, 28), alpha: 0.55, life: grand(0.3, 0.5) });
        this.particles.drop(p.x + grand(-14, 14), p.y - 6 + grand(-14, 14), -p.dashDirX * grand(60, 160) + grand(-50, 50), -p.dashDirY * grand(60, 160) + grand(-50, 50), { size: grand(2.5, 5), life: grand(0.25, 0.45) });
      }
      if (grand() < 0.5) {
        this.particles.ring(p.x, p.y + 24, { r0: 12, r1: 42, life: 0.32, width: 3, alpha: 0.55 });
      }
      this.ghosts.push({ x: p.x, y: p.y, aim: p.aimAngle, life: 0.22, maxLife: 0.22 });
    } else {
      const sp = CFG.player.speed;
      const hasInput = Math.abs(mx) > 0.01 || Math.abs(my) > 0.01;
      if (hasInput) {
        p.vx = damp(p.vx, mx * sp, CFG.player.accel, wdt);
        p.vy = damp(p.vy, my * sp, CFG.player.accel, wdt);
      } else {
        p.vx = damp(p.vx, 0, CFG.player.brake, wdt);
        p.vy = damp(p.vy, 0, CFG.player.brake, wdt);
      }
      p.x += p.vx * wdt;
      p.y += p.vy * wdt;
      // 尾迹
      if (hasInput && Math.hypot(p.vx, p.vy) > 80) {
        p.wakeAcc = (p.wakeAcc || 0) + wdt;
        if (p.wakeAcc > 0.055) {
          p.wakeAcc = 0;
          this.particles.foam(p.x - p.vx * 0.05 + grand(-10, 10), p.y + 22 + grand(-6, 6), { size: grand(12, 22), alpha: 0.4, life: grand(0.3, 0.55) });
          if (grand() < 0.35) this.particles.ring(p.x, p.y + 26, { r0: 10, r1: 34, life: 0.45, width: 2.6, alpha: 0.35 });
          if (grand() < 0.25) this.particles.bubble(p.x - p.vx * 0.04, p.y + 20, { count: 1, size: grand(2, 4), vx: -p.vx * 0.15, vy: grand(-20, 0) });
        }
      }
    }
    // 边界
    const m = CFG.world.margin + p.radius;
    if (p.x < m) { p.x = m; p.vx = Math.max(0, p.vx); if (p.dashT > 0) p.dashT = 0; }
    if (p.x > CFG.world.w - m) { p.x = CFG.world.w - m; p.vx = Math.min(0, p.vx); if (p.dashT > 0) p.dashT = 0; }
    if (p.y < m) { p.y = m; p.vy = Math.max(0, p.vy); if (p.dashT > 0) p.dashT = 0; }
    if (p.y > CFG.world.h - m) { p.y = CFG.world.h - m; p.vy = Math.min(0, p.vy); if (p.dashT > 0) p.dashT = 0; }
    void allowDash;
  }
  tryDash(dirX, dirY) {
    if (this.phase !== 'playing' || this.paused) return false;
    const p = this.player;
    if (p.dashT > 0 || p.dashCD > 0 || p.dead) return false;
    let dx = dirX, dy = dirY;
    if (dx === undefined || dy === undefined) {
      const mv = this.readMoveInput();
      if (Math.hypot(mv.x, mv.y) > 0.2) { dx = mv.x; dy = mv.y; }
      else { dx = p.aimX; dy = p.aimY; }
    }
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    p.dashDirX = dx; p.dashDirY = dy;
    p.dashT = CFG.player.dashTime;
    p.dashCD = CFG.player.dashCooldown;
    p.dashId++;
    p.invulnT = Math.max(p.invulnT, 0.28);
    p.recoil = 1;
    this.sfx('dash');
    this.addTrauma(0.14);
    this.particles.ring(p.x, p.y + 18, { r0: 16, r1: 86, life: 0.4, width: 8, color: '#ffffff', alpha: 0.85 });
    this.particles.splash(p.x, p.y + 16, { count: 12, speed: 320, size: 4, angle: Math.atan2(-dy, -dx), spread: 1.6 });
    this.particles.foam(p.x, p.y + 20, { count: 4, size: 26, alpha: 0.5 });
    if (p.shieldCharges > 0) p.shieldFlash = 0.3;
    return true;
  }
  sprayAudioOff() {
    if (this.sprayAudioOn) {
      this.sprayAudioOn = false;
      try { this.audio?.stopSpray?.(); } catch (e) { /* */ }
    }
  }
  updateSpray(wdt) {
    const p = this.player;
    this.beams = [];
    if (!p.sprayOn || p.dead) return;
    const ang = p.aimAngle;
    const range = CFG.player.sprayRange;
    const aimDist = Math.hypot(p.aimWorldX - p.x, p.aimWorldY - p.y);
    const len = clamp(aimDist, 64, range);
    const rays = p.spreadT > 0 ? [-CFG.player.spraySpread, 0, CFG.player.spraySpread] : [0];
    const dps = CFG.player.sprayDps * (p.rapidT > 0 ? 1.65 : 1) * (p.spreadT > 0 ? 0.8 : 1);
    const halfW = CFG.player.sprayHalfWidth * (p.rapidT > 0 ? 1.22 : 1) * (p.spreadT > 0 ? 0.82 : 1);
    const muzzle = { x: p.x + Math.cos(ang) * 47, y: p.y - 8 + Math.sin(ang) * 47 };
    let hitAny = false;
    const n = this.enemies.length;
    for (let ri = 0; ri < rays.length; ri++) {
      const a = ang + rays[ri];
      const ex = muzzle.x + Math.cos(a) * len;
      const ey = muzzle.y + Math.sin(a) * len;
      this.beams.push({ x1: muzzle.x, y1: muzzle.y, x2: ex, y2: ey, seed: ri * 1.7 + 0.3, width: p.spreadT > 0 ? 0.7 : 1 });
      for (let i = 0; i < n; i++) {
        const e = this.enemies[i];
        if (!e || !e.alive) continue;
        const c = closestOnSegment(e.x, e.y, muzzle.x, muzzle.y, ex, ey);
        const hitR = e.radius + halfW + (e.kind === 'king' ? 10 : 0);
        if (c.d > hitR) continue;
        hitAny = true;
        if (e.kind === 'puffer') {
          e.hitFlash = 1;
          if (e.fuse <= 0) this.triggerPuffer(e);
          continue;
        }
        // 伤害
        const dmg = dps * wdt * (e.kind === 'king' ? 1 : 1);
        const wasAlive = e.alive;
        if (e.kind === 'crate') {
          const killed = this.damageEnemy(e, dmg, { source: 'spray', dirx: Math.cos(a), diry: Math.sin(a), knock: 0 });
          if (killed) this.sfx('crate');
        } else {
          e.hp -= dmg;
          e.wetT = 1.2;
          e.hitFlash = 1;
          e.squashT = 0.16;
          const push = CFG.player.sprayKnockback * 3.1 * wdt / Math.max(0.5, e.mass);
          e.kx += Math.cos(a) * push;
          e.ky += Math.sin(a) * push;
          if (e.hp <= 0) this.popEnemy(e, 'spray');
        }
        // 命中特效（限流）
        e.fxT -= wdt;
        if (e.fxT <= 0) {
          e.fxT = 0.055;
          const px = c.x + Math.cos(a) * 6, py = c.y + Math.sin(a) * 6 - 6;
          this.particles.splash(px, py, { count: 2 + (e.kind === 'king' ? 2 : 0), speed: 260, size: 3.6, angle: a, spread: 1.5, z: grand(4, 12) });
          if (grand() < 0.55) this.particles.foam(px, py, { size: grand(12, 22), alpha: 0.45, life: 0.35 });
          if (grand() < 0.3) this.particles.bubble(px, py, { count: 1, size: grand(2, 5) });
          if (e.kind === 'fire') this.particles.puff(px, py, { count: 1, size: grand(14, 22), alpha: 0.35, life: 0.4 });
        }
        void wasAlive;
      }
      // 水柱末端落水
      if (!hitAny && grand() < 0.7) {
        this.particles.drop(ex + grand(-8, 8), ey + grand(-8, 8), grand(-70, 70), grand(-70, 70), { size: grand(2, 4.4), life: grand(0.22, 0.42) });
      }
    }
    // 末端水花（每 0.05s）
    this._endFxT = (this._endFxT || 0) - wdt;
    if (this._endFxT <= 0 && this.beams.length) {
      this._endFxT = 0.05;
      const b = this.beams[0];
      this.particles.foam(b.x2, b.y2, { size: grand(14, 24), alpha: 0.4, life: 0.35 });
      this.particles.splash(b.x2, b.y2, { count: 2, speed: 180, size: 3.4 });
      if (grand() < 0.35) this.particles.ring(b.x2, b.y2, { r0: 4, r1: 22, life: 0.3, width: 2.4, alpha: 0.55 });
    }
    // 命中音效
    if (hitAny) {
      p.hitTick -= wdt;
      if (p.hitTick <= 0) {
        p.hitTick = 0.07;
        this.sfx('hit', { volume: 0.34, pitch: grand(0.88, 1.18) });
      }
    } else {
      p.hitTick = 0;
    }
    // 枪口小水雾
    if (grand() < 0.5) {
      this.particles.drop(muzzle.x + grand(-5, 5), muzzle.y + grand(-5, 5), Math.cos(ang) * grand(60, 160) + grand(-60, 60), Math.sin(ang) * grand(60, 160) + grand(-60, 60), { size: grand(2, 4), life: grand(0.15, 0.3) });
    }
  }
  triggerPuffer(e, delay) {
    if (!e.alive || e.fuse > 0 || e.exploded) return;
    const f = delay ?? CFG.enemies.puffer.fuse;
    e.fuse = Math.max(0.08, f);
    e.fuseMax = e.fuse;
    e.hitFlash = 1;
    this.sfx('puffer_fuse', { volume: 0.8, pitch: 1 + grand(-0.06, 0.06) });
    this.particles.text(e.x, e.y - 48, '!', { size: 36, color: '#ffe14d', strokeWidth: 7, life: 0.55 });
    this.particles.ring(e.x, e.y, { r0: 20, r1: 56, life: 0.42, width: 5, color: '#ffe14d', alpha: 0.9 });
  }
  pufferExplode(e) {
    if (!e.alive || e.exploded) return;
    e.exploded = true;
    e.alive = false;
    const ex = CFG.enemies.puffer.explode;
    // 河豚自身得分
    this.registerKill(e, 30, 'boom', { noMeter: false });
    this.kills += 1;
    this.heartPity += 0;
    // 爆炸
    this.queueExplosion({ x: e.x, y: e.y, radius: ex.radius, damage: ex.damage, kind: 'boom', delay: 0, source: 'boom' });
    this.sfx('explode', { volume: 0.95, pitch: 1 + grand(-0.05, 0.05) });
    this.addTrauma(0.52);
    this.hitstop(0.045);
    this.particles.ring(e.x, e.y, { r0: 20, r1: ex.radius * 1.15, life: 0.55, width: 14, color: '#ffffff', alpha: 0.9 });
    this.particles.ring(e.x, e.y, { r0: 8, r1: ex.radius * 0.7, life: 0.4, width: 8, color: '#ffe98a', alpha: 0.8 });
    this.particles.splash(e.x, e.y, { count: 26, speed: 520, size: 5.2, life: 0.6 });
    this.particles.foam(e.x, e.y, { count: 6, size: 40, alpha: 0.6, spread: 26 });
    this.particles.bubble(e.x, e.y, { count: 7, spread: 30, size: 5 });
    this.particles.spark(e.x, e.y, { count: 8, speed: 260, size: 9 });
    // 掉落（v1.1.2：受 dropMul 影响）
    const dm = this.dropMul();
    if (gchance(0.32 * dm)) this.spawnPickup('duck', e.x + grand(-20, 20), e.y + grand(-20, 20));
    if (this.player.hearts < this.player.maxHearts && gchance(0.06 * (this.modeCfg.heartDropMul ?? 1) * dm)) this.spawnPickup('heart', e.x, e.y);
    if (gchance(0.05 * (this.modeCfg.powerDropMul ?? 1) * dm)) this.spawnPickup(this.rollPowerKind(), e.x, e.y);
    for (let i = 0; i < 4; i++) this.particles.chunk(e.x, e.y, { count: 1, color: i < 2 ? '#ffd83d' : '#ff9bbd', speed: 300 });
  }
  queueExplosion(ex) {
    this.explosions.push({ ...ex, delay: ex.delay ?? 0, age: 0 });
  }
  updateExplosions(wdt) {
    if (!this.explosions.length) return;
    const list = this.explosions;
    for (let i = list.length - 1; i >= 0; i--) {
      const ex = list[i];
      ex.delay -= wdt;
      if (ex.delay > 0) continue;
      list.splice(i, 1);
      this.applyExplosion(ex);
    }
  }
  applyExplosion(ex) {
    let killed = 0;
    // v1.1.2：河豚爆炸（boom）对范围内的玩家造成伤害（默认 1 心；护盾/无敌帧/冲刺/巨浪无敌照常生效）
    if (ex.kind === 'boom' && this.phase === 'playing') {
      const p = this.player;
      if (!p.dead) {
        const pd = Math.hypot(p.x - ex.x, p.y - ex.y);
        const pr = ex.radius + p.radius * 0.6;
        if (pd <= pr) {
          const hit = this.hurtPlayer(ex.x, ex.y);
          if (hit) {
            this.particles.text(p.x, p.y - 66, '被炸飞啦！', { size: 30, color: '#ffb347', strokeWidth: 7, life: 1.0, vy: -60 });
            this.particles.ring(p.x, p.y, { r0: 20, r1: 120, life: 0.45, width: 9, color: '#ffd83d', alpha: 0.9 });
            this.particles.spark(p.x, p.y - 8, { count: 10, speed: 300, size: 9, color: '#ffe98a' });
          }
        }
      }
    }
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const d = Math.hypot(e.x - ex.x, e.y - ex.y);
      if (d > ex.radius + e.radius * 0.65) continue;
      const dx = d > 1 ? (e.x - ex.x) / d : grand(-1, 1);
      const dy = d > 1 ? (e.y - ex.y) / d : grand(-1, 1);
      if (e.kind === 'puffer') {
        if (e.fuse <= 0) this.triggerPuffer(e, grand(0.12, 0.22));
        continue;
      }
      const wasAlive = e.alive;
      this.damageEnemy(e, ex.damage, { source: ex.source || 'boom', dirx: dx, diry: dy, knock: 520 / Math.max(1, e.mass) });
      if (wasAlive && !e.alive && e.kind !== 'crate') killed++;
    }
    if (ex.kind === 'steam') {
      this.sfx('steam', { volume: 0.7, pitch: grand(0.95, 1.1) });
      this.particles.puff(ex.x, ex.y, { count: 6, size: grand(26, 46), alpha: 0.62, speed: 70 });
      this.particles.ring(ex.x, ex.y, { r0: 12, r1: ex.radius * 1.1, life: 0.42, width: 7, color: '#ffffff', alpha: 0.6 });
      this.particles.splash(ex.x, ex.y, { count: 6, speed: 240, size: 4 });
      this.addTrauma(0.16);
    } else {
      // boom 的视觉在 pufferExplode 已经播放，这里只补连锁文字
      this.particles.foam(ex.x, ex.y, { count: 3, size: 34, alpha: 0.45, spread: 22 });
    }
    if (killed >= 3) {
      this.particles.text(ex.x, ex.y - 34, `连锁 ×${killed}！`, { size: 32, color: '#ffe14d', life: 1.0, vy: -60 });
      this.addTrauma(0.2);
    }
    void easeOutCubic;
  }
  damageEnemy(e, dmg, opts = {}) {
    if (!e.alive) return false;
    if (e.kind === 'puffer') {
      if (e.fuse <= 0) this.triggerPuffer(e);
      return false;
    }
    e.hp -= dmg;
    e.hitFlash = 1;
    e.squashT = 0.16;
    if (e.kind !== 'crate') e.wetT = 1.2;
    if (opts.knock) {
      e.kx += (opts.dirx || 0) * opts.knock / Math.max(0.6, e.mass * 0.7);
      e.ky += (opts.diry || 0) * opts.knock / Math.max(0.6, e.mass * 0.7);
    }
    if (e.hp <= 0) {
      this.popEnemy(e, opts.source || 'spray');
      return true;
    }
    if (opts.source === 'wave' || opts.source === 'endwave') {
      this.particles.splash(e.x, e.y, { count: 8, speed: 340, size: 4.4 });
    }
    return false;
  }
  registerKill(e, base, source, opts = {}) {
    const p = this.player;
    this.combo += 1;
    this.comboTimer = CFG.player.comboWindow;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.comboPopT = 1;
    const gain = base * this.scoreFactor(source);
    this.score += gain;
    this.scorePopT = 1;
    const kind = e.kind;
    if (kind !== 'crate') {
      if (kind !== 'puffer') this.kills += 1; // puffer 在 pufferExplode 里额外 +1
    } else {
      this.cratesBroken += 1;
    }
    // 能量（受「每次释放后充能变慢」倍率影响）
    const inWave = this.waves.length > 0;
    const chargeMul = this.waveChargeMul();
    let meterGain = (e.waveGain || 0) * (inWave ? 0.3 : 1) * chargeMul;
    if (kind === 'puffer') meterGain = 0.7 * (inWave ? 0.3 : 1) * chargeMul;
    if (!opts.noMeter && this.phase === 'playing') {
      this.waveMeter = clamp(this.waveMeter + meterGain, 0, 100);
    }
    // 得分飘字
    const big = kind === 'king';
    const mult = this.scoreFactor(source);
    const color = big ? '#ffe14d' : mult >= 5 ? '#ffe14d' : mult >= 3 ? '#ffd08a' : '#ffffff';
    this.particles.text(
      e.x + grand(-8, 8), e.y - (e.radius || 24) - 14,
      '+' + fmt(gain),
      {
        size: big ? 48 : clamp(25 + mult * 1.7, 25, 38),
        color, strokeWidth: big ? 9 : 6.5, life: big ? 1.3 : 0.9,
        vy: big ? -86 : -74,
      }
    );
    // 连击里程碑
    this.checkMilestones();
    return gain;
  }
  checkMilestones() {
    const ms = CFG.comboMilestones;
    while (this.milestoneIndex < ms.length && this.combo >= ms[this.milestoneIndex].at) {
      const m = ms[this.milestoneIndex];
      this.milestoneIndex++;
      if (this.phase === 'playing') {
        this.waveMeter = clamp(this.waveMeter + m.bonus * this.waveChargeMul(), 0, 100);
      }
      this.sfx('combo', { pitch: 1 + this.milestoneIndex * 0.07 });
      this.addTrauma(0.16);
      const p = this.player;
      this.particles.text(p.x, p.y - 74, m.text, {
        size: 42, color: '#ffe14d', strokeWidth: 9, life: 1.2, vy: -52, family: '"ZCOOL KuaiLe", "Microsoft YaHei", sans-serif',
      });
      this.particles.ring(p.x, p.y + 20, { r0: 30, r1: 150, life: 0.55, width: 8, color: '#ffe98a', alpha: 0.75 });
      this.particles.spark(p.x, p.y - 10, { count: 10, speed: 220, size: 10 });
    }
  }
  popEnemy(e, source = 'spray', opts = {}) {
    if (!e.alive) return;
    e.alive = false;
    const kind = e.kind;
    const base = e.score || 0;
    if (base > 0 || kind === 'puffer') this.registerKill(e, base, source, opts);
    // 掉落
    if (!opts.noDrops) this.rollDrops(e);
    const x = e.x, y = e.y;
    if (kind === 'sand') {
      this.sfx('pop', { volume: 0.72, pitch: 1 + Math.min(0.5, this.combo * 0.012) + grand(-0.06, 0.06) });
      this.particles.splash(x, y, { count: 8, speed: 300, size: 4.6, life: 0.5 });
      this.particles.foam(x, y, { count: 2, size: 30, alpha: 0.5, spread: 14 });
      this.particles.chunk(x, y, { count: 5, speed: 210, color: '#e8b25c' });
      this.particles.bubble(x, y, { count: 2, size: 4 });
    } else if (kind === 'fire') {
      this.sfx('pop', { volume: 0.55, pitch: 1.22 + grand(-0.05, 0.05) });
      this.particles.splash(x, y, { count: 6, speed: 280, size: 4.2, life: 0.45 });
      this.particles.spark(x, y, { count: 5, speed: 200, size: 7, color: '#ffe98a' });
      // 蒸汽爆炸（连锁）
      if (e.steam) {
        this.queueExplosion({ x, y, radius: e.steam.radius, damage: e.steam.damage, kind: 'steam', delay: e.steam.delay ?? 0.03, source: 'boom' });
      }
    } else if (kind === 'mud') {
      this.sfx('pop_big', { volume: 0.85, pitch: 1 + grand(-0.05, 0.05) });
      this.particles.splash(x, y, { count: 14, speed: 380, size: 5.4, life: 0.6 });
      this.particles.foam(x, y, { count: 4, size: 44, alpha: 0.55, spread: 20 });
      this.particles.chunk(x, y, { count: 12, speed: 280, color: '#8a5a3b' });
      this.particles.bubble(x, y, { count: 4, size: 5 });
      this.addTrauma(0.16);
      this.hitstop(0.02);
      // 分裂成两只小沙沙
      const n = e.fromSplit ? 1 : 2;
      for (let i = 0; i < n; i++) {
        const a = grand(TAU);
        const nx = clamp(x + Math.cos(a) * 30, 80, CFG.world.w - 80);
        const ny = clamp(y + Math.sin(a) * 30, 80, CFG.world.h - 80);
        this.spawnEnemy('sand', nx, ny, { hp: 15, maxHp: 15, spawnT: 0.16, fromSplit: true, seed: grand() });
      }
    } else if (kind === 'king') {
      this.kingDeath(e);
    } else if (kind === 'crate') {
      this.sfx('crate', { volume: 0.8, pitch: 1 + grand(-0.08, 0.08) });
      this.particles.chunk(x, y, { count: 14, speed: 320, color: '#f2c072' });
      this.particles.foam(x, y, { count: 3, size: 38, alpha: 0.5 });
      this.particles.splash(x, y, { count: 8, speed: 260, size: 4 });
      this.addTrauma(0.12);
    }
    this.enemies = this.enemies; // 延迟到 stepWorld 末尾过滤
  }
  kingDeath(e) {
    const x = e.x, y = e.y;
    this.sfx('pop_big', { volume: 1, pitch: 0.82 });
    this.sfx('explode', { volume: 0.6, pitch: 0.8 });
    this.particles.splash(x, y, { count: 30, speed: 560, size: 6, life: 0.75 });
    this.particles.foam(x, y, { count: 8, size: 56, alpha: 0.65, spread: 30 });
    this.particles.chunk(x, y, { count: 26, speed: 380, color: '#e8b25c' });
    this.particles.chunk(x, y, { count: 8, speed: 420, color: '#ffd83d' });
    this.particles.spark(x, y, { count: 14, speed: 360, size: 12 });
    this.particles.confetti(x, y, { count: 22, speed: 480 });
    this.particles.ring(x, y, { r0: 30, r1: 360, life: 0.7, width: 16, color: '#ffe98a', alpha: 0.95 });
    this.particles.ring(x, y, { r0: 10, r1: 220, life: 0.5, width: 10, color: '#ffffff', alpha: 0.9 });
    this.addTrauma(0.55);
    this.hitstop(0.075);
    this.slowmo(0.16, 0.55);
    this.flashScreen('#fff3a6', 0.22, 0.3);
    this.particles.text(x, y - 80, '沙雕王退散！', {
      size: 48, color: '#ffe14d', strokeWidth: 10, life: 1.5, vy: -55, family: '"ZCOOL KuaiLe", "Microsoft YaHei", sans-serif',
    });
    // 固定掉落（地狱模式若当前无护盾，至少掉一个护盾）
    const powerDrops = [this.rollPowerKind(), this.rollPowerKind()];
    if (this.mode === 'hell' && this.player.shieldCharges <= 0) powerDrops[0] = 'shield';
    const drops = [
      ['heart', -34, -6], [powerDrops[0], 34, -8], [powerDrops[1], 0, 40],
      ['duck', -56, 30], ['duck', 56, 28], ['duck', 0, 62],
    ];
    for (const [kind, dx, dy] of drops) {
      const vx = dx * 2.2 + grand(-40, 40), vy = dy * 2.2 + grand(-40, 40);
      this.spawnPickup(kind, clamp(x + dx, 80, CFG.world.w - 80), clamp(y + dy, 80, CFG.world.h - 80), { vx, vy, expireT: 20 });
    }
  }
  // 道具权重：地狱模式护盾权重更高（shieldWeight 3 → 50% 道具是护盾）
  rollPowerKind() {
    const weights = {
      rapid: 1,
      spread: 1,
      shield: this.modeCfg.shieldWeight ?? 1,
      double: 1,
    };
    return gweightedPick(weights);
  }
  rollDrops(e) {
    const kind = e.kind;
    const x = e.x, y = e.y;
    const p = this.player;
    const mode = this.modeCfg;
    const dm = this.dropMul(); // v1.1.2：全局随机掉落倍率（默认 0.55）
    const heartsLow = p.hearts < p.maxHearts;
    if (kind === 'king') return; // 固定掉落（BOSS 奖励不受 dropMul 影响）
    if (kind === 'crate') {
      // 地狱模式：首个沙堡必掉护盾（护盾是 2 心模式的关键保命资源）
      if (mode.firstCrateShield && !this.hellShieldGiven && p.shieldCharges <= 0) {
        this.hellShieldGiven = true;
        this.spawnPickup('shield', x, y);
        if (gchance(0.8)) this.spawnPickup('duck', x + 30, y + 10);
        return;
      }
      if (heartsLow && this.heartPity >= mode.crateHeartPity) {
        this.spawnPickup('heart', x, y); this.heartPity = 0;
        if (gchance(0.8)) this.spawnPickup('duck', x + 30, y + 10);
        return;
      }
      const r = grand();
      if (r < 0.3 * dm) this.spawnPickup(this.rollPowerKind(), x, y);
      else if (r < 0.74 * dm) this.spawnPickup('duck', x, y);
      else if (r < 0.87 * dm && heartsLow) { this.spawnPickup('heart', x, y); this.heartPity = 0; }
      else if (gchance(0.5 * dm)) this.spawnPickup('duck', x, y);
      return;
    }
    if (kind === 'puffer') return;
    // 心软保底：超过模式保底时间没掉心且不满血 → 强制掉心（地狱 22s，更苛刻；不受 dropMul 影响）
    if (heartsLow && this.heartPity >= mode.heartPity) {
      this.spawnPickup('heart', x, y);
      this.heartPity = 0;
      return;
    }
    const hc = (kind === 'mud' ? 0.07 : 0.02) * (p.hearts <= 2 ? 2.4 : 1) * (mode.heartDropMul ?? 1) * dm;
    if (heartsLow && grand() < hc) {
      this.spawnPickup('heart', x, y); this.heartPity = 0; return;
    }
    const dc = (kind === 'mud' ? 0.14 : 0.062) * dm;
    if (grand() < dc) { this.spawnPickup('duck', x, y); return; }
    const pc = (kind === 'mud' ? 0.055 : 0.014) * (mode.powerDropMul ?? 1) * dm;
    if (grand() < pc) { this.spawnPickup(this.rollPowerKind(), x, y); return; }
  }
  dropMul() {
    const dm = CFG.loot && CFG.loot.dropMul;
    return Number.isFinite(dm) ? dm : 1;
  }
  spawnEnemy(kind, x, y, opts = {}) {
    // 无尽模式：敌人 HP/速度随时间增长（沙堡不受影响）
    const sc = this.enemyScale();
    if (kind !== 'crate' && (sc.hp > 1 || sc.speed > 1)) {
      const baseHp = opts.hp ?? CFG.enemies[kind].hp;
      opts = { ...opts, hp: Math.round(baseHp * sc.hp), maxHp: Math.round(baseHp * sc.hp) };
    }
    const e = createEnemy(kind, clamp(x, 60, CFG.world.w - 60), clamp(y, 60, CFG.world.h - 60), opts);
    if (kind !== 'crate' && sc.speed > 1) e.speed *= sc.speed;
    this.enemies.push(e);
    if (this.stats.seenEnemies[kind] !== undefined) this.stats.seenEnemies[kind]++;
    this.stats.spawned++;
    if (e.spawnT > 0 && opts.spawnSplash !== false && kind !== 'crate') {
      this.particles.ring(e.x, e.y + 12, { r0: 8, r1: e.radius * 2.4, life: 0.5, width: 5, color: '#ffffff', alpha: 0.85 });
      this.particles.foam(e.x, e.y + 14, { size: e.radius * 1.5, alpha: 0.55, life: 0.45 });
      this.particles.splash(e.x, e.y + 10, { count: 5, speed: 200, size: 3.8 });
    }
    return e;
  }
  spawnPickup(kind, x, y, opts = {}) {
    if (this.pickups.length > 70) return;
    const pk = createPickup(kind, clamp(x, 70, CFG.world.w - 70), clamp(y, 70, CFG.world.h - 70), opts);
    this.pickups.push(pk);
    if (this.stats.seenPickups[kind] !== undefined) this.stats.seenPickups[kind]++;
    if (kind === 'heart') this.heartPity = 0;
    return pk;
  }
  updatePickups(wdt) {
    const p = this.player;
    const magnetR = CFG.player.magnetRadius;
    for (const pk of this.pickups) {
      if (!pk.alive) continue;
      pk.expireT -= wdt;
      if (pk.expireT <= 0) { pk.alive = false; continue; }
      if (pk.collectT > 0) { pk.collectT = Math.max(0, pk.collectT - wdt); }
      // 死亡谢幕期间不再拾取/回血（避免死亡后被爱心“救活”导致结算 hearts 与加成不一致）
      if (this.phase === 'ending' && this.endingReason === 'died') continue;
      const dx = p.x - pk.x, dy = p.y - pk.y;
      const d = Math.hypot(dx, dy);
      const auto = this.autoCollect || (this.phase === 'ending' && this.endingReason === 'time');
      const inMagnet = d < magnetR || auto || this.waves.some((wv) => dist(wv.x, wv.y, pk.x, pk.y) < (wv.maxR * (1 - Math.pow(1 - Math.min(1, wv.age / wv.life), 2.4))) + 220);
      if (inMagnet && d > 1) {
        const pull = auto ? 1400 : d < 60 ? 900 : 520;
        pk.vx = damp(pk.vx, (dx / d) * pull, 6, wdt);
        pk.vy = damp(pk.vy, (dy / d) * pull, 6, wdt);
      } else {
        pk.vx = damp(pk.vx, 0, 2.2, wdt);
        pk.vy = damp(pk.vy, 0, 2.2, wdt);
      }
      pk.x += pk.vx * wdt;
      pk.y += pk.vy * wdt;
      pk.x = clamp(pk.x, 60, CFG.world.w - 60);
      pk.y = clamp(pk.y, 60, CFG.world.h - 60);
      if (d < 38) this.collectPickup(pk);
    }
  }
  collectPickup(pk, silent = false) {
    if (!pk.alive) return;
    pk.alive = false;
    if (this.phase === 'ending' && this.endingReason === 'died') return;
    const p = this.player;
    const kind = pk.kind;
    const x = pk.x, y = pk.y;
    if (this.stats.picked[kind] !== undefined) this.stats.picked[kind]++;
    const mult = this.comboMultiplier() * ((this.doubleActive() || p.doubleT > 0) ? 2 : 1) * (this.modeCfg.scoreMul ?? 1);
    if (kind === 'duck') {
      this.ducks++;
      const gain = Math.round(50 * mult);
      this.score += gain;
      this.scorePopT = 1;
      if (this.phase === 'playing') {
        this.waveMeter = clamp(this.waveMeter + 0.8 * this.waveChargeMul(), 0, 100);
      }
      if (!silent) {
        this.sfx('duck', { volume: 0.78, pitch: 0.94 + grand(0, 0.16) });
        this.particles.text(x, y - 24, '嘎！+' + fmt(gain), { size: 28, color: '#ffe14d', life: 0.9 });
        this.particles.spark(x, y - 10, { count: 6, speed: 180, size: 8 });
        this.particles.ring(x, y, { r0: 8, r1: 46, life: 0.35, width: 4, color: '#ffe98a', alpha: 0.8 });
      }
    } else if (kind === 'heart') {
      if (!p.dead && p.hearts < p.maxHearts) {
        p.hearts++;
        p.heartPopT = 1;
        this.heartsPopT = 1;
        if (!silent) {
          this.sfx('heart');
          this.particles.text(x, y - 24, '爱心 +1', { size: 28, color: '#ff8fb0', life: 1.0 });
          this.particles.heartBurst = true;
        }
      } else {
        const gain = Math.round(100 * mult);
        this.score += gain;
        if (!silent) {
          this.sfx('heart', { pitch: 1.2 });
          this.particles.text(x, y - 24, '爱心已满 +' + fmt(gain), { size: 26, color: '#ff8fb0', life: 1.0 });
        }
      }
      this.particles.spark(x, y - 8, { count: 8, speed: 190, size: 8, color: '#ffb3cc' });
      this.particles.bubble(x, y, { count: 3, size: 4, color: '#ffb3cc' });
    } else {
      // 道具
      const conf = CFG.powerups[kind];
      if (conf) {
        if (kind === 'shield') {
          p.shieldCharges = Math.min(2, (p.shieldCharges || 0) + (conf.charges || 2));
          p.shieldT = Math.max(p.shieldT, conf.duration);
        } else {
          const key = kind + 'T';
          p[key] = Math.max(p[key] || 0, conf.duration);
        }
        if (!silent) {
          this.sfx('powerup', { pitch: 1 + Math.min(0.3, (p.rapidT + p.spreadT + p.doubleT) * 0.01) });
          this.particles.text(x, y - 28, TEXT.powerupToast[kind] || conf.name, {
            size: 32, color: conf.color, life: 1.2, family: '"ZCOOL KuaiLe", "Microsoft YaHei", sans-serif', strokeWidth: 8,
          });
          this.particles.spark(x, y - 8, { count: 12, speed: 240, size: 10, color: conf.color });
          this.particles.ring(x, y, { r0: 10, r1: 80, life: 0.45, width: 6, color: conf.color, alpha: 0.9 });
          this.particles.bubble(x, y, { count: 5, size: 5 });
          this.addTrauma(0.1);
        }
      }
    }
  }

  // 两只敌人相互推开（质量加权）
  separatePair(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const minD = (a.radius + b.radius) * 0.86;
    if (Math.abs(dx) > minD || Math.abs(dy) > minD) return;
    const d = Math.hypot(dx, dy);
    if (d >= minD || d < 0.001) return;
    const push = (minD - d) * 0.5;
    const nx = dx / d, ny = dy / d;
    const ma = a.mass || 1, mb = b.mass || 1;
    const wa = mb / (ma + mb), wb = ma / (ma + mb);
    a.x -= nx * push * wa; a.y -= ny * push * wa;
    b.x += nx * push * wb; b.y += ny * push * wb;
  }

  // ================= 敌人更新 =================
  updateEnemies(wdt) {
    const p = this.player;
    const playing = this.phase === 'playing';
    const n = this.enemies.length;
    for (let i = 0; i < n; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      e.hitFlash = Math.max(0, e.hitFlash - wdt * 7);
      e.squashT = Math.max(0, e.squashT - wdt);
      e.wetT = Math.max(0, e.wetT - wdt);
      if (e.spawnT > 0) e.spawnT = Math.max(0, e.spawnT - wdt);
      if (e.kind === 'crate') {
        // 固定沙堡
        e.kx *= Math.exp(-8 * wdt); e.ky *= Math.exp(-8 * wdt);
        continue;
      }
      if (e.kind === 'puffer' && e.fuse > 0) {
        e.fuse -= wdt;
        if (e.fuse <= 0) {
          this.pufferExplode(e);
          continue;
        }
      }
      if (e.kind === 'puffer' && e.fuse <= 0) {
        // 漂向玩家
        const dx = p.x - e.x, dy = p.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.vx = damp(e.vx, (dx / d) * e.speed, 2.4, wdt);
        e.vy = damp(e.vy, (dy / d) * e.speed, 2.4, wdt);
        e.x += (e.vx + e.kx) * wdt;
        e.y += (e.vy + e.ky) * wdt;
        e.kx *= Math.exp(-5 * wdt); e.ky *= Math.exp(-5 * wdt);
        this.clampEnemy(e);
        continue;
      }
      if (e.spawnT > 0.16) {
        // 出水过程：不怎么动
        e.x += e.kx * wdt; e.y += e.ky * wdt;
        e.kx *= Math.exp(-6 * wdt); e.ky *= Math.exp(-6 * wdt);
        this.clampEnemy(e);
        continue;
      }
      if (e.stunT > 0) {
        // 被巨浪冲晕：不追击，只随击退惯性滑动
        e.stunT = Math.max(0, e.stunT - wdt);
        e.vx = damp(e.vx, 0, 4, wdt);
        e.vy = damp(e.vy, 0, 4, wdt);
        e.x += (e.vx + e.kx) * wdt;
        e.y += (e.vy + e.ky) * wdt;
        e.kx *= Math.exp(-5.5 * wdt);
        e.ky *= Math.exp(-5.5 * wdt);
        this.clampEnemy(e);
        continue;
      }
      // 追击（摆动用模拟时钟 simT，保证 Agent 同 seed 可复现；this.t 是页面真实时间）
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      let ang = Math.atan2(dy, dx);
      if (e.kind === 'fire') ang += Math.sin(this.simT * 5.2 + e.seed * 9) * 0.32;
      else if (e.kind === 'mud') ang += Math.sin(this.simT * 1.7 + e.seed * 5) * 0.12;
      const sp = e.speed;
      e.vx = damp(e.vx, Math.cos(ang) * sp, 5, wdt);
      e.vy = damp(e.vy, Math.sin(ang) * sp, 5, wdt);
      e.x += (e.vx + e.kx) * wdt;
      e.y += (e.vy + e.ky) * wdt;
      e.kx *= Math.exp(-5.5 * wdt);
      e.ky *= Math.exp(-5.5 * wdt);
      this.clampEnemy(e);
    }
    // 分离（v1.1.1 性能：空间网格 O(n)，替代 O(n²) 双循环；单元 96 ≥ 最大半径和 108×0.86）
    {
      const sepList = this._sepList || (this._sepList = []);
      sepList.length = 0;
      for (let i = 0; i < n; i++) {
        const a = this.enemies[i];
        if (!a.alive || a.kind === 'crate' || a.spawnT > 0.3) continue;
        a._ci = (a.x / 96) | 0;
        a._cj = (a.y / 96) | 0;
        a._si = sepList.length;
        sepList.push(a);
      }
      const grid = this._sepGrid || (this._sepGrid = new Map());
      grid.clear();
      for (const a of sepList) {
        const key = a._ci * 100003 + a._cj;
        const arr = grid.get(key);
        if (arr) arr.push(a); else grid.set(key, [a]);
      }
      for (const a of sepList) {
        const same = grid.get(a._ci * 100003 + a._cj);
        for (let k = 0; k < same.length; k++) {
          const b = same[k];
          if (b._si > a._si) this.separatePair(a, b);
        }
        // 右、左下、下、右下 四个邻格（每对只处理一次）
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = (dj === 0 ? 1 : -1); di <= 1; di++) {
            if (dj === 0 && di !== 1) continue;
            const nb = grid.get((a._ci + di) * 100003 + (a._cj + dj));
            if (!nb) continue;
            for (let k = 0; k < nb.length; k++) this.separatePair(a, nb[k]);
          }
        }
      }
    }
    // 接触玩家 / 冲刺撞击
    if (!p.dead && this.phase !== 'results') {
      for (let i = 0; i < n; i++) {
        const e = this.enemies[i];
        if (!e.alive || e.kind === 'crate') continue;
        const d = dist(p.x, p.y, e.x, e.y);
        const touchR = e.radius + p.radius - 3;
        if (d < touchR) {
          if (p.dashT > 0) {
            if (e.lastDashId !== p.dashId) {
              e.lastDashId = p.dashId;
              if (e.kind === 'puffer') {
                if (e.fuse <= 0) this.triggerPuffer(e);
              } else {
                const dx = (e.x - p.x) / (d || 1), dy = (e.y - p.y) / (d || 1);
                const killed = this.damageEnemy(e, CFG.player.dashDamage, { source: 'dash', dirx: dx, diry: dy, knock: 620 });
                if (killed) { /* pop 粒子已由 popEnemy 处理 */ }
                this.particles.splash(e.x, e.y, { count: 8, speed: 320, size: 4.6, angle: Math.atan2(dy, dx), spread: 1.6 });
                this.particles.ring(e.x, e.y, { r0: 10, r1: 54, life: 0.35, width: 5, color: '#ffffff', alpha: 0.8 });
                this.addTrauma(0.1);
              }
            }
          } else if (playing && e.damage > 0 && e.spawnT <= 0.3 && e.kind !== 'puffer') {
            this.hurtPlayer(e.x, e.y);
            // 撞开敌人
            const dx = (e.x - p.x) / (d || 1), dy = (e.y - p.y) / (d || 1);
            e.kx += dx * 320 / Math.max(0.7, e.mass * 0.6);
            e.ky += dy * 320 / Math.max(0.7, e.mass * 0.6);
          }
        }
      }
    }
  }
  clampEnemy(e) {
    const m = 46;
    if (e.x < m) { e.x = m; e.kx = Math.abs(e.kx) * 0.4; }
    if (e.x > CFG.world.w - m) { e.x = CFG.world.w - m; e.kx = -Math.abs(e.kx) * 0.4; }
    if (e.y < m) { e.y = m; e.ky = Math.abs(e.ky) * 0.4; }
    if (e.y > CFG.world.h - m) { e.y = CFG.world.h - m; e.ky = -Math.abs(e.ky) * 0.4; }
  }
  hurtPlayer(sx, sy) {
    if (this.phase !== 'playing') return false;
    const p = this.player;
    if (p.dead || p.invulnT > 0 || p.dashT > 0 || p.waveInvuln > 0) return false;
    // 护盾
    if (p.shieldCharges > 0 && p.shieldT > 0) {
      p.shieldCharges--;
      p.invulnT = 0.7;
      p.shieldFlash = 0.4;
      this.sfx('shield_pop');
      this.addTrauma(0.22);
      this.particles.ring(p.x, p.y, { r0: 30, r1: 110, life: 0.4, width: 8, color: '#c9f56b', alpha: 0.9 });
      this.particles.bubble(p.x, p.y, { count: 8, size: 6, spread: 26, color: '#d8ffb0' });
      this.particles.text(p.x, p.y - 66, '护盾挡住！', { size: 28, color: '#c9f56b', life: 0.8 });
      return true;
    }
    p.hearts = Math.max(0, p.hearts - 1);
    p.invulnT = CFG.player.iframes;
    p.hurtT = 0.38;
    p.heartsPopT = 1;
    this.heartsPopT = 1;
    this.hurtFlash = 1;
    this.addTrauma(CFG.player.hurtShake);
    this.sfx('hurt');
    this.particles.splash(p.x, p.y, { count: 14, speed: 360, size: 4.8 });
    this.particles.spark(p.x, p.y - 10, { count: 6, speed: 220, size: 8, color: '#ffb3cc' });
    // 击退
    const dx = p.x - sx, dy = p.y - sy;
    const d = Math.hypot(dx, dy) || 1;
    p.vx = (dx / d) * CFG.player.hurtKnockback;
    p.vy = (dy / d) * CFG.player.hurtKnockback;
    if (p.hearts <= 0) {
      p.dead = true;
      this.startEnding('died');
    }
    return true;
  }

  // ================= 刷怪 / 事件 =================
  // 无尽模式：敌人随时间变强（HP/速度/上限），保证「越浪越疯」不会在刷怪封顶后停滞
  enemyScale() {
    const m = this.modeCfg;
    if (!(m.growthSeconds > 0)) return { hp: 1, speed: 1 };
    const e = this.elapsed;
    return {
      hp: 1 + e / 300,                          // 5 分钟 2×，10 分钟 3×
      speed: 1 + Math.min(0.6, e / 1500),       // 最多 +60%（25 分钟）
    };
  }
  // 当前刷怪档案：标准=阶段速率；地狱=×2.5；无尽=阶段速率×(1+elapsed/180) 且封顶 16。
  // 供 updateSpawning / getState / Agent observation / HUD 共用，保证「看到的」与「实际刷的」一致。
  getSpawnInfo() {
    const elapsed = this.elapsed;
    const phases = CFG.spawn.phases;
    const phase = phases.find((ph) => elapsed >= ph.from && elapsed < ph.to) || phases[phases.length - 1];
    const mode = this.modeCfg;
    let growth = 1;
    if (mode.growthSeconds > 0) growth = 1 + elapsed / mode.growthSeconds;
    let rate = phase.rate * (mode.spawnMul ?? 1) * growth;
    if (this.doubleActive()) rate *= 1.12;
    rate = Math.min(rate, mode.maxRate ?? 999);
    const weights = { ...phase.weights };
    if (this.mode === 'hell') {
      // 地狱模式：火火怪/河豚/泥泥怪更常见，沙沙怪略少
      weights.sand = (weights.sand ?? 0) * 0.9;
      weights.fire = (weights.fire ?? 0) * 1.2;
      weights.mud = (weights.mud ?? 0) * 1.1;
      weights.puffer = (weights.puffer ?? 0) * 1.25;
    }
    const dyn = this.enemies.reduce((c, e) => c + (e.alive && e.kind !== 'crate' && e.kind !== 'puffer' ? 1 : 0), 0);
    const intensity = mode.growthSeconds > 0 ? clamp01((growth - 1) / 3) : 0;
    const scale = this.enemyScale();
    return {
      elapsed: +elapsed.toFixed(2),
      baseRate: phase.rate,
      rate: +rate.toFixed(3),
      growth: +growth.toFixed(3),
      cap: mode.cap,
      alive: dyn,
      modeMul: mode.spawnMul ?? 1,
      intensity: +intensity.toFixed(3),
      hpMul: +scale.hp.toFixed(3),
      speedMul: +scale.speed.toFixed(3),
      phaseFrom: phase.from,
      phaseTo: phase.to,
      weights,
    };
  }
  updateSpawning(wdt) {
    if (this.phase !== 'playing') return;
    const elapsed = this.elapsed;
    if (elapsed < 0.35) return;
    const info = this.getSpawnInfo();
    let dyn = info.alive;
    if (dyn >= info.cap) { this.spawnAcc = Math.min(this.spawnAcc, 1); return; }
    const rate = info.rate;
    this.spawnAcc += rate * wdt;
    let guard = 0;
    while (this.spawnAcc >= 1 && guard++ < 8) {
      const kind = gweightedPick(info.weights);
      const count = Math.min(3, 1 + (grand() < (rate > 3.4 ? 0.72 : 0.34) ? 1 : 0) + (grand() < 0.14 ? 1 : 0));
      this.spawnAcc -= count;
      if (this.spawnAcc < -1) this.spawnAcc = 0;
      if (dyn + count > info.cap + 6) { this.spawnAcc = 0; break; }
      const base = this.pickSpawnPos();
      for (let i = 0; i < count; i++) {
        const off = i === 0 ? 0 : grand(34, 74);
        const a = grand(TAU);
        this.spawnEnemy(kind, base.x + Math.cos(a) * off, base.y + Math.sin(a) * off);
      }
      dyn += count;
      if (this.spawnAcc < 0) break;
    }
  }
  pickSpawnPos() {
    const p = this.player;
    const viewW = this.w, viewH = this.h;
    const left = this.cam.x - viewW / 2, right = this.cam.x + viewW / 2;
    const top = this.cam.y - viewH / 2, bottom = this.cam.y + viewH / 2;
    for (let tries = 0; tries < 16; tries++) {
      const side = grandInt(0, 3);
      let x, y;
      const m = grand(36, 110);
      if (side === 0) { x = grand(left - 60, right + 60); y = top - m; }
      else if (side === 1) { x = grand(left - 60, right + 60); y = bottom + m; }
      else if (side === 2) { x = left - m; y = grand(top - 60, bottom + 60); }
      else { x = right + m; y = grand(top - 60, bottom + 60); }
      x = clamp(x, 70, CFG.world.w - 70);
      y = clamp(y, 70, CFG.world.h - 70);
      if (dist(x, y, p.x, p.y) < 330) continue;
      return { x, y };
    }
    const a = grand(TAU);
    return { x: clamp(p.x + Math.cos(a) * 560, 80, CFG.world.w - 80), y: clamp(p.y + Math.sin(a) * 560, 80, CFG.world.h - 80) };
  }
  spawnAroundPlayer(kind, count, distMin, distMax, opts = {}) {
    const p = this.player;
    for (let i = 0; i < count; i++) {
      const a = opts.cluster ? (opts.baseAngle ?? 0) + grand(-0.6, 0.6) : (i / count) * TAU + grand(-0.3, 0.3);
      const r = opts.cluster ? grand(distMin, distMax) : grand(distMin, distMax);
      const x = clamp(p.x + Math.cos(a) * r, 80, CFG.world.w - 80);
      const y = clamp(p.y + Math.sin(a) * r, 80, CFG.world.h - 80);
      this.spawnEnemy(kind, x, y, { ...opts });
    }
  }
  // 已发生事件数：限时模式只跑一遍；无尽模式每 eventLoop 秒循环一轮
  eventCountAt(elapsed) {
    const evs = CFG.events;
    const loop = this.modeCfg.eventLoop || 0;
    if (!loop) return evs.filter((e) => e.at <= elapsed + 0.01).length;
    let n = 0;
    while (n < 10000) {
      const cycle = Math.floor(n / evs.length);
      const ev = evs[n % evs.length];
      if (ev.at + cycle * loop <= elapsed + 0.01) n++;
      else break;
    }
    return n;
  }
  runEvents() {
    const evs = CFG.events;
    const loop = this.modeCfg.eventLoop || 0;
    if (!loop) {
      while (this.eventIndex < evs.length && this.elapsed >= evs[this.eventIndex].at) {
        const ev = evs[this.eventIndex++];
        this.fireEvent(ev);
      }
      return;
    }
    while (this.eventIndex < 10000) {
      const cycle = Math.floor(this.eventIndex / evs.length);
      const ev = evs[this.eventIndex % evs.length];
      const at = ev.at + cycle * loop;
      if (this.elapsed < at) break;
      this.eventIndex++;
      this.fireEvent(ev, { cycle });
    }
  }
  fireEvent(ev, opts = {}) {
    if (this.phase !== 'playing') return;
    const cycle = opts.cycle || 0;
    const evMul = (this.modeCfg.eventMul ?? 1) * (1 + 0.25 * cycle);
    const bannerText = cycle > 0 ? `第${cycle + 1}轮 · ${ev.banner}` : ev.banner;
    this.addBanner(bannerText, ev.tone);
    this.stats.events.push({
      at: +(ev.at + cycle * (this.modeCfg.eventLoop || 0)).toFixed(1),
      banner: bannerText,
      cycle,
    });
    if (ev.spawn) {
      const s = ev.spawn;
      if (s.kind === 'king') {
        // 沙雕王事件固定 1 只（无尽第 3 轮起 2 只）
        const kingCount = cycle >= 2 ? 2 : 1;
        for (let k = 0; k < kingCount; k++) {
          this.spawnAroundPlayer('king', 1, s.dist + k * 80, s.dist + k * 80, { cluster: true, baseAngle: grand(TAU), spawnT: 0.35 });
        }
        this.addTrauma(0.3);
      } else if (s.kind === 'puffer') {
        const count = Math.max(1, Math.round(s.count * evMul));
        const baseA = grand(TAU);
        for (let i = 0; i < count; i++) {
          const a = baseA + (i - count / 2) * 0.34 + grand(-0.1, 0.1);
          const r = grand(s.dist * 0.7, s.dist * 1.25);
          this.spawnEnemy('puffer', clamp(this.player.x + Math.cos(a) * r, 90, CFG.world.w - 90), clamp(this.player.y + Math.sin(a) * r, 90, CFG.world.h - 90), { spawnSplash: false, spawnT: 0.12 });
        }
      } else {
        const count = Math.max(1, Math.round(s.count * evMul));
        const baseA = grand(TAU);
        for (let i = 0; i < count; i++) {
          const a = baseA + grand(-0.5, 0.5);
          const r = s.dist + grand(-70, 70);
          this.spawnEnemy(s.kind, clamp(this.player.x + Math.cos(a) * r, 80, CFG.world.w - 80), clamp(this.player.y + Math.sin(a) * r, 80, CFG.world.h - 80));
        }
      }
    }
    if (ev.ducks) {
      const duckMul = 1 + 0.3 * ((this.modeCfg.eventMul ?? 1) - 1) + 0.15 * cycle;
      this.spawnDuckLine(Math.max(1, Math.round(ev.ducks * duckMul)));
    }
    if (ev.crates) {
      const crateCount = Math.max(1, Math.round(ev.crates * evMul));
      for (let i = 0; i < crateCount; i++) {
        const a = grand(TAU), r = grand(230, 360);
        this.spawnEnemy('crate', clamp(this.player.x + Math.cos(a) * r, 90, CFG.world.w - 90), clamp(this.player.y + Math.sin(a) * r, 90, CFG.world.h - 90), { spawnT: 0.4 });
      }
    }
  }
  spawnDuckLine(n) {
    const p = this.player;
    const dir = grand() < 0.5 ? 1 : -1;
    const y0 = clamp(p.y + grand(-150, 150), 160, CFG.world.h - 160);
    const x0 = clamp(p.x - dir * 420, 90, CFG.world.w - 90);
    for (let i = 0; i < n; i++) {
      const x = clamp(x0 + dir * i * 54, 70, CFG.world.w - 70);
      const y = clamp(y0 + Math.sin(i * 0.9) * 38, 80, CFG.world.h - 80);
      this.spawnPickup('duck', x, y, { vx: dir * grand(60, 95), vy: grand(-14, 14), expireT: 16 });
    }
  }
  addBanner(text, tone = 'gold') {
    this.banner = { text, tone, t: 0, dur: 2.15 };
    this.sfx('banner', { volume: 0.55 });
  }

  // ================= 巨浪 =================
  castWave() {
    if (this.phase !== 'playing' || this.paused) return false;
    const p = this.player;
    if (p.dead || this.waveMeter < 100) return false;
    if (this.waves.some((w) => w.type === 'player')) return false;
    this.waveMeter = 0;
    this.waveReadyNotified = false;
    this.waveCasts++;
    this.player.waveT = CFG.player.waveDuration;
    this.player.waveInvuln = CFG.player.waveDuration + CFG.player.waveIdle;
    this.slowmo(0.26, 0.36);
    this.hitstop(0.055);
    this.addTrauma(0.85);
    this.flashScreen('#d8ffff', 0.38, 0.42);
    this.bigText = { text: '超级巨浪！！', sub: 'WAVE!!', t: 0, dur: 1.45, tone: 'wave' };
    this.sfx('wave_cast');
    this.waves.push({ x: p.x, y: p.y, age: 0, life: CFG.player.waveDuration, maxR: CFG.player.waveRadius, type: 'player', hit: new Set() });
    this.particles.ring(p.x, p.y, { r0: 20, r1: 480, life: 0.8, width: 18, color: '#ffffff', alpha: 0.95 });
    this.particles.splash(p.x, p.y + 14, { count: 26, speed: 520, size: 5.4 });
    this.particles.foam(p.x, p.y + 18, { count: 8, size: 46, alpha: 0.6, spread: 30 });
    this.particles.spark(p.x, p.y - 20, { count: 10, speed: 300, size: 10, color: '#ffffff' });
    this.particles.text(p.x, p.y - 78, '冲浪啦！', { size: 36, color: '#ffffff', strokeWidth: 8, life: 0.9, vy: -70 });
    return true;
  }
  updateWaves(wdt) {
    if (!this.waves.length) return;
    const p = this.player;
    for (const wv of this.waves) {
      wv.age += wdt;
      const k = clamp01(wv.age / wv.life);
      const R = wv.maxR * (1 - Math.pow(1 - k, 2.4));
      const source = wv.type === 'end' ? 'endwave' : 'wave';
      const list = this.enemies;
      const n = list.length;
      for (let i = 0; i < n; i++) {
        const e = list[i];
        if (!e.alive || wv.hit.has(e.id)) continue;
        const d = Math.hypot(e.x - wv.x, e.y - wv.y);
        if (d > R + e.radius * 0.6) continue;
        wv.hit.add(e.id);
        const dx = d > 1 ? (e.x - wv.x) / d : grand(-1, 1);
        const dy = d > 1 ? (e.y - wv.y) / d : grand(-1, 1);
        if (e.kind === 'puffer') {
          if (e.fuse <= 0) this.triggerPuffer(e, e.fuse || grand(0.32, 0.5));
        } else if (e.kind === 'crate') {
          this.popEnemy(e, source);
        } else {
          // v1.1.1：巨浪不再秒杀一切——造成伤害 + 强击退 + 眩晕（存活的敌人被冲开、短暂不追击）
          // 谢幕巨浪（type==='end'）仍全清
          const isEnd = wv.type === 'end';
          const king = e.kind === 'king';
          const dmg = isEnd ? 9999 : (king ? CFG.player.waveKingDamage : CFG.player.waveDamage);
          const knock = (king ? CFG.player.waveKingKnock : CFG.player.waveKnock) / Math.max(0.8, (e.mass || 1) * 0.5);
          // 击退（damageEnemy 的 knock 会再除以质量，这里直接写冲量保证手感）
          e.kx += dx * knock;
          e.ky += dy * knock;
          const died = this.damageEnemy(e, dmg, { source, dirx: dx, diry: dy });
          if (!died && e.alive) {
            e.stunT = Math.max(e.stunT || 0, CFG.player.waveStun);
            e.wetT = 1.4;
            this.particles.splash(e.x, e.y, { count: 6, speed: 380, size: 4.6, life: 0.5 });
            if (king) this.particles.text(e.x, e.y - 70, '被浪冲退！', { size: 30, color: '#ffe14d', strokeWidth: 7, life: 0.9 });
          } else {
            this.particles.splash(e.x, e.y, { count: 8, speed: 380, size: 4.6, life: 0.5 });
          }
        }
        if (grand() < 0.5) this.particles.foam(e.x, e.y, { size: grand(20, 34), alpha: 0.5, life: 0.4 });
      }
      // 巨浪吸附拾取物（updatePickups 已处理）
      void p;
    }
  }
  updateWavesFinish(wdt) {
    if (!this.waves.length) return;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wv = this.waves[i];
      if (wv.age >= wv.life) {
        this.waves.splice(i, 1);
        if (wv.type === 'player') {
          this.particles.ring(wv.x, wv.y, { r0: wv.maxR * 0.8, r1: wv.maxR * 1.02, life: 0.45, width: 10, color: '#ffffff', alpha: 0.5 });
        }
      }
    }
    void wdt;
  }

  // ================= 自动驾驶（测试/演示） =================
  autopilotThink(wdt) {
    if (!this.autopilot || this.agentMode) return;
    const p = this.player;
    const a = this.auto;
    if (this.phase !== 'playing') {
      a.mx = 0; a.my = 0; a.spray = false; a.dash = false; a.wave = false;
      return;
    }
    // 选目标
    let target = null, bestScore = 1e9;
    let closeEnemy = null, closeD = 1e9;
    let king = null, kingD = 1e9;
    let pufferNear = 0;
    let litPuffer = null, litPufferD = 1e9;
    for (const e of this.enemies) {
      if (!e.alive || e.kind === 'crate') continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (e.kind === 'king') { if (d < kingD) { kingD = d; king = e; } }
      if (e.kind === 'puffer') {
        pufferNear++;
        // v1.1.2：河豚爆炸会伤到玩家——已点燃的河豚视为危险源，不再优先瞄准
        if (e.fuse > 0) { if (d < litPufferD) { litPufferD = d; litPuffer = e; } }
      }
      let sc = d;
      if (e.kind === 'puffer') sc = e.fuse > 0 ? sc + 360 : sc - 60;
      if (e.kind === 'king') sc -= 40;
      if (e.spawnT > 0.3) sc += 80;
      if (sc < bestScore) { bestScore = sc; target = e; }
      if (d < closeD) { closeD = d; closeEnemy = e; }
    }
    // 没敌人时打沙堡 / 捡鸭子
    let pickup = null, pickupD = 1e9;
    for (const pk of this.pickups) {
      if (!pk.alive) continue;
      const d = dist(p.x, p.y, pk.x, pk.y);
      let w = d;
      if (pk.kind === 'heart' && p.hearts < p.maxHearts) w -= 150;
      // 没有护盾时，护盾是最高优先级（尤其地狱 2 心）
      if (pk.kind === 'shield' && p.shieldCharges <= 0) w -= (this.mode === 'hell' ? 260 : 180);
      if (pk.kind !== 'duck' && pk.kind !== 'heart') w += 60;
      if (w < pickupD) { pickupD = w; pickup = pk; }
    }
    if (!target) {
      let crate = null, cd = 1e9;
      for (const e of this.enemies) {
        if (!e.alive || e.kind !== 'crate') continue;
        const d = dist(p.x, p.y, e.x, e.y);
        if (d < cd) { cd = d; crate = e; }
      }
      if (crate) target = crate;
    }
    // 瞄准
    if (target) { a.aimX = target.x; a.aimY = target.y; }
    else if (pickup) { a.aimX = pickup.x; a.aimY = pickup.y; }
    else { a.aimX = p.x + Math.cos(this.t * 0.6) * 200; a.aimY = p.y + Math.sin(this.t * 0.6) * 200; }
    // 移动
    let mx = 0, my = 0;
    if (target) {
      const dx = target.x - p.x, dy = target.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d, ny = dy / d;
      if (d < 240) { mx -= nx * 1.1; my -= ny * 1.1; }
      else if (d > 360) { mx += nx; my += ny; }
      else { mx += -ny * 0.9 + nx * 0.1; my += nx * 0.9 + ny * 0.1; }
    }
    // 躲避近身敌人（地狱模式更保守）；河豚按引信状态给不同危险半径（爆炸半径 178）
    const dangerR = this.mode === 'hell' ? 235 : 190;
    for (const e of this.enemies) {
      if (!e.alive || e.kind === 'crate') continue;
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      if (e.kind === 'puffer') {
        const fused = e.fuse > 0;
        const pr = fused ? 330 : 250;
        if (d < pr) {
          const w = (pr - d) / pr * (fused ? 4.2 : 1.9);
          mx += (dx / d) * w; my += (dy / d) * w;
        }
        continue;
      }
      if (d < dangerR) {
        const w = (dangerR - d) / dangerR * 2.8;
        mx += (dx / d) * w; my += (dy / d) * w;
      }
    }
    // 捡拾取物（近处；护盾可稍微冒险）
    const pickupSafe = !closeEnemy || closeD > (pickup && pickup.kind === 'shield' ? 85 : 130);
    if (pickup && pickupD < 350 && pickupSafe) {
      const dx = pickup.x - p.x, dy = pickup.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      mx += (dx / d) * 0.85; my += (dy / d) * 0.85;
    }
    // 避免靠边
    const edge = 160;
    if (p.x < edge) mx += (edge - p.x) / edge * 2;
    if (p.x > CFG.world.w - edge) mx -= (p.x - (CFG.world.w - edge)) / edge * 2;
    if (p.y < edge) my += (edge - p.y) / edge * 2;
    if (p.y > CFG.world.h - edge) my -= (p.y - (CFG.world.h - edge)) / edge * 2;
    const l = Math.hypot(mx, my);
    if (l > 1) { mx /= l; my /= l; }
    if (l < 0.05) { mx = Math.cos(this.t * 1.1) * 0.4; my = Math.sin(this.t * 1.1) * 0.4; }
    a.mx = mx; a.my = my;
    // 喷水
    a.spray = !!target && dist(p.x, p.y, target.x, target.y) < 660;
    // 冲刺：已点燃的河豚逼近 → 朝远离方向冲刺；否则被贴近时向安全方向冲刺
    if (litPuffer && litPufferD < 300 && p.dashCD <= 0) {
      const dx = p.x - litPuffer.x, dy = p.y - litPuffer.y;
      const dl = Math.hypot(dx, dy) || 1;
      a.dash = true;
      a.dashDirX = dx / dl; a.dashDirY = dy / dl;
    } else if (a.spray === false && p.dashCD <= 0 && closeEnemy && closeD < 150) {
      a.dash = true;
      a.dashDirX = -mx || 1; a.dashDirY = -my || 0;
    } else if (p.dashCD <= 0 && closeEnemy && closeD < 105) {
      a.dash = true;
      a.dashDirX = -mx || 1; a.dashDirY = -my || 0;
    }
    // 巨浪：敌人多 / 有王 / 临结束
    const nearCount = this.enemies.filter((e) => e.alive && e.kind !== 'crate' && dist(p.x, p.y, e.x, e.y) < 420).length;
    if (this.waveMeter >= 100 && !this.waves.some((w) => w.type === 'player')) {
      if (nearCount >= 5 || (king && kingD < 520) || (this.timed && this.timeLeft < 12) || (pufferNear >= 2 && nearCount >= 2)) {
        a.wave = true;
      }
    }
  }

  // ================= 渲染 =================
  updateCursor() {
    let cur = 'default';
    if (this.hoverZone) cur = 'pointer';
    else if ((this.phase === 'playing' || this.phase === 'countdown') && !this.paused && !this.autopilot && !this.agentMode && !this.touchMode) cur = 'none';
    this.setCursor(cur);
  }
  setCursor(c) {
    if (this._lastCursor === c) return;
    this._lastCursor = c;
    try { this.canvas.style.cursor = c; } catch (e) { /* */ }
  }
  shouldShowReticle() {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return false;
    if (this.paused || this.autopilot || this.agentMode || this.touchMode) return false;
    if (this.hoverZone) return false;
    if (!this.pointer.inside) return false;
    return true;
  }
  render() {
    const ctx = this.ctx;
    const s = this.pxScale;
    const prof = this.profile;
    const P = this.perf;
    const t0 = prof ? performance.now() : 0;
    let ta = t0;
    const mark = (key) => { if (prof) { const now = performance.now(); P[key] += now - ta; ta = now; } };
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if (this.phase === 'menu') {
      this.scenery.drawMenuScene(ctx, this.w, this.h, this.t);
      mark('water');
      this.ui.drawMenu(ctx);
      mark('ui');
      if (prof) { P.total += performance.now() - t0; P.n++; }
      return;
    }
    const cam = this.cam;
    cam.w = this.w; cam.h = this.h;
    this.scenery.drawWater(ctx, cam, this.t);
    mark('water');
    this.scenery.drawBack(ctx, cam, this.t);
    mark('back');
    const ox = this.ox(), oy = this.oy();
    ctx.save();
    ctx.translate(ox, oy);
    this.particles.drawGround(ctx);
    this.drawEntities(ctx);
    if (this.beams.length) Sprites.drawBeam(ctx, this.beams, this.t, { strength: 1 });
    for (const wv of this.waves) Sprites.drawWave(ctx, wv, this.t);
    this.particles.drawAir(ctx);
    mark('world');
    ctx.restore();
    this.scenery.drawFront(ctx, cam, this.t);
    mark('front');
    ctx.save();
    ctx.translate(ox, oy);
    this.particles.drawTexts(ctx);
    if (this.shouldShowReticle()) {
      const p = this.player;
      const hostile = this.enemies.some((e) => e.alive && e.kind !== 'crate' && dist(e.x, e.y, p.aimWorldX, p.aimWorldY) < e.radius + 22);
      Sprites.drawReticle(ctx, p.aimWorldX, p.aimWorldY, this.t, { active: p.sprayOn, hostile });
    }
    ctx.restore();
    this.drawScreenFx(ctx);
    mark('fx');
    this.ui.draw(ctx);
    mark('ui');
    if (prof) { P.total += performance.now() - t0; P.n++; }
  }
  drawEntities(ctx) {
    const list = [];
    const p = this.player;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      list.push({ y: e.y + (e.kind === 'crate' ? 14 : e.radius * 0.8), kind: 'e', e });
    }
    for (const pk of this.pickups) {
      if (pk.alive) list.push({ y: pk.y + 8, kind: 'p', pk });
    }
    if (!(this.endingReason === 'died' && this.phase === 'results')) {
      list.push({ y: p.y + 24, kind: 'player' });
    }
    // 冲刺残影
    for (const g of this.ghosts) {
      if (g.life <= 0) continue;
      const a = clamp01(g.life / g.maxLife) * 0.35;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#9af4f2';
      ctx.beginPath(); ctx.ellipse(g.x, g.y + 10, 34, 30, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.kind === 'e') Sprites.drawEnemy(ctx, it.e, this.t);
      else if (it.kind === 'p') Sprites.drawPickup(ctx, it.pk, this.t);
      else Sprites.drawPlayer(ctx, p, this.t);
    }
  }
  drawScreenFx(ctx) {
    const w = this.w, h = this.h;
    // 受击红晕 / 最后 10 秒（仅限时模式）
    const lastTen = this.timed && this.phase === 'playing' && this.timeLeft <= CFG.round.lastTen && this.timeLeft > 0;
    let redA = this.hurtFlash * 0.55;
    if (lastTen) redA = Math.max(redA, 0.06 + 0.05 * Math.sin(this.t * 5));
    if (redA > 0.004) {
      const v = this._getVignette();
      ctx.save();
      ctx.globalAlpha = redA;
      ctx.drawImage(v, 0, 0, w, h);
      ctx.restore();
    }
    if (this.flash) {
      const k = 1 - clamp01(this.flash.t / this.flash.dur);
      ctx.save();
      ctx.globalAlpha = this.flash.alpha * k;
      ctx.fillStyle = this.flash.color;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    // 低血量常驻红边（预渲染暗角）
    if (this.phase === 'playing' && this.player.hearts === 1 && !this.paused) {
      const a = 0.1 + 0.06 * Math.sin(this.t * 6);
      const v = this._getVignette();
      ctx.save();
      ctx.globalAlpha = a;
      ctx.drawImage(v, 0, 0, w, h);
      ctx.restore();
    }
  }

  // ================= 调试 / 测试 API =================
  getState() {
    const p = this.player;
    const spawn = this.getSpawnInfo();
    return {
      phase: this.phase,
      screen: this.phase,
      paused: this.paused,
      mode: this.mode,
      selectedMode: this.selectedMode,
      modeName: this.modeCfg.name,
      timed: this.timed,
      timeLimit: this.roundTime,
      timeLeft: this.timed ? +this.timeLeft.toFixed(2) : null,
      elapsed: +this.elapsed.toFixed(2),
      score: Math.round(this.score),
      combo: this.combo,
      multiplier: +this.comboMultiplier().toFixed(2),
      maxCombo: this.maxCombo,
      hearts: p.hearts,
      maxHearts: p.maxHearts,
      shieldCharges: p.shieldCharges,
      shieldT: +p.shieldT.toFixed(2),
      waveMeter: +this.waveMeter.toFixed(1),
      waveCharged: this.waveMeter >= 100,
      waveChargeMul: +this.waveChargeMul().toFixed(3),
      trauma: +this.cam.trauma.toFixed(3),
      shakeScale: +(this._shakeScale ?? 1).toFixed(2),
      dynAlive: this._dynAlive || 0,
      renderScale: this.renderScale,
      kills: this.kills,
      ducks: this.ducks,
      cratesBroken: this.cratesBroken,
      waveCasts: this.waveCasts,
      enemies: this.enemies.filter((e) => e.alive && e.kind !== 'crate').length,
      crates: this.enemies.filter((e) => e.alive && e.kind === 'crate').length,
      pickups: this.pickups.filter((x) => x.alive).length,
      rank: this.results?.rank?.key ?? null,
      finalScore: this.results?.finalScore ?? null,
      newRecord: this.results?.newRecord ?? false,
      best: this.best,
      bests: { ...this.bests },
      banner: this.banner?.text ?? null,
      spawn,
      quality: this.quality,
      qualityFixed: this.qualityFixed,
      modeInfo: {
        key: this.modeCfg.key,
        name: this.modeCfg.name,
        time: this.modeCfg.time,
        timed: this.modeCfg.timed !== false,
        maxHearts: this.modeCfg.maxHearts,
        spawnMul: this.modeCfg.spawnMul,
        cap: this.modeCfg.cap,
        eventMul: this.modeCfg.eventMul,
        scoreMul: this.modeCfg.scoreMul,
        doubleAt: this.modeCfg.doubleAt,
        growthSeconds: this.modeCfg.growthSeconds,
        maxRate: this.modeCfg.maxRate,
        eventLoop: this.modeCfg.eventLoop,
      },
      results: this.results,
      agent: { active: this.agentMode, controlled: this.agentControlled, seed: this.agentSeed },
      muted: this.muted,
      autopilot: this.autopilot,
      speed: this.speed,
      touchMode: this.touchMode,
      fps: +this.fps.toFixed(1),
      frames: this.frames,
      logical: { w: this.w, h: this.h },
      stats: this.stats,
      buttons: Object.keys(this.ui?.zones || {}),
      audio: this.audio?.getState ? this.safeCall(() => this.audio.getState()) : null,
      errors: this.errors.slice(),
    };
  }
  safeCall(fn) {
    try { return fn(); } catch (e) { return null; }
  }
  getDebug() {
    const p = this.player;
    return {
      mode: this.mode,
      selectedMode: this.selectedMode,
      roundTime: this.roundTime,
      timed: this.timed,
      spawn: this.getSpawnInfo(),
      eventIndex: this.eventIndex,
      rngCalls: getGameRandomCalls(),
      dynAlive: this._dynAlive || 0,
      trauma: +this.cam.trauma.toFixed(3),
      shakeScale: +(this._shakeScale ?? 1).toFixed(2),
      renderScale: this.renderScale,
      dropMul: this.dropMul(),
      spawnAcc: +this.spawnAcc.toFixed(3),
      heartPity: +this.heartPity.toFixed(2),
      hellShieldGiven: this.hellShieldGiven,
      player: {
        x: +p.x.toFixed(1), y: +p.y.toFixed(1),
        screenX: +(p.x + this.ox()).toFixed(1), screenY: +(p.y + this.oy()).toFixed(1),
        aimX: +p.aimWorldX.toFixed(1), aimY: +p.aimWorldY.toFixed(1),
        hearts: p.hearts, maxHearts: p.maxHearts,
        shieldCharges: p.shieldCharges, shieldT: +p.shieldT.toFixed(2),
        dashCD: +p.dashCD.toFixed(2), invulnT: +p.invulnT.toFixed(2),
        dead: !!p.dead, sprayOn: !!p.sprayOn,
      },
      cam: { x: +this.cam.x.toFixed(1), y: +this.cam.y.toFixed(1), w: this.w, h: this.h, ox: +this.ox().toFixed(1), oy: +this.oy().toFixed(1) },
      enemies: this.enemies.filter((e) => e.alive).map((e) => ({ id: e.id, kind: e.kind, x: +e.x.toFixed(1), y: +e.y.toFixed(1), screenX: +(e.x + this.ox()).toFixed(1), screenY: +(e.y + this.oy()).toFixed(1), hp: +e.hp.toFixed(1), fuse: +e.fuse.toFixed(2), spawnT: +e.spawnT.toFixed(2) })),
      pickups: this.pickups.filter((x) => x.alive).map((x) => ({ kind: x.kind, x: +x.x.toFixed(1), y: +x.y.toFixed(1), screenX: +(x.x + this.ox()).toFixed(1), screenY: +(x.y + this.oy()).toFixed(1), expireT: +x.expireT.toFixed(1) })),
      waves: this.waves.map((w) => ({ type: w.type, x: w.x, y: w.y, age: +w.age.toFixed(2), life: w.life })),
      explosions: this.explosions.length,
      puffers: this.enemies.filter((e) => e.alive && e.kind === 'puffer').map((e) => ({ x: +e.x.toFixed(1), y: +e.y.toFixed(1), fuse: +e.fuse.toFixed(2), screenX: +(e.x + this.ox()).toFixed(1), screenY: +(e.y + this.oy()).toFixed(1) })),
    };
  }
  getUIApi() {
    const z = this.ui.getZones();
    return { w: this.w, h: this.h, ...z };
  }
  uiHitTest(x, y) { return this.ui.hitTest(x, y); }
  press(name) {
    this.ensureAudio();
    switch (name) {
      case 'mode-standard':
      case 'mode-hell':
      case 'mode-endless':
        return this.selectMode(name.slice(5));
      case 'start':
        if (this.phase === 'menu') this.startGame();
        else if (this.phase === 'results') this.startGame();
        else if (this.paused) this.togglePause(false);
        return true;
      case 'restart':
        if (this.phase === 'menu') this.startGame(); else this.startGame();
        return true;
      case 'home':
        this.goMenu();
        return true;
      case 'pause':
        if (this.paused) this.togglePause(false);
        else if (this.phase === 'playing' || this.phase === 'countdown') this.togglePause(true);
        return true;
      case 'resume':
        if (this.paused) this.togglePause(false);
        return true;
      case 'mute':
        this.toggleMute();
        return true;
      case 'fullscreen':
        this.toggleFullscreen();
        return true;
      case 'wave':
        return this.castWave();
      case 'dash':
        return this.tryDash();
      case 'share':
        return this.shareResult();
      default:
        return false;
    }
  }
  shareResult() {
    if (!this.results) return false;
    const r = this.results;
    const modeTxt = r.mode === 'hell'
      ? '地狱模式'
      : r.mode === 'endless'
        ? `无尽模式（存活 ${fmtTime(r.elapsed)}）`
        : '三分钟造浪';
    const text = `我在《疯狂水世界》${modeTxt}拿下 ${fmt(r.finalScore)} 分，评级 ${r.rank.key} ${r.rank.name}！洗净怪物 ${r.kills} 只，最高连击 ${r.maxCombo}，小黄鸭 ${r.ducks} 只。来一起浪～`;
    const done = () => { this.sfx('ui_click'); this.ui?.toastMsg?.(TEXT.results.shared); };
    const fail = () => { this.ui?.toastMsg?.(TEXT.results.shareFail); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => {
          // fallback
          if (this.copyFallback(text)) done(); else fail();
        });
      } else if (this.copyFallback(text)) done(); else fail();
    } catch (e) { fail(); }
    return true;
  }
  copyFallback(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }
  // 调试
  debugSpawn(kind, count = 1, d = 200) {
    if (this.phase !== 'playing') return false;
    const pickupKinds = ['duck', 'heart', 'rapid', 'spread', 'shield', 'double'];
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * TAU + grand(-0.3, 0.3);
      const r = d + grand(-20, 20);
      const x = clamp(this.player.x + Math.cos(a) * r, 90, CFG.world.w - 90);
      const y = clamp(this.player.y + Math.sin(a) * r, 90, CFG.world.h - 90);
      if (kind === 'powerup') this.spawnPickup(this.rollPowerKind(), x, y);
      else if (pickupKinds.includes(kind)) this.spawnPickup(kind, x, y);
      else if (CFG.enemies[kind]) this.spawnEnemy(kind, x, y, { spawnT: 0.08, spawnSplash: false });
      else return false;
    }
    return true;
  }
  debugSetTimeLeft(s) {
    if (this.phase !== 'playing') return false;
    if (!this.timed) {
      // 无尽模式：没有剩余时间，setTimeLeft 等价于设置已存活秒数
      return this.debugSetElapsed(s);
    }
    this.timeLeft = clamp(Number(s), 0.2, this.roundTime);
    this.elapsed = Math.max(0, this.roundTime - this.timeLeft);
    this.lastSec = Math.ceil(this.timeLeft);
    this.eventIndex = this.eventCountAt(this.elapsed);
    return true;
  }
  debugSetElapsed(s) {
    if (this.phase !== 'playing') return false;
    const el = clamp(Number(s) || 0, 0, 3600);
    this.elapsed = el;
    if (this.timed) {
      this.timeLeft = Math.max(0, this.roundTime - el);
      this.lastSec = Math.ceil(this.timeLeft);
    } else {
      this.timeLeft = 0;
      this.lastSec = 0;
    }
    this.eventIndex = this.eventCountAt(this.elapsed);
    return true;
  }
  debugSetWaveMeter(v) {
    if (this.phase !== 'playing') return false;
    this.waveMeter = clamp(Number(v) || 0, 0, 100);
    if (this.waveMeter >= 100) { this.waveReadyNotified = true; this.waveReadyPulse = 1; }
    else this.waveReadyNotified = false;
    return true;
  }
  debugHeal(n = 1) {
    if (this.phase !== 'playing') return false;
    const p = this.player;
    p.hearts = Math.min(p.maxHearts, p.hearts + Math.max(0, Number(n) || 0));
    p.heartsPopT = 1;
    this.heartsPopT = 1;
    return p.hearts;
  }
  debugClearEnemies() {
    if (this.phase !== 'playing') return 0;
    let n = 0;
    for (const e of this.enemies) {
      if (e.alive && e.kind !== 'crate') { e.alive = false; n++; }
    }
    this.enemies = this.enemies.filter((e) => e.alive);
    this.explosions = [];
    return n;
  }
  debugHurt(n = 1) {
    if (this.phase !== 'playing') return false;
    const p = this.player;
    p.hearts = Math.max(0, p.hearts - Math.abs(n));
    p.heartsPopT = 1;
    this.heartsPopT = 1;
    this.hurtFlash = 1;
    this.addTrauma(0.5);
    if (p.hearts <= 0) { p.dead = true; this.startEnding('died'); }
    return true;
  }
  debugForceEnd(reason) {
    if (this.phase !== 'playing') return false;
    // 无尽模式没有「时间到」，强制结束按死亡结算；限时模式默认时间到
    const r = reason === 'died' ? 'died' : (this.timed ? 'time' : 'died');
    this.startEnding(r);
    return true;
  }
  debugSetAutopilot(v) { this.autopilot = !!v; if (this.autopilot && this.phase === 'menu') this.startGame(); return this.autopilot; }
  debugSetSpeed(v) { this.speed = clamp(Number(v) || 1, 1, CFG.debug.maxSpeed); return this.speed; }
}
