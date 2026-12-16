// 粒子 / 水花 / 波纹 / 飘字
import {
  TAU, PI, rand, randInt, clamp01, easeOutCubic, easeOutBack, hexA, drawText, FONT,
} from './utils.js';

const MAX_PARTICLES = 1500;
const MAX_RINGS = 90;
const MAX_TEXTS = 70;

let blobCanvas = null;
function getBlob() {
  if (blobCanvas) return blobCanvas;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  blobCanvas = c;
  return c;
}

export class Particles {
  constructor() {
    this.list = [];
    this.rings = [];
    this.texts = [];
    this.blob = getBlob();
    this.scale = 1; // 性能档位：粒子密度（0.45 低 / 0.7 中 / 1 全）
  }

  clear() {
    this.list.length = 0;
    this.rings.length = 0;
    this.texts.length = 0;
  }

  add(p) {
    // 低画质：按比例随机丢弃新粒子（仅视觉，不影响模拟），并降低总量上限
    const sc = this.scale;
    if (sc < 1 && Math.random() > sc) return;
    const cap = sc < 1 ? Math.round(MAX_PARTICLES * sc) : MAX_PARTICLES;
    if (this.list.length >= cap) {
      // 丢弃最早一个，保持活力
      this.list.splice(0, 1);
    }
    this.list.push(p);
  }

  // ---------- 发射器 ----------

  /** 单颗水珠 */
  drop(x, y, vx, vy, opts = {}) {
    const life = opts.life ?? rand(0.28, 0.6);
    this.add({
      type: 'drop', x, y, z: opts.z ?? rand(0, 8), vz: opts.vz ?? rand(20, 110),
      vx, vy, age: 0, life, size: opts.size ?? rand(2.5, 5.2),
      color: opts.color ?? (Math.random() < 0.55 ? '#ffffff' : Math.random() < 0.5 ? '#c8fbff' : '#5fe3ef'),
      drag: opts.drag ?? 2.2, grav: opts.grav ?? 260, alpha: opts.alpha ?? 1,
    });
  }

  /** 水花喷溅（圆形/扇形） */
  splash(x, y, opts = {}) {
    const count = opts.count ?? 10;
    const speed = opts.speed ?? 240;
    const baseAng = opts.angle ?? null;
    const spread = opts.spread ?? PI;
    for (let i = 0; i < count; i++) {
      const a = baseAng === null ? rand(TAU) : baseAng + rand(-spread / 2, spread / 2);
      const sp = speed * rand(0.35, 1);
      this.drop(x + rand(-6, 6), y + rand(-6, 6), Math.cos(a) * sp, Math.sin(a) * sp, {
        size: opts.size ?? rand(2.3, 5.6), life: opts.life ?? rand(0.28, 0.62),
        color: opts.color, vz: opts.vz ?? rand(50, 150),
      });
    }
  }

  /** 白色水沫团 */
  foam(x, y, opts = {}) {
    const n = opts.count ?? 1;
    for (let i = 0; i < n; i++) {
      const life = opts.life ?? rand(0.35, 0.7);
      this.add({
        type: 'foam', x: x + rand(-(opts.spread ?? 10), opts.spread ?? 10), y: y + rand(-(opts.spread ?? 10) * 0.7, (opts.spread ?? 10) * 0.7),
        vx: opts.vx ?? rand(-30, 30), vy: opts.vy ?? rand(-30, 30),
        age: 0, life, size: (opts.size ?? rand(14, 26)), grow: opts.grow ?? 1.6,
        alpha: opts.alpha ?? rand(0.35, 0.6), color: opts.color ?? '#ffffff',
      });
    }
  }

  /** 气泡 */
  bubble(x, y, opts = {}) {
    const n = opts.count ?? 1;
    for (let i = 0; i < n; i++) {
      const life = opts.life ?? rand(0.6, 1.3);
      this.add({
        type: 'bubble', x: x + rand(-(opts.spread ?? 12), opts.spread ?? 12), y: y + rand(-(opts.spread ?? 8), opts.spread ?? 8),
        vx: opts.vx ?? rand(-28, 28), vy: opts.vy ?? rand(-56, -18), z: opts.z ?? 0,
        age: 0, life, size: opts.size ?? rand(2.5, 7), alpha: opts.alpha ?? 0.9,
        wob: rand(0, TAU), wobAmp: rand(4, 14), color: opts.color ?? '#e8ffff',
      });
    }
  }

  /** 柔和的蒸汽 / 云团 */
  puff(x, y, opts = {}) {
    const n = opts.count ?? 4;
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), sp = (opts.speed ?? 40) * rand(0.3, 1);
      this.add({
        type: 'puff', x: x + rand(-8, 8), y: y + rand(-8, 8),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 14,
        age: 0, life: rand(0.45, 0.9), size: opts.size ?? rand(24, 44),
        grow: 1.7, alpha: opts.alpha ?? 0.55, color: opts.color ?? '#ffffff',
      });
    }
  }

  /** 星星 / 闪光 */
  spark(x, y, opts = {}) {
    const n = opts.count ?? 5;
    for (let i = 0; i < n; i++) {
      const a = opts.angle ?? rand(TAU), sp = (opts.speed ?? 140) * rand(0.35, 1);
      this.add({
        type: 'spark', x: x + rand(-(opts.spread ?? 8), opts.spread ?? 8), y: y + rand(-(opts.spread ?? 8), opts.spread ?? 8),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        age: 0, life: rand(0.3, 0.6), size: opts.size ?? rand(5, 10),
        color: opts.color ?? (Math.random() < 0.5 ? '#ffe98a' : '#ffffff'),
        rot: rand(TAU), vr: rand(-4, 4), alpha: opts.alpha ?? 1,
      });
    }
  }

  /** 沙/泥块 */
  chunk(x, y, opts = {}) {
    const n = opts.count ?? 8;
    for (let i = 0; i < n; i++) {
      const a = opts.angle ?? rand(TAU), sp = (opts.speed ?? 210) * rand(0.35, 1);
      this.add({
        type: 'chunk', x: x + rand(-8, 8), y: y + rand(-8, 8),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, z: rand(6, 20), vz: rand(60, 170),
        age: 0, life: rand(0.35, 0.7), size: rand(3.5, 8),
        color: opts.color ?? (Math.random() < 0.5 ? '#e8b25c' : '#c98a3b'),
        rot: rand(TAU), vr: rand(-9, 9), drag: 2.4, grav: 420, alpha: 1,
      });
    }
  }

  /** 彩带 */
  confetti(x, y, opts = {}) {
    const n = opts.count ?? 30;
    const colors = opts.colors ?? ['#ffd83d', '#ff7a45', '#ff5f9e', '#5fe3ef', '#9be24a', '#ffffff', '#ffe98a'];
    for (let i = 0; i < n; i++) {
      const a = opts.angle ?? rand(-PI * 0.9, -PI * 0.1);
      const sp = (opts.speed ?? 460) * rand(0.35, 1);
      this.add({
        type: 'confetti', x: x + rand(-30, 30), y: y + rand(-20, 20),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, z: rand(0, 20), vz: rand(60, 190),
        age: 0, life: rand(1.0, 2.0), size: rand(6, 12), w: rand(5, 10), h: rand(8, 14),
        color: colors[randInt(0, colors.length - 1)], rot: rand(TAU), vr: rand(-10, 10),
        drag: 1.4, grav: 380, alpha: 1,
      });
    }
  }

  /** 水面涟漪 */
  ring(x, y, opts = {}) {
    const cap = this.scale < 1 ? Math.round(MAX_RINGS * this.scale) : MAX_RINGS;
    if (this.rings.length >= cap) this.rings.splice(0, 1);
    this.rings.push({
      x, y, r: opts.r0 ?? 8, r1: opts.r1 ?? 60, age: 0, life: opts.life ?? 0.55,
      color: opts.color ?? '#ffffff', width: opts.width ?? 3.5, alpha: opts.alpha ?? 0.8,
      squash: opts.squash ?? 0.74, fill: opts.fill ?? null, ease: opts.ease ?? 'out',
    });
  }

  /** 飘字 */
  text(x, y, str, opts = {}) {
    if (this.texts.length >= MAX_TEXTS) this.texts.splice(0, 1);
    this.texts.push({
      x: x + (opts.dx ?? rand(-6, 6)), y: y + (opts.dy ?? 0), str,
      vx: opts.vx ?? rand(-12, 12), vy: opts.vy ?? -72,
      age: 0, life: opts.life ?? 0.95, size: opts.size ?? 26,
      color: opts.color ?? '#ffffff', stroke: opts.stroke ?? '#0b3355', strokeWidth: opts.strokeWidth ?? 6,
      family: opts.family ?? FONT.num, weight: opts.weight ?? 700,
      pop: opts.pop ?? true, shadow: opts.shadow ?? 'rgba(5,30,55,0.3)',
      drag: opts.drag ?? 2.6, alpha: opts.alpha ?? 1, rot: opts.rot ?? 0, scale: opts.scale ?? 1,
    });
  }

  // ---------- 更新 ----------

  update(dt) {
    // particles
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) {
        list[i] = list[list.length - 1];
        list.pop();
        continue;
      }
      if (p.type === 'drop') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.exp(-p.drag * dt); p.vy *= Math.exp(-p.drag * dt);
        p.z += p.vz * dt; p.vz -= p.grav * dt;
        if (p.z < 0) { p.z = 0; p.vz = 0; p.vx *= 0.4; p.vy *= 0.4; }
      } else if (p.type === 'foam') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.exp(-2.2 * dt); p.vy *= Math.exp(-2.2 * dt);
        p.size += (p.grow ?? 1) * 20 * dt;
      } else if (p.type === 'bubble') {
        p.x += (p.vx + Math.sin(p.age * 7 + p.wob) * p.wobAmp) * dt;
        p.y += p.vy * dt;
        p.vy *= Math.exp(-0.7 * dt);
      } else if (p.type === 'puff') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.exp(-2 * dt); p.vy *= Math.exp(-2 * dt);
        p.size += (p.grow ?? 1) * 34 * dt;
      } else if (p.type === 'spark') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.exp(-3.2 * dt); p.vy *= Math.exp(-3.2 * dt);
        p.rot += p.vr * dt;
      } else if (p.type === 'chunk' || p.type === 'confetti') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.exp(-(p.drag ?? 1.8) * dt);
        p.vy *= Math.exp(-(p.drag ?? 1.8) * dt);
        p.rot += p.vr * dt;
        if (p.type === 'chunk') {
          p.z += p.vz * dt; p.vz -= p.grav * dt;
          if (p.z < 0) { p.z = 0; p.vz *= -0.35; p.vx *= 0.5; p.vy *= 0.5; }
        } else {
          p.z += p.vz * dt; p.vz -= p.grav * dt;
          if (p.z < 0) { p.z = 0; p.vz *= -0.3; }
        }
      }
    }
    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age >= r.life) {
        this.rings[i] = this.rings[this.rings.length - 1];
        this.rings.pop();
      }
    }
    // texts
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.age += dt;
      if (t.age >= t.life) {
        this.texts[i] = this.texts[this.texts.length - 1];
        this.texts.pop();
        continue;
      }
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.vy *= Math.exp(-t.drag * dt);
      t.vx *= Math.exp(-t.drag * dt);
    }
  }

  // ---------- 绘制 ----------
  // 地面层：波纹、泡沫、水渍（在角色下面）
  drawGround(ctx) {
    const blob = this.blob;
    for (const r of this.rings) {
      const k = clamp01(r.age / r.life);
      const e = r.ease === 'linear' ? k : easeOutCubic(k);
      const rad = r.r + (r.r1 - r.r) * e;
      const alpha = r.alpha * (1 - k) * (1 - k * 0.35);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.width * (1 - k * 0.6));
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, rad * r.squash, 0, 0, TAU);
      ctx.stroke();
      if (r.fill) {
        ctx.globalAlpha = alpha * 0.35;
        ctx.fillStyle = r.fill;
        ctx.fill();
      }
      ctx.restore();
    }
    for (const p of this.list) {
      if (p.type !== 'foam') continue;
      const k = clamp01(p.age / p.life);
      const a = p.alpha * Math.sin(Math.min(1, k * 1.4) * PI * 0.5) * (1 - k) * 1.6;
      if (blob) {
        ctx.globalAlpha = clamp01(a);
        const s = p.size * 2;
        ctx.drawImage(blob, p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
  }

  // 空中层：水珠、气泡、星星、蒸汽、块、彩带（在角色上面）
  drawAir(ctx) {
    const blob = this.blob;
    for (const p of this.list) {
      if (p.type === 'foam') continue;
      const k = clamp01(p.age / p.life);
      if (p.type === 'drop') {
        const zy = p.y - p.z * 0.7;
        const a = p.alpha * (1 - k * k);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, zy, p.size * (1 - k * 0.45), 0, TAU);
        ctx.fill();
        if (p.size > 3.4) {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(p.x - p.size * 0.28, zy - p.size * 0.3, p.size * 0.28, 0, TAU);
          ctx.fill();
        }
      } else if (p.type === 'bubble') {
        const zy = p.y - Math.min(22, p.age * 26);
        const a = p.alpha * Math.min(1, (1 - k) * 2.2) * (0.5 + 0.5 * Math.sin(p.age * 9 + p.wob) ** 2 * 0.6);
        ctx.globalAlpha = clamp01(a);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, p.size * 0.3);
        ctx.beginPath();
        ctx.arc(p.x, zy, p.size, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.arc(p.x - p.size * 0.32, zy - p.size * 0.32, p.size * 0.26, 0, TAU);
        ctx.fill();
      } else if (p.type === 'puff') {
        const a = p.alpha * Math.sin(Math.min(1, k * 1.25) * PI) * (1 - k * 0.5);
        if (blob) {
          ctx.globalAlpha = clamp01(a);
          ctx.drawImage(blob, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
        }
      } else if (p.type === 'spark') {
        const a = p.alpha * (1 - k);
        const s = p.size * (1 - k * 0.55);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(s * 0.18, -s * 0.18, s, 0);
        ctx.quadraticCurveTo(s * 0.18, s * 0.18, 0, s);
        ctx.quadraticCurveTo(-s * 0.18, s * 0.18, -s, 0);
        ctx.quadraticCurveTo(-s * 0.18, -s * 0.18, 0, -s);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'chunk') {
        const zy = p.y - p.z * 0.7;
        const a = p.alpha * (1 - k * k * 0.8);
        ctx.save();
        ctx.globalAlpha = clamp01(a);
        ctx.translate(p.x, zy);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.roundRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.85, p.size * 0.3);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'confetti') {
        const zy = p.y - p.z * 0.7;
        const a = p.alpha * (1 - Math.pow(k, 3));
        ctx.save();
        ctx.globalAlpha = clamp01(a);
        ctx.translate(p.x, zy);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.55 + 0.45 * Math.cos(p.age * 9 + p.rot));
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  // 飘字层（最上面）
  drawTexts(ctx) {
    for (const t of this.texts) {
      const k = clamp01(t.age / t.life);
      let sc = t.scale;
      if (t.pop) {
        const pk = Math.min(1, t.age / 0.16);
        sc *= 0.55 + 0.45 * easeOutBack(pk, 2.6);
        if (t.age < 0.24) sc *= 1 + Math.sin((t.age / 0.24) * PI) * 0.22;
      }
      const alpha = t.alpha * (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
      drawText(ctx, t.str, t.x, t.y, {
        size: t.size, color: t.color, stroke: t.stroke, strokeWidth: t.strokeWidth,
        family: t.family, weight: t.weight, align: 'center', baseline: 'middle',
        alpha, scale: sc, shadow: t.shadow, shadowY: 3,
      });
    }
  }
}
