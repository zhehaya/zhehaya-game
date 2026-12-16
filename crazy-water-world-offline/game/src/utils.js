// 通用数学 / 缓动 / 绘制小工具

export const TAU = Math.PI * 2;
export const PI = Math.PI;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (b === a ? 0 : (v - a) / (b - a));
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// 视觉/默认随机（粒子、UI、场景等；不参与模拟，不影响可复现性）
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const randSign = () => (Math.random() < 0.5 ? -1 : 1);
export const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;

// 模拟随机（游戏逻辑专用；Agent API 可用 seed 注入可复现序列）
// 与视觉随机分离：粒子/UI/场景的随机不会消耗模拟随机流。
let _gameRandom = Math.random;
export function setGameRandom(fn) {
  _gameRandom = typeof fn === 'function' ? fn : Math.random;
}
let _gameRandomCalls = 0;
export function gameRandom() { _gameRandomCalls++; return _gameRandom(); }
export function getGameRandomCalls() { return _gameRandomCalls; }
export const grand = (a = 1, b) => (b === undefined ? gameRandom() * a : a + gameRandom() * (b - a));
export const grandInt = (a, b) => Math.floor(grand(a, b + 1));
export const gchance = (p) => _gameRandom() < p;
export const gchoice = (arr) => arr[Math.floor(_gameRandom() * arr.length)];
export const shuffle = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export const dist2 = (x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1;
  return dx * dx + dy * dy;
};
export const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);
export const angle = (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1);
export const angleDiff = (a, b) => {
  let d = (b - a) % TAU;
  if (d > PI) d -= TAU;
  if (d < -PI) d += TAU;
  return d;
};

// 点到线段最近点
export function closestOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 1e-6 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = clamp01(t);
  const x = x1 + dx * t, y = y1 + dy * t;
  return { x, y, t, d: Math.hypot(px - x, py - y) };
}

// 缓动
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp01(t), 3);
export const easeOutQuart = (t) => 1 - Math.pow(1 - clamp01(t), 4);
export const easeInCubic = (t) => Math.pow(clamp01(t), 3);
export const easeInOutCubic = (t) => {
  t = clamp01(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const easeOutBack = (t, s = 1.7) => {
  t = clamp01(t);
  return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
};
export const easeOutElastic = (t) => {
  t = clamp01(t);
  if (t === 0 || t === 1) return t;
  return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1;
};
export const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// 数字/文本
export function fmt(n) {
  const v = Math.round(n);
  const s = Math.abs(v).toString();
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 === 0) out += ',';
    out += s[i];
  }
  return (v < 0 ? '-' : '') + out;
}
export function pad2(n) {
  n = Math.max(0, Math.floor(n));
  return n < 10 ? '0' + n : '' + n;
}
export function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
}

// 可复现随机
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 颜色
export function hexA(hex, alpha) {
  if (hex.startsWith('rgb')) return hex;
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
export function mixHex(a, b, t) {
  const pa = parseHex(a), pb = parseHex(b);
  const r = Math.round(lerp(pa[0], pb[0], t)), g = Math.round(lerp(pa[1], pb[1], t)), bl = Math.round(lerp(pa[2], pb[2], t));
  return `rgb(${r},${g},${bl})`;
}
function parseHex(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

// 字体栈
export const FONT = {
  fun: '"ZCOOL KuaiLe", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif',
  display: '"ZCOOL QingKe HuangYou", "ZCOOL KuaiLe", "Microsoft YaHei", "PingFang SC", sans-serif',
  num: '"Fredoka", "ZCOOL KuaiLe", "Microsoft YaHei", "PingFang SC", sans-serif',
};
export function font(size, weight = 700, family = FONT.num) {
  return `${weight} ${size}px ${family}`;
}

// ---- Canvas 绘制辅助 ----
export function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function starPath(ctx, cx, cy, spikes, outer, inner, rot = -PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = rot + (i * PI) / spikes;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function heartPath(ctx, cx, cy, size) {
  const s = size / 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.92);
  ctx.bezierCurveTo(cx - s * 1.35, cy + s * 0.12, cx - s * 1.12, cy - s * 0.98, cx - s * 0.42, cy - s * 0.9);
  ctx.bezierCurveTo(cx - s * 0.12, cy - s * 0.86, cx, cy - s * 0.62, cx, cy - s * 0.52);
  ctx.bezierCurveTo(cx, cy - s * 0.62, cx + s * 0.12, cy - s * 0.86, cx + s * 0.42, cy - s * 0.9);
  ctx.bezierCurveTo(cx + s * 1.12, cy - s * 0.98, cx + s * 1.35, cy + s * 0.12, cx, cy + s * 0.92);
  ctx.closePath();
}

/**
 * 带描边/阴影的文字绘制。
 */
export function drawText(ctx, str, x, y, opts = {}) {
  const {
    size = 24, weight = 700, family = FONT.fun, color = '#fff', stroke = null,
    strokeWidth = 0, align = 'center', baseline = 'middle', alpha = 1,
    shadow = null, shadowX = 0, shadowY = 3, shadowBlur = 0,
    rotate = 0, scale = 1, letterSpacing = 0, maxWidth = undefined,
  } = opts;
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rotate) ctx.rotate(rotate);
  if (scale !== 1) ctx.scale(scale, scale);
  ctx.font = font(size, weight, family);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  if (letterSpacing) {
    try { ctx.letterSpacing = letterSpacing + 'px'; } catch (e) { /* ignore */ }
  }
  if (shadow) {
    ctx.save();
    ctx.fillStyle = shadow;
    ctx.shadowColor = shadow;
    ctx.shadowBlur = shadowBlur;
    ctx.fillText(str, shadowX, shadowY, maxWidth);
    ctx.restore();
  }
  if (stroke && strokeWidth > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = strokeWidth;
    ctx.strokeText(str, 0, 0, maxWidth);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, 0, 0, maxWidth);
  ctx.restore();
}

// 画一段圆角胶囊
export function pill(ctx, x, y, w, h, r = h / 2) {
  rr(ctx, x, y, w, h, r);
}

// 五行/随机小工具：权重抽取
export function weightedPick(weights, rng = Math.random) {
  const entries = Object.entries(weights);
  let total = 0;
  for (const [, w] of entries) total += w;
  let r = rng() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[entries.length - 1][0];
}
// 模拟随机版权重抽取（Agent seed 可复现）
export function gweightedPick(weights) {
  return weightedPick(weights, _gameRandom);
}

// 让数字变大变小的弹性
export function popScale(t, dur = 0.25) {
  if (t >= dur) return 1;
  const k = t / dur;
  return 1 + Math.sin(k * Math.PI) * 0.35 * (1 - k);
}
