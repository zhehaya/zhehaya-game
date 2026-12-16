/**
 * scenery.js — 《疯狂水世界》场景美术统一入口。
 *
 * 契约（docs/ARCH.md 第 5 节）：
 *   createScenery({ width, height, seed }) → {
 *     width, height, props,
 *     drawWater(ctx, cam, t),     // 屏幕空间：果冻海面 + 焦散 + 远海
 *     drawBack(ctx, cam, t),      // 世界空间：浮岛/大件/浮标绳/水下点缀
 *     drawFront(ctx, cam, t),     // 世界空间近景 + 屏幕空间光束/暗角
 *     drawMenuScene(ctx, w, h, t) // 首页海报
 *   }
 *
 * 所有环境动画只由 t（秒）驱动；不读取任何游戏状态、不画文字。
 */
import {
  PAL, INK, TAU, clamp, lerp, makeRng, rr,
  roundRectPath, makeBaseWaterTile, makeDeepWaterTile, makeCausticTile, makeGlowTile,
  makeSparkleSprite, makeBubbleSprite, makeCanvas,
  paintFoamRing,
} from './scenery-core.js';
import { buildScenerySprites } from './scenery-props.js';
import { buildLifeSprites } from './scenery-life.js';
import { createMenuRenderer } from './scenery-menu.js';

const C = PAL;

/* ================================================================
 * 圆角矩形周长采样（沿周长等距取点，返回位置 + 外法线）
 * ================================================================ */
function sampleRoundRect(x, y, w, h, r, spacing, offset = 0) {
  const segs = [];
  const line = (x0, y0, x1, y1, nx, ny) => segs.push({ type: 'l', x0, y0, x1, y1, nx, ny, len: Math.hypot(x1 - x0, y1 - y0) });
  const arc = (cx, cy, a0, a1) => segs.push({ type: 'a', cx, cy, a0, a1, len: Math.abs(a1 - a0) * r });
  // 顺时针：上边 → 右上角 → 右边 → 右下角 → 下边 → 左下角 → 左边 → 左上角
  line(x + r, y, x + w - r, y, 0, -1);
  arc(x + w - r, y + r, -Math.PI / 2, 0);
  line(x + w, y + r, x + w, y + h - r, 1, 0);
  arc(x + w - r, y + h - r, 0, Math.PI / 2);
  line(x + w - r, y + h, x + r, y + h, 0, 1);
  arc(x + r, y + h - r, Math.PI / 2, Math.PI);
  line(x, y + h - r, x, y + r, -1, 0);
  arc(x + r, y + r, Math.PI, Math.PI * 1.5);
  const total = segs.reduce((s, o) => s + o.len, 0);
  const n = Math.max(2, Math.round((total - offset) / spacing));
  const step = (total - offset) / n;
  const pts = [];
  for (let i = 0; i < n; i++) {
    let d = (offset + i * step) % total;
    for (const s of segs) {
      if (d <= s.len) {
        if (s.type === 'l') {
          const t = d / (s.len || 1);
          pts.push({ x: s.x0 + (s.x1 - s.x0) * t, y: s.y0 + (s.y1 - s.y0) * t, nx: s.nx, ny: s.ny });
        } else {
          const t = d / (s.len || 1);
          const a = s.a0 + (s.a1 - s.a0) * t;
          pts.push({ x: s.cx + Math.cos(a) * r, y: s.cy + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) });
        }
        break;
      }
      d -= s.len;
    }
  }
  return { pts, total };
}

/* ================================================================
 * 屏幕空间光束贴图（预渲染）
 * ================================================================ */
function makeBeamSprite() {
  const { canvas, ctx } = makeCanvas(700, 760, 1);
  ctx.save();
  ctx.translate(350, 380);
  ctx.rotate(-0.62);
  const g = ctx.createLinearGradient(-130, 0, 130, 0);
  g.addColorStop(0, 'rgba(255,250,210,0)');
  g.addColorStop(0.35, 'rgba(255,250,210,0.28)');
  g.addColorStop(0.5, 'rgba(255,252,224,0.6)');
  g.addColorStop(0.65, 'rgba(255,250,210,0.28)');
  g.addColorStop(1, 'rgba(255,250,210,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-130, -500, 260, 1000);
  // 第二道窄光束
  const g2 = ctx.createLinearGradient(-45, 0, 45, 0);
  g2.addColorStop(0, 'rgba(255,255,235,0)');
  g2.addColorStop(0.5, 'rgba(255,255,235,0.5)');
  g2.addColorStop(1, 'rgba(255,255,235,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(-45, -500, 90, 1000);
  ctx.restore();
  return canvas;
}

/* ================================================================
 * 主工厂
 * ================================================================ */
export function createScenery({ width = 2600, height = 1500, seed = 20261215 } = {}) {
  const W = width;
  const H = height;
  const rng = makeRng(seed);

  // 世界内海（可游区域）与浮标绳
  const LAGOON = { x: 36, y: 36, w: W - 72, h: H - 72, r: 150 };
  const ROPE = { x: 16, y: 16, w: W - 32, h: H - 32, r: 168 };

  // ---- 预渲染贴图 ----
  const tSprites = performance.now();
  const S = { ...buildScenerySprites(seed), ...buildLifeSprites() };
  const buildSpritesMs = performance.now() - tSprites;

  // ---- 预渲染水纹 ----
  const tTiles = performance.now();
  const tiles = {
    base: makeBaseWaterTile(512, seed + 11),
    deep: makeDeepWaterTile(512, seed + 23),
    glow: makeGlowTile(512, seed + 37),
    causticA: makeCausticTile(768, seed + 51, { count: 12, width: 12, alpha: 0.58, warp: 46, sharp: 3.1, color: [224, 255, 255] }),
    causticB: makeCausticTile(768, seed + 67, { count: 18, width: 8, alpha: 0.5, warp: 30, sharp: 3.2, color: [244, 255, 255] }),
  };
  const buildTilesMs = performance.now() - tTiles;

  const bubbleSprite = makeBubbleSprite(48);
  const sparkleSprite = makeSparkleSprite(96);
  const beamSprite = makeBeamSprite();
  S.bubble = bubbleSprite;

  // ---- 布局（大件贴四角/边缘，中央 600–2000 × 350–1150 保持开阔）----
  const BIG = [
    { key: 'tiki', kind: 'tiki', x: 405, y: 525, s: 0.76, bob: 3.5, rotAmp: 0.011, phase: 0.4, r: 130, cull: 280 },
    { key: 'slide', kind: 'slide', x: 2220, y: 690, s: 0.86, bob: 3.2, rotAmp: 0.006, phase: 0.9, r: 190, cull: 330,
      palms: [{ sp: 'palmB', dx: 172, dy: -8, scale: 1.14, amp: 0.04, phase: 0.7 }] },
    { key: 'duck', kind: 'duck', x: 410, y: 1008, s: 0.88, bob: 5.5, rotAmp: 0.012, phase: 1.3, r: 215, cull: 280 },
    { key: 'island', kind: 'palm-island', x: 2270, y: 1210, s: 0.76, bob: 3, rotAmp: 0.007, phase: 2.1, r: 140, cull: 400,
      palms: [
        { sp: 'palmA', dx: -74, dy: -30, scale: 1.0, amp: 0.03, phase: 0.2 },
        { sp: 'palmB', dx: 8, dy: -32, scale: 0.96, amp: 0.035, phase: 1.7 },
        { sp: 'palmC', dx: -136, dy: -14, scale: 0.94, amp: 0.032, phase: 2.9 },
      ] },
  ];

  const FLOATS = [
    { key: 'lily', kind: 'lily', x: 212, y: 168, s: 0.86, bob: 2.2, rotAmp: 0.012, phase: 0.5, r: 66, cull: 120, noRot: true },
    { key: 'flamingo', kind: 'flamingo', x: 700, y: 178, s: 0.95, bob: 4.5, rotAmp: 0.035, phase: 0.2, r: 70, cull: 120 },
    { key: 'donut', kind: 'donut', x: 1080, y: 162, s: 0.94, bob: 4.5, rotAmp: 0.04, phase: 0.6, r: 56, cull: 105 },
    { key: 'beachball', kind: 'beachball', x: 1450, y: 150, s: 0.9, bob: 3.5, rotAmp: 0.18, phase: 1.5, r: 30, cull: 80 },
    { key: 'noodle', kind: 'pool-noodle', x: 1810, y: 172, s: 0.9, bob: 3.5, rotAmp: 0.03, phase: 1.2, r: 56, cull: 105 },
    { key: 'lily', kind: 'lily', x: 286, y: 704, s: 0.9, bob: 2.2, rotAmp: 0.012, phase: 1.4, r: 68, cull: 120, noRot: true },
    { key: 'flamingo', kind: 'flamingo', x: 800, y: 1318, s: 0.95, bob: 4.5, rotAmp: 0.035, phase: 2.2, r: 70, cull: 120 },
    { key: 'noodle', kind: 'pool-noodle', x: 1160, y: 1368, s: 0.9, bob: 3.5, rotAmp: 0.035, phase: 1.2, r: 56, cull: 105 },
    { key: 'beachball', kind: 'beachball', x: 1720, y: 1382, s: 0.9, bob: 3.5, rotAmp: 0.17, phase: 2.6, r: 30, cull: 80 },
    { key: 'donut', kind: 'donut', x: 1960, y: 1362, s: 0.95, bob: 4.5, rotAmp: 0.04, phase: 1.8, r: 56, cull: 105 },
    { key: 'unicorn', kind: 'unicorn', x: 2328, y: 852, s: 0.9, bob: 4.5, rotAmp: 0.028, phase: 3.0, r: 78, cull: 130 },
    { key: 'lily', kind: 'lily', x: 2450, y: 992, s: 0.88, bob: 2.2, rotAmp: 0.012, phase: 1.4, r: 66, cull: 120, noRot: true },
  ];

  const DUCKS = [
    { x: 1418, y: 1326, phase: 0.1, rot: -0.05, wake: 1 },
    { x: 1484, y: 1358, phase: 1.2, rot: 0.04, wake: 1 },
    { x: 1550, y: 1336, phase: 2.3, rot: -0.02, wake: 1 },
  ];

  // 水下点缀（沿边缘/四角，中央仅极少量小鱼）
  const UNDER = [
    { key: 'rock', x: 592, y: 1424, s: 0.92, a: 0.92 },
    { key: 'coralA', x: 352, y: 1404, s: 1.02, a: 0.92 },
    { key: 'coralB', x: 172, y: 1366, s: 0.9, a: 0.86 },
    { key: 'seaweedA', x: 72, y: 1140, s: 0.95, a: 0.9, sway: 0.07, ph: 0.3 },
    { key: 'coralB', x: 108, y: 568, s: 0.94, a: 0.86 },
    { key: 'seaweedB', x: 68, y: 480, s: 0.9, a: 0.88, sway: 0.08, ph: 1.4 },
    { key: 'rock', x: 846, y: 142, s: 0.82, a: 0.85 },
    { key: 'coralC', x: 946, y: 196, s: 0.95, a: 0.86 },
    { key: 'seaweedA', x: 1246, y: 176, s: 0.92, a: 0.86, sway: 0.08, ph: 2.2 },
    { key: 'rock', x: 1336, y: 144, s: 0.8, a: 0.84 },
    { key: 'coralB', x: 1610, y: 168, s: 0.9, a: 0.84 },
    { key: 'seaweedB', x: 1968, y: 180, s: 0.9, a: 0.86, sway: 0.075, ph: 0.9 },
    { key: 'coralA', x: 1030, y: 1410, s: 0.96, a: 0.9 },
    { key: 'seaweedB', x: 1328, y: 1440, s: 0.9, a: 0.86, sway: 0.08, ph: 3.3 },
    { key: 'coralC', x: 2088, y: 1428, s: 0.92, a: 0.88 },
    { key: 'seaweedA', x: 2356, y: 1418, s: 0.94, a: 0.86, sway: 0.08, ph: 1.9 },
    { key: 'rock', x: 2500, y: 1404, s: 0.86, a: 0.9 },
    { key: 'seaweedB', x: 2492, y: 760, s: 0.86, a: 0.82, sway: 0.07, ph: 4.1 },
    { key: 'seaweedA', x: 1996, y: 990, s: 0.82, a: 0.75, sway: 0.07, ph: 2.5 },
  ];
  const STARFISH = [
    { x: 800, y: 1432, s: 0.82, rot: 0.4, a: 0.9 },
    { x: 2172, y: 1416, s: 0.78, rot: -0.5, a: 0.88 },
    { x: 122, y: 396, s: 0.72, rot: 0.8, a: 0.82 },
    { x: 2012, y: 150, s: 0.68, rot: -0.2, a: 0.82 },
  ];
  const FISH = [
    { key: 'fishOrange', x: 662, y: 430, rx: 96, ry: 42, speed: 0.36, ph: 0.3, s: 0.92 },
    { key: 'fishYellow', x: 1648, y: 312, rx: 74, ry: 36, speed: -0.3, ph: 1.5, s: 0.88 },
    { key: 'fishBlue', x: 486, y: 846, rx: 74, ry: 48, speed: 0.3, ph: 2.7, s: 0.9 },
    { key: 'fishPink', x: 1618, y: 1186, rx: 104, ry: 36, speed: 0.33, ph: 0.9, s: 0.9 },
    { key: 'fishMint', x: 2206, y: 1028, rx: 82, ry: 42, speed: -0.35, ph: 3.6, s: 0.86 },
    { key: 'fishOrange', x: 1282, y: 1140, rx: 110, ry: 34, speed: 0.27, ph: 4.8, s: 0.82 },
    { key: 'fishYellow', x: 2392, y: 624, rx: 46, ry: 62, speed: 0.38, ph: 5.4, s: 0.8 },
    { key: 'fishBlue', x: 1012, y: 606, rx: 118, ry: 46, speed: -0.25, ph: 2.0, s: 0.8 },
    { key: 'fishPink', x: 430, y: 590, rx: 66, ry: 44, speed: 0.32, ph: 3.9, s: 0.82 },
    { key: 'fishMint', x: 1962, y: 120, rx: 50, ry: 24, speed: 0.34, ph: 1.1, s: 0.8 },
  ];
  const SCHOOLS = [
    { x: 886, y: 330, rx: 128, ry: 44, n: 6, ph: 0.2, dir: 1, sp: 1 },
    { x: 1836, y: 1008, rx: 118, ry: 42, n: 6, ph: 1.6, dir: -1, sp: 1 },
    { x: 976, y: 1170, rx: 140, ry: 38, n: 5, ph: 3.1, dir: 1, sp: 1 },
    { x: 1520, y: 520, rx: 150, ry: 50, n: 5, ph: 4.4, dir: -1, sp: 1 },
    { x: 262, y: 486, rx: 88, ry: 36, n: 5, ph: 2.3, dir: 1, sp: 1 },
    { x: 2152, y: 1376, rx: 118, ry: 28, n: 5, ph: 5.1, dir: -1, sp: 1 },
  ];
  const TURTLE = { x: 1984, y: 1158, rx: 128, ry: 48, speed: 0.17, ph: 1.2, s: 1.0 };

  // ---- 边界数据（泡沫团 / 浮标 / 绳子）----
  const foamPts = sampleRoundRect(LAGOON.x, LAGOON.y, LAGOON.w, LAGOON.h, LAGOON.r, 34, 10).pts;
  const EDGE_FOAM = foamPts.map((p, i) => ({
    x: p.x + p.nx * rr(rng, -5, 5),
    y: p.y + p.ny * rr(rng, -5, 5),
    s: rr(rng, 0.46, 0.9),
    ph: rr(rng, 0, TAU),
    sp: rr(rng, 0.7, 1.25),
    rot: rr(rng, -0.5, 0.5),
  }));
  const ropePts = sampleRoundRect(ROPE.x, ROPE.y, ROPE.w, ROPE.h, ROPE.r, 108, 52).pts;
  const corners = [
    { x: ROPE.x + ROPE.r - ROPE.r * 0.7071, y: ROPE.y + ROPE.r - ROPE.r * 0.7071 },
    { x: ROPE.x + ROPE.w - ROPE.r + ROPE.r * 0.7071, y: ROPE.y + ROPE.r - ROPE.r * 0.7071 },
    { x: ROPE.x + ROPE.w - ROPE.r + ROPE.r * 0.7071, y: ROPE.y + ROPE.h - ROPE.r + ROPE.r * 0.7071 },
    { x: ROPE.x + ROPE.r - ROPE.r * 0.7071, y: ROPE.y + ROPE.h - ROPE.r + ROPE.r * 0.7071 },
  ];
  const BUOYS = [];
  ropePts.forEach((p, i) => {
    if (corners.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 92)) return;
    BUOYS.push({ x: p.x, y: p.y, kind: i % 3 === 1 ? 'yellow' : 'red', ph: rr(rng, 0, TAU), sp: rr(rng, 0.9, 1.5), rot: rr(rng, -0.12, 0.12) });
  });
  const BIG_BUOYS = corners.map((c, i) => ({ x: c.x, y: c.y, ph: i * 1.3 + 0.4, rot: (i % 2 ? 1 : -1) * 0.08 }));

  // 远海（世界边界外）：浪头 / 小船 / 礁石小岛
  const CLOUDS = []; // 世界视图不用云
  const DEEP_WAVES = [
    [-48, 230, 0.95], [-48, 700, 1.1], [-48, 1220, 0.9],
    [W + 46, 260, 1.0], [W + 46, 860, 0.92], [W + 46, 1380, 1.08],
    [280, -46, 0.9], [880, -46, 1.05], [1620, -46, 0.95], [2340, -46, 0.88],
    [340, H + 46, 0.9], [980, H + 46, 1.05], [1740, H + 46, 0.95], [2330, H + 46, 0.86],
    [128, 168, 0.8], [W - 120, 176, 0.78], [W - 130, H - 160, 0.82], [136, H - 170, 0.8],
  ].map(([x, y, s], i) => ({ x, y, s, ph: rr(rng, 0, TAU), sp: rr(rng, 0.75, 1.2) }));
  const DEEP_ISLETS = [
    { x: 60, y: 64, s: 0.92, flip: 1 },
    { x: W - 60, y: 64, s: 0.9, flip: -1 },
    { x: W - 62, y: H - 64, s: 0.95, flip: 1 },
    { x: 62, y: H - 66, s: 0.9, flip: -1 },
  ];
  const DEEP_BOATS = [
    { x: W + 96, y: 790, s: 0.95, ph: 0.4, rot: -0.06 },
    { x: -88, y: 1000, s: 0.85, ph: 2.1, rot: 0.08 },
  ];

  // ---- 世界水波闪光 + 近景闪光 ----
  const WATER_SPARKLES = [];
  for (let i = 0; i < 46; i++) {
    WATER_SPARKLES.push({
      x: rr(rng, 60, W - 60),
      y: rr(rng, 60, H - 60),
      s: rr(rng, 0.36, 0.86),
      ph: rr(rng, 0, TAU),
      sp: rr(rng, 1.1, 2.6),
      a: rr(rng, 0.6, 1.0),
    });
  }
  const HERO_SPARKLES = [
    { x: 610, y: 880, s: 0.9, ph: 0.2, sp: 1.6 },
    { x: 250, y: 960, s: 0.62, ph: 2.2, sp: 1.9 },
    { x: 2420, y: 470, s: 0.95, ph: 1.1, sp: 1.5 },
    { x: 2040, y: 380, s: 0.66, ph: 3.4, sp: 2.1 },
    { x: 600, y: 250, s: 0.7, ph: 4.2, sp: 1.8 },
    { x: 2380, y: 1060, s: 0.72, ph: 5.0, sp: 1.7 },
    { x: 880, y: 1370, s: 0.64, ph: 2.8, sp: 2.0 },
    { x: 1820, y: 1260, s: 0.72, ph: 0.9, sp: 1.8 },
    { x: 1520, y: 150, s: 0.6, ph: 1.6, sp: 2.2 },
    { x: 1040, y: 270, s: 0.58, ph: 3.0, sp: 2.0 },
    { x: 2350, y: 740, s: 0.62, ph: 4.6, sp: 1.9 },
    { x: 160, y: 640, s: 0.55, ph: 5.6, sp: 2.1 },
  ];

  // 大件周围上升的小气泡
  const FRONT_BUBBLES = [];
  BIG.forEach((p, pi) => {
    for (let i = 0; i < 5; i++) {
      const a = rr(rng, 0, TAU);
      const d = rr(rng, 0.55, 1.02);
      FRONT_BUBBLES.push({
        x: p.x + Math.cos(a) * p.r * d,
        y: p.y + 36 + Math.sin(a) * p.r * 0.42 * d,
        r: rr(rng, 7, 15),
        ph: rr(rng, 0, 1),
        sp: rr(rng, 0.16, 0.3),
        wob: rr(rng, 0.6, 1.4),
      });
    }
  });
  FLOATS.forEach((p) => {
    FRONT_BUBBLES.push({
      x: p.x + rr(rng, -p.r * 0.9, p.r * 0.9),
      y: p.y + rr(rng, 4, 26),
      r: rr(rng, 5, 10),
      ph: rr(rng, 0, 1),
      sp: rr(rng, 0.2, 0.34),
      wob: rr(rng, 0.6, 1.2),
    });
  });
  const DEEP_SPARKLES = [];
  for (let i = 0; i < 26; i++) {
    const edge = i % 4;
    let x, y;
    if (edge === 0) { x = rr(rng, -100, W + 100); y = rr(rng, -90, 30); }
    else if (edge === 1) { x = rr(rng, -100, W + 100); y = rr(rng, H - 30, H + 90); }
    else if (edge === 2) { x = rr(rng, -90, 30); y = rr(rng, 40, H - 40); }
    else { x = rr(rng, W - 30, W + 90); y = rr(rng, 40, H - 40); }
    DEEP_SPARKLES.push({ x, y, s: rr(rng, 0.4, 0.75), ph: rr(rng, 0, TAU), sp: rr(rng, 1.0, 2.0) });
  }

  // ---- props 列表（给 LEAD 做避让/参考）----
  const props = [];
  for (const p of BIG) props.push({ x: p.x, y: p.y, r: p.r, kind: p.kind });
  for (const p of FLOATS) props.push({ x: p.x, y: p.y, r: p.r, kind: p.kind });
  for (const d of DUCKS) props.push({ x: d.x, y: d.y, r: 28, kind: 'duckling' });
  for (const u of UNDER) props.push({ x: u.x, y: u.y, r: 34, kind: 'underwater-' + u.key });
  for (const st of STARFISH) props.push({ x: st.x, y: st.y, r: 22, kind: 'starfish' });
  for (const b of BIG_BUOYS) props.push({ x: b.x, y: b.y, r: 26, kind: 'buoy' });

  // 预排序的绘制列表（大件按锚点 y 排序；水中大件大致正确即可）
  const DRAW_ORDER = [...BIG.map((p) => ({ type: 'big', p })), ...FLOATS.map((p) => ({ type: 'float', p }))].sort((a, b) => a.p.y - b.p.y);

  // ---- 样式缓存 ----
  const patternCache = new WeakMap();
  const overlayCache = new WeakMap();
  function getPatterns(ctx) {
    let pats = patternCache.get(ctx);
    if (!pats) {
      pats = {
        base: ctx.createPattern(tiles.base, 'repeat'),
        deep: ctx.createPattern(tiles.deep, 'repeat'),
        glow: ctx.createPattern(tiles.glow, 'repeat'),
        causticA: ctx.createPattern(tiles.causticA, 'repeat'),
        causticB: ctx.createPattern(tiles.causticB, 'repeat'),
      };
      patternCache.set(ctx, pats);
    }
    return pats;
  }
  function getOverlays(ctx, vw, vh) {
    let o = overlayCache.get(ctx);
    if (!o || o.w !== vw || o.h !== vh) {
      const vig = ctx.createRadialGradient(vw * 0.5, vh * 0.48, Math.min(vw, vh) * 0.32, vw * 0.5, vh * 0.48, Math.max(vw, vh) * 0.72);
      vig.addColorStop(0, 'rgba(5,44,72,0)');
      vig.addColorStop(0.74, 'rgba(5,44,72,0.06)');
      vig.addColorStop(1, 'rgba(5,40,68,0.27)');
      const warm = ctx.createRadialGradient(vw * 0.12, vh * 0.05, 0, vw * 0.12, vh * 0.05, Math.max(vw, vh) * 0.7);
      warm.addColorStop(0, 'rgba(255,248,200,0.2)');
      warm.addColorStop(0.5, 'rgba(255,248,200,0.06)');
      warm.addColorStop(1, 'rgba(255,248,200,0)');
      o = { w: vw, h: vh, vig, warm };
      overlayCache.set(ctx, o);
    }
    return o;
  }

  /* ----------------------------------------------------------------
   * 屏幕空间铺底：远海 + 世界内海（果冻底纹 + 焦散 + 流光）
   * ---------------------------------------------------------------- */
  function fillTiled(ctx, pat, tile, sx, sy, vw, vh, alpha = 1, rect = null) {
    ctx.save();
    if (alpha !== 1) ctx.globalAlpha *= alpha;
    ctx.fillStyle = pat;
    const dx = ((sx % tile) + tile) % tile;
    const dy = ((sy % tile) + tile) % tile;
    ctx.translate(dx, dy);
    if (rect) ctx.fillRect(rect.x - dx, rect.y - dy, rect.w, rect.h);
    else ctx.fillRect(-dx, -dy, vw, vh);
    ctx.restore();
  }

  // 画质档位（v1.1.1 性能）：2 全效 / 1 中（去第二层焦散与日光渐变）/ 0 低（仅底纹+一层焦散）
  let quality = 2;
  function setQuality(q) { quality = clamp(Math.round(Number(q) || 0), 0, 2); }

  // 远海可见区域 = 视口 ∖ 内海圆角矩形：4 条边带 + 4 个圆角方块（方块内部稍后被内海 clip 覆盖，只露出弧外）
  // 性能：内海几乎覆盖整个视口时，远海两层原本是 2 次全屏填充 → 只画真正可见的窄边
  function deepRects(ox, oy, vw, vh) {
    const lx = LAGOON.x + ox, ly = LAGOON.y + oy, lw = LAGOON.w, lh = LAGOON.h, r = LAGOON.r;
    if (lx <= 0 && ly <= 0 && lx + lw >= vw && ly + lh >= vh) return null;
    const rects = [];
    const push = (x, y, w, h) => {
      const x0 = Math.max(0, x), y0 = Math.max(0, y);
      const x1 = Math.min(vw, x + w), y1 = Math.min(vh, y + h);
      if (x1 - x0 > 0.5 && y1 - y0 > 0.5) rects.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    };
    if (ly > 0) push(0, 0, vw, ly);
    if (ly + lh < vh) push(0, ly + lh, vw, vh - (ly + lh));
    const iy0 = Math.max(0, ly), iy1 = Math.min(vh, ly + lh);
    if (lx > 0) push(0, iy0, lx, iy1 - iy0);
    if (lx + lw < vw) push(lx + lw, iy0, vw - (lx + lw), iy1 - iy0);
    for (const [cx, cy] of [[lx, ly], [lx + lw - r, ly], [lx, ly + lh - r], [lx + lw - r, ly + lh - r]]) push(cx, cy, r, r);
    return rects;
  }

  function drawWater(ctx, cam, t) {
    const vw = cam.w || 1600;
    const vh = cam.h || 900;
    const ox = vw / 2 - cam.x + (cam.shakeX || 0);
    const oy = vh / 2 - cam.y + (cam.shakeY || 0);
    const pats = getPatterns(ctx);

    // 远海（世界边界外）：深青蓝 + 视差波纹 —— 只画可见边带/圆角（性能）
    const deep = deepRects(ox, oy, vw, vh);
    if (deep) {
      for (const rc of deep) fillTiled(ctx, pats.deep, 512, ox * 0.45 + 20 + t * 3, oy * 0.45 + 10 + t * 1.4, vw, vh, 1, rc);
      if (quality >= 1) for (const rc of deep) fillTiled(ctx, pats.glow, 512, ox * 0.45 + 120 + t * 9, oy * 0.45 + 80 + t * 4, vw, vh, 0.35, rc);
    }

    // 内海：圆角矩形区域
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, LAGOON.x + ox, LAGOON.y + oy, LAGOON.w, LAGOON.h, LAGOON.r);
    ctx.clip();
    // 果冻底纹
    fillTiled(ctx, pats.base, 512, ox + t * 8, oy + t * 3.2, vw, vh, 1);
    // 大块柔光流动
    if (quality >= 1) fillTiled(ctx, pats.glow, 512, ox + 150 + t * 16, oy + 70 + t * 6.5, vw, vh, 0.9);
    // 焦散两层（反向漂移 + 呼吸透明度）；低画质只保留一层
    fillTiled(ctx, pats.causticA, 768, ox + t * 13, oy + t * 5.5, vw, vh, 0.29 + 0.09 * Math.sin(t * 0.43));
    if (quality >= 2) fillTiled(ctx, pats.causticB, 768, ox + 300 - t * 9, oy + 220 + t * 11.5, vw, vh, 0.23 + 0.09 * Math.sin(t * 0.36 + 1.7));
    // 顶部偏亮的「日光」带（随世界固定，轻微漂移）
    if (quality >= 2) {
      ctx.save();
      ctx.globalAlpha = 0.14 + 0.04 * Math.sin(t * 0.3);
      const sun = ctx.createLinearGradient(0, 0, vw * 0.8, vh);
      sun.addColorStop(0, 'rgba(255,252,214,0.95)');
      sun.addColorStop(0.55, 'rgba(255,250,200,0.28)');
      sun.addColorStop(1, 'rgba(255,250,200,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, vw, vh);
      ctx.restore();
    }
    ctx.restore();
  }

  /* ----------------------------------------------------------------
   * 远海装饰（世界空间，位于内海之外）
   * ---------------------------------------------------------------- */
  function inView(view, x, y, r) {
    return x + r > view.x0 && x - r < view.x1 && y + r > view.y0 && y - r < view.y1;
  }

  function drawDeep(ctx, t, view) {
    // 边界外的浪头
    for (const w of DEEP_WAVES) {
      if (!inView(view, w.x, w.y, 100)) continue;
      const bob = Math.sin(t * w.sp + w.ph) * 4;
      ctx.save();
      ctx.globalAlpha = 0.86;
      ctx.translate(w.x, w.y + bob);
      ctx.rotate(Math.sin(t * w.sp * 0.7 + w.ph) * 0.07);
      const sp = S.waveCrest;
      ctx.drawImage(sp.canvas, -sp.ax * w.s, -sp.ay * w.s, sp.w * w.s, sp.h * w.s);
      ctx.restore();
    }
    // 角落小岛（世界四角，位于内海圆角之外）
    for (const isl of DEEP_ISLETS) {
      if (!inView(view, isl.x, isl.y, 120)) continue;
      const bob = Math.sin(t * 0.8 + isl.x * 0.01) * 2;
      ctx.save();
      ctx.translate(isl.x, isl.y + bob);
      ctx.scale(isl.flip * isl.s, isl.s);
      const sp = S.islet;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 远海小船
    for (const b of DEEP_BOATS) {
      if (!inView(view, b.x, b.y, 110)) continue;
      ctx.save();
      ctx.translate(b.x, b.y + Math.sin(t * 1.1 + b.ph) * 3);
      ctx.rotate(b.rot + Math.sin(t * 0.8 + b.ph) * 0.05);
      ctx.scale(b.s, b.s);
      const sp = S.boat;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 远海星点
    for (const s of DEEP_SPARKLES) {
      if (!inView(view, s.x, s.y, 40)) continue;
      const tw = Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 2);
      if (tw < 0.03) continue;
      const sz = 26 * s.s * (0.6 + 0.5 * tw);
      ctx.save();
      ctx.globalAlpha = tw * 0.9;
      ctx.drawImage(sparkleSprite, s.x - sz, s.y - sz, sz * 2, sz * 2);
      ctx.restore();
    }
  }

  /* ----------------------------------------------------------------
   * 世界边界：内海边缘浅水/暗角、泡沫带、浮标绳
   * ---------------------------------------------------------------- */
  function drawBoundary(ctx, t, view) {
    // 内海边缘：暗角（向内渐淡）+ 浅水亮边
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, LAGOON.x, LAGOON.y, LAGOON.w, LAGOON.h, LAGOON.r);
    ctx.clip();
    const edgeP = (g) => roundRectPath(g, LAGOON.x, LAGOON.y, LAGOON.w, LAGOON.h, LAGOON.r);
    for (const [lw, a] of [[150, 0.06], [100, 0.08], [64, 0.1], [36, 0.12]]) {
      ctx.beginPath();
      edgeP(ctx);
      ctx.strokeStyle = `rgba(6,56,90,${a})`;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    for (const [lw, a] of [[96, 0.3], [56, 0.42], [26, 0.55]]) {
      ctx.beginPath();
      edgeP(ctx);
      ctx.strokeStyle = `rgba(190,252,255,${a})`;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    ctx.restore();

    // 泡沫带：三层白描边 + 不规则泡沫团（随 t 呼吸/浮动）
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, LAGOON.x, LAGOON.y, LAGOON.w, LAGOON.h, LAGOON.r);
    ctx.strokeStyle = 'rgba(154,246,252,0.5)';
    ctx.lineWidth = 36;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240,255,255,0.95)';
    ctx.lineWidth = 19;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.restore();

    for (const f of EDGE_FOAM) {
      if (!inView(view, f.x, f.y, 60)) continue;
      const bob = Math.sin(t * f.sp + f.ph) * 3;
      const pulse = 0.86 + 0.14 * Math.sin(t * f.sp * 0.7 + f.ph * 1.3);
      const sz = 96 * f.s * pulse;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.translate(f.x, f.y + bob);
      ctx.rotate(f.rot + Math.sin(t * 0.5 + f.ph) * 0.12);
      ctx.drawImage(S.foamBlob, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }

    // 浮标绳（在泡沫带外侧的深海上）
    ctx.save();
    const ropeP = (g) => roundRectPath(g, ROPE.x, ROPE.y, ROPE.w, ROPE.h, ROPE.r);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ropeP(ctx);
    ctx.strokeStyle = 'rgba(5,42,68,0.5)';
    ctx.lineWidth = 13;
    ctx.stroke();
    ctx.beginPath();
    ropeP(ctx);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.beginPath();
    ropeP(ctx);
    ctx.strokeStyle = '#fbeccb';
    ctx.lineWidth = 5.4;
    ctx.stroke();
    ctx.beginPath();
    ropeP(ctx);
    ctx.strokeStyle = '#d9b985';
    ctx.lineWidth = 5.4;
    ctx.setLineDash([9, 11]);
    ctx.lineDashOffset = -t * 14;
    ctx.stroke();
    ctx.restore();

    // 小浮标（随波轻摆）
    for (const b of BUOYS) {
      if (!inView(view, b.x, b.y, 40)) continue;
      const sp = b.kind === 'yellow' ? S.buoyYellow : S.buoyRed;
      const bob = Math.sin(t * b.sp + b.ph) * 3;
      const rot = b.rot + Math.sin(t * b.sp * 0.8 + b.ph) * 0.13;
      ctx.save();
      ctx.translate(b.x, b.y + 2 + bob);
      ctx.rotate(rot);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 四角大浮标（带小旗）
    for (const b of BIG_BUOYS) {
      if (!inView(view, b.x, b.y, 70)) continue;
      const bob = Math.sin(t * 1.15 + b.ph) * 3.5;
      ctx.save();
      ctx.translate(b.x, b.y + 4 + bob);
      ctx.rotate(b.rot + Math.sin(t * 0.9 + b.ph) * 0.08);
      const sp = S.buoyBig;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
  }

  /* ----------------------------------------------------------------
   * 水下点缀：珊瑚/海草/礁石/海星/鱼群/海龟
   * ---------------------------------------------------------------- */
  function drawUnderwater(ctx, t, view) {
    for (const u of UNDER) {
      if (!inView(view, u.x, u.y, 90)) continue;
      const sp = S[u.key];
      if (!sp) continue;
      const rot = u.sway ? Math.sin(t * 1.05 + u.ph) * u.sway : 0;
      ctx.save();
      ctx.globalAlpha = u.a;
      ctx.translate(u.x, u.y + Math.sin(t * 0.7 + u.x * 0.01) * 1.6);
      if (rot) ctx.rotate(rot);
      ctx.scale(u.s, u.s);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 海星（水下/水边）
    for (const st of STARFISH) {
      if (!inView(view, st.x, st.y, 40)) continue;
      ctx.save();
      ctx.globalAlpha = st.a;
      ctx.translate(st.x, st.y + Math.sin(t * 0.6 + st.x * 0.02) * 1.2);
      ctx.rotate(st.rot);
      ctx.scale(st.s, st.s);
      const sp = S.starfish;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 鱼群（深色小鱼剪影，成群绕游）
    for (const sc of SCHOOLS) {
      if (!inView(view, sc.x, sc.y, 200)) continue;
      for (let i = 0; i < sc.n; i++) {
        const ph = sc.ph + i * 0.86;
        const a = t * 0.34 * sc.dir + ph;
        const px = sc.x + Math.cos(a) * sc.rx + Math.sin(a * 2.1 + i) * 12;
        const py = sc.y + Math.sin(a) * sc.ry + Math.cos(a * 1.7 + i * 0.6) * 6;
        const ang = Math.atan2(Math.cos(a) * sc.ry, -Math.sin(a) * sc.rx * sc.dir);
        const sz = 0.8 + (i % 3) * 0.16;
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.scale(sz * sc.dir, sz);
        const sp = S.fishTiny;
        ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
        ctx.restore();
      }
    }
    // 彩色小鱼
    for (const f of FISH) {
      if (!inView(view, f.x, f.y, 220)) continue;
      const sp = S[f.key];
      if (!sp) continue;
      const a = t * f.speed + f.ph;
      const px = f.x + Math.cos(a) * f.rx;
      const py = f.y + Math.sin(a) * f.ry + Math.sin(a * 2.3 + f.ph) * 5;
      const dir = f.speed >= 0 ? -1 : 1;
      const ang = Math.atan2(Math.cos(a) * f.ry, -Math.sin(a) * f.rx * (f.speed >= 0 ? 1 : -1));
      ctx.save();
      ctx.globalAlpha = 0.76;
      ctx.translate(px, py + Math.sin(t * 1.2 + f.ph) * 2);
      ctx.rotate(ang + (dir > 0 ? 0 : 0));
      ctx.scale(f.s, f.s);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 海龟
    if (inView(view, TURTLE.x, TURTLE.y, 260)) {
      const a = t * TURTLE.speed + TURTLE.ph;
      const px = TURTLE.x + Math.cos(a) * TURTLE.rx;
      const py = TURTLE.y + Math.sin(a) * TURTLE.ry;
      const ang = Math.atan2(Math.cos(a) * TURTLE.ry, -Math.sin(a) * TURTLE.rx) + 0.06;
      ctx.save();
      ctx.globalAlpha = 0.64;
      ctx.translate(px, py + Math.sin(t * 0.9) * 3);
      ctx.rotate(ang);
      ctx.scale(TURTLE.s, TURTLE.s);
      const sp = S.turtle;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
  }

  /* ----------------------------------------------------------------
   * 闪光 / 气泡 / 小鸭嘎嘎
   * ---------------------------------------------------------------- */
  function drawSparkleList(ctx, t, view, list, scale = 1) {
    for (const s of list) {
      if (!inView(view, s.x, s.y, 48)) continue;
      const tw = Math.pow(Math.max(0, Math.sin(t * s.sp + s.ph)), 2.2);
      if (tw < 0.04) continue;
      const sz = 34 * s.s * (0.55 + 0.65 * tw) * scale;
      ctx.save();
      ctx.globalAlpha = Math.min(1, tw * 0.95 * (s.a ?? 1));
      ctx.drawImage(sparkleSprite, s.x - sz, s.y - sz, sz * 2, sz * 2);
      ctx.restore();
    }
  }

  function drawWakes(ctx, x, y, t, ph, scale = 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.62)';
    ctx.lineWidth = 4.2 * scale;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.7 + ph + i * 0.5) % 1;
      const rr_ = 126 + i * 52;
      ctx.globalAlpha = 0.55 * (1 - k * 0.7);
      ctx.beginPath();
      ctx.ellipse(x + 10, y + 6, rr_ * 0.42 * (0.8 + k * 0.35), 13 * (0.8 + k * 0.4), 0.04, Math.PI * 0.12, Math.PI * 0.85);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDucksAndFx(ctx, t, view) {
    // 小黄鸭队列（世界底边）
    for (const d of DUCKS) {
      if (!inView(view, d.x, d.y, 70)) continue;
      drawWakes(ctx, d.x - 28, d.y + 8, t, d.phase, 1);
      const bob = Math.sin(t * 1.5 + d.phase * 1.7) * 3;
      ctx.save();
      ctx.translate(d.x, d.y + bob);
      ctx.rotate(d.rot + Math.sin(t * 1.1 + d.phase) * 0.06);
      ctx.scale(0.92, 0.92);
      const sp = S.miniDuck;
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
    // 大鸭子偶尔「嘎」气泡
    {
      const duck = BIG.find((p) => p.key === 'duck');
      if (inView(view, duck.x, duck.y, 360)) drawQuack(ctx, t, duck);
    }
  }

  function drawQuack(ctx, t, p) {
    const T = 9.5;
    const raw = ((t + 3.2) % T) / T;
    if (raw > 0.26) return;
    const k = raw / 0.26;
    const s = p.s || 1;
    const bob = Math.sin(t * 0.85 + p.phase) * p.bob;
    const bx0 = p.x + 74 * s;
    const by0 = p.y - 196 * s + bob;
    // 声音小弧（从嘴部扩散）
    ctx.save();
    ctx.strokeStyle = 'rgba(255,247,230,0.9)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const kk = clamp(k * 1.3 - i * 0.18, 0, 1);
      if (kk <= 0) continue;
      ctx.globalAlpha = Math.sin(Math.PI * kk) * 0.85;
      ctx.beginPath();
      ctx.arc(bx0 + 8, by0 - 6, 24 + kk * 26 + i * 14, -0.55, 0.45);
      ctx.stroke();
    }
    ctx.restore();
    // 上升的小气泡
    for (let i = 0; i < 5; i++) {
      const kk = clamp(k * 1.22 - i * 0.075, 0, 1);
      if (kk <= 0) continue;
      const a = Math.sin(Math.PI * kk) * 0.95;
      const bx = bx0 + 22 + Math.sin(kk * 4.4 + i * 1.9) * 26 + i * 10;
      const by = by0 - 12 - kk * (84 + i * 14);
      const r = (8 + i * 2.6) * (0.7 + 0.55 * kk);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.drawImage(bubbleSprite, bx - r, by - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  function drawBubbles(ctx, t, view) {
    for (const b of FRONT_BUBBLES) {
      if (!inView(view, b.x, b.y, 60)) continue;
      const k = (t * b.sp + b.ph) % 1;
      const y = b.y - k * 46;
      const x = b.x + Math.sin(k * 6 + b.ph * 9) * 7 * b.wob;
      const a = Math.sin(Math.PI * k) * 0.8;
      if (a < 0.03) continue;
      const r = b.r * (0.55 + 0.6 * k);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.drawImage(bubbleSprite, x - r, y - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  /* ----------------------------------------------------------------
   * 道具绘制（大件/小件/棕榈轻摆）
   * ---------------------------------------------------------------- */
  function drawPalm(ctx, palm, p, t) {
    const sp = S[palm.sp];
    if (!sp) return;
    const ps = (p.s || 1) * (palm.scale || 1);
    const bob = Math.sin(t * 0.85 + p.phase) * p.bob * 0.5;
    const rot = Math.sin(t * 0.82 + palm.phase + p.phase * 0.6) * palm.amp;
    ctx.save();
    ctx.translate(p.x + palm.dx * (p.s || 1), p.y + palm.dy * (p.s || 1) + bob);
    ctx.rotate(rot);
    ctx.scale(ps, ps);
    ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
    ctx.restore();
  }

  function drawProps(ctx, t, view) {
    for (const item of DRAW_ORDER) {
      const p = item.p;
      if (!inView(view, p.x, p.y, p.cull || 200)) continue;
      if (p.palms) {
        for (const pm of p.palms) drawPalm(ctx, pm, p, t);
      }
      const sp = S[p.key];
      if (!sp) continue;
      const s = p.s || 1;
      const bob = Math.sin(t * 0.85 + p.phase) * p.bob;
      const rot = p.noRot ? 0 : Math.sin(t * 0.62 + p.phase * 1.37) * p.rotAmp;
      ctx.save();
      ctx.translate(p.x, p.y + bob);
      if (rot) ctx.rotate(rot);
      if (s !== 1) ctx.scale(s, s);
      ctx.drawImage(sp.canvas, -sp.ax, -sp.ay, sp.w, sp.h);
      ctx.restore();
    }
  }

  /* ----------------------------------------------------------------
   * drawBack / drawFront
   * ---------------------------------------------------------------- */
  function viewOf(cam) {
    const vw = cam.w || 1600;
    const vh = cam.h || 900;
    const ox = vw / 2 - cam.x + (cam.shakeX || 0);
    const oy = vh / 2 - cam.y + (cam.shakeY || 0);
    return {
      ox, oy, vw, vh,
      x0: cam.x - vw / 2 - (cam.shakeX || 0) - 40,
      x1: cam.x + vw / 2 - (cam.shakeX || 0) + 40,
      y0: cam.y - vh / 2 - (cam.shakeY || 0) - 40,
      y1: cam.y + vh / 2 - (cam.shakeY || 0) + 40,
    };
  }

  function drawBack(ctx, cam, t) {
    const view = viewOf(cam);
    ctx.save();
    ctx.translate(view.ox, view.oy);
    drawDeep(ctx, t, view);
    drawBoundary(ctx, t, view);
    drawUnderwater(ctx, t, view);
    drawSparkleList(ctx, t, view, WATER_SPARKLES, 0.9);
    drawProps(ctx, t, view);
    drawDucksAndFx(ctx, t, view);
    ctx.restore();
  }

  function drawFront(ctx, cam, t) {
    const view = viewOf(cam);
    ctx.save();
    ctx.translate(view.ox, view.oy);
    drawSparkleList(ctx, t, view, HERO_SPARKLES, 1.05);
    drawBubbles(ctx, t, view);
    ctx.restore();

    // 屏幕空间：暖阳、光束、克制暗角
    const { vw, vh } = view;
    const ov = getOverlays(ctx, vw, vh);
    ctx.save();
    ctx.fillStyle = ov.warm;
    ctx.fillRect(0, 0, vw, vh);
    // 两道柔和光束（预渲染贴图平移/呼吸）
    const a1 = 0.09 + 0.035 * Math.sin(t * 0.33);
    const a2 = 0.065 + 0.03 * Math.sin(t * 0.27 + 1.8);
    ctx.globalAlpha = a1;
    ctx.drawImage(beamSprite, -60 + Math.sin(t * 0.21) * 28, -150, 760, 900);
    ctx.globalAlpha = a2;
    ctx.drawImage(beamSprite, vw * 0.28 + Math.sin(t * 0.17 + 1.4) * 34, -180, 900, 1020);
    ctx.globalAlpha = 1;
    ctx.fillStyle = ov.vig;
    ctx.fillRect(0, 0, vw, vh);
    ctx.restore();
  }

  /* ----------------------------------------------------------------
   * 首页海报（独立模块；见 scenery-menu.js）
   * ---------------------------------------------------------------- */
  const menuRenderer = createMenuRenderer({ W, H, S, tiles, seed });
  function drawMenuScene(ctx, w, h, t) {
    menuRenderer.draw(ctx, w, h, t);
  }

  return {
    width: W,
    height: H,
    props,
    drawWater,
    drawBack,
    drawFront,
    drawMenuScene,
    setQuality,
    getQuality: () => quality,
    // 调试/自试信息（非契约必需）
    _debug: {
      buildSpritesMs,
      buildTilesMs,
      lagoon: LAGOON,
      rope: ROPE,
      sprites: S,
      tiles,
    },
  };
}
