/**
 * scenery-menu.js — 首页海报主视觉（drawMenuScene 的实现）。
 *
 * 构图（逻辑高度 900）：
 *   y 0–336    天空：渐变 + 太阳/光芒 + 云 + 海鸥 + 彩旗 + 远处小岛；中央留标题区（约 y 80–330）
 *   y 336–900  泻湖：果冻海面 + 焦散 + 阳光倒影 + 浪花
 *   左侧大墨镜小黄鸭（约 0.16w），右侧彩色滑梯塔岛（约 0.83w），右下棕榈沙岛
 *   中下部：火烈鸟/甜甜圈/独角兽/沙滩球 + 小黄鸭队列；中央 y 540–660 留给按钮
 *
 * 宽度 1200–2100 自适应；全部元素由 t 驱动（云/海鸥/太阳光芒/水纹/浮具/鸭群）。
 */
import {
  PAL, INK, TAU, clamp, makeRng, rr,
  makeCanvas, roundRectPath,
} from './scenery-core.js';

const HOR = 336; // 海平线 y

/* 太阳位置/云/彩旗等按宽度自适应；返回全部布局常量 */
function makeLayout(w, S) {
  const narrow = w < 1420;
  const wide = w >= 1500;
  const duckS = narrow ? 0.9 : 1.0;
  const duckX = narrow ? 228 : clamp(w * 0.17, 272, 372);
  const duckY = narrow ? 678 : 662;
  const slideS = narrow ? 0.9 : 1.0;
  const slideX = narrow ? w - 268 : w - 292;
  const slideY = 746;
  const islandS = narrow ? 0.72 : 0.84;
  const islandX = w - (narrow ? 110 : 128);
  const islandY = 868;
  const tikiOn = wide;
  const tikiX = clamp(w * 0.075, 118, 160);
  const tikiY = 582;
  const tikiS = 0.84;
  const sunX = w - (narrow ? 112 : 148);
  const sunY = narrow ? 96 : 104;

  const clouds = [
    { sp: S.cloudA, x: narrow ? 118 : clamp(w * 0.085, 125, 180), y: 150, s: narrow ? 0.6 : 0.76, ph: 0.2, a: 0.97 },
    { sp: S.cloudB, x: w - (narrow ? 84 : 118), y: 240, s: narrow ? 0.48 : 0.62, ph: 2.1, a: 0.95 },
    { sp: S.cloudB, x: w * 0.29, y: 44, s: 0.34, ph: 4.0, a: 0.8 },
  ];
  const gulls = [
    { sp: 'gullA', x: w * 0.155, y: 172, s: 0.9, ph: 0.2 },
    { sp: 'gullB', x: w * 0.196, y: 128, s: 0.85, ph: 1.6 },
    { sp: 'gullA', x: w * 0.848, y: 182, s: 0.82, ph: 2.7 },
    { sp: 'gullB', x: w * 0.806, y: 136, s: 0.78, ph: 3.9 },
  ];
  const buntingL = { x: narrow ? 122 : 148, y: -10, s: narrow ? 0.82 : 0.9, rot: 0.07 };
  const buntingR = { x: w - (narrow ? 122 : 148), y: -8, s: narrow ? 0.82 : 0.9, rot: -0.07 };

  // 远景小岛（海平线上，避开中央标题）
  const islands = [
    { sp: 'distIslandA', x: w * 0.085, y: HOR + 12, s: 0.92, flip: 1 },
    { sp: 'distIslandB', x: w * 0.925, y: HOR + 14, s: 0.86, flip: -1 },
    { sp: 'distIslandB', x: w * 0.245, y: HOR + 10, s: 0.5, flip: 1 },
    { sp: 'distIslandA', x: w * 0.745, y: HOR + 12, s: 0.5, flip: -1 },
  ];
  const boat = { x: w * 0.72, y: HOR + 26, s: 0.6, ph: 0.4 };

  // 浮具（避开中央按钮区、尽量落在两侧/底部）
  const floats = [
    { key: 'beachball', x: w * 0.585, y: 736, s: 0.95, bob: 4, rotAmp: 0.2, ph: 1.5, draw: 1 },
    { key: 'flamingo', x: w * 0.335 + (narrow ? 4 : 0), y: 816, s: narrow ? 0.92 : 1.02, bob: 5, rotAmp: 0.035, ph: 0.3 },
    { key: 'donut', x: w * 0.73, y: 842, s: 0.96, bob: 5, rotAmp: 0.04, ph: 1.8 },
    { key: 'noodle', x: w * 0.205, y: 878, s: 0.9, bob: 4, rotAmp: 0.035, ph: 2.4 },
  ];
  const unicorn = { x: narrow ? 102 : clamp(w * 0.066, 102, 148), y: narrow ? 864 : 860, s: narrow ? 0.8 : 0.92 };

  // 小黄鸭队列（底部中央，游向右）
  const queue = [];
  const qn = narrow ? 5 : 6;
  for (let i = 0; i < qn; i++) {
    const u = qn === 1 ? 0.5 : i / (qn - 1);
    queue.push({
      x: w * (0.392 + u * 0.196),
      y: 800 + Math.sin(i * 1.7 + 0.4) * 11,
      s: 0.94 + (i % 2) * 0.1,
      ph: i * 1.35,
      rot: -0.05 + (i % 3) * 0.045,
    });
  }

  // 前景浪花（左右下角）
  const waveL = { x: narrow ? 90 : 110, y: 824, s: narrow ? 0.95 : 1.06 };
  const waveR = { x: w - (narrow ? 50 : 62), y: narrow ? 884 : 890, s: narrow ? 0.84 : 0.94 };

  // 闪光
  const sparkles = [
    { x: duckX + 158, y: duckY - 236, s: 0.95, ph: 0.2, sp: 1.6 },
    { x: duckX - 196, y: duckY - 50, s: 0.62, ph: 2.1, sp: 1.8 },
    { x: slideX + 96, y: slideY - 408, s: 0.95, ph: 1.0, sp: 1.5 },
    { x: slideX - 172, y: slideY - 280, s: 0.62, ph: 3.2, sp: 2.0 },
    { x: w * 0.33, y: 742, s: 0.62, ph: 4.1, sp: 1.9 },
    { x: w * 0.69, y: 700, s: 0.68, ph: 5.2, sp: 1.7 },
    { x: w * 0.45, y: 438, s: 0.58, ph: 2.9, sp: 2.1 },
    { x: w * 0.575, y: 492, s: 0.62, ph: 0.7, sp: 1.8 },
    { x: w * 0.79, y: 456, s: 0.5, ph: 4.6, sp: 2.0 },
    { x: w * 0.215, y: 470, s: 0.55, ph: 1.4, sp: 2.0 },
    { x: w * 0.09, y: 360, s: 0.6, ph: 3.7, sp: 1.7 },
    { x: w * 0.91, y: 372, s: 0.6, ph: 0.9, sp: 1.9 },
    { x: w * 0.62, y: 872, s: 0.52, ph: 2.5, sp: 2.1 },
    { x: w * 0.29, y: 866, s: 0.52, ph: 5.5, sp: 2.0 },
  ];

  // 太阳倒影碎光
  const glints = [];
  const rng = makeRng(413);
  for (let i = 0; i < 20; i++) {
    glints.push({
      dx: rr(rng, -66, 66),
      y: rr(rng, 16, 240),
      w: rr(rng, 9, 36),
      ph: rr(rng, 0, TAU),
      sp: rr(rng, 1.0, 2.4),
    });
  }

  return {
    w, narrow, wide, duckS, duckX, duckY, slideS, slideX, slideY,
    islandS, islandX, islandY, tikiOn, tikiX, tikiY, tikiS,
    sunX, sunY, clouds, gulls, buntingL, buntingR, islands, boat,
    floats, unicorn, queue, waveL, waveR, sparkles, glints,
  };
}

const ISLAND_PALMS = [
  { sp: 'palmA', dx: -74, dy: -30, scale: 1.0, amp: 0.03, phase: 0.2 },
  { sp: 'palmB', dx: 8, dy: -32, scale: 0.96, amp: 0.035, phase: 1.7 },
  { sp: 'palmC', dx: -136, dy: -14, scale: 0.94, amp: 0.032, phase: 2.9 },
];
const SLIDE_PALMS = [{ sp: 'palmB', dx: 172, dy: -8, scale: 1.14, amp: 0.04, phase: 0.7 }];

export function createMenuRenderer({ W, H, S, tiles, seed = 20261215 }) {
  const rng = makeRng(seed + 777);
  const patternCache = new WeakMap();
  let skyCache = null;
  let skyW = 0;

  function getPats(ctx) {
    let p = patternCache.get(ctx);
    if (!p) {
      p = {
        base: ctx.createPattern(tiles.base, 'repeat'),
        glow: ctx.createPattern(tiles.glow, 'repeat'),
        causticA: ctx.createPattern(tiles.causticA, 'repeat'),
        causticB: ctx.createPattern(tiles.causticB, 'repeat'),
      };
      patternCache.set(ctx, p);
    }
    return p;
  }

  function fillTiled(ctx, pat, tile, sx, sy, x, y, w, h, alpha = 1) {
    ctx.save();
    if (alpha !== 1) ctx.globalAlpha *= alpha;
    ctx.fillStyle = pat;
    const dx = ((sx % tile) + tile) % tile;
    const dy = ((sy % tile) + tile) % tile;
    ctx.translate(dx, dy);
    ctx.fillRect(x - dx, y - dy, w, h);
    ctx.restore();
  }

  /* ---------------- 天空缓存（渐变 + 远岛 + 海雾） ---------------- */
  function buildSky(w, lay) {
    const c = makeCanvas(w, HOR + 16, 2);
    const g = c.ctx;
    // 天空渐变：青蓝 → 浅青 → 暖奶油
    const grd = g.createLinearGradient(0, 0, 0, HOR + 10);
    grd.addColorStop(0, '#27a8ec');
    grd.addColorStop(0.3, '#4ecbf5');
    grd.addColorStop(0.58, '#96edf5');
    grd.addColorStop(0.8, '#e2faea');
    grd.addColorStop(1, '#fff0bc');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, HOR + 16);
    // 地平线暖光
    const hg = g.createLinearGradient(0, HOR - 130, 0, HOR + 10);
    hg.addColorStop(0, 'rgba(255,244,190,0)');
    hg.addColorStop(0.72, 'rgba(255,244,190,0.5)');
    hg.addColorStop(1, 'rgba(255,238,170,0.9)');
    g.fillStyle = hg;
    g.fillRect(0, HOR - 130, w, 140);
    // 太阳周围的暖晕（右侧）
    const sg = g.createRadialGradient(lay.sunX, lay.sunY, 30, lay.sunX, lay.sunY, 360);
    sg.addColorStop(0, 'rgba(255,248,190,0.75)');
    sg.addColorStop(0.45, 'rgba(255,244,180,0.3)');
    sg.addColorStop(1, 'rgba(255,244,180,0)');
    g.fillStyle = sg;
    g.fillRect(lay.sunX - 360, 0, 720, 460);
    // 远岛
    for (const o of lay.islands) {
      const sp = S[o.sp];
      g.save();
      g.translate(o.x, o.y);
      g.scale(o.flip * o.s, o.s);
      g.globalAlpha = 0.94;
      g.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      g.restore();
    }
    // 海雾
    const mist = g.createLinearGradient(0, HOR - 64, 0, HOR + 12);
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(0.6, 'rgba(255,255,255,0.42)');
    mist.addColorStop(1, 'rgba(255,255,255,0.82)');
    g.fillStyle = mist;
    g.fillRect(0, HOR - 64, w, 78);
    return c;
  }

  /* ---------------- 单个可摆动贴图 ---------------- */
  function drawBob(ctx, sp, x, y, s, t, bobAmp, rotAmp, ph) {
    const bob = Math.sin(t * 0.85 + ph) * bobAmp;
    const rot = rotAmp ? Math.sin(t * 0.62 + ph * 1.37) * rotAmp : 0;
    ctx.save();
    ctx.translate(x, y + bob);
    if (rot) ctx.rotate(rot);
    if (s !== 1) ctx.scale(s, s);
    ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
    ctx.restore();
  }

  function drawPalms(ctx, x, y, s, palms, t, basePh = 0) {
    for (const pm of palms) {
      const sp = S[pm.sp];
      if (!sp) continue;
      const bob = Math.sin(t * 0.85 + basePh) * 2;
      const rot = Math.sin(t * 0.82 + pm.phase + basePh * 0.6) * pm.amp;
      ctx.save();
      ctx.translate(x + pm.dx * s, y + pm.dy * s + bob);
      ctx.rotate(rot);
      ctx.scale(s * (pm.scale || 1), s * (pm.scale || 1));
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
  }

  function drawQuackMenu(ctx, lay, t) {
    const T = 9.5;
    const raw = ((t + 3.2) % T) / T;
    if (raw > 0.27) return;
    const k = raw / 0.27;
    const s = lay.duckS;
    const bob = Math.sin(t * 0.85 + 0.2) * 6;
    const bx0 = lay.duckX + 74 * s;
    const by0 = lay.duckY - 196 * s + bob;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,247,230,0.92)';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const kk = clamp(k * 1.3 - i * 0.18, 0, 1);
      if (kk <= 0) continue;
      ctx.globalAlpha = Math.sin(Math.PI * kk) * 0.9;
      ctx.beginPath();
      ctx.arc(bx0 + 10, by0 - 8, 26 + kk * 28 + i * 14, -0.55, 0.45);
      ctx.stroke();
    }
    ctx.restore();
    for (let i = 0; i < 5; i++) {
      const kk = clamp(k * 1.22 - i * 0.075, 0, 1);
      if (kk <= 0) continue;
      const a = Math.sin(Math.PI * kk) * 0.95;
      const bx = bx0 + 24 + Math.sin(kk * 4.4 + i * 1.9) * 28 * s + i * 11;
      const by = by0 - 14 - kk * (88 + i * 15);
      const r = (8 + i * 2.8) * (0.7 + 0.55 * kk);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(bx, by);
      ctx.rotate(Math.sin(kk * 5 + i) * 0.25);
      ctx.scale(0.5 + 0.5 * kk, 0.5 + 0.5 * kk);
      ctx.drawImage(S.bubble || S.sparkle, -r * 2, -r * 2, r * 4, r * 4);
      ctx.restore();
    }
  }

  function drawWakes(ctx, x, y, t, ph, s = 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.66)';
    ctx.lineWidth = 4.6 * s;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.65 + ph + i * 0.5) % 1;
      const rr_ = 64 + i * 26;
      ctx.globalAlpha = 0.6 * (1 - k * 0.72);
      ctx.beginPath();
      ctx.ellipse(x - 16 * s, y + 8 * s, rr_ * 0.62 * (0.8 + k * 0.4) * s, 12 * (0.8 + k * 0.4) * s, 0.04, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------------- 主绘制 ---------------- */
  function draw(ctx, w, h, t) {
    if (!w || !h) return;
    const lay = makeLayout(w, S);
    if (!skyCache || skyW !== w) {
      skyCache = buildSky(w, lay);
      skyW = w;
    }
    // 1) 天空
    ctx.save();
    ctx.drawImage(skyCache.canvas, 0, 0, w, HOR + 16);
    ctx.restore();

    // 2) 太阳光芒 + 太阳
    ctx.save();
    ctx.translate(lay.sunX, lay.sunY);
    ctx.rotate(t * 0.024);
    ctx.globalAlpha = 0.85;
    const rays = S.sunRays;
    ctx.drawImage(rays.canvas, -rays.ax, -rays.ay, rays.w, rays.h);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.98;
    const sun = S.sun;
    ctx.drawImage(sun.canvas, lay.sunX - sun.ax, lay.sunY - sun.ay, sun.w, sun.h);
    ctx.restore();

    // 3) 云（缓慢漂移）
    for (const cl of lay.clouds) {
      ctx.save();
      ctx.globalAlpha = cl.a;
      ctx.translate(cl.x + Math.sin(t * 0.1 + cl.ph) * 11, cl.y + Math.sin(t * 0.14 + cl.ph * 2.1) * 4);
      ctx.scale(cl.s, cl.s);
      ctx.drawImage(cl.sp.canvas, -cl.sp.ax, -cl.sp.ay, cl.sp.w, cl.sp.h);
      ctx.restore();
    }

    // 4) 海鸥
    for (const g of lay.gulls) {
      const sp = S[g.sp];
      const bob = Math.sin(t * 0.9 + g.ph) * 6;
      const drift = Math.sin(t * 0.23 + g.ph) * 14;
      ctx.save();
      ctx.translate(g.x + drift, g.y + bob);
      ctx.rotate(Math.sin(t * 0.7 + g.ph) * 0.12);
      ctx.scale(g.s, g.s);
      ctx.globalAlpha = 0.95;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }

    // 5) 彩旗（顶部两角）
    for (const [bn, flip] of [[lay.buntingL, 1], [lay.buntingR, -1]]) {
      const sp = S.bunting;
      ctx.save();
      ctx.translate(bn.x, bn.y + Math.sin(t * 0.8 + flip) * 2.5);
      ctx.rotate(bn.rot + Math.sin(t * 0.7 + flip * 1.3) * 0.02);
      ctx.scale(flip * bn.s, bn.s);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }

    // 6) 泻湖水面
    const pats = getPats(ctx);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HOR, w, h - HOR);
    ctx.clip();
    const wg = ctx.createLinearGradient(0, HOR, 0, h);
    wg.addColorStop(0, '#b6f7f2');
    wg.addColorStop(0.09, '#66e6ef');
    wg.addColorStop(0.34, '#23cce8');
    wg.addColorStop(0.66, '#14aad2');
    wg.addColorStop(1, '#0c86b4');
    ctx.fillStyle = wg;
    ctx.fillRect(0, HOR, w, h - HOR);
    fillTiled(ctx, pats.base, 512, 20 + t * 7, 40 + t * 3, 0, HOR, w, h - HOR, 1);
    fillTiled(ctx, pats.glow, 512, 150 + t * 14, 90 + t * 6, 0, HOR, w, h - HOR, 0.92);
    fillTiled(ctx, pats.causticA, 768, 60 + t * 11, 80 + t * 5, 0, HOR, w, h - HOR, 0.46 + 0.14 * Math.sin(t * 0.42));
    fillTiled(ctx, pats.causticB, 768, 300 - t * 8, 260 + t * 10, 0, HOR, w, h - HOR, 0.36 + 0.13 * Math.sin(t * 0.35 + 1.6));
    // 远处水面雾化（近海平线泛白）
    const haze = ctx.createLinearGradient(0, HOR, 0, HOR + 130);
    haze.addColorStop(0, 'rgba(232,255,255,0.78)');
    haze.addColorStop(0.45, 'rgba(206,252,255,0.34)');
    haze.addColorStop(1, 'rgba(206,252,255,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, HOR, w, 140);
    // 太阳倒影：暖光 + 碎光
    const sx = lay.sunX;
    const glow = ctx.createRadialGradient(sx, HOR + 10, 10, sx, HOR + 10, 280);
    glow.addColorStop(0, 'rgba(255,247,190,0.62)');
    glow.addColorStop(0.45, 'rgba(255,247,190,0.24)');
    glow.addColorStop(1, 'rgba(255,247,190,0)');
    ctx.save();
    ctx.translate(0, HOR);
    ctx.scale(1, 0.72);
    ctx.translate(0, -HOR);
    ctx.fillStyle = glow;
    ctx.fillRect(sx - 300, HOR - 60, 600, 640);
    ctx.restore();
    for (const g of lay.glints) {
      const tw = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * g.sp + g.ph)), 2);
      const gx = sx + g.dx + Math.sin(t * 0.8 + g.ph) * 9;
      const gy = HOR + g.y;
      const gw = g.w * (0.7 + 0.45 * tw);
      ctx.save();
      ctx.globalAlpha = tw * 0.85;
      ctx.fillStyle = '#fffbe0';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gw, 3 + 2.4 * tw, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gw * 0.45, 1.8 + 1.2 * tw, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 7) 海平线白浪（动态）
    ctx.save();
    for (let x = -30; x < w + 30; x += 34) {
      const yy = HOR + 1.5 + Math.sin(x * 0.021 + t * 0.6) * 2.6;
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.beginPath();
      ctx.ellipse(x + Math.sin(t * 0.5 + x * 0.014) * 6, yy, 30, 8, 0, 0, TAU);
      ctx.fill();
    }
    for (let x = -10; x < w + 30; x += 54) {
      const yy = HOR + 7 + Math.sin(x * 0.031 + t * 0.45 + 1.2) * 3;
      ctx.fillStyle = 'rgba(210,252,255,0.88)';
      ctx.beginPath();
      ctx.ellipse(x, yy, 38, 8.5, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // 8) 远帆（海平线上）
    {
      const sp = S.boat;
      ctx.save();
      ctx.translate(lay.boat.x, lay.boat.y + Math.sin(t * 1.0 + lay.boat.ph) * 2.5);
      ctx.rotate(Math.sin(t * 0.8 + lay.boat.ph) * 0.05);
      ctx.scale(lay.boat.s, lay.boat.s);
      ctx.globalAlpha = 0.95;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }

    // 9) 后景：提基吧（宽屏，躲在大鸭子身后）
    if (lay.tikiOn) {
      drawBob(ctx, S.tiki, lay.tikiX, lay.tikiY, lay.tikiS, t, 4, 0.01, 0.4);
    }
    // 10) 后景：棕榈沙岛（在滑梯后面，右下角）
    {
      const x = lay.islandX;
      const y = lay.islandY;
      const s = lay.islandS;
      const bob = Math.sin(t * 0.85 + 2.1) * 3;
      drawPalms(ctx, x, y + bob, s, ISLAND_PALMS, t, 2.1);
      ctx.save();
      ctx.translate(x, y + bob);
      ctx.scale(s, s);
      const sp = S.island;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 11) 滑梯塔岛 + 棕榈
    {
      const bob = Math.sin(t * 0.85 + 0.9) * 3.5;
      const rot = Math.sin(t * 0.62 + 0.9 * 1.37) * 0.006;
      const palBob = bob * 0.5;
      drawPalms(ctx, lay.slideX, lay.slideY + palBob, lay.slideS, SLIDE_PALMS, t, 0.9);
      ctx.save();
      ctx.translate(lay.slideX, lay.slideY + bob);
      ctx.rotate(rot);
      ctx.scale(lay.slideS, lay.slideS);
      const sp = S.slide;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 12) 大鸭子 + 嘎气泡
    drawBob(ctx, S.duck, lay.duckX, lay.duckY, lay.duckS, t, 6, 0.011, 0.2);
    drawQuackMenu(ctx, lay, t);

    // 13) 泳圈/浮具（按 y 排序，先画独角兽再画其他）
    drawBob(ctx, S.unicorn, lay.unicorn.x, lay.unicorn.y, lay.unicorn.s, t, 5, 0.028, 3.0);
    const sorted = [...lay.floats].sort((a, b) => a.y - b.y);
    for (const f of sorted) {
      drawBob(ctx, S[f.key], f.x, f.y, f.s, t, f.bob, f.rotAmp, f.ph);
    }

    // 14) 小黄鸭队列（带尾迹）
    for (const d of lay.queue) {
      drawWakes(ctx, d.x - 26, d.y + 10, t, d.ph, d.s);
      ctx.save();
      ctx.translate(d.x, d.y + Math.sin(t * 1.45 + d.ph * 1.7) * 3);
      ctx.rotate(d.rot + Math.sin(t * 1.05 + d.ph) * 0.06);
      ctx.scale(d.s, d.s);
      const sp = S.miniDuck;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }

    // 15) 前景浪花（左右下角）
    {
      const sp = S.waveCurl;
      ctx.save();
      ctx.translate(lay.waveL.x + Math.sin(t * 0.8 + 0.3) * 5, lay.waveL.y + Math.sin(t * 1.1) * 4);
      ctx.rotate(Math.sin(t * 0.75) * 0.025);
      ctx.scale(lay.waveL.s, lay.waveL.s);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
      ctx.save();
      ctx.translate(lay.waveR.x + Math.sin(t * 0.75 + 1.4) * 5, lay.waveR.y + Math.sin(t * 1.0 + 0.8) * 4);
      ctx.rotate(-0.02 + Math.sin(t * 0.8 + 0.7) * 0.025);
      ctx.scale(-lay.waveR.s, lay.waveR.s);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
      // 底部角上的泡沫
      const fa = S.foamArc;
      for (const [fx, fy, fs, flip] of [[30, 902, 1.4, 1], [w - 30, 906, 1.4, -1]]) {
        ctx.save();
        ctx.translate(fx + Math.sin(t * 0.9 + fx) * 4, fy);
        ctx.scale(flip * fs, fs);
        ctx.drawImage(fa.canvas, -fa.ax, -fa.ay, fa.w, fa.h);
        ctx.restore();
      }
    }

    // 16) 闪光
    for (const s of lay.sparkles) {
      const tw = Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 2.2);
      if (tw < 0.05) continue;
      const sz = 36 * s.s * (0.55 + 0.65 * tw);
      ctx.save();
      ctx.globalAlpha = tw * 0.95;
      ctx.drawImage(S.sparkle, s.x - sz, s.y - sz, sz * 2, sz * 2);
      ctx.restore();
    }

    // 17) 轻微暗角（让中间标题/按钮区更亮更聚焦）
    ctx.save();
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.38, w * 0.5, h * 0.46, Math.max(w, h) * 0.72);
    vig.addColorStop(0, 'rgba(6,50,80,0)');
    vig.addColorStop(0.74, 'rgba(6,50,80,0.06)');
    vig.addColorStop(1, 'rgba(6,46,76,0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  return { draw };
}
