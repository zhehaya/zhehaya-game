/**
 * scenery-core.js — 场景美术底层工具：调色板、随机、路径/贴纸绘制、预渲染纹理。
 * 仅被 scenery.js / scenery-props.js / scenery-menu.js 使用；不对外导出任何游戏逻辑。
 */

export const TAU = Math.PI * 2;
export const INK = '#0b3355';
export const INK_DEEP = '#07294a';
export const INK_SOFT = '#123f63';
export const TEX = 2; // 道具贴图预渲染倍率（逻辑 px → 贴图像素）

export const PAL = {
  ink: INK,
  inkDeep: INK_DEEP,
  inkSoft: INK_SOFT,
  white: '#ffffff',
  foam: '#e8ffff',
  cream: '#fff7e6',
  yellow: '#ffd83d',
  yellowHi: '#fff3a0',
  yellowSh: '#f7a81f',
  orange: '#ff9a2e',
  orangeDeep: '#ef6a1c',
  coral: '#ff7a45',
  coralDeep: '#e8502a',
  red: '#ff5a36',
  redDeep: '#d93a22',
  pink: '#ff5f9e',
  pinkHi: '#ffa6c9',
  pinkDeep: '#e33f7e',
  hot: '#ff3f86',
  lime: '#9be24a',
  limeHi: '#d6fb8a',
  limeDeep: '#5fae2a',
  green: '#3fbf6a',
  greenDeep: '#248c53',
  teal: '#19c6cb',
  tealDeep: '#0a97a8',
  sky: '#7fe9f5',
  sand: '#f6d28a',
  sandHi: '#ffeab8',
  sandDeep: '#e8b25c',
  sandWet: '#d99b46',
  waterDeep: '#073c5c',
  waterMid: '#0a6e9c',
  aqua: '#12a7cf',
  aquaHi: '#1ec8e6',
  light: '#5fe3ef',
  pale: '#9af4f2',
  wood: '#c97a4a',
  woodHi: '#eaa06a',
  woodDeep: '#8a4a2a',
  brown: '#a05d34',
  purple: '#8a6cf0',
  purpleDeep: '#5b3fd6',
  blue: '#3f8cff',
  blueDeep: '#2463d8',
};

/* ---------------------------------------------------------------- random */

export function makeRng(seed = 1) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const rr = (rng, a, b) => a + (b - a) * rng();

/* ---------------------------------------------------------------- canvas */

export function makeCanvas(w, h, scale = 1) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * scale));
  c.height = Math.max(1, Math.ceil(h * scale));
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  return { canvas: c, ctx, w, h, scale };
}

/**
 * 生成一张以 (ax, ay) 为锚点的预渲染贴图：painter(ctx) 在「锚点为原点」的逻辑坐标里作画。
 * 返回 { canvas, w, h, ax, ay, scale }，用 blit() 贴到世界坐标。
 */
export function makeSprite(w, h, ax, ay, painter, scale = TEX) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w * scale));
  c.height = Math.max(1, Math.ceil(h * scale));
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(ax, ay);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  painter(ctx);
  return { canvas: c, w, h, ax, ay, scale };
}

/** 在世界坐标 (x,y) 画出以锚点对齐的贴图，可旋转/缩放/透明。 */
export function blit(ctx, sp, x, y, rot = 0, scale = 1, alpha = 1) {
  if (alpha <= 0) return;
  const ga = ctx.globalAlpha;
  if (rot || scale !== 1 || alpha !== 1) {
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    if (scale !== 1) ctx.scale(scale, scale);
    if (alpha !== 1) ctx.globalAlpha = ga * alpha;
    ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
    ctx.restore();
  } else {
    ctx.drawImage(sp.canvas, x - sp.ax, y - sp.ay, sp.w, sp.h);
  }
}

/* ---------------------------------------------------------------- paths */

export function roundRectPath(ctx, x, y, w, h, r) {
  const q = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

export function ellipsePath(ctx, cx, cy, rx, ry, rot = 0) {
  ctx.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), rot, 0, TAU);
}

/** 经过所有点的平滑闭合/开放样条（Catmull-Rom → 三次贝塞尔）。 */
export function smoothPath(ctx, pts, closed = true, tension = 0.5) {
  const n = pts.length;
  if (n < 2) return;
  const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[clamp(i, 0, n - 1)]);
  ctx.moveTo(pts[0][0], pts[0][1]);
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const k = tension / 3;
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) * k,
      p1[1] + (p2[1] - p0[1]) * k,
      p2[0] - (p3[0] - p1[0]) * k,
      p2[1] - (p3[1] - p1[1]) * k,
      p2[0],
      p2[1]
    );
  }
  if (closed) ctx.closePath();
}

export function starPath(ctx, cx, cy, R, r = R * 0.45, points = 5, rot = -Math.PI / 2) {
  const n = points * 2;
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    const rad = i % 2 === 0 ? R : r;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function heartPath(ctx, cx, cy, s, rot = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.scale(s / 16, s / 16);
  ctx.moveTo(0, 6);
  ctx.bezierCurveTo(-14, -4, -9, -16, 0, -8);
  ctx.bezierCurveTo(9, -16, 14, -4, 0, 6);
  ctx.closePath();
  ctx.restore();
}

/* ---------------------------------------------------------------- paint */

export function lin(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

export function rad(ctx, x0, y0, r0, x1, y1, r1, stops) {
  const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

/** 单路径填充（自动 beginPath）。 */
export function fillPath(ctx, p, fill, alpha = 1) {
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.beginPath();
  p(ctx);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
}

/** 单路径描边（自动 beginPath）。 */
export function strokePath(ctx, p, color, lw, alpha = 1) {
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  ctx.beginPath();
  p(ctx);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

/**
 * 贴纸式「先画墨线轮廓、再填色」：
 * parts: [{ p(ctx), fill }]；先对全部 part 以 INK 描粗边（2×lw）再填色，
 * 于是多个形状的并集只留一圈干净的外轮廓，重叠处不会出现内部墨线。
 */
export function sticker(ctx, lw, parts, detail) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 2;
  for (const part of parts) {
    ctx.beginPath();
    part.p(ctx);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  for (const part of parts) {
    ctx.save();
    ctx.beginPath();
    part.p(ctx);
    ctx.fillStyle = typeof part.fill === 'function' ? part.fill(ctx) : part.fill;
    ctx.fill();
    ctx.restore();
  }
  if (detail) detail(ctx);
}

/** 在一个路径内部做裁切后作画（用于高光/阴影叠加）。 */
export function clipTo(ctx, p, fn) {
  ctx.save();
  ctx.beginPath();
  p(ctx);
  ctx.clip();
  fn(ctx);
  ctx.restore();
}

/** 左上角白色高光（椭圆光斑）。 */
export function gloss(ctx, x, y, rx, ry, rot = -0.5, alpha = 0.7, color = '#ffffff') {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 圆润的「贴纸高光」：一条弧形亮带 + 一个小圆点。 */
export function shineArc(ctx, cx, cy, rx, ry, a0, a1, lw, alpha = 0.55) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, a0, a1);
  ctx.stroke();
  ctx.restore();
}

/* ---------------------------------------------------------------- fx sprites */

/** 四芒星闪光贴图（预渲染，避免每帧路径/阴影）。 */
export function makeSparkleSprite(size = 96, color = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const R = size * 0.46;
  const cx = size / 2;
  // 柔光晕
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, R);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.35, 'rgba(210,255,255,0.35)');
  g.addColorStop(1, 'rgba(190,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // 四芒星
  ctx.fillStyle = color;
  ctx.beginPath();
  const pts = [
    [0, 0.24],
    [0.1, 0.1],
    [0.24, 0],
    [0.1, -0.1],
    [0, -0.24],
    [-0.1, -0.1],
    [-0.24, 0],
    [-0.1, 0.1],
  ];
  ctx.moveTo(cx + pts[0][0] * R * 2, cx + pts[0][1] * R * 2);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(cx + pts[i][0] * R * 2, cx + pts[i][1] * R * 2);
  ctx.closePath();
  ctx.fill();
  return c;
}

/** 泡沫小泡贴图（空心高光泡）。 */
export function makeBubbleSprite(size = 48) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const r = size * 0.36;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = size * 0.055;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(160,246,255,0.75)';
  ctx.lineWidth = size * 0.05;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0.35, 1.7);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(cx - r * 0.36, cx - r * 0.4, r * 0.3, r * 0.17, -0.7, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.arc(cx + r * 0.34, cx + r * 0.38, r * 0.1, 0, TAU);
  ctx.fill();
  return c;
}

/** 白色小泡沫团贴图（用于浮岛底座气泡、边界浪花）。 */
export function makeFoamBlobSprite(size = 96, seed = 3) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  // 柔和的青色投影，让白泡沫在亮水面上仍然可读
  const g = ctx.createRadialGradient(cx, cy + size * 0.08, 0, cx, cy + size * 0.08, size * 0.46);
  g.addColorStop(0, 'rgba(7,60,92,0.28)');
  g.addColorStop(0.7, 'rgba(7,60,92,0.10)');
  g.addColorStop(1, 'rgba(7,60,92,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // 一串圆泡
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rng() * 0.5;
    const d = size * (0.08 + rng() * 0.2);
    const r = size * (0.07 + rng() * 0.09);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.98)' : 'rgba(226,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d * 1.4, cy + Math.sin(a) * d * 0.75, r, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, size * 0.2, size * 0.11, 0, 0, TAU);
  ctx.fill();
  return c;
}

/* ---------------------------------------------------------------- water tiles */

function wrapDraw(ctx, size, fn) {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      ctx.save();
      ctx.translate(dx * size, dy * size);
      fn();
      ctx.restore();
    }
  }
}

/** 世界水面底纹：可无缝平铺的亮青果冻水（柔光斑 + 水纹 + 小泡沫）。 */
export function makeBaseWaterTile(size = 512, seed = 7) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#21c8e5';
  ctx.fillRect(0, 0, size, size);

  // 大块柔光 jelly 斑
  for (let i = 0; i < 12; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = rr(rng, 90, 180);
    const light = rng() > 0.4;
    const col = light ? 'rgba(150,248,252,0.36)' : 'rgba(12,156,202,0.20)';
    wrapDraw(ctx, size, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }

  // 弧形水纹（亮/暗）
  for (let i = 0; i < 34; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = rr(rng, 22, 70);
    const h = rr(rng, 5, 12);
    const light = rng() > 0.35;
    const col = light ? `rgba(200,253,255,${rr(rng, 0.22, 0.46).toFixed(2)})` : `rgba(8,118,160,${rr(rng, 0.1, 0.2).toFixed(2)})`;
    wrapDraw(ctx, size, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rr(rng, -0.28, 0.28));
      ctx.strokeStyle = col;
      ctx.lineWidth = rr(rng, 2.2, 4.6);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.quadraticCurveTo(0, -h, w, 0);
      ctx.stroke();
      ctx.restore();
    });
  }

  // 细碎闪光点 + 小泡
  for (let i = 0; i < 26; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = rr(rng, 1.2, 3.2);
    ctx.fillStyle = `rgba(255,255,255,${rr(rng, 0.28, 0.7).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  return c;
}

/** 深水底纹：世界边界外的远海（暗青蓝 + 波纹）。 */
export function makeDeepWaterTile(size = 512, seed = 19) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0a5b86';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 10; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = rr(rng, 100, 210);
    const light = rng() > 0.4;
    const col = light ? 'rgba(30,140,180,0.38)' : 'rgba(5,58,92,0.5)';
    wrapDraw(ctx, size, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 26; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = rr(rng, 26, 84);
    const h = rr(rng, 6, 14);
    const col = rng() > 0.45 ? `rgba(86,200,226,${rr(rng, 0.2, 0.4).toFixed(2)})` : `rgba(3,40,68,${rr(rng, 0.25, 0.45).toFixed(2)})`;
    wrapDraw(ctx, size, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rr(rng, -0.22, 0.22));
      ctx.strokeStyle = col;
      ctx.lineWidth = rr(rng, 2.4, 5);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.quadraticCurveTo(0, -h, w, 0);
      ctx.stroke();
      ctx.restore();
    });
  }
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = `rgba(190,245,255,${rr(rng, 0.15, 0.5).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(rng() * size, rng() * size, rr(rng, 1, 2.6), 0, TAU);
    ctx.fill();
  }
  return c;
}

/**
 * 焦散网纹：对每个像素求最近两个种子点的距离差，等距脊线即 Voronoi 边；
 * 用周期正弦扭曲坐标 → 无缝、有机的波光网络。逐像素生成一次，之后作为 pattern 平铺。
 */
export function makeCausticTile(size = 768, seed = 31, opts = {}) {
  const { count = 16, width = 16, alpha = 0.62, color = [206, 255, 255], warp = 26, sharp = 2.2 } = opts;
  const rng = makeRng(seed);
  const pts = [];
  // 抖动网格，避免过近的点
  const g = Math.ceil(Math.sqrt(count));
  for (let gy = 0; gy < g; gy++) {
    for (let gx = 0; gx < g; gx++) {
      if (pts.length >= count) break;
      pts.push([(gx + 0.2 + rng() * 0.6) * (size / g), (gy + 0.2 + rng() * 0.6) * (size / g)]);
    }
  }
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const k1 = TAU * 2 / size;
  const k2 = TAU * 4 / size;
  const ph1 = rng() * TAU;
  const ph2 = rng() * TAU;
  const ph3 = rng() * TAU;
  let idx = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wx = x + warp * Math.sin(k1 * y + ph1) + warp * 0.42 * Math.sin(k2 * y + ph2);
      const wy = y + warp * Math.sin(k1 * x + ph1 + 1.1) + warp * 0.42 * Math.sin(k2 * x + ph3);
      let d1 = 1e9;
      let d2 = 1e9;
      for (let i = 0; i < pts.length; i++) {
        let dx = Math.abs(wx - pts[i][0]);
        let dy = Math.abs(wy - pts[i][1]);
        if (dx > size / 2) dx = size - dx;
        if (dy > size / 2) dy = size - dy;
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
        } else if (d < d2) d2 = d;
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      let v = 1 - edge / width;
      if (v > 0) {
        v = Math.pow(v, sharp);
      } else v = 0;
      // 低频明暗调制，让焦散有聚散
      const mod = 0.62 + 0.38 * Math.sin(x * k1 * 0.75 + y * k1 * 0.5 + ph2);
      const a = v * alpha * mod;
      data[idx++] = color[0];
      data[idx++] = color[1];
      data[idx++] = color[2];
      data[idx++] = Math.min(255, (a * 255) | 0);
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** 水面上的「果冻高光带」：可平铺的斜向亮纹（比焦散更慢、更柔和）。 */
export function makeGlowTile(size = 512, seed = 47) {
  const rng = makeRng(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 12; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = rr(rng, 60, 150);
    const h = rr(rng, 14, 34);
    const a = rr(rng, 0.1, 0.26);
    wrapDraw(ctx, size, () => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, w);
      g.addColorStop(0, `rgba(240,255,255,${a.toFixed(2)})`);
      g.addColorStop(1, 'rgba(240,255,255,0)');
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, h / w);
      ctx.translate(-x, -y);
      ctx.fillStyle = g;
      ctx.fillRect(x - w, y - w, w * 2, w * 2);
      ctx.restore();
    });
  }
  return c;
}

/** 给预渲染贴图加柔和投影（在贴图绘制阶段调用）。 */
export function paintShadow(ctx, cx, cy, rx, ry, alpha = 0.3, color = '7,48,28') {
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
  g.addColorStop(0, `rgba(${color},${alpha})`);
  g.addColorStop(0.62, `rgba(${color},${alpha * 0.62})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * 浮岛底部的白色泡沫环（预渲染进道具贴图）：
 * 外层青色水影 + 多层不规则白泡 + 小水珠。cx, cy 为水线中心，rx/ry 为椭圆半径。
 */
export function paintFoamRing(ctx, cx, cy, rx, ry, seed = 1, opts = {}) {
  const rng = makeRng(seed);
  const { ink = true, bubbles = 16 } = opts;
  const lobe = (a, k, amp) => 1 + Math.sin(a * k + seed) * amp;
  // 水下青色软影
  paintShadow(ctx, cx, cy + ry * 0.25, rx * 1.12, ry * 1.25, 0.34, '4,58,88');
  if (ink) {
    // 用深青描出泡沫外轮廓，让泡沫在亮水面上依然清晰（不是墨线，是水色）
    ctx.save();
    ctx.strokeStyle = 'rgba(9,104,140,0.42)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.02, ry * 1.04, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  // 多层白泡环
  const rings = [
    [1.02, 0.98, 'rgba(214,253,255,0.92)', 15],
    [0.96, 0.9, 'rgba(255,255,255,0.98)', 17],
    [0.86, 0.78, 'rgba(232,255,255,0.9)', 12],
  ];
  for (const [kx, ky, col, lw] of rings) {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const steps = 48;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * TAU;
      const m = lobe(a, 3, 0.045) * lobe(a, 5, 0.03);
      const x = cx + Math.cos(a) * rx * kx * m;
      const y = cy + Math.sin(a) * ry * ky * m;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
  // 泡沫团 + 水珠
  for (let i = 0; i < bubbles; i++) {
    const a = (i / bubbles) * TAU + rng() * 0.4;
    const m = rr(rng, 0.9, 1.07);
    const x = cx + Math.cos(a) * rx * m;
    const y = cy + Math.sin(a) * ry * m * 0.98;
    const r = rr(rng, 5, 12);
    ctx.fillStyle = rng() > 0.3 ? 'rgba(255,255,255,0.97)' : 'rgba(214,253,255,0.95)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    if (r > 8.5) {
      ctx.fillStyle = 'rgba(160,240,250,0.8)';
      ctx.beginPath();
      ctx.arc(x + r * 0.25, y + r * 0.3, r * 0.36, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,1)';
      ctx.beginPath();
      ctx.arc(x - r * 0.32, y - r * 0.36, r * 0.3, 0, TAU);
      ctx.fill();
    }
  }
  // 零散小水珠
  for (let i = 0; i < 10; i++) {
    const a = rng() * TAU;
    const m = rr(rng, 1.06, 1.22);
    ctx.fillStyle = `rgba(255,255,255,${rr(rng, 0.55, 0.95).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m * 0.9, rr(rng, 2.5, 5.5), 0, TAU);
    ctx.fill();
  }
}

/** 小水花（贴图内用）：一簇水滴。 */
export function paintSplash(ctx, cx, cy, r, seed = 2, color = '#ffffff', ink = false) {
  const rng = makeRng(seed);
  const drops = [];
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + rr(rng, -1.15, 1.15);
    const d = r * rr(rng, 0.55, 1.25);
    drops.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.85, rr(rng, r * 0.14, r * 0.3)]);
  }
  if (ink) {
    ctx.fillStyle = INK;
    for (const [x, y, rr_] of drops) {
      ctx.beginPath();
      ctx.arc(x, y, rr_ + 3, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.9 + 3, r * 0.4 + 3, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = color;
  for (const [x, y, rr_] of drops) {
    ctx.beginPath();
    ctx.arc(x, y, rr_, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.9, r * 0.4, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#c9f8ff';
  for (const [x, y, rr_] of drops.slice(0, 5)) {
    ctx.beginPath();
    ctx.arc(x + rr_ * 0.25, y + rr_ * 0.3, rr_ * 0.35, 0, TAU);
    ctx.fill();
  }
}

/** 圆头胶囊路径（用于胳膊、浮条、滑道边等）。 */
export function capsulePath(ctx, x0, y0, x1, y1, r) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  ctx.moveTo(x0 + nx * r, y0 + ny * r);
  ctx.lineTo(x1 + nx * r, y1 + ny * r);
  ctx.arc(x1, y1, r, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
  ctx.lineTo(x0 - nx * r, y0 - ny * r);
  ctx.arc(x0, y0, r, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
  ctx.closePath();
}
