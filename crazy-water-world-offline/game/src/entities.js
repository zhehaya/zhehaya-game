// 实体工厂：玩家、敌人、拾取物
import { CFG } from './config.js';
import { grand, grandInt, gameRandom, clamp, TAU } from './utils.js';

let NEXT_ID = 1;
export const nextId = () => NEXT_ID++;
// v1.1：每局重置实体 id 计数器，保证同 seed + 同动作序列可逐字段复现（Agent 确定性）
export function resetEntityIds() { NEXT_ID = 1; }

export function createPlayer(opts = {}) {
  const c = CFG.player;
  // v1.1：不同模式可有不同心数上限（如地狱模式只有 2 心）
  const maxHearts = Math.max(1, Number(opts.maxHearts ?? c.maxHearts) || c.maxHearts);
  return {
    x: c.startX, y: c.startY, vx: 0, vy: 0,
    radius: c.radius,
    maxHearts,
    aimX: 1, aimY: 0, aimAngle: 0, aimWorldX: c.startX + 200, aimWorldY: c.startY,
    hearts: maxHearts, invulnT: 0, hurtT: 0,
    dashT: 0, dashCD: 0, dashDirX: 1, dashDirY: 0, dashId: 0,
    waveT: 0, waveInvuln: 0, recoil: 0,
    rapidT: 0, spreadT: 0, shieldT: 0, shieldCharges: 0, doubleT: 0,
    sprayOn: false, hitTick: 0, fireAcc: 0,
    dead: false, bobSeed: 0.4, shieldFlash: 0,
    heartPopT: 0,
  };
}

export function createEnemy(kind, x, y, opts = {}) {
  const c = CFG.enemies[kind];
  const hp = opts.hp ?? c.hp;
  return {
    id: nextId(),
    kind,
    x, y, vx: 0, vy: 0, kx: 0, ky: 0,
    hp, maxHp: opts.maxHp ?? c.hp,
    radius: c.radius,
    mass: c.mass ?? 1,
    speed: c.speed ?? 0,
    score: c.score ?? 0,
    waveGain: c.waveGain ?? 0,
    damage: c.damage ?? 0,
    static: !!c.static,
    elite: !!c.elite,
    bob: c.bob ?? 1,
    seed: opts.seed ?? gameRandom(),
    alive: true,
    spawnT: opts.spawnT ?? CFG.spawn.spawnT,
    spawnSplash: opts.spawnSplash ?? true,
    hitFlash: 0,
    squashT: 0,
    wetT: 0,
    fxT: 0,
    stunT: 0,   // v1.1.1：被巨浪冲晕（不追击）
    fuse: 0,
    fuseMax: c.fuse ?? 0.62,
    lastDashId: -1,
    deadT: 0,
    split: c.split || 0,
    steam: c.steam || null,
    explode: c.explode || null,
    fromSplit: !!opts.fromSplit,
  };
}

export function createPickup(kind, x, y, opts = {}) {
  return {
    id: nextId(),
    kind,
    x, y,
    vx: opts.vx ?? grand(-26, 26),
    vy: opts.vy ?? grand(-26, 26),
    seed: opts.seed ?? gameRandom(),
    expireT: opts.expireT ?? 16,
    collectT: 0,
    alive: true,
    radius: 24,
    scale: opts.scale ?? 1,
    flash: 0,
  };
}

export function randomPowerKind() {
  return CFG.powerupOrder[grandInt(0, CFG.powerupOrder.length - 1)];
}
