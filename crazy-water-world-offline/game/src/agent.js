// 《疯狂水世界》Agent API（v1.1）
// 给程序 / AI 玩的稳定接口：reset → observe → act → step（固定 1/60 手动步进）。
// 设计目标：
//   1) 可复现：seed 注入独立的「模拟随机」流；粒子/UI/渲染随机不消耗它。
//   2) 可快进：不依赖真实时间，step(seconds) 在几毫秒内推进数秒模拟。
//   3) 低门槛：世界坐标动作 + 结构化 observation，无需读像素或模拟键鼠。
//   4) 不破坏人类游玩：detach() 后恢复键鼠/autopilot 与实时 RAF。
import { CFG } from './config.js';
import { clamp, mulberry32, setGameRandom } from './utils.js';

export const AGENT_API_VERSION = '1.0';

const MODE_KEYS = CFG.modeOrder || ['standard', 'hell', 'endless'];

// 机器可读的接口说明（GET /spec、window.__WW.agent.spec）
export const AGENT_SPEC = {
  apiVersion: AGENT_API_VERSION,
  name: 'Crazy Water World Agent API',
  description:
    'Programmatic play interface for Crazy Water World. Drive the game deterministically with reset/observe/act/step, or use realtime mode with act/observe. ' +
    'A reference heuristic policy ships in tools/agent-policy.mjs; an HTTP bridge ships in tools/agent-bridge.mjs.',
  modes: MODE_KEYS.slice(),
  modeNotes: {
    standard: '3:00 timed run, 5 hearts, spawn x1, score x1, double score in last 60s.',
    hell: '3:00 timed run, only 2 hearts, spawn x2.5 (cap 150), events x1.8, score x1.5; shields usable and more common, first crate drops a shield.',
    endless: 'No timer; spawn rate grows as base*(1+elapsed/180) capped at 16, cap 160; events loop every 180s; ends only on death; separate best score.',
  },
  methods: {
    reset: 'reset({mode, seed, skipCountdown=true, timeLeft, elapsed, realtime=false, muted, speed}) -> observation. Starts a fresh run. Default skips countdown and enters playing.',
    observe: 'observe() -> observation. Pure read of the current state; safe in any phase.',
    act: 'act({moveX, moveY, aimX, aimY, aimAngle, spray, dash, wave, dashX, dashY}) -> {ok, action}. Partial update; omitted fields keep their previous value. move is normalized to length <= 1. dash and wave are edge-triggered for the next simulation step.',
    step: 'step(seconds=1/60) -> observation. Manual fixed-timestep advance at 1/60s (60 Hz); max 120 seconds per call. Only available in manual mode (realtime=false).',
    run: 'run(policy, {maxSteps=10800, dt=1/60, maxSeconds, stopOnResults=true}) -> {observation, steps, done, reason}. Calls policy(observation, stepIndex) -> action and steps until done/limit.',
    detach: 'detach() -> {ok, active:false}. Restores human control (keyboard/mouse/autopilot) and clears the seeded RNG.',
    isActive: 'isActive() -> boolean. True while the agent controls input.',
  },
  actions: {
    moveX: 'number, -1..1; horizontal movement intent (positive = right). Combined with moveY and normalized.',
    moveY: 'number, -1..1; vertical movement intent (positive = down).',
    aimX: 'number; world-space aim point X (0..2600). Preferred over aimAngle.',
    aimY: 'number; world-space aim point Y (0..1500).',
    aimAngle: 'number; aim angle in radians relative to the player; used only when aimX/aimY are not set.',
    spray: 'boolean; hold water gun on/off (persists until changed).',
    dash: 'boolean; edge-triggered dash for the next step. Optional dashX/dashY set direction; otherwise move/aim direction is used.',
    wave: 'boolean; edge-triggered super wave for the next step (requires wave.meter >= 100). Deals reduced damage (34 normal / 60 king), strong knockback and a 0.9s stun to survivors; each cast slows later recharging by x0.75 (min x0.2) — see wave.chargeMul.',
    dashX: 'number; optional dash direction X (world vector, normalized by the game).',
    dashY: 'number; optional dash direction Y.',
  },
  hazards: {
    puffer: 'Puffer bombs (kind=puffer) explode 0.62s after their fuse is lit (enemies[].fuse > 0) or when hit by an explosion. Blast radius 178 (hits the player within ~190px) and deals 1 heart to the player; shield charges, invulnerability frames (player.invulnT > 0, 1.25s), dash (0.16s) and super-wave invulnerability all prevent it. Chain explosions are staggered; keep distance while fuse > 0.',
    steam: 'Fire enemies (kind=fire) pop into a harmless steam puff that damages other enemies only.',
    contact: 'Sand/fire/mud/king deal 1 heart on contact; shield absorbs one hit and grants 0.7s i-frames.',
  },
  observation: {
    apiVersion: 'string',
    mode: 'standard | hell | endless',
    modeName: 'string',
    phase: 'menu | countdown | playing | ending | results',
    paused: 'boolean',
    elapsed: 'seconds since the run started (keeps growing in endless)',
    timeLeft: 'seconds remaining in timed modes; null in endless',
    timeLimit: '180 for timed modes; 0 for endless',
    timed: 'boolean',
    score: 'number; current run score (before heart/combo bonus)',
    combo: 'number; current combo count',
    multiplier: 'number; current score multiplier (combo * double * source)',
    maxCombo: 'number',
    kills: 'number',
    ducks: 'number',
    cratesBroken: 'number',
    waveCasts: 'number',
    hearts: 'number; current hearts',
    maxHearts: 'number; 5 standard/endless, 2 hell',
    player: 'object {x,y,vx,vy,radius,hearts,maxHearts,invulnT,hurtT,dashT,dashCD,waveT,waveInvuln,rapidT,spreadT,shieldT,shieldCharges,doubleT,sprayOn,dead,aimX,aimY,aimAngle,recoil}',
    wave: 'object {meter,ready,casts,chargeMul,damage,kingDamage,knock,stun,active,invulnT}',
    enemies: 'array of {id,kind,x,y,vx,vy,radius,hp,maxHp,elite,static,spawnT,fuse,fuseMax,score,damage,wetT,fromSplit}',
    pickups: 'array of {id,kind,x,y,vx,vy,radius,expireT}',
    spawn: 'object {elapsed,baseRate,rate,growth,cap,alive,modeMul,intensity,phaseFrom,phaseTo,weights}',
    events: 'object {index,total,loop,next:{at,in,banner,cycle}|null,history:[...]}',
    results: 'object|null; full result payload once phase=results',
    best: 'best record for the current mode (or null)',
    bests: 'object {standard,hell,endless}',
    banner: 'string|null; current event banner text',
    done: 'boolean; true when phase=results',
    reason: 'time | died | null',
  },
  step: {
    fixedDt: '1/60',
    hz: 60,
    maxSecondsPerCall: 120,
    note: 'step() advances simulation in fixed 1/60s (60 Hz) substeps; it can cross countdown -> playing -> ending -> results. Single call limit: 120 seconds.',
  },
  determinism:
    'With the same seed and the same action sequence, reset() reproduces the same simulation: score, kills, elapsed, hearts, player, enemies and pickups match step by step. ' +
    'Particles, UI, scenery and audio use separate randomness and do not consume the simulation RNG. ' +
    'Non-deterministic fields: best/bests/newRecord/date (localStorage), resultsT/audio/fps/rendering. ' +
    'Timing uses simulation time, not wall-clock time; call step() with the same dt for exact replay.',
  examples: [
    "const a = window.__WW.agent; a.reset({ mode: 'hell', seed: 42 });",
    "a.act({ moveX: 1, moveY: 0, aimX: 1400, aimY: 800, spray: true });",
    "const obs = a.step(1/60);",
    "a.run((obs) => ({ aimX: obs.enemies[0]?.x, aimY: obs.enemies[0]?.y, spray: true }), { maxSeconds: 30 });",
    "await fetch('http://127.0.0.1:8091/reset', { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({ mode:'endless', seed: 7 }) });",
  ],
  limits: [
    'Local single-player browser game; one agent per page.',
    'No pixel/vision input: use observation coordinates. For vision agents, take screenshots separately.',
    'Manual stepping is single-threaded; step(120) is allowed but may take a few seconds at high enemy counts.',
    'HTTP bridge binds 127.0.0.1 by default and has no authentication; do not expose it to untrusted networks.',
    'Observation fields may be extended in minor versions; check apiVersion.',
  ],
};

// 深度冻结：spec 只读（防止外部脚本污染全局接口说明）
function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const k of Object.keys(obj)) deepFreeze(obj[k]);
  }
  return obj;
}
deepFreeze(AGENT_SPEC);

const r2 = (v, d = 2) => (Number.isFinite(v) ? +v.toFixed(d) : null);
const r1 = (v) => r2(v, 1);
const r3 = (v) => r2(v, 3);

function nextEventInfo(g) {
  const evs = CFG.events;
  const loop = g.modeCfg.eventLoop || 0;
  if (!loop) {
    if (g.eventIndex >= evs.length) return null;
    const ev = evs[g.eventIndex];
    return { at: ev.at, in: r2(ev.at - g.elapsed), banner: ev.banner, cycle: 0 };
  }
  const idx = g.eventIndex;
  const cycle = Math.floor(idx / evs.length);
  const ev = evs[idx % evs.length];
  const at = ev.at + cycle * loop;
  return { at: r2(at), in: r2(at - g.elapsed), banner: ev.banner, cycle };
}

function buildObservation(g) {
  const p = g.player;
  const spawn = g.getSpawnInfo();
  const enemies = [];
  for (const e of g.enemies) {
    if (!e.alive) continue;
    enemies.push({
      id: e.id,
      kind: e.kind,
      x: r2(e.x), y: r2(e.y),
      vx: r2(e.vx), vy: r2(e.vy),
      radius: e.radius,
      hp: r1(e.hp), maxHp: e.maxHp,
      elite: !!e.elite,
      static: !!e.static,
      spawnT: r2(e.spawnT),
      fuse: r2(e.fuse), fuseMax: r2(e.fuseMax),
      score: e.score || 0,
      damage: e.damage || 0,
      wetT: r2(e.wetT),
      stunT: r2(e.stunT || 0),
      fromSplit: !!e.fromSplit,
    });
  }
  const pickups = [];
  for (const pk of g.pickups) {
    if (!pk.alive) continue;
    pickups.push({
      id: pk.id,
      kind: pk.kind,
      x: r2(pk.x), y: r2(pk.y),
      vx: r2(pk.vx), vy: r2(pk.vy),
      radius: pk.radius,
      expireT: r2(pk.expireT),
    });
  }
  const results = g.results ? {
    ...g.results,
    rank: g.results.rank ? { ...g.results.rank } : null,
    best: g.results.best ? { ...g.results.best } : null,
    prevBest: g.results.prevBest ? { ...g.results.prevBest } : null,
  } : null;
  return {
    apiVersion: AGENT_API_VERSION,
    mode: g.mode,
    modeName: g.modeCfg.name,
    selectedMode: g.selectedMode,
    phase: g.phase,
    paused: !!g.paused,
    elapsed: r3(g.elapsed),
    timeLeft: g.timed ? r3(g.timeLeft) : null,
    timeLimit: g.roundTime,
    timed: !!g.timed,
    score: Math.round(g.score),
    combo: g.combo,
    multiplier: r2(g.comboMultiplier()),
    maxCombo: g.maxCombo,
    kills: g.kills,
    ducks: g.ducks,
    cratesBroken: g.cratesBroken,
    waveCasts: g.waveCasts,
    hearts: p.hearts,
    maxHearts: p.maxHearts,
    player: {
      x: r2(p.x), y: r2(p.y),
      vx: r2(p.vx), vy: r2(p.vy),
      radius: p.radius,
      hearts: p.hearts,
      maxHearts: p.maxHearts,
      invulnT: r2(p.invulnT),
      hurtT: r2(p.hurtT),
      dashT: r2(p.dashT),
      dashCD: r2(p.dashCD),
      waveT: r2(p.waveT),
      waveInvuln: r2(p.waveInvuln),
      rapidT: r2(p.rapidT),
      spreadT: r2(p.spreadT),
      shieldT: r2(p.shieldT),
      shieldCharges: p.shieldCharges || 0,
      doubleT: r2(p.doubleT),
      sprayOn: !!p.sprayOn,
      dead: !!p.dead,
      aimX: r2(p.aimWorldX),
      aimY: r2(p.aimWorldY),
      aimAngle: r2(p.aimAngle, 3),
      recoil: r2(p.recoil),
    },
    wave: {
      meter: r1(g.waveMeter),
      ready: g.waveMeter >= 100,
      casts: g.waveCasts,
      chargeMul: r3(g.waveChargeMul()),
      damage: CFG.player.waveDamage,
      kingDamage: CFG.player.waveKingDamage,
      knock: CFG.player.waveKnock,
      stun: CFG.player.waveStun,
      active: g.waves.some((w) => w.type === 'player'),
      invulnT: r2(p.waveInvuln),
    },
    enemies,
    pickups,
    spawn,
    events: {
      index: g.eventIndex,
      total: CFG.events.length,
      loop: g.modeCfg.eventLoop || 0,
      next: nextEventInfo(g),
      history: g.stats.events.slice(-10),
    },
    results,
    best: g.best ? { ...g.best } : null,
    bests: {
      standard: g.bests.standard ? { ...g.bests.standard } : null,
      hell: g.bests.hell ? { ...g.bests.hell } : null,
      endless: g.bests.endless ? { ...g.bests.endless } : null,
    },
    banner: g.banner?.text ?? null,
    done: g.phase === 'results',
    reason: g.results?.reason ?? (g.phase === 'ending' ? g.endingReason : null),
  };
}

export class AgentAPI {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.realtime = false;
    this._seed = null;
  }

  get spec() { return AGENT_SPEC; }
  get version() { return AGENT_API_VERSION; }

  isActive() {
    return !!(this.active && this.game.agentMode);
  }

  _resetInput() {
    const g = this.game;
    g.agentInput = {
      mx: 0, my: 0, aimX: null, aimY: null, aimAngle: null,
      spray: false, dash: false, wave: false, dashX: null, dashY: null,
    };
  }

  _actionSnapshot() {
    const a = this.game.agentInput;
    return {
      moveX: r3(a.mx), moveY: r3(a.my),
      aimX: a.aimX === null ? null : r2(a.aimX),
      aimY: a.aimY === null ? null : r2(a.aimY),
      aimAngle: a.aimAngle === null ? null : r2(a.aimAngle, 4),
      spray: !!a.spray,
      dash: !!a.dash,
      wave: !!a.wave,
      dashX: a.dashX === null ? null : r2(a.dashX),
      dashY: a.dashY === null ? null : r2(a.dashY),
    };
  }

  /**
   * 开始新一局并交给 Agent 控制。
   * @param {object} opts {mode, seed, skipCountdown=true, timeLeft, elapsed, realtime=false, muted, speed}
   * @returns observation
   */
  reset(opts = {}) {
    const g = this.game;
    const mode = opts.mode ?? g.selectedMode ?? 'standard';
    if (!CFG.modes[mode]) throw new Error(`reset(): unknown mode "${mode}" (expected ${MODE_KEYS.join('|')})`);
    const realtime = !!opts.realtime;
    const skipCountdown = opts.skipCountdown !== false;

    // 随机：seed 可复现；不传 seed 则恢复真随机
    if (opts.seed !== undefined && opts.seed !== null && Number.isFinite(Number(opts.seed))) {
      this._seed = Number(opts.seed) >>> 0;
      g.agentSeed = this._seed;
      setGameRandom(mulberry32(this._seed));
    } else {
      this._seed = null;
      g.agentSeed = null;
      setGameRandom(null);
    }

    if (opts.muted !== undefined) g.setMuted(!!opts.muted);
    if (opts.speed !== undefined && opts.speed !== null) g.setSpeed(opts.speed);

    // 先让 Game 正常开局（会重置玩家/计时/统计/输入/模式）
    g.agentMode = true;
    g.autopilot = false;
    g.paused = false;
    const startOpts = { mode, skipCountdown };
    if (skipCountdown) {
      const cfg = CFG.modes[mode];
      if (cfg.timed !== false) {
        if (opts.timeLeft !== undefined && opts.timeLeft !== null) startOpts.timeLeft = opts.timeLeft;
        else if (opts.elapsed !== undefined && opts.elapsed !== null) startOpts.timeLeft = Math.max(0.2, cfg.time - Number(opts.elapsed));
      } else if (opts.elapsed !== undefined && opts.elapsed !== null) {
        startOpts.elapsed = opts.elapsed;
      } else if (opts.timeLeft !== undefined && opts.timeLeft !== null) {
        // 无尽模式：timeLeft 作为「已存活秒数」的别名
        startOpts.elapsed = opts.timeLeft;
      }
    }
    g.startGame(startOpts);

    // startGame 后重新固定 Agent 控制状态与输入
    g.agentMode = true;
    g.agentControlled = !realtime;
    this.realtime = realtime;
    this.active = true;
    this._resetInput();
    return this.observe();
  }

  /** 读取当前状态（纯读；不推进模拟） */
  observe() {
    return buildObservation(this.game);
  }

  /**
   * 设置/更新动作；未提供的字段保持上一次的值。
   * dash / wave 为边沿触发（下一次 step 生效一次）。
   */
  act(action = {}) {
    const g = this.game;
    if (!this.active || !g.agentMode) throw new Error('act(): agent is not active; call reset() first');
    const a = action && typeof action === 'object' ? action : {};
    const inp = g.agentInput;

    // ---- 移动（归一化到 <=1）----
    let mx = inp.mx, my = inp.my, moved = false;
    if (a.move && typeof a.move === 'object') {
      if (a.move.x !== undefined) { mx = a.move.x; moved = true; }
      if (a.move.y !== undefined) { my = a.move.y; moved = true; }
    }
    if (a.moveX !== undefined) { mx = a.moveX; moved = true; }
    if (a.moveY !== undefined) { my = a.moveY; moved = true; }
    if (moved) {
      let x = Number(mx), y = Number(my);
      if (!Number.isFinite(x)) x = 0;
      if (!Number.isFinite(y)) y = 0;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      inp.mx = x; inp.my = y;
    }

    // ---- 瞄准（世界坐标优先；aimAngle 兜底）----
    let aimXSet = false, aimYSet = false;
    if (a.aim && typeof a.aim === 'object') {
      if (a.aim.x !== undefined) { inp.aimX = Number(a.aim.x); aimXSet = true; }
      if (a.aim.y !== undefined) { inp.aimY = Number(a.aim.y); aimYSet = true; }
      if (a.aim.angle !== undefined && !aimXSet && !aimYSet) {
        inp.aimAngle = Number(a.aim.angle);
        inp.aimX = null; inp.aimY = null;
      }
    }
    if (a.aimX !== undefined) { inp.aimX = Number(a.aimX); aimXSet = true; }
    if (a.aimY !== undefined) { inp.aimY = Number(a.aimY); aimYSet = true; }
    if (aimXSet || aimYSet) {
      if (!Number.isFinite(inp.aimX)) inp.aimX = g.player.x;
      if (!Number.isFinite(inp.aimY)) inp.aimY = g.player.y;
      inp.aimAngle = null;
    } else if (a.aimAngle !== undefined) {
      inp.aimAngle = Number(a.aimAngle);
      inp.aimX = null; inp.aimY = null;
    }

    // ---- 喷水 ----
    if (a.spray !== undefined) inp.spray = !!a.spray;

    // ---- 冲刺 / 巨浪（边沿触发）----
    if (a.dash) {
      inp.dash = true;
      if (typeof a.dash === 'object') {
        if (a.dash.x !== undefined) inp.dashX = Number(a.dash.x);
        if (a.dash.y !== undefined) inp.dashY = Number(a.dash.y);
      } else if (a.dashX !== undefined || a.dashY !== undefined) {
        inp.dashX = a.dashX !== undefined ? Number(a.dashX) : null;
        inp.dashY = a.dashY !== undefined ? Number(a.dashY) : null;
      } else {
        inp.dashX = null; inp.dashY = null;
      }
    }
    if (a.wave) inp.wave = true;

    return { ok: true, action: this._actionSnapshot() };
  }

  /**
   * 手动固定步进（1/60s）；可跨 countdown / ending / results。
   * 单次最多 120 秒；realtime 模式下不可用。
   */
  step(seconds = 1 / 60) {
    const g = this.game;
    if (!this.active || !g.agentMode) throw new Error('step(): agent is not active; call reset() first');
    if (this.realtime || !g.agentControlled) {
      throw new Error('step(): not available in realtime mode; use act()/observe() with the real-time RAF loop');
    }
    const sec = Number(seconds);
    if (!Number.isFinite(sec) || sec < 0) throw new Error('step(): seconds must be a finite number >= 0');
    if (sec > 120) throw new Error('step(): seconds must be <= 120 (limit: 120s per call)');
    const fixed = 1 / 60;
    let remaining = sec;
    let steps = 0;
    while (remaining > 1e-9 && steps < 20000) {
      const h = Math.min(fixed, remaining);
      g.tickUiTimers(h);
      if (g.phase === 'results') {
        g.updateResults(h);
      } else if (g.phase === 'menu') {
        // 菜单不推进模拟
      } else {
        g.step(h);
      }
      remaining -= h;
      steps++;
    }
    return this.observe();
  }

  /**
   * 用策略函数跑一段：policy(observation, stepIndex) -> action。
   * 返回 {observation, steps, done, reason}。仅手动模式可用。
   */
  run(policy, opts = {}) {
    if (typeof policy !== 'function') throw new Error('run(): policy must be a function (observation, stepIndex) => action');
    if (this.realtime || !this.game.agentControlled) throw new Error('run(): not available in realtime mode; use act()/step() manually');
    const maxSteps = Math.max(1, Number(opts.maxSteps) || 10800);
    const dt = Number(opts.dt) > 0 ? Number(opts.dt) : 1 / 60;
    const maxSeconds = Number(opts.maxSeconds) > 0 ? Number(opts.maxSeconds) : Infinity;
    const stopOnResults = opts.stopOnResults !== false;
    let obs = this.observe();
    let steps = 0;
    while (steps < maxSteps && steps * dt < maxSeconds) {
      if (stopOnResults && obs.phase === 'results') break;
      const action = policy(obs, steps);
      if (action === null || action === undefined) break;
      this.act(action);
      obs = this.step(dt);
      steps++;
    }
    return { observation: obs, steps, done: obs.done, reason: obs.reason };
  }

  /** 交还控制权；之后键鼠/autopilot 与 RAF 实时模拟恢复 */
  detach() {
    const g = this.game;
    g.agentMode = false;
    g.agentControlled = false;
    g.agentSeed = null;
    this.active = false;
    this.realtime = false;
    this._seed = null;
    this._resetInput();
    setGameRandom(null);
    return { ok: true, active: false };
  }
}

export function createAgent(game) {
  return new AgentAPI(game);
}
