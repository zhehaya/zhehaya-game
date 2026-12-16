// 启动入口：字体、场景/音频模块加载、URL 参数、全局调试 API
import { CFG, TEXT } from './config.js';
import { initSprites } from './sprites.js';
import { Game } from './game.js';
import { createAgent } from './agent.js';
import { createFallbackScenery, createFallbackAudio } from './fallback.js';

const params = new URLSearchParams(location.search);
const num = (k) => (params.has(k) ? Number(params.get(k)) : undefined);
const modeParam = params.get('mode');
const mode = ['standard', 'hell', 'endless'].includes(modeParam) ? modeParam : undefined;
const options = {
  autopilot: params.get('autopilot') === '1' || params.get('autopilot') === 'true',
  skipMenu: params.get('skipmenu') === '1',
  speed: num('speed'),
  timeLeft: params.has('t') ? num('t') : undefined,
  muted: params.get('muted') === '1',
  profile: params.get('profile') === '1',
  // v1.1：模式 / Agent / 可复现随机
  mode,
  agent: params.get('agent') === '1' || params.get('agent') === 'true',
  seed: params.has('seed') ? num('seed') : undefined,
  // 渲染画质：auto（默认，按 fps 自适应）| 0 | 1 | 2
  quality: params.has('quality') ? params.get('quality') : undefined,
};

const errors = [];
window.addEventListener('error', (e) => {
  errors.push(String(e.message || e.error || 'error'));
  if (window.__WW?.game) window.__WW.game.errors.push(String(e.message || e.error || 'error'));
});
window.addEventListener('unhandledrejection', (e) => {
  errors.push(String(e.reason?.message || e.reason || 'rejection'));
  if (window.__WW?.game) window.__WW.game.errors.push(String(e.reason?.message || e.reason || 'rejection'));
});

async function boot() {
  const canvas = document.getElementById('game');
  const bootEl = document.getElementById('boot');
  // 1) 字体：只加载用到的子集；最多等 4 秒
  try {
    const chinese = '疯狂水世界三分钟一局巨爽巨解压开始造浪洗白白沙雕王河豚炸弹小黄鸭嘎连击倍率超级巨浪最后冲刺双倍积分最高纪录暂停中继续游戏重新回首页分享战绩洗净怪物爱心奖励彩带还没造过浪快来第一局地狱模式无尽标准两滴血刷怪护盾存活浪到尽头越浪越疯切换已';
    await Promise.race([
      Promise.all([
        document.fonts.load('400 40px "ZCOOL KuaiLe"', chinese),
        document.fonts.load('400 40px "ZCOOL QingKe HuangYou"', chinese),
        document.fonts.load('700 40px "Fredoka"', '0123456789 ×2,.:;+-!'),
      ]).then(() => document.fonts.ready),
      new Promise((res) => setTimeout(res, 4000)),
    ]);
  } catch (e) { /* 字体失败不阻塞 */ }

  // 2) 场景与音频（动态加载，带后备）
  let scenery, audio;
  try {
    const mod = await import('./scenery.js');
    scenery = mod.createScenery({ width: CFG.world.w, height: CFG.world.h });
    if (!scenery || typeof scenery.drawWater !== 'function') throw new Error('scenery invalid');
  } catch (e) {
    console.warn('[WW] scenery fallback:', e?.message || e);
    scenery = createFallbackScenery({ width: CFG.world.w, height: CFG.world.h });
  }
  try {
    const mod = await import('./audio.js');
    audio = mod.createAudio();
    if (!audio || typeof audio.sfx !== 'function') throw new Error('audio invalid');
  } catch (e) {
    console.warn('[WW] audio fallback:', e?.message || e);
    audio = createFallbackAudio();
  }

  // 3) 精灵预渲染 & 游戏实例
  initSprites();
  const game = new Game({ canvas, scenery, audio, options });
  game.errors = errors;
  const agent = createAgent(game);

  // 4) 全局调试 / 测试 / Agent API
  window.__WW = {
    version: CFG.version,
    game, audio, scenery, agent,
    agentSpec: agent.spec,
    agentVersion: agent.version,
    state: () => game.getState(),
    debug: () => game.getDebug(),
    ui: () => game.getUIApi(),
    press: (name) => game.press(name),
    spawn: (kind, count = 1, dist = 200) => game.debugSpawn(kind, count, dist),
    setTimeLeft: (s) => game.debugSetTimeLeft(s),
    setElapsed: (s) => game.debugSetElapsed(s),
    setWaveMeter: (v) => game.debugSetWaveMeter(v),
    chargeWave: () => game.debugSetWaveMeter(100),
    setAutopilot: (v) => game.debugSetAutopilot(v),
    setSpeed: (v) => game.debugSetSpeed(v),
    setQuality: (q) => game.setQuality(q),
    hurt: (n = 1) => game.debugHurt(n),
    heal: (n = 1) => game.debugHeal(n),
    clearEnemies: () => game.debugClearEnemies(),
    forceEnd: () => game.debugForceEnd(),
    // 模式 / 开局辅助（v1.1）
    selectMode: (m) => game.selectMode(m),
    start: (opts = {}) => { game.startGame(opts); return game.getState(); },
    errors,
    get ready() { return true; },
  };
  // 便捷全局引用：window.WWAgent（与 __WW.agent 同一对象）
  window.WWAgent = agent;

  // 4.5) ?agent=1：自动进入手动步进 Agent 模式（外部程序随后 observe/act/step）
  if (options.agent) {
    try {
      const resetOpts = { mode: options.mode || 'standard', seed: options.seed, skipCountdown: true };
      if (options.timeLeft !== undefined && options.timeLeft !== null) {
        if (resetOpts.mode === 'endless') resetOpts.elapsed = options.timeLeft;
        else resetOpts.timeLeft = options.timeLeft;
      }
      agent.reset(resetOpts);
    } catch (e) {
      errors.push('agent boot: ' + (e?.message || e));
      console.warn('[WW] agent boot failed:', e);
    }
  }

  // 5) 竖屏提示
  const updateOrientation = () => {
    const aspect = window.innerWidth / window.innerHeight;
    const portrait = aspect < 1.15;
    document.body.classList.toggle('portrait', portrait);
    if (portrait && game.phase === 'playing' && !game.paused) game.togglePause(true);
  };
  window.addEventListener('resize', updateOrientation);
  updateOrientation();

  // 6) 启动
  game.start();
  // 隐藏 boot
  if (bootEl) {
    bootEl.classList.add('hide');
    setTimeout(() => bootEl?.parentNode?.removeChild(bootEl), 700);
  }
  document.body.classList.add('ready');
}

boot().catch((e) => {
  console.error('[WW] boot failed', e);
  errors.push('boot: ' + (e?.message || e));
  const bootEl = document.getElementById('boot');
  if (bootEl) {
    const sub = bootEl.querySelector('.boot-sub');
    if (sub) sub.textContent = '启动失败：' + (e?.message || e);
  }
});
