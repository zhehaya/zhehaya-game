// 全部 UI：Logo / 首页 / HUD / 倒计时 / 暂停 / 结算 / 触摸控件 / 彩带 & toast
import { CFG, COLORS as C, TEXT } from './config.js';
import {
  TAU, PI, clamp, clamp01, lerp, rand, randInt, easeOutCubic, easeOutBack, easeOutQuart, easeOutElastic,
  drawText, font, FONT, rr, starPath, heartPath, fmt, fmtTime, hexA, mixHex,
} from './utils.js';

const INK = C.ink;
const CREAM = C.cream;
const FIRE = C.coral;

const TONE = {
  fire: { color: '#ff7a45', glow: '#ffb06a' },
  gold: { color: '#ffd83d', glow: '#fff3a6' },
  duck: { color: '#ffe14d', glow: '#fff6a8' },
  mud: { color: '#d1a06a', glow: '#f2d3a8' },
  pink: { color: '#ff5f9e', glow: '#ffb3cc' },
  rainbow: { color: '#ffd83d', glow: '#9af4f2' },
  wave: { color: '#e8ffff', glow: '#ffffff' },
  time: { color: '#ffe14d', glow: '#ffffff' },
  died: { color: '#ff8f7a', glow: '#ffd0c0' },
};

export class UI {
  constructor(game) {
    this.g = game;
    this.zones = {};
    this.toast = null;
    this.confetti = [];
    this.bubbles = [];
    this.sparkles = [];
    this.resultShown = 0;
    this.lastPhase = '';
    this.touchMode = false;
    this.rankPopT = 0;
    this.menuDuckT = 0;
    this._initBubbles();
  }
  onResize() { this._initBubbles(); }
  onTouchMode() { this.touchMode = true; }
  reset() {
    this.zones = {};
    this.toast = null;
    this.confetti = [];
    this.resultShown = 0;
    this.rankPopT = 0;
    this.lastPhase = this.g.phase;
  }
  onWaveReady() { /* 触觉/视觉由主循环驱动 */ }
  onResults() {
    this._spawnConfetti();
    this.resultShown = 0;
  }
  _initBubbles() {
    const w = this.g?.w || 1600, h = this.g?.h || 900;
    this.bubbles = [];
    for (let i = 0; i < 22; i++) {
      this.bubbles.push({
        x: Math.random() * w, y: Math.random() * h, r: rand(3, 12), sp: rand(10, 34),
        ph: rand(TAU), wob: rand(6, 22), a: rand(0.12, 0.38),
      });
    }
    this.sparkles = [];
    for (let i = 0; i < 10; i++) {
      this.sparkles.push({ x: Math.random() * w, y: Math.random() * h * 0.5, ph: rand(TAU), sp: rand(0.6, 1.8), s: rand(5, 12) });
    }
  }
  _spawnConfetti() {
    const w = this.g.w, h = this.g.h;
    const colors = ['#ffd83d', '#ff7a45', '#ff5f9e', '#5fe3ef', '#9be24a', '#ffffff', '#ffe98a', '#b6a6ff'];
    const count = this.g.results?.newRecord ? 120 : 60;
    for (let i = 0; i < count; i++) {
      this.confetti.push({
        x: rand(0, w), y: rand(-h * 0.5, 60), vx: rand(-50, 50), vy: rand(140, 330),
        w: rand(7, 13), h: rand(9, 17), rot: rand(TAU), vr: rand(-8, 8),
        color: colors[randInt(0, colors.length - 1)], ph: rand(TAU), wob: rand(20, 60),
        delay: rand(0, 0.5), life: rand(3.2, 5.5), age: 0,
      });
    }
  }
  toastMsg(text, dur = 2.1) {
    this.toast = { text, t: 0, dur };
  }
  update(dt) {
    if (this.toast) {
      this.toast.t += dt;
      if (this.toast.t >= this.toast.dur) this.toast = null;
    }
    if (this.confetti.length) {
      for (let i = this.confetti.length - 1; i >= 0; i--) {
        const c = this.confetti[i];
        if (c.delay > 0) { c.delay -= dt; continue; }
        c.age += dt;
        if (c.age > c.life || c.y > this.g.h + 40) { this.confetti.splice(i, 1); continue; }
        c.x += (c.vx + Math.sin(c.age * 3 + c.ph) * c.wob) * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
      }
    }
    const w = this.g.w, h = this.g.h;
    for (const b of this.bubbles) {
      b.y -= b.sp * dt;
      b.x += Math.sin(this.g.t * 1.3 + b.ph) * b.wob * dt;
      if (b.y < -20) { b.y = h + 20; b.x = rand(0, w); }
    }
    if (this.g.results) this.resultShown = this.g.resultsT;
  }
  hitTest(x, y) {
    for (const [id, z] of Object.entries(this.zones)) {
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) return id;
    }
    return null;
  }
  getZones() { return { zones: { ...this.zones } }; }
  zone(id, x, y, w, h) {
    this.zones[id] = { x, y, w, h };
  }

  // ============================================================
  // 基础绘制
  // ============================================================
  panel(ctx, x, y, w, h, opts = {}) {
    const { r = 26, fill = 'rgba(7,45,74,0.86)', border = 'rgba(255,247,230,0.92)', bw = 3, shadow = true, shadowA = 0.35 } = opts;
    ctx.save();
    if (shadow) {
      ctx.fillStyle = `rgba(3,24,42,${shadowA})`;
      rr(ctx, x, y + 8, w, h, r); ctx.fill();
    }
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = fill; ctx.fill();
    if (border && bw > 0) { ctx.strokeStyle = border; ctx.lineWidth = bw; ctx.stroke(); }
    ctx.restore();
  }
  btn(ctx, id, x, y, w, h, label, opts = {}) {
    const g = this.g;
    const { variant = 'primary', size = 38, icon = null, hint = null } = opts;
    this.zone(id, x, y, w, h);
    const hovered = g.hoverZone === id;
    const press = hovered ? 1.035 : 1;
    const pulse = variant === 'primary' ? 1 + Math.sin(g.t * 3.2) * 0.012 : 1;
    const sc = press * pulse;
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(sc, sc);
    ctx.translate(-(x + w / 2), -(y + h / 2));
    const r = Math.min(h / 2, 38);
    // 阴影
    ctx.fillStyle = 'rgba(3,24,42,0.45)';
    rr(ctx, x, y + 7, w, h, r); ctx.fill();
    let grad = null;
    if (variant === 'primary') {
      grad = ctx.createLinearGradient(0, y, 0, y + h);
      if (hovered) { grad.addColorStop(0, '#ffe98a'); grad.addColorStop(0.45, '#ffb347'); grad.addColorStop(1, '#ff6a3d'); }
      else { grad.addColorStop(0, '#ffd873'); grad.addColorStop(0.45, '#ff9a45'); grad.addColorStop(1, '#ff5a36'); }
    } else if (variant === 'secondary') {
      grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, hovered ? '#ffffff' : '#fff7e6'); grad.addColorStop(1, hovered ? '#ffe9c0' : '#ffe6bf');
    } else if (variant === 'green') {
      grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, hovered ? '#d5ff9a' : '#b6f46b'); grad.addColorStop(1, '#7fce32');
    } else {
      grad = ctx.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, hovered ? 'rgba(24,86,122,0.96)' : 'rgba(10,58,88,0.92)');
      grad.addColorStop(1, hovered ? 'rgba(15,68,100,0.96)' : 'rgba(7,44,70,0.92)');
    }
    rr(ctx, x, y, w, h, r);
    ctx.fillStyle = grad; ctx.fill();
    // 边框
    ctx.strokeStyle = variant === 'secondary' || variant === 'green' ? INK : 'rgba(255,247,230,0.95)';
    ctx.lineWidth = variant === 'secondary' || variant === 'green' ? 4 : 3.5;
    ctx.stroke();
    // 高光
    ctx.save();
    rr(ctx, x, y, w, h, r); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath(); ctx.ellipse(x + w * 0.5, y + h * 0.18, w * 0.42, h * 0.22, 0, 0, TAU); ctx.fill();
    ctx.restore();
    // 文字
    const isDark = variant === 'secondary' || variant === 'green';
    let textX = x + w / 2;
    const textColor = isDark ? INK : '#fff7e6';
    const stroke = isDark ? null : INK;
    if (icon === 'play') {
      // 左边三角
      const tw = label ? this.measure(ctx, label, size) : 0;
      const totalW = tw + 38;
      const startX = x + w / 2 - totalW / 2;
      ctx.save();
      ctx.translate(startX + 12, y + h / 2 + 1);
      ctx.beginPath(); ctx.moveTo(-9, -15); ctx.lineTo(17, 0); ctx.lineTo(-9, 15); ctx.closePath();
      ctx.fillStyle = isDark ? INK : '#fff7e6'; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke(); }
      ctx.restore();
      textX = x + w / 2 + 20;
    }
    drawText(ctx, label, textX, y + h / 2 + 1, {
      size, family: FONT.fun, color: textColor, stroke, strokeWidth: isDark ? 0 : 7,
      shadow: isDark ? null : 'rgba(120,35,10,0.35)', shadowY: 3,
    });
    // 可选的副提示
    if (hint) {
      drawText(ctx, hint, x + w / 2, y + h + 22, { size: 19, color: 'rgba(255,247,230,0.88)', stroke: INK, strokeWidth: 4.5 });
    }
    ctx.restore();
  }
  measure(ctx, str, size, family = FONT.fun, weight = 700) {
    // 文字宽度缓存（HUD 每帧重复测量同一批标签；measureText + 字体切换是 UI 层主要 CPU 开销之一）
    const key = size + '|' + weight + '|' + family + '|' + str;
    const cache = this._measureCache || (this._measureCache = new Map());
    let w = cache.get(key);
    if (w === undefined) {
      ctx.save();
      ctx.font = font(size, weight, family);
      w = ctx.measureText(str).width;
      ctx.restore();
      if (cache.size > 600) cache.clear();
      cache.set(key, w);
    }
    return w;
  }
  // 线性渐变缓存（同一几何/色阶每帧复用，避免 createLinearGradient）
  _grad(ctx, key, x0, y0, x1, y1, stops) {
    const cache = this._gradCache || (this._gradCache = new Map());
    let g = cache.get(key);
    if (!g) {
      g = ctx.createLinearGradient(x0, y0, x1, y1);
      for (const [pos, col] of stops) g.addColorStop(pos, col);
      if (cache.size > 80) cache.clear();
      cache.set(key, g);
    }
    return g;
  }
  iconCircle(ctx, id, cx, cy, r, icon, opts = {}) {
    const g = this.g;
    this.zone(id, cx - r, cy - r, r * 2, r * 2);
    const hovered = g.hoverZone === id;
    const sc = hovered ? 1.1 : 1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.fillStyle = 'rgba(3,24,42,0.4)';
    ctx.beginPath(); ctx.arc(0, 4, r, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = hovered ? 'rgba(30,100,138,0.96)' : 'rgba(7,45,74,0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,247,230,0.92)'; ctx.lineWidth = 3; ctx.stroke();
    this.drawIcon(ctx, icon, 0, 0, r * 0.9, '#fff7e6');
    ctx.restore();
  }
  drawIcon(ctx, icon, cx, cy, s, color = '#fff7e6') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(2.2, s * 0.15);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (icon === 'pause') {
      rr(ctx, -s * 0.38, -s * 0.44, s * 0.26, s * 0.88, s * 0.1); ctx.fill();
      rr(ctx, s * 0.12, -s * 0.44, s * 0.26, s * 0.88, s * 0.1); ctx.fill();
    } else if (icon === 'play') {
      ctx.beginPath(); ctx.moveTo(-s * 0.28, -s * 0.42); ctx.lineTo(s * 0.46, 0); ctx.lineTo(-s * 0.28, s * 0.42); ctx.closePath(); ctx.fill();
    } else if (icon === 'sound') {
      ctx.beginPath(); ctx.moveTo(-s * 0.52, -s * 0.18); ctx.lineTo(-s * 0.24, -s * 0.18); ctx.lineTo(s * 0.04, -s * 0.46); ctx.lineTo(s * 0.04, s * 0.46); ctx.lineTo(-s * 0.24, s * 0.18); ctx.lineTo(-s * 0.52, s * 0.18); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.1, 0, s * 0.36, -0.85, 0.85); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.1, 0, s * 0.66, -0.75, 0.75); ctx.stroke();
    } else if (icon === 'mute') {
      ctx.beginPath(); ctx.moveTo(-s * 0.52, -s * 0.18); ctx.lineTo(-s * 0.24, -s * 0.18); ctx.lineTo(s * 0.04, -s * 0.46); ctx.lineTo(s * 0.04, s * 0.46); ctx.lineTo(-s * 0.24, s * 0.18); ctx.lineTo(-s * 0.52, s * 0.18); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(s * 0.28, -s * 0.32); ctx.lineTo(s * 0.74, s * 0.32); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.74, -s * 0.32); ctx.lineTo(s * 0.28, s * 0.32); ctx.stroke();
    } else if (icon === 'fullscreen') {
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        ctx.beginPath();
        ctx.moveTo(sx * s * 0.62, sy * s * 0.24);
        ctx.lineTo(sx * s * 0.62, sy * s * 0.62);
        ctx.lineTo(sx * s * 0.24, sy * s * 0.62);
        ctx.stroke();
      }
    } else if (icon === 'home') {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.56); ctx.lineTo(s * 0.58, -s * 0.04); ctx.lineTo(s * 0.4, -s * 0.04); ctx.lineTo(s * 0.4, s * 0.5); ctx.lineTo(s * 0.1, s * 0.5); ctx.lineTo(s * 0.1, s * 0.16); ctx.lineTo(-s * 0.1, s * 0.16); ctx.lineTo(-s * 0.1, s * 0.5); ctx.lineTo(-s * 0.4, s * 0.5); ctx.lineTo(-s * 0.4, -s * 0.04); ctx.lineTo(-s * 0.58, -s * 0.04); ctx.closePath(); ctx.fill();
    } else if (icon === 'restart') {
      ctx.beginPath(); ctx.arc(0, 0, s * 0.46, -PI * 0.68, PI * 1.02); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.48, -s * 0.62); ctx.lineTo(s * 0.5, -s * 0.12); ctx.lineTo(s * 0.04, -s * 0.24); ctx.closePath(); ctx.fill();
    } else if (icon === 'share') {
      ctx.beginPath(); ctx.moveTo(-s * 0.24, s * 0.14); ctx.lineTo(s * 0.34, -s * 0.36); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 0.36); ctx.lineTo(s * 0.36, -s * 0.02); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.34, -s * 0.36); ctx.lineTo(0, -s * 0.38); ctx.stroke();
      ctx.beginPath(); ctx.arc(-s * 0.36, s * 0.26, s * 0.16, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.4, -s * 0.44, s * 0.14, 0, TAU); ctx.fill();
    } else if (icon === 'flame') {
      // 地狱模式：小火苗
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.62);
      ctx.bezierCurveTo(s * 0.18, -s * 0.32, s * 0.48, -s * 0.18, s * 0.44, s * 0.16);
      ctx.bezierCurveTo(s * 0.42, s * 0.48, s * 0.18, s * 0.62, 0, s * 0.62);
      ctx.bezierCurveTo(-s * 0.22, s * 0.62, -s * 0.46, s * 0.42, -s * 0.44, s * 0.12);
      ctx.bezierCurveTo(-s * 0.42, -s * 0.12, -s * 0.18, -s * 0.24, -s * 0.08, -s * 0.44);
      ctx.bezierCurveTo(-s * 0.04, -s * 0.52, -s * 0.02, -s * 0.58, 0, -s * 0.62);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, s * 0.08);
      ctx.bezierCurveTo(s * 0.12, s * 0.2, s * 0.16, s * 0.34, s * 0.06, s * 0.46);
      ctx.bezierCurveTo(-s * 0.02, s * 0.54, -s * 0.16, s * 0.44, -s * 0.14, s * 0.28);
      ctx.bezierCurveTo(-s * 0.12, s * 0.2, -s * 0.06, s * 0.16, 0, s * 0.08);
      ctx.closePath(); ctx.fillStyle = 'rgba(255,247,230,0.9)'; ctx.fill();
    } else if (icon === 'infinity') {
      // 无尽模式：∞
      ctx.lineWidth = Math.max(2.6, s * 0.18);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-s * 0.2, -s * 0.5, -s * 0.72, -s * 0.5, -s * 0.72, 0);
      ctx.bezierCurveTo(-s * 0.72, s * 0.5, -s * 0.2, s * 0.5, 0, 0);
      ctx.bezierCurveTo(s * 0.2, -s * 0.5, s * 0.72, -s * 0.5, s * 0.72, 0);
      ctx.bezierCurveTo(s * 0.72, s * 0.5, s * 0.2, s * 0.5, 0, 0);
      ctx.stroke();
    } else if (icon === 'wave') {
      // 标准模式：两道小浪
      ctx.lineWidth = Math.max(2.4, s * 0.16);
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        for (let j = 0; j <= 14; j++) {
          const f = j / 14;
          const x = -s * 0.62 + f * s * 1.24;
          const y = -s * 0.16 + i * s * 0.32 + Math.sin(f * 10 + i * 1.4) * s * 0.16;
          if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ============================================================
  // 首页
  // ============================================================
  drawMenu(ctx) {
    const g = this.g, w = g.w, h = g.h, t = g.t;
    this.zones = {};
    // 漂浮气泡
    for (const b of this.bubbles) {
      ctx.save();
      ctx.globalAlpha = b.a;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath(); ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.28, 0, TAU); ctx.fill();
      ctx.restore();
    }
    const k = clamp(w / 1600, 0.82, 1.12);
    const menuH = h;
    // 标题
    this.drawLogo(ctx, w / 2, 206, k, t);
    // 模式选择（v1.1）：三张卡，点击或数字键 1/2/3 切换
    const modes = (CFG.modeOrder || ['standard', 'hell', 'endless']).map((key) => CFG.modes[key]);
    const cardW = 232 * k, cardH = 66, cardGap = 14;
    const cardsTotal = cardW * modes.length + cardGap * (modes.length - 1);
    let cardX = w / 2 - cardsTotal / 2;
    const cardY = 366;
    for (const m of modes) {
      const selected = g.selectedMode === m.key;
      const hovered = g.hoverZone === `mode-${m.key}`;
      const id = `mode-${m.key}`;
      this.zone(id, cardX, cardY, cardW, cardH);
      ctx.save();
      const sc = hovered ? 1.035 : 1;
      ctx.translate(cardX + cardW / 2, cardY + cardH / 2);
      ctx.scale(sc, sc);
      ctx.translate(-(cardX + cardW / 2), -(cardY + cardH / 2));
      // 阴影
      ctx.fillStyle = 'rgba(3,24,42,0.42)';
      rr(ctx, cardX, cardY + 6, cardW, cardH, 21); ctx.fill();
      // 底板
      const cg = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
      if (selected) {
        cg.addColorStop(0, m.color);
        cg.addColorStop(1, mixHex(m.color, '#0b3355', 0.42));
      } else {
        cg.addColorStop(0, hovered ? 'rgba(26,92,130,0.96)' : 'rgba(9,54,84,0.9)');
        cg.addColorStop(1, hovered ? 'rgba(16,72,106,0.96)' : 'rgba(6,40,66,0.9)');
      }
      rr(ctx, cardX, cardY, cardW, cardH, 21);
      ctx.fillStyle = cg; ctx.fill();
      ctx.strokeStyle = selected ? '#fff7e6' : 'rgba(255,247,230,0.38)';
      ctx.lineWidth = selected ? 3.5 : 2.2;
      ctx.stroke();
      // 选中高光
      if (selected) {
        ctx.save();
        rr(ctx, cardX, cardY, cardW, cardH, 21); ctx.clip();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.ellipse(cardX + cardW * 0.5, cardY + 8, cardW * 0.42, 18, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
      // 图标
      ctx.beginPath(); ctx.arc(cardX + 34, cardY + cardH / 2, 19, 0, TAU);
      ctx.fillStyle = selected ? 'rgba(3,24,42,0.32)' : 'rgba(3,24,42,0.3)'; ctx.fill();
      ctx.strokeStyle = selected ? 'rgba(255,247,230,0.9)' : 'rgba(255,247,230,0.45)'; ctx.lineWidth = 2; ctx.stroke();
      this.drawIcon(ctx, m.icon, cardX + 34, cardY + cardH / 2, 17, selected ? '#fff7e6' : m.color);
      // 名称 + 标签
      drawText(ctx, m.name, cardX + 62, cardY + 24, {
        size: 23, family: FONT.fun, color: '#fff7e6', align: 'left', stroke: INK, strokeWidth: selected ? 5 : 4,
      });
      drawText(ctx, m.cardTag, cardX + 62, cardY + 47, {
        size: 15, family: FONT.fun, color: selected ? '#fff7e6' : 'rgba(255,247,230,0.78)', align: 'left', stroke: INK, strokeWidth: 3.5,
      });
      // 选中星标
      if (selected) {
        starPath(ctx, cardX + cardW - 22, cardY + 20, 5, 9, 4, t * 1.2); ctx.fillStyle = '#fff6a8'; ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
      cardX += cardW + cardGap;
    }
    // 开始按钮
    const bw = 384 * k, bh = 96, bx = w / 2 - bw / 2, by = 462;
    this.btn(ctx, 'start', bx, by, bw, bh, TEXT.menu.start, { variant: 'primary', size: 42 * Math.max(0.9, k), icon: 'play' });
    drawText(ctx, TEXT.menu.startHint, w / 2, by + bh + 28, {
      size: 20, color: 'rgba(255,247,230,0.95)', stroke: INK, strokeWidth: 5,
    });
    // 最高纪录（按当前所选模式显示）
    const best = g.best;
    const bestLabel = g.selectedMode === 'hell' ? TEXT.menu.bestHell : g.selectedMode === 'endless' ? TEXT.menu.bestEndless : TEXT.menu.best;
    let bestText;
    if (best && best.score > 0) {
      const bRank = CFG.ranks.find((r) => r.key === best.rank) || {};
      bestText = `${bestLabel}  ${fmt(best.score)}  ·  ${best.rank || ''} ${best.rankName || bRank.name || ''}`;
    } else {
      bestText = g.selectedMode === 'hell' ? TEXT.menu.noBestHell : g.selectedMode === 'endless' ? TEXT.menu.noBestEndless : TEXT.menu.noBest;
    }
    const bwid = Math.max(300, this.measure(ctx, bestText, 22) + 96);
    const bx2 = w / 2 - bwid / 2, by2 = 608;
    this.panel(ctx, bx2, by2, bwid, 46, { r: 23, fill: 'rgba(7,45,74,0.72)', border: 'rgba(255,247,230,0.5)', bw: 2 });
    // 小皇冠 / 小鸭
    this.drawTinyCrown(ctx, bx2 + 28, by2 + 23, 15);
    drawText(ctx, bestText, w / 2 + 10, by2 + 24, { size: 22, family: FONT.fun, color: '#fff7e6' });
    // 小贴士（按模式切换）
    drawText(ctx, g.modeCfg.tip || TEXT.menu.tip, w / 2, 718, {
      size: 21, family: FONT.fun, color: 'rgba(255,247,230,0.96)', stroke: INK, strokeWidth: 5,
    });
    // 操作面板
    const pw = Math.min(1120, w - 80), ph = 78, px = w / 2 - pw / 2, py = h - 104;
    this.panel(ctx, px, py, pw, ph, { r: 26, fill: 'rgba(7,45,74,0.8)', border: 'rgba(255,247,230,0.45)', bw: 2 });
    if (this.touchMode || g.touchMode) {
      drawText(ctx, '触屏：左半屏拖动移动 · 右半屏按住自动喷水 · 右下按钮 冲刺 / 巨浪', w / 2, py + ph / 2, {
        size: 22, family: FONT.fun, color: '#fff7e6',
      });
    } else {
      const items = [
        ['WASD', '移动'], ['鼠标', '瞄准 · 按住左键喷水'], ['空格', '冲刺'], ['E / 右键', '超级巨浪'], ['P / Esc', '暂停'], ['M', '静音'],
      ];
      // 先算宽度
      const gaps = 22;
      const sizes = items.map(([key, desc]) => [this.measure(ctx, key, 18) + 22, this.measure(ctx, desc, 19)]);
      const totalW = sizes.reduce((s, [kw, dw]) => s + kw + 10 + dw, 0) + gaps * (items.length - 1);
      let x = w / 2 - totalW / 2;
      const cy = py + ph / 2;
      for (let i = 0; i < items.length; i++) {
        const [key, desc] = items[i];
        const [kw, dw] = sizes[i];
        // keycap
        rr(ctx, x, cy - 17, kw, 34, 10);
        ctx.fillStyle = 'rgba(255,247,230,0.95)'; ctx.fill();
        ctx.strokeStyle = 'rgba(11,51,85,0.9)'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.fillStyle = 'rgba(255,166,60,0.9)';
        rr(ctx, x + 3, cy + 9, kw - 6, 5, 3); ctx.fill();
        drawText(ctx, key, x + kw / 2, cy, { size: 18, family: FONT.fun, color: INK, weight: 700 });
        drawText(ctx, desc, x + kw + 10, cy, { size: 19, family: FONT.fun, color: '#fff7e6', align: 'left' });
        x += kw + 10 + dw + gaps;
      }
    }
    // 右上角按钮
    this.iconCircle(ctx, 'mute', w - 48, 46, 23, g.muted ? 'mute' : 'sound');
    this.iconCircle(ctx, 'fullscreen', w - 104, 46, 23, 'fullscreen');
    // 小星星
    for (const s of this.sparkles) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      if (tw < 0.5) continue;
      ctx.save(); ctx.globalAlpha = (tw - 0.5) * 1.6;
      starPath(ctx, s.x, s.y, 4, s.s, s.s * 0.34, t * 0.6 + s.ph); ctx.fillStyle = '#fff6a8'; ctx.fill();
      ctx.restore();
    }
    // toast
    this.drawToast(ctx);
  }
  drawLogo(ctx, cx, cy, k, t) {
    const chars = ['疯', '狂', '水', '世', '界'];
    const size = 154 * k;
    ctx.save();
    ctx.font = font(size, 400, FONT.display);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    ctx.restore();
    const gap = 2 * k;
    const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
    const startX = cx - total / 2;
    // 顶部英文缎带
    drawText(ctx, 'CRAZY WATER WORLD', cx, cy - size * 0.66, {
      size: 23 * k, family: FONT.num, weight: 700, color: '#fff7e6', stroke: INK, strokeWidth: 6, letterSpacing: 5,
    });
    // 小星星装饰
    for (const [sx, sy, s, ph] of [[-total * 0.56, -size * 0.62, 14, 0], [total * 0.57, -size * 0.66, 12, 1.4], [-total * 0.6, size * 0.28, 10, 2.2], [total * 0.6, size * 0.24, 11, 3.1]]) {
      const tw = 0.55 + 0.45 * Math.sin(t * 2.4 + ph);
      ctx.save(); ctx.globalAlpha = 0.55 + 0.45 * tw;
      starPath(ctx, cx + sx, cy + sy, 4, s * (0.85 + tw * 0.3), s * 0.34 * (0.85 + tw * 0.3), t * 0.5 + ph);
      ctx.fillStyle = '#fff6a8'; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.restore();
    }
    // 逐字
    let x = startX;
    for (let i = 0; i < chars.length; i++) {
      const cw = widths[i];
      const cxm = x + cw / 2;
      const bounce = Math.sin(t * 2.1 + i * 0.75) * 5 * k;
      const rot = Math.sin(t * 1.5 + i * 0.9) * 0.035;
      const warm = i < 2;
      ctx.save();
      ctx.translate(cxm, cy + bounce);
      ctx.rotate(rot);
      // 阴影
      ctx.save();
      ctx.translate(0, 11 * k);
      ctx.fillStyle = 'rgba(4,30,52,0.38)';
      ctx.font = font(size, 400, FONT.display);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
      // 描边（两遍：外深、内亮）
      ctx.font = font(size, 400, FONT.display);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.miterLimit = 2;
      ctx.strokeStyle = '#082c4a'; ctx.lineWidth = 21 * k;
      ctx.strokeText(chars[i], 0, 0);
      ctx.strokeStyle = '#0f456d'; ctx.lineWidth = 8 * k;
      ctx.strokeText(chars[i], 0, 0);
      // 渐变填充
      const gr = ctx.createLinearGradient(0, -size * 0.52, 0, size * 0.52);
      if (warm) {
        gr.addColorStop(0, '#fff9c9'); gr.addColorStop(0.42, '#ffe14d'); gr.addColorStop(0.78, '#ffb02e'); gr.addColorStop(1, '#ff8a2e');
      } else {
        gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#a9f8ff'); gr.addColorStop(0.82, '#3fd8f0'); gr.addColorStop(1, '#1a9fd8');
      }
      ctx.fillStyle = gr;
      ctx.fillText(chars[i], 0, 0);
      // 顶部小高光
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-cw * 0.16, -size * 0.3, cw * 0.2, size * 0.06, -0.25, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      x += cw + gap;
    }
    // 浪花下划线
    ctx.save();
    const y0 = cy + size * 0.47;
    ctx.lineCap = 'round';
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      const amp = layer === 0 ? 9 * k : 5 * k;
      const yy = y0 + layer * 12 * k;
      for (let i = 0; i <= 40; i++) {
        const f = i / 40;
        const px = cx - total * 0.55 + f * total * 1.1;
        const py = yy + Math.sin(f * 10 + t * 2.4 + layer * 1.2) * amp + Math.sin(f * 23 - t * 3) * 2.5;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = layer === 0 ? INK : '#ffffff';
      ctx.lineWidth = (layer === 0 ? 17 : 9) * k;
      ctx.globalAlpha = layer === 0 ? 0.9 : 0.95;
      ctx.stroke();
    }
    // 浪花泡泡
    for (let i = 0; i < 7; i++) {
      const f = i / 6;
      const px = cx - total * 0.54 + f * total * 1.08;
      const py = y0 - 4 * k + Math.sin(f * 9 + t * 2.8) * 6 * k;
      const r = (5 + (i % 3) * 2.5) * k;
      ctx.beginPath(); ctx.arc(px, py, r, 0, TAU);
      ctx.fillStyle = '#ffffff'; ctx.fill();
      ctx.strokeStyle = 'rgba(11,51,85,0.75)'; ctx.lineWidth = 2.2; ctx.stroke();
    }
    ctx.restore();
    // 小黄鸭坐在标题右上
    this.drawCuteDuck(ctx, cx + total * 0.53, cy - size * 0.36 + Math.sin(t * 2.6) * 5, 0.95 * k, t, -0.12);
    // 标语
    const tagY = cy + size * 0.72 + 4;
    ctx.save();
    ctx.translate(cx, tagY);
    ctx.rotate(-0.022 + Math.sin(t * 1.7) * 0.008);
    const tgText = TEXT.menu.tagline;
    const tw = this.measure(ctx, tgText, 28 * Math.max(0.92, k)) + 74;
    const th = 54;
    ctx.fillStyle = 'rgba(3,24,42,0.4)';
    rr(ctx, -tw / 2, -th / 2 + 6, tw, th, th / 2); ctx.fill();
    const gg = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
    gg.addColorStop(0, '#ffb347'); gg.addColorStop(0.5, '#ff7a45'); gg.addColorStop(1, '#f0502e');
    rr(ctx, -tw / 2, -th / 2, tw, th, th / 2);
    ctx.fillStyle = gg; ctx.fill();
    ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
    // 小星星
    starPath(ctx, -tw / 2 + 26, 0, 4, 11, 4, t * 1.2); ctx.fillStyle = '#fff6a8'; ctx.fill();
    starPath(ctx, tw / 2 - 26, 0, 4, 11, 4, -t * 1.2); ctx.fillStyle = '#fff6a8'; ctx.fill();
    drawText(ctx, tgText, 0, 1, { size: 28 * Math.max(0.92, k), family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 6 });
    ctx.restore();
  }
  drawTinyCrown(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(-s, s * 0.55); ctx.lineTo(-s * 1.12, -s * 0.5); ctx.lineTo(-s * 0.5, -s * 0.05); ctx.lineTo(0, -s * 0.75); ctx.lineTo(s * 0.5, -s * 0.05); ctx.lineTo(s * 1.12, -s * 0.5); ctx.lineTo(s, s * 0.55); ctx.closePath();
    ctx.fillStyle = '#ffd83d'; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = '#ff5f9e'; ctx.beginPath(); ctx.arc(0, 0.1, s * 0.22, 0, TAU); ctx.fill();
    ctx.restore();
  }
  drawCuteDuck(ctx, x, y, s, t, rot = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot + Math.sin(t * 2.2) * 0.05);
    ctx.scale(s, s);
    // 身体
    ctx.beginPath(); ctx.ellipse(2, 10, 24, 17, -0.05, 0, TAU);
    const bg = ctx.createLinearGradient(0, -8, 0, 28);
    bg.addColorStop(0, '#fff6a8'); bg.addColorStop(0.5, '#ffe14d'); bg.addColorStop(1, '#f5b81f');
    ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3.4; ctx.stroke();
    // 头
    ctx.beginPath(); ctx.arc(-12, -9, 15, 0, TAU); ctx.fillStyle = bg; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 3.4; ctx.stroke();
    // 嘴
    ctx.beginPath(); ctx.moveTo(-25, -8); ctx.quadraticCurveTo(-40, -7, -39, -2); ctx.quadraticCurveTo(-33, 0, -25, -2); ctx.closePath();
    ctx.fillStyle = '#ff9a3d'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.8; ctx.stroke();
    // 眼
    ctx.beginPath(); ctx.arc(-17, -13, 3.2, 0, TAU); ctx.fillStyle = '#16304d'; ctx.fill();
    ctx.beginPath(); ctx.arc(-18, -14.4, 1.2, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
    // 腮红
    ctx.beginPath(); ctx.ellipse(-21, -6, 3.4, 2.2, 0, 0, TAU); ctx.fillStyle = 'rgba(255,95,158,0.55)'; ctx.fill();
    // 翅膀
    ctx.beginPath(); ctx.moveTo(-2, 5); ctx.quadraticCurveTo(9, 1, 17, 9); ctx.quadraticCurveTo(9, 17, -2, 11); ctx.closePath();
    ctx.fillStyle = '#ffc928'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.stroke();
    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.ellipse(-15, -19, 5, 2.4, -0.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // ============================================================
  // 通用 HUD
  // ============================================================
  drawHeart(ctx, x, y, r, filled, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    heartPath(ctx, 0, 0, r * 2);
    if (filled) {
      const g = ctx.createLinearGradient(0, -r, 0, r);
      g.addColorStop(0, '#ffb3cc'); g.addColorStop(0.45, '#ff6f9d'); g.addColorStop(1, '#f53d76');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3.4; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.26, r * 0.16, -0.6, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(7,45,74,0.55)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,247,230,0.55)'; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.restore();
  }
  keycap(ctx, text, x, y, opts = {}) {
    const { size = 16, padX = 8, h = 26, bg = 'rgba(255,247,230,0.95)', fg = INK, align = 'left' } = opts;
    const w = this.measure(ctx, text, size) + padX * 2;
    let xx = x;
    if (align === 'center') xx = x - w / 2;
    else if (align === 'right') xx = x - w;
    ctx.save();
    rr(ctx, xx, y - h / 2, w, h, 8);
    ctx.fillStyle = bg; ctx.fill();
    ctx.strokeStyle = 'rgba(11,51,85,0.85)'; ctx.lineWidth = 2; ctx.stroke();
    drawText(ctx, text, xx + w / 2, y + 0.5, { size, family: FONT.fun, color: fg, weight: 700 });
    ctx.restore();
    return w;
  }
  drawHUD(ctx) {
    const g = this.g, w = g.w, h = g.h, t = g.t, p = g.player;
    const playing = g.phase === 'playing' || g.phase === 'ending';
    // ---- 左上：爱心 + 分数（心数上限随模式变化：地狱只有 2 心）----
    const heartsPop = p.heartsPopT || 0;
    const maxHearts = p.maxHearts || CFG.player.maxHearts;
    for (let i = 0; i < maxHearts; i++) {
      const filled = i < p.hearts;
      const sc = filled && i === p.hearts - 1 && heartsPop > 0 ? 1 + Math.sin(heartsPop * PI) * 0.28 : 1;
      this.drawHeart(ctx, 48 + i * 39, 46, 15, filled, sc);
    }
    // 分数
    const doubleOn = g.doubleActive() || p.doubleT > 0;
    drawText(ctx, TEXT.hud.score, 46, 92, {
      size: 21, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 5.5, align: 'left', shadow: 'rgba(4,30,52,0.35)', shadowY: 3,
    });
    if (doubleOn) {
      const lbl = p.doubleT > 0 && !g.doubleActive() ? '双倍积分' : '×2 双倍积分';
      const tw = this.measure(ctx, lbl, 16) + 22;
      const pulse = 1 + Math.sin(t * 8) * 0.04;
      ctx.save();
      ctx.translate(118 + tw / 2, 91);
      ctx.scale(pulse, pulse);
      rr(ctx, -tw / 2, -13, tw, 26, 13);
      ctx.fillStyle = '#ff5f9e'; ctx.fill();
      ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 2.5; ctx.stroke();
      drawText(ctx, lbl, 0, 0.5, { size: 16, family: FONT.fun, color: '#fff7e6' });
      ctx.restore();
    }
    const scorePop = 1 + (g.scorePopT || 0) * 0.1;
    ctx.save();
    ctx.translate(46, 140);
    ctx.scale(scorePop, scorePop);
    drawText(ctx, fmt(Math.floor(g.score)), 0, 0, {
      size: 52, family: FONT.num, weight: 700, color: '#fff7e6', stroke: INK, strokeWidth: 9,
      align: 'left', shadow: 'rgba(4,30,52,0.45)', shadowY: 5, shadowBlur: 0,
    });
    ctx.restore();

    // ---- 顶部中央：模式徽标 + 计时器 + 进度 ----
    const mode = g.modeCfg;
    const tw2 = g.timed ? 204 : 240, th2 = 62, tx = w / 2 - tw2 / 2, ty = 20;
    const lastTen = g.timed && g.phase === 'playing' && g.timeLeft <= CFG.round.lastTen && g.timeLeft > 0;
    const tScale = lastTen ? 1 + Math.max(0, Math.sin(t * 8)) * 0.06 : 1;
    // 刷怪信息每帧只算一次（getSpawnInfo 遍历敌人表）
    let spawnInfo = null;
    if (g.getSpawnInfo) {
      if (this._siFrame !== g.frames) { this._siFrame = g.frames; this._si = g.getSpawnInfo(); }
      spawnInfo = this._si;
    }
    // 模式徽标（计时器左侧）
    const modeLabel = g.mode === 'endless' && spawnInfo
      ? `无尽模式 · 刷怪×${spawnInfo.growth.toFixed(1)}`
      : mode.hudTag;
    const mbW = this.measure(ctx, modeLabel, 17) + 58;
    const mbH = 38, mbX = tx - mbW - 14, mbY = 32;
    this.panel(ctx, mbX, mbY, mbW, mbH, { r: 19, fill: 'rgba(7,45,74,0.86)', border: mode.color, bw: 2.5, shadowA: 0.25 });
    ctx.beginPath(); ctx.arc(mbX + 23, mbY + mbH / 2, 13, 0, TAU);
    ctx.fillStyle = 'rgba(3,24,42,0.45)'; ctx.fill();
    ctx.strokeStyle = mode.color; ctx.lineWidth = 1.8; ctx.stroke();
    this.drawIcon(ctx, mode.icon, mbX + 23, mbY + mbH / 2, 11, mode.color);
    drawText(ctx, modeLabel, mbX + 42, mbY + mbH / 2 + 1, {
      size: 17, family: FONT.fun, color: '#fff7e6', align: 'left', stroke: INK, strokeWidth: 4,
    });
    // 计时器面板
    this.panel(ctx, tx, ty, tw2, th2, { r: 31, fill: 'rgba(7,45,74,0.88)', border: lastTen ? '#ff6b6b' : 'rgba(255,247,230,0.92)', bw: lastTen ? 4 : 3, shadowA: 0.3 });
    ctx.save();
    ctx.translate(w / 2, ty + th2 / 2 + 1);
    ctx.scale(tScale, tScale);
    if (g.timed) {
      drawText(ctx, fmtTime(g.phase === 'countdown' ? g.roundTime : g.timeLeft), 0, 0, {
        size: 39, family: FONT.num, weight: 700, color: lastTen ? (Math.sin(t * 10) > 0 ? '#ff6b6b' : '#ffe14d') : '#fff7e6',
        stroke: INK, strokeWidth: 7,
      });
    } else {
      // 无尽模式：显示已存活时间（正计时）
      drawText(ctx, TEXT.hud.elapsed, 0, -13, { size: 13, family: FONT.fun, color: 'rgba(255,247,230,0.82)' });
      drawText(ctx, fmtTime(g.elapsed), 0, 12, {
        size: 36, family: FONT.num, weight: 700, color: '#fff7e6', stroke: INK, strokeWidth: 7,
      });
    }
    ctx.restore();
    // 时钟小点
    ctx.save(); ctx.globalAlpha = 0.9;
    for (const sx of [tx + 22, tx + tw2 - 22]) {
      ctx.beginPath(); ctx.arc(sx, ty + th2 / 2, 5, 0, TAU);
      ctx.fillStyle = lastTen ? '#ff6b6b' : (g.timed ? '#ffd83d' : mode.color); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
    // 进度条：限时=时间进度；无尽=刷怪强度
    const barW = 290, barX = w / 2 - barW / 2, barY = 94;
    rr(ctx, barX - 2, barY - 2, barW + 4, 12, 6); ctx.fillStyle = 'rgba(7,45,74,0.75)'; ctx.fill();
    const prog = g.timed ? clamp01(1 - g.timeLeft / g.roundTime) : (spawnInfo ? clamp01(spawnInfo.intensity) : 0);
    if (prog > 0.005) {
      const gg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      if (g.timed) { gg.addColorStop(0, '#5fe3ef'); gg.addColorStop(0.6, '#ffe14d'); gg.addColorStop(1, '#ff7a45'); }
      else { gg.addColorStop(0, '#5fe3ef'); gg.addColorStop(0.5, '#ffd83d'); gg.addColorStop(1, '#ff5a36'); }
      rr(ctx, barX, barY, Math.max(6, barW * prog), 8, 4); ctx.fillStyle = gg; ctx.fill();
    }
    // 进度末端小黄鸭
    const duckX = barX + barW * prog;
    ctx.save();
    ctx.translate(duckX, barY + 4 - 6 + Math.sin(t * 4) * 1.5);
    ctx.scale(0.42, 0.42);
    ctx.beginPath(); ctx.ellipse(0, 4, 24, 17, 0, 0, TAU); ctx.fillStyle = '#ffe14d'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(-12, -14, 14, 0, TAU); ctx.fillStyle = '#ffe14d'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-24, -13); ctx.lineTo(-38, -10); ctx.lineTo(-25, -5); ctx.closePath(); ctx.fillStyle = '#ff9a3d'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath(); ctx.arc(-16, -18, 3, 0, TAU); ctx.fillStyle = '#16304d'; ctx.fill();
    ctx.restore();
    // 徽标：无尽=刷怪强度（+双倍道具）；限时=最后 60 秒双倍 / 最后冲刺
    if (g.phase === 'playing' || g.phase === 'ending') {
      let label = null;
      if (!g.timed) {
        const growth = spawnInfo ? spawnInfo.growth : 1;
        label = `${TEXT.hud.spawnPower} ×${growth.toFixed(1)}`;
        if (g.doubleActive() || p.doubleT > 0) label += ' · 双倍积分';
      } else if (g.doubleActive()) {
        label = lastTen ? '最后冲刺 · 双倍积分！' : '最后60秒 · 双倍积分！';
      }
      if (label) {
        const bw2 = this.measure(ctx, label, 18) + 46;
        const pulse = 1 + Math.sin(t * 6) * 0.04;
        ctx.save();
        ctx.translate(w / 2, 128);
        ctx.scale(pulse, pulse);
        rr(ctx, -bw2 / 2, -17, bw2, 34, 17);
        const gg = ctx.createLinearGradient(-bw2 / 2, 0, bw2 / 2, 0);
        if (g.timed) { gg.addColorStop(0, '#ff5f9e'); gg.addColorStop(0.5, '#ff7a45'); gg.addColorStop(1, '#ffd83d'); }
        else { gg.addColorStop(0, '#1ec8e6'); gg.addColorStop(0.5, '#ffd83d'); gg.addColorStop(1, '#ff5a36'); }
        ctx.fillStyle = gg; ctx.fill();
        ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 3; ctx.stroke();
        drawText(ctx, label, 0, 1, { size: 18, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 4 });
        ctx.restore();
      }
    }
    // ---- 右上：暂停 / 静音 ----
    if (g.phase !== 'ending') this.iconCircle(ctx, 'pause', w - 50, 48, 23, 'pause');
    this.iconCircle(ctx, 'mute', w - 106, 48, 23, g.muted ? 'mute' : 'sound');

    // ---- 连击 ----
    if (playing && g.phase === 'playing' && g.combo >= 2) {
      const combo = g.combo;
      const mult = g.comboMultiplier();
      const pop = 1 + (g.comboPopT || 0) * 0.22;
      const tier = combo >= 50 ? 3 : combo >= 25 ? 2 : combo >= 10 ? 1 : 0;
      const col = ['#fff7e6', '#ffe14d', '#ffb347', '#ff8fb0'][tier];
      const glow = ['#ffffff', '#ffe98a', '#ffd83d', '#ff5f9e'][tier];
      const rx = w - 48, ry = 196;
      // 底板
      this.panel(ctx, w - 236, 132, 204, 168, { r: 26, fill: 'rgba(7,45,74,0.5)', border: 'rgba(255,247,230,0.22)', bw: 2, shadow: false });
      ctx.save();
      ctx.translate(rx, ry);
      // 放射底
      ctx.save();
      ctx.globalAlpha = 0.2 + tier * 0.07;
      starPath(ctx, 0, 0, 14, 78 + Math.sin(t * 5) * 4, 52, t * 0.35);
      ctx.fillStyle = glow; ctx.fill();
      ctx.restore();
      ctx.scale(pop, pop);
      drawText(ctx, '连击', 0, -48, { size: 21, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 6, align: 'right' });
      drawText(ctx, '×' + combo, 4, 0, { size: 64, family: FONT.num, weight: 700, color: col, stroke: INK, strokeWidth: 12, align: 'right', shadow: 'rgba(4,30,52,0.4)', shadowY: 5 });
      drawText(ctx, '得分倍率 ×' + mult.toFixed(1), 0, 50, { size: 19, family: FONT.fun, color: '#ffe98a', stroke: INK, strokeWidth: 5.5, align: 'right' });
      // 连击计时条
      const cw = 132;
      rr(ctx, -cw - 2, 70, cw + 4, 12, 6); ctx.fillStyle = 'rgba(7,45,74,0.75)'; ctx.fill();
      const ck = clamp01(g.comboTimer / CFG.player.comboWindow);
      if (ck > 0) { rr(ctx, -cw, 72, Math.max(5, cw * ck), 8, 4); ctx.fillStyle = tier >= 2 ? '#ff5f9e' : '#ffd83d'; ctx.fill(); }
      ctx.restore();
    }
    // ---- 底部左：道具计时 ----
    if (playing) this.drawPowerTimers(ctx);
    // ---- 底部左：巨浪 + 冲刺 ----
    this.drawWaveMeter(ctx);
    this.drawDashChip(ctx);
    // ---- 手感提示 ----
    const showHint = g.phase === 'countdown' || (g.phase === 'playing' && g.hintT < 11);
    if (showHint && g.phase !== 'ending' && !g.paused) {
      const alpha = g.phase === 'countdown' ? 1 : clamp01((11 - g.hintT) / 2) * 0.95;
      const hint = g.touchMode
        ? '左半屏拖动移动 · 右半屏按住自动喷水 · 右下按钮 冲刺 / 巨浪'
        : 'WASD 移动 · 鼠标瞄准 · 左键喷水 · 空格冲刺 · E 巨浪';
      const hw = this.measure(ctx, hint, 19) + 52;
      const hy = g.touchMode ? h - 176 : h - 136;
      ctx.save();
      ctx.globalAlpha = alpha;
      rr(ctx, w / 2 - hw / 2, hy - 19, hw, 38, 19);
      ctx.fillStyle = 'rgba(7,45,74,0.68)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,247,230,0.4)'; ctx.lineWidth = 2; ctx.stroke();
      drawText(ctx, hint, w / 2, hy, { size: 19, family: FONT.fun, color: '#fff7e6' });
      ctx.restore();
    }
    // ---- 触摸控件 ----
    if (g.touchMode && (g.phase === 'playing' || g.phase === 'countdown') && !g.paused) this.drawTouchControls(ctx);
    // ---- 暂停/结束提示 ----
    if (g.phase === 'ending') {
      // 结束演出期间隐藏大部分干扰，只留下简化 HUD
    }
  }
  drawPowerTimers(ctx) {
    const g = this.g, p = g.player, h = g.h, t = g.t;
    const items = [];
    if (p.rapidT > 0) items.push(['rapid', p.rapidT]);
    if (p.spreadT > 0) items.push(['spread', p.spreadT]);
    if (p.shieldT > 0 && p.shieldCharges > 0) items.push(['shield', p.shieldT]);
    if (p.doubleT > 0) items.push(['double', p.doubleT]);
    if (!items.length) return;
    let x = 44;
    const y = 196;
    for (const [kind, tt] of items) {
      const conf = CFG.powerups[kind];
      const label = kind === 'shield' ? `${conf.short}×${p.shieldCharges}` : conf.short;
      const timeStr = Math.ceil(tt) + 's';
      const wd = this.measure(ctx, label, 17) + this.measure(ctx, timeStr, 17) + 48;
      rr(ctx, x, y - 18, wd, 36, 18);
      ctx.fillStyle = 'rgba(7,45,74,0.82)'; ctx.fill();
      ctx.strokeStyle = conf.color; ctx.lineWidth = 2.6; ctx.stroke();
      // 色点
      ctx.beginPath(); ctx.arc(x + 18, y, 7, 0, TAU); ctx.fillStyle = conf.color; ctx.fill();
      ctx.strokeStyle = 'rgba(255,247,230,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
      drawText(ctx, label, x + 31, y + 0.5, { size: 17, family: FONT.fun, color: '#fff7e6', align: 'left' });
      drawText(ctx, timeStr, x + wd - 13, y + 0.5, { size: 17, family: FONT.num, weight: 700, color: conf.color, align: 'right' });
      x += wd + 10;
      if (x > this.g.w - 420) break;
    }
  }
  drawWaveMeter(ctx) {
    const g = this.g, h = g.h, t = g.t;
    const x = 28, y = h - 100, w = 366, hh = 78;
    const full = g.waveMeter >= 100;
    const pulse = full ? 1 + Math.sin(t * 7) * 0.025 : 1;
    ctx.save();
    ctx.translate(x + w / 2, y + hh / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-(x + w / 2), -(y + hh / 2));
    if (full) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.2 * Math.sin(t * 7);
      rr(ctx, x - 8, y - 8, w + 16, hh + 16, 34);
      ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 8; ctx.stroke();
      ctx.restore();
    }
    this.panel(ctx, x, y, w, hh, { r: 27, fill: 'rgba(7,45,74,0.86)', border: full ? '#ffe14d' : 'rgba(255,247,230,0.55)', bw: full ? 3.5 : 2.5, shadowA: 0.3 });
    // 标签
    drawText(ctx, TEXT.hud.wave, x + 22, y + 25, { size: 22, family: FONT.fun, color: '#fff7e6', align: 'left', stroke: INK, strokeWidth: 4 });
    // 键帽
    this.keycap(ctx, 'E', x + 132, y + 25, { size: 15, h: 25, padX: 9 });
    // 充能速率（每次释放后变慢）
    if (g.waveCasts > 0) {
      const mul = g.waveChargeMul();
      const atMin = mul <= ((CFG.player.waveChargeMin ?? 0.3) + 0.01);
      const lbl = `充能×${mul.toFixed(2).replace(/0$/, '')}`;
      const lw = this.measure(ctx, lbl, 14) + 16;
      rr(ctx, x + 164, y + 13, lw, 24, 12);
      ctx.fillStyle = 'rgba(3,26,44,0.6)'; ctx.fill();
      ctx.strokeStyle = atMin ? '#ff9a45' : 'rgba(255,247,230,0.35)';
      ctx.lineWidth = 1.6; ctx.stroke();
      drawText(ctx, lbl, x + 164 + lw / 2, y + 25.5, { size: 14, family: FONT.num, weight: 700, color: atMin ? '#ffb347' : 'rgba(255,247,230,0.85)' });
    }
    // 状态
    if (full) {
      const a = 0.65 + 0.35 * Math.sin(t * 8);
      drawText(ctx, TEXT.hud.waveReady, x + w - 20, y + 25, {
        size: 18, family: FONT.fun, color: `rgba(255,225,77,${a.toFixed(2)})`, align: 'right', stroke: INK, strokeWidth: 4.5,
      });
    } else {
      drawText(ctx, Math.floor(g.waveMeter) + '%', x + w - 20, y + 25, { size: 18, family: FONT.num, weight: 700, color: '#fff7e6', align: 'right' });
    }
    // 能量条
    const bx = x + 20, by = y + 44, bw = w - 40, bh = 18;
    rr(ctx, bx, by, bw, bh, 9); ctx.fillStyle = 'rgba(3,24,42,0.7)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,247,230,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
    const ratio = clamp01(g.waveMeter / 100);
    if (ratio > 0.01) {
      ctx.save();
      rr(ctx, bx + 2, by + 2, Math.max(6, (bw - 4) * ratio), bh - 4, 7); ctx.clip();
      const gg = this._grad(ctx, 'wm|' + bx + '|' + bw, bx, 0, bx + bw, 0, [[0, '#1ec8e6'], [0.45, '#5fe3ef'], [0.8, '#ffe14d'], [1, '#ff5f9e']]);
      ctx.fillStyle = gg;
      ctx.fillRect(bx, by, bw, bh);
      // 流动高光
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) {
        const px = bx + ((t * 110 + i * 120) % (bw + 80)) - 40;
        ctx.beginPath(); ctx.ellipse(px, by + 6, 26, 4, -0.2, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // 就绪流光
    if (full) {
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 9);
      rr(ctx, bx, by, bw, bh, 9); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  drawDashChip(ctx) {
    const g = this.g, h = g.h, p = g.player;
    const x = 406, y = h - 100, w = 146, hh = 78;
    const ready = p.dashCD <= 0;
    this.panel(ctx, x, y, w, hh, { r: 27, fill: 'rgba(7,45,74,0.86)', border: ready ? 'rgba(255,247,230,0.55)' : 'rgba(255,247,230,0.28)', bw: 2.5, shadowA: 0.3 });
    drawText(ctx, TEXT.hud.dash, x + 20, y + 25, { size: 21, family: FONT.fun, color: ready ? '#fff7e6' : 'rgba(255,247,230,0.6)', align: 'left' });
    this.keycap(ctx, '空格', x + 78, y + 25, { size: 14, h: 25, padX: 8, bg: ready ? 'rgba(255,247,230,0.95)' : 'rgba(255,247,230,0.5)' });
    const bx = x + 20, by = y + 44, bw = w - 40;
    rr(ctx, bx, by, bw, 14, 7); ctx.fillStyle = 'rgba(3,24,42,0.7)'; ctx.fill();
    const ratio = 1 - clamp01(p.dashCD / CFG.player.dashCooldown);
    if (ratio > 0.02) {
      rr(ctx, bx + 2, by + 2, Math.max(4, (bw - 4) * ratio), 10, 5);
      ctx.fillStyle = ready ? '#9be24a' : '#ffd83d'; ctx.fill();
    }
    if (ready) {
      const a = 0.6 + 0.4 * Math.sin(g.t * 6);
      ctx.save(); ctx.globalAlpha = a;
      drawText(ctx, '就绪', x + w - 20, y + 51, { size: 15, family: FONT.fun, color: '#c9f56b', align: 'right', stroke: INK, strokeWidth: 4 });
      ctx.restore();
    }
  }
  drawTouchControls(ctx) {
    const g = this.g, w = g.w, h = g.h, p = g.player, t = g.t;
    if (g.touch.moveId !== null) {
      // 摇杆
      ctx.save();
      ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.arc(g.touch.ox, g.touch.oy, 58, 0, TAU);
      ctx.fillStyle = 'rgba(7,45,74,0.45)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,247,230,0.8)'; ctx.lineWidth = 3; ctx.stroke();
      let dx = g.touch.x - g.touch.ox, dy = g.touch.y - g.touch.oy;
      const dl = Math.hypot(dx, dy);
      if (dl > 46) { dx = dx / dl * 46; dy = dy / dl * 46; }
      ctx.beginPath(); ctx.arc(g.touch.ox + dx, g.touch.oy + dy, 26, 0, TAU);
      ctx.fillStyle = 'rgba(255,247,230,0.92)'; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }
    // 巨浪按钮
    const wx = w - 88, wy = h - 100, wr = 46;
    this.zone('wave', wx - wr, wy - wr, wr * 2, wr * 2);
    const full = g.waveMeter >= 100;
    const hovered = g.hoverZone === 'wave';
    ctx.save();
    ctx.translate(wx, wy);
    ctx.scale(hovered ? 1.07 : 1, hovered ? 1.07 : 1);
    if (full) {
      ctx.save(); ctx.globalAlpha = 0.35 + 0.25 * Math.sin(t * 7);
      ctx.beginPath(); ctx.arc(0, 0, wr + 12, 0, TAU); ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 7; ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 4, wr, 0, TAU); ctx.fillStyle = 'rgba(3,24,42,0.4)'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, wr, 0, TAU);
    const gg = ctx.createLinearGradient(0, -wr, 0, wr);
    if (full) { gg.addColorStop(0, '#ffe98a'); gg.addColorStop(1, '#ff7a45'); } else { gg.addColorStop(0, 'rgba(20,84,120,0.92)'); gg.addColorStop(1, 'rgba(7,45,74,0.92)'); }
    ctx.fillStyle = gg; ctx.fill();
    ctx.strokeStyle = full ? '#fff7e6' : 'rgba(255,247,230,0.65)'; ctx.lineWidth = 3.5; ctx.stroke();
    // 波浪图标
    ctx.strokeStyle = full ? '#fff7e6' : 'rgba(255,247,230,0.85)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      for (let j = 0; j <= 12; j++) {
        const f = j / 12, x = -20 + f * 40, y = -8 + i * 12 + Math.sin(f * 9 + t * 4 + i) * 4;
        if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    drawText(ctx, '巨浪', 0, 24, { size: 16, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 4 });
    ctx.restore();
    // 冲刺按钮
    const dx2 = w - 196, dy2 = h - 74, dr = 34;
    this.zone('dash', dx2 - dr, dy2 - dr, dr * 2, dr * 2);
    const dready = p.dashCD <= 0;
    ctx.save();
    ctx.translate(dx2, dy2);
    ctx.scale(g.hoverZone === 'dash' ? 1.07 : 1, g.hoverZone === 'dash' ? 1.07 : 1);
    ctx.beginPath(); ctx.arc(0, 3, dr, 0, TAU); ctx.fillStyle = 'rgba(3,24,42,0.4)'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, dr, 0, TAU);
    ctx.fillStyle = dready ? 'rgba(20,84,120,0.92)' : 'rgba(7,45,74,0.72)'; ctx.fill();
    ctx.strokeStyle = dready ? 'rgba(255,247,230,0.9)' : 'rgba(255,247,230,0.4)'; ctx.lineWidth = 3; ctx.stroke();
    // 冷却环
    if (!dready) {
      ctx.beginPath(); ctx.arc(0, 0, dr - 5, -PI / 2, -PI / 2 + TAU * (1 - p.dashCD / CFG.player.dashCooldown));
      ctx.strokeStyle = '#ffd83d'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
    }
    // 冲刺箭头
    ctx.strokeStyle = dready ? '#fff7e6' : 'rgba(255,247,230,0.55)'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-8, 8); ctx.lineTo(8, -8); ctx.moveTo(-2, -8); ctx.lineTo(8, -8); ctx.lineTo(8, 2); ctx.stroke();
    drawText(ctx, '冲刺', 0, 18, { size: 13, family: FONT.fun, color: 'rgba(255,247,230,0.92)' });
    ctx.restore();
  }

  // ============================================================
  // 倒计时 / 横幅 / 大字
  // ============================================================
  drawCountdown(ctx) {
    const g = this.g, w = g.w, h = g.h, t = g.t;
    const elapsed = CFG.round.countdown - g.countdownT;
    const idx = clamp(Math.floor(elapsed / 0.6), 0, 3);
    const frac = clamp01((elapsed - idx * 0.6) / 0.6);
    const labels = TEXT.countdown;
    const label = labels[idx];
    const isGo = idx === 3;
    // 暗角 + 中心光
    const gr = ctx.createRadialGradient(w / 2, h * 0.46, 40, w / 2, h * 0.46, Math.max(w, h) * 0.62);
    gr.addColorStop(0, 'rgba(4,30,52,0.34)');
    gr.addColorStop(1, 'rgba(4,30,52,0.0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
    const inK = easeOutBack(clamp01(frac / 0.36), 2.2);
    const scale = isGo ? (0.7 + 0.3 * easeOutBack(clamp01(frac / 0.3), 2.4)) : (1.5 - 0.5 * inK + (1 - frac) * 0.12);
    const alpha = frac > 0.82 ? 1 - (frac - 0.82) / 0.18 : 1;
    ctx.save();
    ctx.translate(w / 2, h * 0.44);
    ctx.globalAlpha = alpha;
    ctx.rotate(isGo ? Math.sin(t * 6) * 0.025 : -0.04);
    ctx.scale(scale, scale);
    if (isGo) {
      // 浪起来！
      ctx.save();
      starPath(ctx, 0, 0, 16, 330, 220, t * 0.5); ctx.fillStyle = 'rgba(255,225,77,0.2)'; ctx.fill();
      ctx.restore();
      drawText(ctx, '浪起来！', 0, 0, {
        size: 132, family: FONT.display, color: '#ffe14d', stroke: '#082c4a', strokeWidth: 22,
        shadow: 'rgba(4,30,52,0.35)', shadowY: 10,
      });
      const gg = ctx.createLinearGradient(0, -60, 0, 60);
      gg.addColorStop(0, '#fff9c9'); gg.addColorStop(0.5, '#ffe14d'); gg.addColorStop(1, '#ff9a3d');
      // 渐变遮罩文字（简单叠加第二层）
      ctx.save(); ctx.globalAlpha = 0.55;
      drawText(ctx, '浪起来！', 0, -1, { size: 132, family: FONT.display, color: '#fff9c9', stroke: null });
      ctx.restore();
      drawText(ctx, g.modeCfg.countdownSub || '准备造浪 · 3 分钟巨爽局', 0, 108, { size: 30, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 7 });
    } else {
      drawText(ctx, label, 0, 0, {
        size: 230, family: FONT.num, weight: 700, color: '#fff7e6', stroke: '#082c4a', strokeWidth: 26,
        shadow: 'rgba(4,30,52,0.38)', shadowY: 12,
      });
      drawText(ctx, '准备造浪', 0, 154, { size: 34, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 8 });
    }
    ctx.restore();
    // 顶部提示（按模式）
    drawText(ctx, g.modeCfg.countdownTop || '洗白白行动 · 三分钟一局 · 巨爽巨解压', w / 2, 132, {
      size: 24, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 6, alpha: 0.95,
    });
  }
  drawBanner(ctx) {
    const g = this.g, w = g.w, b = g.banner;
    if (!b) return;
    const tone = TONE[b.tone] || TONE.gold;
    const kIn = easeOutBack(clamp01(b.t / 0.28), 2);
    const kOut = clamp01((b.dur - b.t) / 0.28);
    const alpha = Math.min(kOut, clamp01(b.t / 0.12));
    const sc = 0.7 + 0.3 * kIn;
    const tw = this.measure(ctx, b.text, 29) + 78;
    ctx.save();
    ctx.translate(w / 2, 152 + (1 - kIn) * -22);
    ctx.globalAlpha = alpha;
    ctx.scale(sc, sc);
    // 光晕
    ctx.save(); ctx.globalAlpha = 0.28 + 0.1 * Math.sin(g.t * 6);
    rr(ctx, -tw / 2 - 8, -30, tw + 16, 60, 30); ctx.fillStyle = tone.glow; ctx.fill(); ctx.restore();
    // 底板
    rr(ctx, -tw / 2, -25, tw, 50, 25);
    ctx.fillStyle = 'rgba(7,45,74,0.92)'; ctx.fill();
    ctx.strokeStyle = tone.color; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,247,230,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
    // 星星
    starPath(ctx, -tw / 2 + 27, 0, 5, 14, 6, g.t * 1.4); ctx.fillStyle = tone.color; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.stroke();
    starPath(ctx, tw / 2 - 27, 0, 5, 14, 6, -g.t * 1.4); ctx.fillStyle = tone.color; ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.4; ctx.stroke();
    drawText(ctx, b.text, 0, 1, { size: 29, family: FONT.fun, color: '#fff7e6', stroke: INK, strokeWidth: 6 });
    ctx.restore();
  }
  drawBigText(ctx) {
    const g = this.g, w = g.w, h = g.h, bt = g.bigText, t = g.t;
    if (!bt) return;
    const tone = TONE[bt.tone] || TONE.gold;
    const k = clamp01(bt.t / 0.28);
    const out = clamp01((bt.dur - bt.t) / 0.36);
    const alpha = Math.min(out, clamp01(bt.t / 0.1));
    const sc = 1.35 - 0.35 * easeOutBack(k, 2.4);
    const isWave = bt.tone === 'wave';
    const isTime = bt.tone === 'time';
    const isDied = bt.tone === 'died';
    ctx.save();
    ctx.translate(w / 2, h * 0.42);
    ctx.globalAlpha = alpha;
    // 暗底 + 背景光，保证大字在混战中可读
    const dg = ctx.createRadialGradient(0, 0, 20, 0, 0, 560);
    dg.addColorStop(0, 'rgba(4,28,48,0.62)');
    dg.addColorStop(0.5, 'rgba(4,28,48,0.36)');
    dg.addColorStop(1, 'rgba(4,28,48,0)');
    ctx.fillStyle = dg;
    ctx.beginPath(); ctx.arc(0, 0, 560, 0, TAU); ctx.fill();
    const gr = ctx.createRadialGradient(0, 0, 30, 0, 0, 480);
    gr.addColorStop(0, hexA(tone.glow, 0.34));
    gr.addColorStop(0.55, hexA(tone.color, 0.16));
    gr.addColorStop(1, hexA(tone.color, 0));
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(0, 0, 480, 0, TAU); ctx.fill();
    ctx.scale(sc, sc);
    ctx.rotate(isWave ? -0.03 + Math.sin(t * 7) * 0.012 : -0.02);
    const size = isWave || isTime ? 126 : 116;
    // 阴影 + 描边
    ctx.save();
    ctx.translate(0, 10);
    drawText(ctx, bt.text, 0, 0, { size, family: FONT.display, color: 'rgba(4,30,52,0.45)', stroke: null });
    ctx.restore();
    drawText(ctx, bt.text, 0, 0, {
      size, family: FONT.display, color: tone.color, stroke: '#082c4a', strokeWidth: 22, shadow: 'rgba(4,30,52,0.35)', shadowY: 8,
    });
    // 顶部高光层
    ctx.save();
    ctx.globalAlpha = 0.35;
    drawText(ctx, bt.text, 0, -4, { size, family: FONT.display, color: '#ffffff', stroke: null });
    ctx.restore();
    if (bt.sub) {
      const subW = this.measure(ctx, bt.sub, 38, FONT.num) + 66;
      rr(ctx, -subW / 2, size * 0.44 + 2, subW, 52, 26);
      ctx.fillStyle = '#ff7a45'; ctx.fill();
      ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      drawText(ctx, bt.sub, 0, size * 0.44 + 29, { size: 36, family: FONT.num, weight: 700, color: '#fff7e6', stroke: INK, strokeWidth: 6 });
    }
    ctx.restore();
    void isDied;
  }

  // ============================================================
  // 暂停
  // ============================================================
  drawPause(ctx) {
    const g = this.g, w = g.w, h = g.h, t = g.t;
    // 遮罩
    ctx.fillStyle = 'rgba(4,26,44,0.7)';
    ctx.fillRect(0, 0, w, h);
    const pw = 680, ph = 620, px = w / 2 - pw / 2, py = (h - ph) / 2;
    // 入场动画
    const kIn = easeOutCubic(clamp01((g.uiPauseT || 0.2) / 0.2));
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(0.94 + 0.06 * kIn, 0.94 + 0.06 * kIn);
    ctx.translate(-w / 2, -h / 2);
    this.panel(ctx, px, py, pw, ph, { r: 38, fill: 'rgba(7,41,68,0.96)', border: 'rgba(255,247,230,0.95)', bw: 4 });
    // 顶部装饰
    for (const [dx, s, ph2] of [[-1, 16, 0], [1, 13, 1.2]]) {
      starPath(ctx, w / 2 + dx * 210, py + 58, 5, s, s * 0.45, t * 0.8 + ph2);
      ctx.fillStyle = '#ffe14d'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2.6; ctx.stroke();
    }
    drawText(ctx, TEXT.pause.title, w / 2, py + 92, { size: 72, family: FONT.display, color: '#ffe14d', stroke: '#082c4a', strokeWidth: 14, shadow: 'rgba(4,30,52,0.4)', shadowY: 6 });
    drawText(ctx, TEXT.pause.sub, w / 2, py + 148, { size: 22, family: FONT.fun, color: 'rgba(255,247,230,0.88)' });
    // 模式徽标（暂停面板顶部）
    const mode = g.modeCfg;
    {
      const lbl = mode.name;
      const lw = this.measure(ctx, lbl, 18) + 56;
      ctx.save();
      ctx.translate(w / 2, py + 178);
      rr(ctx, -lw / 2, -16, lw, 32, 16);
      ctx.fillStyle = 'rgba(3,26,44,0.6)'; ctx.fill();
      ctx.strokeStyle = mode.color; ctx.lineWidth = 2.2; ctx.stroke();
      this.drawIcon(ctx, mode.icon, -lw / 2 + 20, 0, 10, mode.color);
      drawText(ctx, lbl, -lw / 2 + 36, 1, { size: 18, family: FONT.fun, color: '#fff7e6', align: 'left', stroke: INK, strokeWidth: 4 });
      ctx.restore();
    }
    // 当前数据（无尽模式显示已存活时间与刷怪强度）
    const statY = py + 218;
    const spawnInfo = g.getSpawnInfo ? g.getSpawnInfo() : null;
    const items = g.timed
      ? [['造浪值', fmt(Math.floor(g.score))], ['剩余时间', fmtTime(g.timeLeft)], ['连击', '×' + g.combo], ['超级巨浪', g.waveCasts + ' 次']]
      : [['造浪值', fmt(Math.floor(g.score))], ['已存活', fmtTime(g.elapsed)], ['连击', '×' + g.combo], [spawnInfo ? `刷怪×${spawnInfo.growth.toFixed(1)}` : '超级巨浪', spawnInfo ? `上限${spawnInfo.rate.toFixed(1)}/s` : g.waveCasts + ' 次']];
    let sx = w / 2 - 250;
    for (const [lab, val] of items) {
      rr(ctx, sx, statY - 28, 120, 56, 18);
      ctx.fillStyle = 'rgba(3,26,44,0.55)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,247,230,0.22)'; ctx.lineWidth = 1.6; ctx.stroke();
      drawText(ctx, lab, sx + 60, statY - 10, { size: 14, family: FONT.fun, color: 'rgba(255,247,230,0.7)' });
      drawText(ctx, val, sx + 60, statY + 11, { size: 23, family: FONT.num, weight: 700, color: '#fff7e6' });
      sx += 132;
    }
    // 按钮
    const bw = 360, bx = w / 2 - bw / 2;
    this.btn(ctx, 'resume', bx, py + 286, bw, 78, TEXT.pause.resume, { variant: 'primary', size: 38, icon: 'play' });
    this.btn(ctx, 'restart', bx, py + 380, bw, 64, TEXT.pause.restart, { variant: 'secondary', size: 29 });
    this.btn(ctx, 'home', bx, py + 460, bw, 58, TEXT.pause.home, { variant: 'ghost', size: 25 });
    drawText(ctx, g.modeCfg.pauseHint || TEXT.pause.hint, w / 2, py + 552, { size: 19, family: FONT.fun, color: 'rgba(255,247,230,0.82)' });
    drawText(ctx, 'Esc / P 继续 · R 重开 · Q 回首页', w / 2, py + 586, { size: 16, family: FONT.fun, color: 'rgba(255,247,230,0.55)' });
    ctx.restore();
  }

  // ============================================================
  // 结算
  // ============================================================
  drawResults(ctx) {
    const g = this.g, w = g.w, h = g.h, t = g.t, r = g.results;
    if (!r) return;
    this.zones = {};
    const rt = g.resultsT;
    // 深色遮罩
    ctx.save();
    ctx.fillStyle = 'rgba(4,26,44,0.6)';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    // 面板入场
    const kIn = easeOutQuart(clamp01(rt / 0.38));
    const pw = 900, ph = 756, px = w / 2 - pw / 2, py = 72 + (1 - kIn) * 46;
    ctx.save();
    ctx.globalAlpha = clamp01(rt / 0.2);
    // 面板
    this.panel(ctx, px, py, pw, ph, { r: 38, fill: 'rgba(7,41,68,0.955)', border: 'rgba(255,247,230,0.95)', bw: 4, shadowA: 0.5 });
    // 顶部彩带边
    ctx.save();
    rr(ctx, px + 40, py - 22, pw - 80, 46, 23);
    const hg = ctx.createLinearGradient(px, 0, px + pw, 0);
    hg.addColorStop(0, '#ff7a45'); hg.addColorStop(0.5, '#ffd83d'); hg.addColorStop(1, '#5fe3ef');
    ctx.fillStyle = hg; ctx.fill();
    ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
    drawText(ctx, r.mode === 'hell' ? '地狱结算' : r.mode === 'endless' ? '无尽结算' : (r.reason === 'time' ? '造浪结算' : '烤干结算'), w / 2, py + 1, { size: 24, family: FONT.fun, color: INK, stroke: 'rgba(255,247,230,0.6)', strokeWidth: 3 });
    ctx.restore();
    // 标题（无尽死亡 = 浪到尽头！）
    const title = r.mode === 'endless' && r.reason === 'died' ? TEXT.results.titleEndless : (r.reason === 'time' ? TEXT.results.titleTime : TEXT.results.titleDied);
    const titleColor = r.reason === 'time' ? '#ffe14d' : (r.mode === 'endless' ? '#ffd83d' : '#ff9f8a');
    drawText(ctx, title, w / 2, py + 68, {
      size: 58, family: FONT.display, color: titleColor, stroke: '#082c4a', strokeWidth: 12,
      shadow: 'rgba(4,30,52,0.4)', shadowY: 5,
    });
    // 副标（按模式）
    const subText = r.mode === 'endless'
      ? `${TEXT.results.subEndlessPrefix}${fmtTime(r.elapsed)}`
      : r.reason === 'time'
        ? (r.mode === 'hell' ? '谢幕巨浪已帮你清场 · 地狱模式' : TEXT.results.subTime)
        : (r.mode === 'hell' ? '地狱模式 · 下次记得多喝水～' : TEXT.results.subDied);
    drawText(ctx, subText, w / 2, py + 112, {
      size: 20, family: FONT.fun, color: 'rgba(255,247,230,0.85)',
    });
    // 分隔线
    ctx.strokeStyle = 'rgba(255,247,230,0.16)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 50, py + 140); ctx.lineTo(px + pw - 50, py + 140); ctx.stroke();

    // ---- 左列：评级 + 总分 ----
    const lx = px + 230;
    const medalY = py + 250;
    const stampK = clamp01((rt - 0.5) / 0.36);
    if (stampK > 0) {
      const sc = 2.4 - 1.4 * easeOutBack(stampK, 2.2);
      ctx.save();
      ctx.translate(lx, medalY);
      ctx.rotate(-0.07 + Math.sin(t * 1.8) * 0.012);
      ctx.globalAlpha = clamp01(stampK * 2);
      ctx.scale(sc, sc);
      // 放射
      starPath(ctx, 0, 0, 18, 104, 82, t * 0.3); ctx.fillStyle = 'rgba(4,30,52,0.5)'; ctx.fill();
      starPath(ctx, 0, 0, 18, 98, 78, t * 0.3);
      const mg = ctx.createRadialGradient(-24, -30, 8, 0, 0, 100);
      mg.addColorStop(0, mixHex(r.rank.color, '#ffffff', 0.65)); mg.addColorStop(0.6, r.rank.color); mg.addColorStop(1, mixHex(r.rank.color, '#7a2a10', 0.28));
      ctx.fillStyle = mg; ctx.fill();
      ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 6; ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
      // 内圈
      ctx.beginPath(); ctx.arc(0, 0, 68, 0, TAU); ctx.fillStyle = 'rgba(7,41,68,0.92)'; ctx.fill();
      ctx.strokeStyle = r.rank.color; ctx.lineWidth = 4; ctx.stroke();
      drawText(ctx, r.rank.key, 0, 2, { size: r.rank.key.length > 1 ? 70 : 86, family: FONT.num, weight: 700, color: r.rank.color, stroke: '#082c4a', strokeWidth: 10 });
      ctx.restore();
    }
    // 评级名
    const nameK = clamp01((rt - 0.72) / 0.3);
    if (nameK > 0) {
      ctx.save(); ctx.globalAlpha = nameK;
      ctx.translate(lx, py + 390 + (1 - easeOutCubic(nameK)) * 14);
      drawText(ctx, r.rank.name, 0, 0, { size: 48, family: FONT.display, color: r.rank.color, stroke: '#082c4a', strokeWidth: 9 });
      drawText(ctx, r.rank.line, 0, 42, { size: 20, family: FONT.fun, color: 'rgba(255,247,230,0.9)' });
      ctx.restore();
    }
    // 总分
    const totalK = clamp01((rt - 0.75) / 1.1);
    const shown = Math.round(r.finalScore * easeOutCubic(totalK));
    drawText(ctx, TEXT.results.total, lx, py + 472, { size: 21, family: FONT.fun, color: 'rgba(255,247,230,0.8)' });
    drawText(ctx, fmt(shown), lx, py + 526, {
      size: 64, family: FONT.num, weight: 700, color: '#fff7e6', stroke: '#082c4a', strokeWidth: 9,
      shadow: 'rgba(4,30,52,0.45)', shadowY: 5,
    });
    // 新纪录 / 历史最高
    if (r.newRecord && rt > 1.15) {
      const pk = clamp01((rt - 1.15) / 0.3);
      ctx.save();
      ctx.translate(lx + 150, py + 450);
      ctx.rotate(-0.14 + Math.sin(t * 3) * 0.02);
      ctx.scale(1.6 - 0.6 * easeOutBack(pk, 2.2), 1.6 - 0.6 * easeOutBack(pk, 2.2));
      rr(ctx, -66, -20, 132, 40, 20);
      const rg = ctx.createLinearGradient(0, -20, 0, 20);
      rg.addColorStop(0, '#fff3a6'); rg.addColorStop(0.5, '#ffd83d'); rg.addColorStop(1, '#ff9a2e');
      ctx.fillStyle = rg; ctx.fill();
      ctx.strokeStyle = '#fff7e6'; ctx.lineWidth = 3; ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      drawText(ctx, TEXT.results.newRecord, 0, 1, { size: 24, family: FONT.fun, color: INK });
      ctx.restore();
    } else if (!r.newRecord) {
      const bestLbl = r.mode === 'hell' ? '地狱最高纪录' : r.mode === 'endless' ? '无尽最高纪录' : TEXT.results.best;
      drawText(ctx, `${bestLbl} ${fmt(r.best?.score || 0)}`, lx, py + 582, { size: 19, family: FONT.fun, color: 'rgba(255,247,230,0.7)' });
    }

    // ---- 右列：分数构成 + 统计 ----
    const rx = px + 448, rw = 408;
    // 分数构成卡
    const cardY = py + 162;
    this.panel(ctx, rx, cardY, rw, 140, { r: 22, fill: 'rgba(3,26,44,0.5)', border: 'rgba(255,247,230,0.18)', bw: 2, shadow: false });
    const rows = [
      [TEXT.results.breakdown, fmt(r.score), '#fff7e6'],
      [TEXT.results.heartBonus, '+' + fmt(r.heartBonus), '#ffb3cc'],
      [TEXT.results.comboBonus, '+' + fmt(r.comboBonus), '#ffe98a'],
    ];
    rows.forEach(([lab, val, col], i) => {
      const y = cardY + 34 + i * 36;
      const a = clamp01((rt - 0.35 - i * 0.08) / 0.25);
      ctx.save(); ctx.globalAlpha = a;
      drawText(ctx, lab, rx + 26, y, { size: 20, family: FONT.fun, color: 'rgba(255,247,230,0.82)', align: 'left' });
      drawText(ctx, val, rx + rw - 26, y, { size: 23, family: FONT.num, weight: 700, color: col, align: 'right' });
      ctx.restore();
    });
    // 统计卡
    const statY = py + 320;
    this.panel(ctx, rx, statY, rw, 300, { r: 22, fill: 'rgba(3,26,44,0.5)', border: 'rgba(255,247,230,0.18)', bw: 2, shadow: false });
    const statDefs = [
      ['怪', '洗净怪物', r.kills, '只', '#ff7a45'],
      ['连', '最高连击', r.maxCombo, '连', '#ffd83d'],
      r.mode === 'endless'
        ? ['钟', '存活时间', fmtTime(r.elapsed), '', '#5fe3ef']
        : ['鸭', '小黄鸭', r.ducks, '只', '#ffe14d'],
      ['浪', '超级巨浪', r.waveCasts, '次', '#5fe3ef'],
      r.mode === 'endless' && r.ducks > 0
        ? ['鸭', '小黄鸭', r.ducks, '只', '#ffe14d']
        : ['心', '剩余爱心', r.hearts, '颗', '#ff5f9e'],
    ];
    statDefs.forEach(([badge, lab, val, unit, col], i) => {
      const y = statY + 36 + i * 51;
      const a = clamp01((rt - 0.5 - i * 0.07) / 0.28);
      ctx.save(); ctx.globalAlpha = a;
      // 徽章
      rr(ctx, rx + 22, y - 17, 34, 34, 11);
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = 'rgba(255,247,230,0.9)'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.4; ctx.stroke();
      drawText(ctx, badge, rx + 39, y + 1, { size: 18, family: FONT.fun, color: INK });
      drawText(ctx, lab, rx + 68, y, { size: 20, family: FONT.fun, color: 'rgba(255,247,230,0.88)', align: 'left' });
      drawText(ctx, String(val), rx + rw - 66, y, { size: 25, family: FONT.num, weight: 700, color: '#fff7e6', align: 'right' });
      drawText(ctx, unit, rx + rw - 26, y + 1, { size: 16, family: FONT.fun, color: 'rgba(255,247,230,0.6)', align: 'right' });
      if (i < statDefs.length - 1) {
        ctx.strokeStyle = 'rgba(255,247,230,0.09)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(rx + 24, y + 25); ctx.lineTo(rx + rw - 24, y + 25); ctx.stroke();
      }
      ctx.restore();
    });

    // ---- 按钮 ----
    const btnA = clamp01((rt - 1.0) / 0.3);
    if (btnA > 0) {
      ctx.save();
      ctx.globalAlpha = btnA;
      const by = py + ph - 128;
      const mainW = 300, sideW = 178, gap = 18;
      const totalW = mainW + sideW + sideW + gap * 2;
      let bx = w / 2 - totalW / 2;
      this.btn(ctx, 'restart', bx, by, mainW, 72, TEXT.results.again, { variant: 'primary', size: 34, icon: 'play' });
      bx += mainW + gap;
      this.btn(ctx, 'home', bx, by, sideW, 72, TEXT.results.home, { variant: 'ghost', size: 25 });
      bx += sideW + gap;
      this.btn(ctx, 'share', bx, by, sideW, 72, TEXT.results.share, { variant: 'secondary', size: 24, icon: 'share' });
      drawText(ctx, '按 R / Enter 再来一局 · Esc 回首页', w / 2, by + 94, { size: 17, family: FONT.fun, color: 'rgba(255,247,230,0.62)' });
      ctx.restore();
    }
    ctx.restore();

    // 彩带（在面板之上飘落）
    this.drawConfetti(ctx);
    // toast
    this.drawToast(ctx);
    void h;
  }
  drawConfetti(ctx) {
    for (const c of this.confetti) {
      if (c.delay > 0) continue;
      const k = clamp01(c.age / c.life);
      ctx.save();
      ctx.globalAlpha = (1 - Math.pow(k, 3));
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(1, 0.6 + 0.4 * Math.cos(c.age * 8 + c.ph));
      ctx.fillStyle = c.color;
      rr(ctx, -c.w / 2, -c.h / 2, c.w, c.h, 3); ctx.fill();
      ctx.restore();
    }
  }
  drawToast(ctx) {
    if (!this.toast) return;
    const g = this.g, w = g.w, h = g.h;
    const kIn = easeOutCubic(clamp01(this.toast.t / 0.2));
    const kOut = clamp01((this.toast.dur - this.toast.t) / 0.25);
    const a = Math.min(kIn, kOut);
    const tw = this.measure(ctx, this.toast.text, 22) + 64;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(w / 2, h - 46 + (1 - kIn) * 16);
    rr(ctx, -tw / 2, -24, tw, 48, 24);
    ctx.fillStyle = 'rgba(7,45,74,0.96)'; ctx.fill();
    ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 3; ctx.stroke();
    drawText(ctx, this.toast.text, 0, 1, { size: 22, family: FONT.fun, color: '#fff7e6' });
    ctx.restore();
  }

  // ============================================================
  // 总入口
  // ============================================================
  draw(ctx) {
    const g = this.g;
    if (g.phase === 'menu') { this.drawMenu(ctx); return; }
    if (g.phase === 'results') { this.drawResults(ctx); return; }
    this.zones = {};
    this.drawHUD(ctx);
    if (g.banner && !g.paused) this.drawBanner(ctx);
    if (g.bigText && !g.paused) this.drawBigText(ctx);
    if (g.phase === 'countdown' && !g.paused) this.drawCountdown(ctx);
    if (g.paused) this.drawPause(ctx);
    this.drawToast(ctx);
  }
  drawWaterWorldOverlay(ctx) { /* 预留给需要屏幕空间覆盖的场景 */ }
}
