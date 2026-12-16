/**
 * scenery-props.js — 水上乐园道具贴图（预渲染，TEX=2x）。
 * 每个 painter 在「锚点为原点」的逻辑坐标里作画；锚点 = 水线/漂浮中心。
 * 风格：贴纸卡通 + 深墨蓝描边 + 左上高光 + 右下软阴影 + 泡沫环。
 */
import {
  PAL, INK, TAU, TEX, makeRng, rr, clamp, lerp,
  makeSprite, lin, rad, sticker, fillPath, strokePath, clipTo, gloss,
  ellipsePath, smoothPath, roundRectPath, starPath, capsulePath,
  paintFoamRing, paintShadow, paintSplash, makeSparkleSprite, makeFoamBlobSprite,
} from './scenery-core.js';

const C = PAL;

/* ================================================================
 * 小工具
 * ================================================================ */

/** 迷你泡沫环（小泳圈 / 浮球用）。 */
export function paintMiniFoam(ctx, cx, cy, rx, ry, seed = 1) {
  const rng = makeRng(seed);
  ctx.save();
  ctx.strokeStyle = 'rgba(6,78,110,0.36)';
  ctx.lineWidth = Math.max(4, rx * 0.11);
  ctx.beginPath();
  ctx.ellipse(cx, cy + 1.5, rx * 1.02, ry * 1.04, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.97)';
  ctx.lineWidth = Math.max(4, rx * 0.12);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214,253,255,0.92)';
  ctx.lineWidth = Math.max(2.5, rx * 0.06);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.82, ry * 0.78, 0, 0, TAU);
  ctx.stroke();
  const n = Math.max(5, Math.round(rx / 8));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng() * 0.5;
    const m = rr(rng, 0.94, 1.16);
    ctx.fillStyle = 'rgba(255,255,255,0.97)';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m, rr(rng, 2.2, 4.6), 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** 完整泳圈（甜甜圈形）：渐变底 + 条纹 + 高光 + 墨线，圆环内孔透明。 */
export function paintSwimRing(ctx, cx, cy, rx, ry, tube, opts = {}) {
  const {
    base = ['#ffa6c9', '#ff4f93'],
    stripe = ['#fff7e6', '#ff5f9e'],
    n = 12, phase = 0.12, lw = 5.5,
  } = opts;
  const irx = rx - tube * 2;
  const iry = ry - tube * 1.08;
  const iy = cy - tube * 0.35;
  const donut = (g) => {
    g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
    g.ellipse(cx, iy, irx, iry, 0, 0, TAU);
  };
  // 墨线（先画，再填色盖掉内半，形成外扩 lw 的干净轮廓）
  ctx.save();
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  donut(ctx);
  ctx.fill('evenodd');
  ctx.stroke();
  ctx.restore();
  // 填色 + 条纹 + 高光
  ctx.save();
  ctx.beginPath();
  donut(ctx);
  ctx.fillStyle = lin(ctx, cx - rx, cy - ry, cx + rx, cy + ry, [[0, base[0]], [1, base[1]]]);
  ctx.fill('evenodd');
  ctx.clip('evenodd');
  for (let i = 0; i < n; i++) {
    const a0 = phase + (i / n) * TAU;
    const a1 = phase + ((i + 1) / n) * TAU;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, a0, a1, false);
    ctx.ellipse(cx, iy, irx, iry, 0, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = stripe[i % stripe.length];
    ctx.fill();
  }
  // 内部暗部（下缘）
  ctx.fillStyle = 'rgba(120,20,70,0.16)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.55, rx * 0.98, ry * 0.62, 0, 0, TAU);
  ctx.fill();
  // 左上高光弧
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = Math.max(4, tube * 0.32);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - tube * 0.62, ry - tube * 0.62, 0, Math.PI * 1.04, Math.PI * 1.46);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - tube * 0.62, ry - tube * 0.62, 0, Math.PI * 1.55, Math.PI * 1.67);
  ctx.stroke();
  ctx.restore();
}

/** 泳圈的前半圈（盖在鸭子/身体下方，形成「坐在圈里」的层次）。 */
export function paintSwimRingFront(ctx, cx, cy, rx, ry, tube, opts = {}) {
  const {
    base = ['#ffa6c9', '#ff4f93'],
    stripe = ['#fff7e6', '#ff5f9e'],
    n = 12, phase = 0.12, lw = 5.5,
    a0 = 0.02, a1 = Math.PI - 0.02,
  } = opts;
  const irx = rx - tube * 2;
  const iry = ry - tube * 1.08;
  const iy = cy - tube * 0.35;
  // 墨线：只描外弧与内弧，两端不封口（与后半圈无缝衔接）
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 2;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, a0, a1, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, iy, irx, iry, 0, a0, a1, false);
  ctx.stroke();
  ctx.restore();
  // 填色
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, a0, a1, false);
  ctx.ellipse(cx, iy, irx, iry, 0, a1, a0, true);
  ctx.closePath();
  ctx.fillStyle = lin(ctx, cx - rx, cy - ry, cx + rx, cy + ry, [[0, base[0]], [1, base[1]]]);
  ctx.fill();
  ctx.clip();
  for (let i = 0; i < n; i++) {
    let s0 = phase + (i / n) * TAU;
    let s1 = phase + ((i + 1) / n) * TAU;
    if (s1 < a0 || s0 > a1) continue;
    s0 = Math.max(s0, a0);
    s1 = Math.min(s1, a1);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, s0, s1, false);
    ctx.ellipse(cx, iy, irx, iry, 0, s1, s0, true);
    ctx.closePath();
    ctx.fillStyle = stripe[i % stripe.length];
    ctx.fill();
  }
  // 前半圈下缘阴影 + 高光
  ctx.fillStyle = 'rgba(120,20,70,0.14)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.8, rx * 0.9, ry * 0.46, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = Math.max(4, tube * 0.28);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - tube * 0.66, ry - tube * 0.56, 0, Math.PI * 0.66, Math.PI * 0.92);
  ctx.stroke();
  ctx.restore();
}

/** 小黄鸭（朝右），供鸭群/世界小鸭共用。锚点在脚底水线。 */
function paintDuckling(ctx, s = 1) {
  ctx.save();
  ctx.scale(s, s);
  paintMiniFoam(ctx, 0, 15, 35, 12, 7);
  // 墨线轮廓组
  const tailP = (g) => smoothPath(g, [[-24, -8], [-39, -22], [-33, -4], [-26, 8]], true);
  const bodyP = (g) => ellipsePath(g, -2, -2, 29, 21);
  const headP = (g) => ellipsePath(g, 10, -24, 19, 18);
  sticker(ctx, 4, [
    { p: tailP, fill: '#ffd83d' },
    { p: bodyP, fill: (g) => lin(g, -22, -18, 22, 22, [[0, '#fff8c0'], [0.45, '#ffe159'], [1, '#ffc92f']]) },
    { p: headP, fill: (g) => lin(g, -4, -42, 24, -8, [[0, '#fffac8'], [0.5, '#ffe865'], [1, '#ffd23a']]) },
  ]);
  // 身体下缘阴影
  clipTo(ctx, bodyP, (g) => {
    g.fillStyle = 'rgba(238,148,20,0.3)';
    g.beginPath();
    g.ellipse(-2, 13, 27, 12, 0, 0, TAU);
    g.fill();
  });
  // 小翅膀
  sticker(ctx, 3.2, [{ p: (g) => ellipsePath(g, -7, 0, 15, 10, -0.18), fill: '#ffcf38' }], (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.65)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(-9, -3, 8, 4, -0.35, Math.PI * 1.02, Math.PI * 1.8);
    g.stroke();
  });
  // 嘴（朝右）
  sticker(ctx, 3.2, [{
    p: (g) => smoothPath(g, [[25, -25], [38, -23], [39, -17], [31, -12], [24, -15]], true),
    fill: (g) => lin(g, 24, -28, 36, -12, [[0, '#ffb63e'], [1, '#ff8a1e']]),
  }]);
  // 眼睛 + 高光
  fillPath(ctx, (g) => ellipsePath(g, 17, -29, 3.3, 3.6), INK);
  fillPath(ctx, (g) => ellipsePath(g, 18.2, -30.3, 1.2, 1.2), '#fff');
  gloss(ctx, 2, -35, 7, 3.8, -0.55, 0.8);
  gloss(ctx, -12, -10, 8, 4, -0.5, 0.5);
  // 小水珠
  fillPath(ctx, (g) => ellipsePath(g, 33, 3, 3, 4), 'rgba(255,255,255,0.9)');
  fillPath(ctx, (g) => ellipsePath(g, -34, 10, 2.4, 3), 'rgba(255,255,255,0.85)');
  ctx.restore();
}

/* ================================================================
 * 巨型墨镜小黄鸭浮岛 (~380px)
 * ================================================================ */
function paintGiantDuck(ctx) {
  // 锚点 = 泳圈水线中心；鸭子朝镜头正面
  paintFoamRing(ctx, 0, 72, 232, 96, 11, { bubbles: 24 });

  // 泳圈后半圈
  const ring = { base: ['#ffb3d1', '#ff4f93'], stripe: ['#fff7e6', '#ff5f9e'], n: 12, phase: 0.12, lw: 7.5 };
  paintSwimRing(ctx, 0, 48, 194, 92, 44, ring);

  // 鸭子本体（身体 + 头 + 呆毛）
  const bodyP = (g) => ellipsePath(g, 0, -30, 152, 136);
  const headP = (g) => ellipsePath(g, 0, -180, 107, 101);
  const tuftP = (g) => smoothPath(g, [[-34, -266], [-40, -300], [-14, -316], [-6, -290], [8, -320], [28, -304], [22, -276], [36, -270]], true);
  sticker(ctx, 8, [
    { p: tuftP, fill: '#ffe45c' },
    { p: bodyP, fill: (g) => lin(g, -130, -150, 130, 130, [[0, '#fff6ac'], [0.4, '#ffe45c'], [0.76, '#ffd23a'], [1, '#f6b322']]) },
    { p: headP, fill: (g) => lin(g, -95, -270, 85, -90, [[0, '#fffbc4'], [0.45, '#ffe969'], [1, '#ffca33']]) },
  ]);
  // 头部投影到身体
  clipTo(ctx, bodyP, (g) => {
    const gr = g.createRadialGradient(0, -84, 20, 0, -84, 130);
    gr.addColorStop(0, 'rgba(214,126,10,0.34)');
    gr.addColorStop(0.65, 'rgba(214,126,10,0.14)');
    gr.addColorStop(1, 'rgba(214,126,10,0)');
    g.fillStyle = gr;
    g.fillRect(-160, -230, 320, 260);
  });
  // 身体右下暗部
  clipTo(ctx, bodyP, (g) => {
    const gr = g.createRadialGradient(120, 90, 10, 120, 90, 170);
    gr.addColorStop(0, 'rgba(226,124,12,0.34)');
    gr.addColorStop(1, 'rgba(226,124,12,0)');
    g.fillStyle = gr;
    g.fillRect(-170, -170, 340, 330);
  });
  // 头部右下暗部
  clipTo(ctx, headP, (g) => {
    const gr = g.createRadialGradient(84, -116, 10, 84, -116, 150);
    gr.addColorStop(0, 'rgba(226,134,12,0.36)');
    gr.addColorStop(1, 'rgba(226,134,12,0)');
    g.fillStyle = gr;
    g.fillRect(-120, -290, 240, 220);
  });
  // 身体大高光（左侧）
  clipTo(ctx, bodyP, (g) => {
    g.save();
    g.translate(-92, -58);
    g.rotate(-0.58);
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.beginPath();
    g.ellipse(0, 0, 26, 74, 0, 0, TAU);
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath();
    g.ellipse(-132, -32, 9, 17, -0.3, 0, TAU);
    g.fill();
  });
  // 头部高光弧
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, -180, 84, 78, 0, Math.PI * 1.05, Math.PI * 1.38);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(-72, -226, 11, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 小翅膀（两侧，先画在身体之上、泳圈前圈之下）
  for (const sx of [-1, 1]) {
    const wingP = (g) => ellipsePath(g, sx * 142, -38, 29, 45, sx * 0.42);
    sticker(ctx, 6.5, [{
      p: wingP,
      fill: (g) => lin(g, sx * 110 - 32, -84, sx * 110 + 32, 10, [[0, '#ffe45c'], [0.6, '#ffcf35'], [1, '#f2ab1e']]),
    }]);
    clipTo(ctx, wingP, (g) => {
      g.fillStyle = 'rgba(214,126,10,0.22)';
      g.beginPath();
      g.ellipse(sx * 152, 8, 28, 28, 0, 0, TAU);
      g.fill();
    });
    gloss(ctx, sx * 131, -54, 6, 19, sx * 0.35, 0.6);
    ctx.save();
    ctx.strokeStyle = 'rgba(190,112,10,0.5)';
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(sx * 144, -30, 13, 23, sx * 0.38, sx > 0 ? 0.4 : Math.PI - 0.4, sx > 0 ? 1.5 : Math.PI - 1.5);
    ctx.stroke();
    ctx.restore();
  }

  // 腮红
  for (const sx of [-1, 1]) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,112,132,0.55)';
    ctx.beginPath();
    ctx.ellipse(sx * 76, -126, 23, 13, sx * 0.12, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 嘴：上喙 + 下喙
  const upperBeak = (g) => smoothPath(g, [
    [-48, -128], [-40, -146], [-16, -148], [0, -154], [16, -148], [40, -146], [48, -128],
    [40, -108], [18, -99], [0, -97], [-18, -99], [-40, -108],
  ], true);
  const lowerBeak = (g) => smoothPath(g, [[-32, -104], [0, -96], [32, -104], [27, -84], [0, -76], [-27, -84]], true);
  sticker(ctx, 6.5, [
    { p: lowerBeak, fill: (g) => lin(g, 0, -106, 0, -72, [[0, '#ff9a2e'], [1, '#f07a1a']]) },
    { p: upperBeak, fill: (g) => lin(g, 0, -156, 0, -96, [[0, '#ffc447'], [0.55, '#ffa62c'], [1, '#ff8a1e']]) },
  ]);
  // 嘴高光 + 嘴角
  gloss(ctx, -20, -136, 17, 7, -0.22, 0.7);
  gloss(ctx, 16, -126, 8, 3.5, 0.1, 0.45);
  ctx.save();
  ctx.strokeStyle = 'rgba(180,84,10,0.65)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-34, -102);
  ctx.quadraticCurveTo(0, -92, 34, -102);
  ctx.stroke();
  ctx.restore();

  // 墨镜（酷酷的歪戴）
  ctx.save();
  ctx.translate(0, -196);
  ctx.rotate(-0.055);
  // 镜腿
  sticker(ctx, 6, [
    { p: (g) => capsulePath(g, -88, -4, -120, 4, 8), fill: '#1b3d58' },
    { p: (g) => capsulePath(g, 88, -4, 120, 4, 8), fill: '#1b3d58' },
  ]);
  // 鼻梁
  sticker(ctx, 6, [{ p: (g) => roundRectPath(g, -19, -11, 38, 20, 9), fill: '#1b3d58' }]);
  for (const sx of [-1, 1]) {
    const cx = sx * 47;
    // 镜框
    const frameP = (g) => roundRectPath(g, cx - 45, -37, 90, 74, 28);
    sticker(ctx, 7.5, [{
      p: frameP,
      fill: (g) => lin(g, cx - 40, -40, cx + 40, 40, [[0, '#2c5c78'], [0.45, '#173a55'], [1, '#0d263c']]),
    }]);
    // 镜片
    clipTo(ctx, frameP, (g) => {
      const lensP = (h) => roundRectPath(h, cx - 33, -25, 66, 50, 19);
      g.beginPath();
      lensP(g);
      g.fillStyle = lin(g, cx - 34, -26, cx + 34, 26, [[0, '#23809a'], [0.45, '#11506a'], [1, '#0a2c44']]);
      g.fill();
      g.save();
      g.clip();
      // 斜向反光
      g.fillStyle = 'rgba(168,250,255,0.5)';
      g.beginPath();
      g.moveTo(cx - 31, -25);
      g.lineTo(cx - 8, -25);
      g.lineTo(cx + 16, 25);
      g.lineTo(cx - 7, 25);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.beginPath();
      g.moveTo(cx - 18, -25);
      g.lineTo(cx - 11, -25);
      g.lineTo(cx + 10, 25);
      g.lineTo(cx + 3, 25);
      g.closePath();
      g.fill();
      g.restore();
    });
    // 镜框高光
    ctx.save();
    ctx.strokeStyle = 'rgba(190,240,255,0.65)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(cx, -2, 38, 30, 0, Math.PI * 1.08, Math.PI * 1.36);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 前圈（盖住鸭子下半身）
  paintSwimRingFront(ctx, 0, 48, 194, 92, 44, { ...ring });

  // 泳圈上的小星星挂饰 + 前圈高光
  sticker(ctx, 4.5, [{
    p: (g) => starPath(g, -122, 104, 17, 8, 5, -Math.PI / 2 + 0.25),
    fill: (g) => lin(g, -138, 88, -106, 120, [[0, '#fff3a0'], [1, '#ffd83d']]),
  }]);
  gloss(ctx, -128, 96, 4, 2.5, -0.5, 0.85);
  sticker(ctx, 4.5, [{
    p: (g) => heartPathLocal(g, 118, 100, 13),
    fill: (g) => lin(g, 108, 88, 128, 112, [[0, '#ffd0e4'], [1, '#ff5f9e']]),
  }]);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, 48, 160, 62, 0, Math.PI * 0.14, Math.PI * 0.36);
  ctx.stroke();
  ctx.restore();

  // 鸭子周围的小水珠 + 星点
  const sp = makeSparkleSprite(64);
  for (const [x, y, s, a] of [[-196, -120, 1.1, 0.95], [178, -218, 0.8, 0.85], [148, -60, 0.55, 0.7], [-150, 150, 0.6, 0.75]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(sp, x - 32 * s, y - 32 * s, 64 * s, 64 * s);
    ctx.restore();
  }
  paintSplash(ctx, -176, 92, 26, 5);
  paintSplash(ctx, 182, 82, 22, 9);
}

function heartPathLocal(ctx, cx, cy, s, rot = 0.12) {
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

/* ================================================================
 * 泳圈 / 浮具
 * ================================================================ */

function paintDonut(ctx) {
  paintMiniFoam(ctx, 0, 34, 58, 21, 21);
  const cx = 0, cy = -6;
  // 甜甜圈：外圈微扁，因俯视略倾斜
  const outer = (g) => ellipsePath(g, cx, cy, 58, 48);
  const hole = (g) => ellipsePath(g, cx, cy - 5, 21, 15);
  // 墨线底
  ctx.save();
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 11;
  ctx.beginPath();
  outer(ctx);
  hole(ctx);
  ctx.fill('evenodd');
  ctx.stroke();
  ctx.restore();
  // 面包体（下半露出）
  ctx.save();
  ctx.beginPath();
  outer(ctx);
  hole(ctx);
  ctx.fillStyle = lin(ctx, -50, -50, 40, 46, [[0, '#ffe1a0'], [0.5, '#f6c674'], [1, '#dda04a']]);
  ctx.fill('evenodd');
  ctx.clip('evenodd');
  // 面包底边亮/暗
  ctx.fillStyle = 'rgba(180,110,40,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 44, 60, 18, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 粉色糖霜（带滴落边缘）
  ctx.save();
  ctx.beginPath();
  const icingPts = [
    [-56, -6], [-54, -28], [-38, -45], [-14, -52], [12, -53], [38, -46], [54, -30], [58, -8],
    [56, 8], [48, 12], [44, 0], [36, 14], [28, 22], [22, 12], [16, 26], [4, 34], [-2, 22], [-12, 34], [-22, 26], [-28, 14], [-38, 20], [-44, 10], [-52, 14], [-56, 4],
  ];
  smoothPath(ctx, icingPts, true);
  hole(ctx);
  ctx.fillStyle = lin(ctx, -54, -52, 46, 40, [[0, '#ffc0dc'], [0.45, '#ff7fb4'], [1, '#ff4f93']]);
  ctx.fill('evenodd');
  ctx.clip('evenodd');
  // 糖霜高光
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, -5, 43, 34, 0, Math.PI * 1.08, Math.PI * 1.44);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.ellipse(-34, -28, 9, 5, -0.7, 0, TAU);
  ctx.fill();
  // 糖粒
  const rng = makeRng(77);
  const colors = ['#ffffff', '#ffe45c', '#9be24a', '#3f8cff', '#ffd0e4', '#ffd83d'];
  for (let i = 0; i < 15; i++) {
    const a = rng() * TAU;
    const rad_ = 24 + rng() * 26;
    const x = Math.cos(a) * rad_ * 0.95;
    const y = Math.sin(a) * rad_ * 0.72 - 4;
    if (Math.abs(x) < 22 && Math.abs(y + 5) < 16) continue;
    const ang = rng() * TAU;
    const len = rr(rng, 7, 12);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = colors[i % colors.length];
    ctx.strokeStyle = 'rgba(11,51,85,0.75)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(-len / 2, -3.6, len, 7.2, 3.6);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  // 内孔墨线重描 + 孔内阴影
  strokePath(ctx, (g) => ellipsePath(g, cx, cy - 5, 21, 15), INK, 5);
  // 甜甜圈上的小水滴
  paintSplash(ctx, 58, 26, 14, 4);
  fillPath(ctx, (g) => ellipsePath(g, -66, 26, 3.2, 4), 'rgba(255,255,255,0.9)');
}

function paintFlamingo(ctx) {
  paintMiniFoam(ctx, 0, 34, 76, 27, 23);
  const ring = { base: ['#ffa6c9', '#ff4f93'], stripe: ['#ffc6dd', '#ff7fb0'], n: 12, phase: 0.1, lw: 5.8 };
  paintSwimRing(ctx, 0, 30, 66, 33, 24, ring);

  // 脖子 + 头（从圈后探出，优雅的 S 形）
  const neckP = (g) => smoothPath(g, [
    [-4, 34], [-24, 8], [-36, -26], [-40, -58], [-46, -84],
    [-32, -88], [-24, -58], [-14, -28], [4, 0], [16, 24], [8, 38],
  ], true);
  sticker(ctx, 5.6, [{ p: neckP, fill: (g) => lin(g, -44, -80, 6, 30, [[0, '#ffd0e4'], [0.5, '#ff8fbd'], [1, '#ff4f93']]) }]);
  // 头
  const headP = (g) => ellipsePath(g, -44, -94, 23, 21, -0.12);
  sticker(ctx, 5.6, [{ p: headP, fill: (g) => lin(g, -64, -112, -24, -76, [[0, '#ffe0ee'], [0.5, '#ff9ac2'], [1, '#ff5f9e']]) }]);
  // 喙：奶白根 + 黑尖
  sticker(ctx, 4.8, [{
    p: (g) => smoothPath(g, [[-56, -104], [-68, -104], [-82, -96], [-86, -86], [-76, -82], [-62, -86], [-54, -92]], true),
    fill: (g) => lin(g, -60, -100, -84, -84, [[0, '#fff7e6'], [0.55, '#ffe1c4'], [1, '#fff7e6']]),
  }]);
  sticker(ctx, 4.2, [{
    p: (g) => smoothPath(g, [[-76, -96], [-88, -93], [-93, -84], [-84, -79], [-74, -83], [-70, -88]], true),
    fill: '#17324c',
  }]);
  // 眼睛（眨眼感：上眼线 + 瞳孔）
  fillPath(ctx, (g) => ellipsePath(g, -49, -99, 6.5, 6.8), '#ffffff');
  fillPath(ctx, (g) => ellipsePath(g, -50.5, -99, 3.4, 3.8), INK);
  fillPath(ctx, (g) => ellipsePath(g, -49.6, -100.6, 1.3, 1.3), '#fff');
  strokePath(ctx, (g) => { g.moveTo(-56, -102); g.quadraticCurveTo(-49, -107, -43, -102); }, INK, 3.4);
  // 腮红 + 头冠小羽
  fillPath(ctx, (g) => ellipsePath(g, -36, -88, 6, 4, 0.2), 'rgba(255,95,158,0.5)');
  sticker(ctx, 4, [{ p: (g) => smoothPath(g, [[-54, -112], [-58, -126], [-48, -118], [-42, -128], [-40, -112]], true), fill: '#ff8fbd' }]);

  // 前圈
  paintSwimRingFront(ctx, 0, 30, 66, 33, 24, ring);

  // 翅膀（前圈上的粉色羽翼）
  const wingP = (g) => smoothPath(g, [[-24, 30], [-8, 18], [18, 20], [38, 32], [26, 46], [4, 50], [-16, 44]], true);
  sticker(ctx, 4.6, [{ p: wingP, fill: (g) => lin(g, -20, 18, 30, 48, [[0, '#ff9ac2'], [1, '#ff4f93']]) }]);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, 28);
  ctx.quadraticCurveTo(6, 26, 22, 34);
  ctx.moveTo(-4, 37);
  ctx.quadraticCurveTo(8, 35, 20, 40);
  ctx.stroke();
  ctx.restore();
  // 前圈高光
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, 30, 52, 24, 0, Math.PI * 0.64, Math.PI * 0.9);
  ctx.stroke();
  ctx.restore();
  paintSplash(ctx, 64, 24, 14, 10);
}

function paintUnicorn(ctx) {
  paintMiniFoam(ctx, 0, 36, 82, 28, 27);
  const ring = { base: ['#fffdf6', '#ffe3f0'], stripe: ['#ffd0e4', '#fff7e6', '#d6f4ff', '#fff7e6', '#fff3b0', '#fff7e6'], n: 12, phase: 0.08, lw: 5.8 };
  paintSwimRing(ctx, 0, 32, 70, 35, 25, ring);

  // 彩虹鬃毛（在头后）
  const mane = [
    { pts: [[-52, -96], [-78, -86], [-92, -60], [-84, -38], [-70, -52], [-64, -72], [-46, -82]], col: ['#ff8fbd', '#ff5f9e'] },
    { pts: [[-46, -108], [-74, -104], [-94, -84], [-92, -62], [-74, -72], [-64, -92], [-44, -96]], col: ['#ffe45c', '#ffc23a'] },
    { pts: [[-34, -114], [-60, -122], [-82, -112], [-86, -92], [-66, -96], [-54, -108], [-36, -104]], col: ['#9be24a', '#6fc034'] },
    { pts: [[-22, -112], [-42, -132], [-62, -134], [-70, -118], [-52, -116], [-40, -112], [-26, -102]], col: ['#7fe0f0', '#38b8e8'] },
  ];
  for (const m of mane) {
    sticker(ctx, 4.8, [{ p: (g) => smoothPath(g, m.pts, true), fill: (g) => lin(g, -90, -130, -40, -40, [[0, m.col[0]], [1, m.col[1]]]) }]);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(m.pts[1][0] + 4, m.pts[1][1] + 6);
    ctx.quadraticCurveTo(m.pts[2][0] + 8, m.pts[2][1] + 12, m.pts[3][0] + 8, m.pts[3][1] - 4);
    ctx.stroke();
    ctx.restore();
  }

  // 脖子
  const neckP = (g) => smoothPath(g, [[-6, 34], [-22, 8], [-30, -24], [-34, -56], [-38, -80], [-18, -82], [-12, -52], [-6, -22], [8, 6], [16, 28], [8, 40]], true);
  sticker(ctx, 5.6, [{ p: neckP, fill: (g) => lin(g, -38, -74, 8, 28, [[0, '#ffffff'], [0.55, '#fff3f8'], [1, '#ffd6e8']]) }]);
  // 头
  const headP = (g) => ellipsePath(g, -32, -88, 27, 23, -0.1);
  const snoutP = (g) => ellipsePath(g, -10, -80, 17, 13, 0.12);
  sticker(ctx, 5.6, [
    { p: snoutP, fill: (g) => lin(g, -20, -92, 4, -68, [[0, '#ffffff'], [1, '#ffd6e8']]) },
    { p: headP, fill: (g) => lin(g, -56, -110, -10, -64, [[0, '#ffffff'], [0.6, '#fff3f8'], [1, '#ffcfe4']]) },
  ]);
  // 耳朵
  sticker(ctx, 4.8, [
    { p: (g) => smoothPath(g, [[-48, -106], [-54, -128], [-38, -116], [-34, -102]], true), fill: '#fff7fb' },
    { p: (g) => smoothPath(g, [[-26, -112], [-22, -134], [-10, -120], [-12, -104]], true), fill: '#fff7fb' },
  ]);
  fillPath(ctx, (g) => smoothPath(g, [[-46, -110], [-49, -122], [-40, -114], [-38, -106]], true), '#ffb3d1');
  fillPath(ctx, (g) => smoothPath(g, [[-24, -114], [-22, -126], [-15, -118], [-15, -108]], true), '#ffb3d1');
  // 金色螺旋角
  const hornP = (g) => smoothPath(g, [[-36, -112], [-40, -146], [-32, -170], [-20, -158], [-22, -132], [-22, -112]], true);
  sticker(ctx, 5, [{ p: hornP, fill: (g) => lin(g, -42, -168, -18, -110, [[0, '#fff6b0'], [0.45, '#ffd83d'], [1, '#ffab2e']]) }]);
  ctx.save();
  ctx.strokeStyle = 'rgba(214,130,16,0.85)';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-39, -146);
  ctx.quadraticCurveTo(-31, -142, -22, -144);
  ctx.moveTo(-40, -160);
  ctx.quadraticCurveTo(-34, -156, -25, -158);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-35, -158);
  ctx.quadraticCurveTo(-36, -148, -31, -138);
  ctx.stroke();
  ctx.restore();

  // 眼睛（开心闭眼弧）+ 腮红 + 鼻孔
  strokePath(ctx, (g) => { g.moveTo(-40, -90); g.quadraticCurveTo(-35, -98, -29, -91); }, INK, 4.6);
  strokePath(ctx, (g) => { g.moveTo(-36, -92); g.lineTo(-37, -96); }, INK, 3.2);
  fillPath(ctx, (g) => ellipsePath(g, -22, -76, 8, 5, -0.1), 'rgba(255,112,152,0.55)');
  fillPath(ctx, (g) => ellipsePath(g, -4, -81, 2.4, 2, 0.2), 'rgba(120,60,90,0.7)');
  fillPath(ctx, (g) => ellipsePath(g, 1, -78, 2.2, 1.8, 0.2), 'rgba(120,60,90,0.7)');
  // 微笑
  strokePath(ctx, (g) => { g.moveTo(-12, -72); g.quadraticCurveTo(-7, -67, -1, -71); }, INK, 3.2);

  // 前圈
  paintSwimRingFront(ctx, 0, 32, 70, 35, 25, ring);

  // 圈上的小星星
  for (const [x, y, r, col] of [[-34, 44, 10, '#ffe45c'], [40, 46, 8, '#ffc0dc'], [12, 56, 6, '#b8f0ff']]) {
    sticker(ctx, 3.2, [{ p: (g) => starPath(g, x, y, r, r * 0.46, 5, -Math.PI / 2 + 0.2), fill: col }]);
  }
  // 高光
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, 32, 56, 26, 0, Math.PI * 0.66, Math.PI * 0.9);
  ctx.stroke();
  ctx.restore();
  paintSplash(ctx, 66, 28, 14, 13);
}

function paintBeachball(ctx) {
  paintMiniFoam(ctx, 0, 22, 35, 13, 33);
  const R = 30;
  const cy = -8;
  const ballP = (g) => ellipsePath(g, 0, cy, R, R);
  ctx.save();
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ballP(ctx);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ballP(ctx);
  ctx.clip();
  const cols = ['#ff5a36', '#fff7e6', '#ffd83d', '#3f8cff', '#ff5f9e', '#fff7e6'];
  for (let i = 0; i < 6; i++) {
    const a0 = -Math.PI / 2 + (i / 6) * TAU + 0.25;
    const a1 = -Math.PI / 2 + ((i + 1) / 6) * TAU + 0.26;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.arc(0, cy, R + 4, a0, a1);
    ctx.closePath();
    ctx.fillStyle = cols[i];
    ctx.fill();
  }
  // 球面暗部 + 高光
  const g = ctx.createRadialGradient(-10, cy - 12, 2, 0, cy, R * 1.15);
  g.addColorStop(0, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.addColorStop(0.78, 'rgba(10,50,80,0.08)');
  g.addColorStop(1, 'rgba(10,50,80,0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(-R - 2, cy - R - 2, R * 2 + 4, R * 2 + 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(0, cy, R * 0.68, R * 0.68, 0, Math.PI * 1.07, Math.PI * 1.36);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(-13, cy - 17, 5, 3, -0.6, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 小气泡
  paintSplash(ctx, 30, 18, 12, 15);
  fillPath(ctx, (g) => ellipsePath(g, -34, 16, 3, 4), 'rgba(255,255,255,0.9)');
}

function paintNoodle(ctx) {
  paintMiniFoam(ctx, 0, 24, 62, 19, 37);
  // 弯曲浮条：中心线 + 半宽带
  const pts = [[-56, 6], [-30, -8], [4, -12], [34, -8], [56, 4]];
  const half = 15;
  const edges = offsetPath(pts, half);
  const band = (g) => smoothPath(g, [...edges.left, ...edges.right.slice().reverse()], true);
  sticker(ctx, 5, [{ p: band, fill: (g) => lin(g, -60, -26, 60, 20, [[0, '#ffe45c'], [0.5, '#ffd036'], [1, '#f7a81f']]) }]);
  ctx.save();
  ctx.beginPath();
  band(ctx);
  ctx.clip();
  // 斜向条纹（珊瑚/白）
  for (let i = -7; i < 8; i++) {
    const x = i * 22;
    ctx.save();
    ctx.translate(x, 0);
    ctx.rotate(0.42);
    ctx.fillStyle = i % 2 === 0 ? '#ff5f9e' : '#fff7e6';
    ctx.fillRect(-7, -40, 14, 80);
    ctx.restore();
  }
  // 顶部高光
  ctx.strokeStyle = 'rgba(255,255,255,0.72)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-44, -2);
  ctx.quadraticCurveTo(-8, -20, 30, -14);
  ctx.stroke();
  ctx.restore();
  // 左端管口
  sticker(ctx, 4.4, [{ p: (g) => ellipsePath(g, -56, 6, 8, 13, 0.2), fill: '#f7a81f' }]);
  fillPath(ctx, (g) => ellipsePath(g, -56, 6, 4.4, 8, 0.2), '#b85f1c');
  paintSplash(ctx, 58, 16, 13, 17);
}

/** 沿折线偏移出左右两条边（简单法线偏移，足够用于平滑带）。 */
function offsetPath(pts, half) {
  const left = [];
  const right = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    left.push([pts[i][0] + nx * half, pts[i][1] + ny * half]);
    right.push([pts[i][0] - nx * half, pts[i][1] - ny * half]);
  }
  return { left, right };
}

function paintLily(ctx) {
  // 水面涟漪（无泡沫环）
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse(4, 16, 78, 34, 0, 0.2, 1.1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(190,250,255,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(4, 16, 88, 40, 0, 0.35, 0.95);
  ctx.stroke();
  ctx.restore();

  const pads = [
    { x: -38, y: 6, r: 31, rot: 0.3, notch: 0.55 },
    { x: 24, y: 16, r: 37, rot: -0.4, notch: 0.42 },
    { x: 52, y: -16, r: 23, rot: 1.1, notch: 0.5 },
  ];
  for (const pd of pads) {
    const padP = (g) => {
      g.moveTo(pd.x, pd.y);
      g.arc(pd.x, pd.y, pd.r, pd.rot + pd.notch, pd.rot + TAU - pd.notch * 0.2);
      g.closePath();
    };
    sticker(ctx, 4.2, [{
      p: padP,
      fill: (g) => lin(g, pd.x - pd.r, pd.y - pd.r, pd.x + pd.r * 0.6, pd.y + pd.r, [[0, '#9be24a'], [0.45, '#5fce5f'], [1, '#2f9a56']]),
    }]);
    // 叶脉
    ctx.save();
    ctx.beginPath();
    padP(ctx);
    ctx.clip();
    ctx.strokeStyle = 'rgba(210,255,150,0.6)';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = pd.rot + 0.6 + i * 0.85;
      ctx.beginPath();
      ctx.moveTo(pd.x, pd.y);
      ctx.lineTo(pd.x + Math.cos(a) * pd.r * 0.86, pd.y + Math.sin(a) * pd.r * 0.86);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(pd.x - pd.r * 0.34, pd.y - pd.r * 0.38, pd.r * 0.34, pd.r * 0.18, -0.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // 荷花
  const lotus = (g) => {
    const petals = [
      [-6, 10, 0], [-22, 4, -0.7], [10, 4, 0.7], [-16, -6, -0.4], [4, -8, 0.4], [-4, -14, 0],
    ];
    for (let i = 0; i < petals.length; i++) {
      const [dx, dy, rot] = petals[i];
      const x = -22 + dx;
      const y = -8 + dy;
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.beginPath();
      g.moveTo(0, 16);
      g.bezierCurveTo(-13, 6, -12, -12, 0, -18);
      g.bezierCurveTo(12, -12, 13, 6, 0, 16);
      g.closePath();
      g.fillStyle = i < 2 ? '#ff8fbd' : i < 4 ? '#ffb3d1' : '#ffd0e4';
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 4;
      g.stroke();
      g.restore();
    }
    g.fillStyle = '#ffe45c';
    g.strokeStyle = INK;
    g.lineWidth = 3.2;
    g.beginPath();
    g.arc(-22, -4, 7.5, 0, TAU);
    g.fill();
    g.stroke();
  };
  sticker(ctx, 4, [{
    p: (g) => smoothPath(g, [[-40, -16], [-36, -30], [-26, -34], [-20, -24], [-14, -34], [-2, -30], [-2, -16], [-8, -8], [-18, -12], [-28, -6], [-36, -8]], true),
    fill: (g) => lin(g, -40, -34, -4, -6, [[0, '#ffc0dc'], [1, '#ff5f9e']]),
  }]);
  lotus(ctx);
  // 花苞
  sticker(ctx, 4, [{
    p: (g) => smoothPath(g, [[52, -26], [58, -44], [66, -32], [63, -20]], true),
    fill: (g) => lin(g, 52, -42, 64, -20, [[0, '#ffd0e4'], [1, '#ff5f9e']]),
  }]);
  fillPath(ctx, (g) => ellipsePath(g, 59, -34, 3, 6, 0.25), 'rgba(255,255,255,0.55)');
  paintSplash(ctx, 34, 34, 11, 19);
}

/* ================================================================
 * 棕榈树（独立贴图，运行时轻摆）
 * ================================================================ */

/** 由中心线采样生成一片棕榈叶路径（宽度先增后减，末端尖）。 */
function makeFrondPath(cx, cy, ang, L, W, arch, droop) {
  const n = 14;
  const cl = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = L * t;
    const y = -Math.sin(t * Math.PI) * arch + droop * t * t;
    cl.push([x, y]);
  }
  const top = [];
  const bot = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = cl[i];
    const pa = cl[Math.max(0, i - 1)];
    const pb = cl[Math.min(n, i + 1)];
    let tx = pb[0] - pa[0];
    let ty = pb[1] - pa[1];
    const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    const nx = -ty;
    const ny = tx;
    const w = W * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * t)), 0.72);
    top.push([p[0] + nx * w, p[1] + ny * w]);
    bot.push([p[0] - nx * w, p[1] - ny * w]);
  }
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const tx = (p) => [cx + p[0] * cos - p[1] * sin, cy + p[0] * sin + p[1] * cos];
  const topW = top.map(tx);
  const botW = bot.map(tx);
  return { path: [...topW, ...botW.reverse()], tip: tx(cl[n]), root: tx(cl[0]) };
}

/** 画一棵棕榈树（基点在 (0,0)），朝向由 lean 控制。 */
export function paintPalm(ctx, opts = {}) {
  const { height = 230, lean = 46, scale = 1, seed = 5, leafScale = 1 } = opts;
  ctx.save();
  ctx.scale(scale, scale);
  const crownX = lean;
  const crownY = -height;
  // 树干中心线
  const trunkPts = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    trunkPts.push([lean * Math.pow(t, 1.5), -height * t]);
  }
  const halfW = (t) => lerp(19, 10, t);
  const left = [];
  const right = [];
  for (let i = 0; i < trunkPts.length; i++) {
    const t = i / (trunkPts.length - 1);
    const p0 = trunkPts[Math.max(0, i - 1)];
    const p1 = trunkPts[Math.min(trunkPts.length - 1, i + 1)];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    left.push([trunkPts[i][0] + nx * halfW(t), trunkPts[i][1] + ny * halfW(t)]);
    right.push([trunkPts[i][0] - nx * halfW(t), trunkPts[i][1] - ny * halfW(t)]);
  }
  const trunkPath = (g) => smoothPath(g, [...left, ...right.slice().reverse()], true);
  sticker(ctx, 6, [{ p: trunkPath, fill: (g) => lin(g, -20, 0, 40, -height, [[0, '#d99b46'], [0.45, '#e8b25c'], [1, '#c97a4a']]) }]);
  ctx.save();
  ctx.beginPath();
  trunkPath(ctx);
  ctx.clip();
  // 树干环纹 + 高光
  ctx.strokeStyle = 'rgba(138,74,42,0.6)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const y = -height * t;
    const x = lean * Math.pow(t, 1.5);
    ctx.beginPath();
    ctx.moveTo(x - 22, y + 2);
    ctx.quadraticCurveTo(x, y + 9, x + 22, y - 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,240,200,0.55)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(6, -24);
  ctx.quadraticCurveTo(14, -height * 0.5, crownX - 6, -height + 18);
  ctx.stroke();
  ctx.restore();

  // 树冠叶片：背面深色 → 正面亮色
  const fronds = [
    { ang: -2.95, L: 118, W: 28, arch: 34, droop: 18, col: ['#2f9a56', '#3fb864'] },
    { ang: -2.42, L: 132, W: 30, arch: 40, droop: 16, col: ['#2f9a56', '#4cc06a'] },
    { ang: 0.38, L: 104, W: 26, arch: 30, droop: 24, col: ['#2f9a56', '#43b964'] },
    { ang: -1.92, L: 138, W: 31, arch: 42, droop: 10, col: ['#3aa85c', '#63d474'] },
    { ang: 0.82, L: 92, W: 24, arch: 26, droop: 28, col: ['#2f9a56', '#45bb66'] },
    { ang: -1.46, L: 136, W: 32, arch: 36, droop: 12, col: ['#4cc06a', '#8be882'] },
    { ang: -1.03, L: 132, W: 31, arch: 36, droop: 16, col: ['#4cc06a', '#96ef88'] },
    { ang: -0.55, L: 122, W: 29, arch: 34, droop: 22, col: ['#3aa85c', '#76df78'] },
    { ang: -0.12, L: 110, W: 27, arch: 32, droop: 26, col: ['#3aa85c', '#6fd874'] },
    { ang: 2.62, L: 86, W: 24, arch: 26, droop: 22, col: ['#2f9a56', '#48bd68'] },
  ];
  for (const f of fronds) {
    const { path, tip } = makeFrondPath(crownX, crownY, f.ang, f.L * leafScale, f.W * leafScale, f.arch * leafScale, f.droop * leafScale);
    const frondP = (g) => smoothPath(g, path, true);
    sticker(ctx, 5.4, [{
      p: frondP,
      fill: (g) => lin(g, crownX, crownY, tip[0], tip[1], [[0, f.col[0]], [1, f.col[1]]]),
    }]);
    // 叶脉 + 高光
    const mid = makeFrondPath(crownX, crownY, f.ang, f.L * leafScale * 0.86, 0.5, f.arch * leafScale, f.droop * leafScale).path;
    ctx.save();
    ctx.strokeStyle = 'rgba(228,255,190,0.62)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const n = 6;
    for (let i = 0; i <= n; i++) {
      const p = mid[Math.floor((i / n) * (mid.length / 2 - 1))];
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    }
    ctx.stroke();
    ctx.restore();
  }
  // 椰子
  for (const [dx, dy, r] of [[-6, -8, 11], [12, -4, 10], [2, -22, 10]]) {
    const cp = (g) => ellipsePath(g, crownX + dx, crownY + dy, r, r * 0.94);
    sticker(ctx, 4.4, [{ p: cp, fill: (g) => lin(g, crownX + dx - r, crownY + dy - r, crownX + dx + r, crownY + dy + r, [[0, '#c98a52'], [0.5, '#a05d34'], [1, '#7a4226']]) }]);
    gloss(ctx, crownX + dx - r * 0.35, crownY + dy - r * 0.4, r * 0.32, r * 0.2, -0.6, 0.7);
  }
  ctx.restore();
}

/* ================================================================
 * 浮标 / 远海 / 天空小件
 * ================================================================ */

function paintBuoy(ctx, type = 'red') {
  const top = type === 'yellow' ? ['#fff3a0', '#ffd83d'] : ['#ffb09c', '#ff5a36'];
  const topDeep = type === 'yellow' ? '#f7a81f' : '#d93a22';
  paintMiniFoam(ctx, 0, 20, 22, 9, type === 'yellow' ? 51 : 52);
  // 浮标主体（胶囊）
  const bodyP = (g) => roundRectPath(g, -16, -26, 32, 42, 15);
  sticker(ctx, 4.8, [{
    p: bodyP,
    fill: (g) => lin(g, -18, -26, 18, 18, [[0, top[0]], [0.5, top[1]], [1, topDeep]]),
  }]);
  ctx.save();
  ctx.beginPath();
  bodyP(ctx);
  ctx.clip();
  // 白色反光带
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 9, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 3, 0, 0, TAU);
  ctx.fill();
  // 左侧高光
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.ellipse(-8, -13, 4, 10, 0.15, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 顶部提环
  strokePath(ctx, (g) => { g.arc(0, -30, 7, Math.PI * 0.15, Math.PI * 0.85); }, INK, 4.4);
  fillPath(ctx, (g) => ellipsePath(g, -5, -18, 2.4, 3.4), 'rgba(255,255,255,0.95)');
  paintSplash(ctx, 16, 16, 9, 3);
}

function paintBuoyBig(ctx) {
  paintMiniFoam(ctx, 0, 34, 34, 13, 61);
  const bodyP = (g) => roundRectPath(g, -23, -34, 46, 54, 20);
  sticker(ctx, 5.4, [{
    p: bodyP,
    fill: (g) => lin(g, -24, -36, 24, 22, [[0, '#ffb09c'], [0.5, '#ff6a45'], [1, '#e03f24']]),
  }]);
  ctx.save();
  ctx.beginPath();
  bodyP(ctx);
  ctx.clip();
  ctx.fillStyle = '#fff7e6';
  ctx.beginPath();
  ctx.ellipse(0, -2, 34, 11, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-11, -18, 5, 13, 0.16, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 小旗杆 + 旗
  strokePath(ctx, (g) => { g.moveTo(0, -32); g.lineTo(0, -72); }, INK, 5.6);
  strokePath(ctx, (g) => { g.moveTo(0, -32); g.lineTo(0, -72); }, '#fff7e6', 2.6);
  const flagP = (g) => smoothPath(g, [[2, -70], [30, -62], [24, -54], [30, -46], [2, -54]], true);
  sticker(ctx, 4.2, [{ p: flagP, fill: (g) => lin(g, 2, -70, 28, -46, [[0, '#fff3a0'], [0.55, '#ffd83d'], [1, '#ff9a2e']]) }]);
  fillPath(ctx, (g) => ellipsePath(g, -9, -24, 3, 5, 0.15), 'rgba(255,255,255,0.95)');
}

function paintStarfish(ctx) {
  const p = (g) => starPath(g, 0, 0, 26, 12, 5, -Math.PI / 2 + 0.2);
  sticker(ctx, 4.4, [{ p, fill: (g) => lin(g, -20, -20, 20, 22, [[0, '#ffc447'], [0.5, '#ff8a3c'], [1, '#ff5a36']]) }]);
  ctx.save();
  ctx.beginPath();
  p(ctx);
  ctx.clip();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + 0.2 + (i / 5) * TAU;
    fillPath(ctx, (g) => ellipsePath(g, Math.cos(a) * 12, Math.sin(a) * 12, 2.6, 2.6), 'rgba(255,247,230,0.9)');
  }
  ctx.restore();
  fillPath(ctx, (g) => ellipsePath(g, -2, -2, 4, 4), '#ffe45c');
  gloss(ctx, -8, -10, 7, 4, -0.6, 0.7);
}

function paintShell(ctx) {
  paintMiniFoam(ctx, 0, 12, 22, 8, 71);
  const p = (g) => smoothPath(g, [[-18, 12], [-20, -4], [-10, -16], [0, -20], [10, -16], [20, -4], [18, 12], [8, 6], [0, 10], [-8, 6]], true);
  sticker(ctx, 4, [{ p, fill: (g) => lin(g, -18, -18, 14, 14, [[0, '#fff7e6'], [0.5, '#ffd9e4'], [1, '#ff9ac2']]) }]);
  ctx.save();
  ctx.strokeStyle = 'rgba(214,100,150,0.65)';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.quadraticCurveTo(i * 7, -4, i * 9, -16);
    ctx.stroke();
  }
  ctx.restore();
}

function paintWaveCrest(ctx) {
  // 深海的小浪头
  const bodyP = (g) => smoothPath(g, [[-66, 22], [-62, -2], [-42, -22], [-12, -32], [20, -30], [46, -16], [60, 6], [60, 20], [40, 25], [24, 14], [26, -6], [12, -18], [-14, -18], [-36, -6], [-44, 14], [-40, 26]], true);
  sticker(ctx, 4.6, [{ p: bodyP, fill: (g) => lin(g, -50, -34, 50, 28, [[0, '#6fe0ee'], [0.45, '#2ab4d8'], [1, '#0e7eae']]) }]);
  // 白浪头
  const foamP = (g) => smoothPath(g, [[-54, 2], [-42, -20], [-14, -34], [18, -33], [46, -19], [58, 0], [44, 4], [34, -10], [14, -22], [-12, -22], [-34, -12], [-46, 6]], true);
  sticker(ctx, 4, [{ p: foamP, fill: 'rgba(255,255,255,0.96)' }]);
  fillPath(ctx, (g) => ellipsePath(g, -34, 24, 36, 8), 'rgba(255,255,255,0.55)');
  fillPath(ctx, (g) => ellipsePath(g, 36, 24, 26, 6), 'rgba(255,255,255,0.45)');
  gloss(ctx, -6, -24, 16, 5, -0.4, 0.7);
  paintSplash(ctx, 56, 8, 14, 33);
}

function paintIslet(ctx) {
  paintFoamRing(ctx, 0, 26, 74, 28, 91, { bubbles: 12 });
  // 岩石 + 沙
  const rockP = (g) => smoothPath(g, [[-58, 20], [-64, 2], [-48, -18], [-22, -24], [0, -16], [22, -24], [48, -14], [62, 6], [56, 22], [28, 28], [0, 26], [-28, 30]], true);
  sticker(ctx, 5.4, [{ p: rockP, fill: (g) => lin(g, -60, -24, 50, 30, [[0, '#9ec4d6'], [0.45, '#6f9fb8'], [1, '#44758f']]) }]);
  const sandP = (g) => smoothPath(g, [[-44, 4], [-34, -10], [-4, -14], [26, -10], [44, 0], [38, 12], [8, 16], [-22, 14]], true);
  sticker(ctx, 4.4, [{ p: sandP, fill: (g) => lin(g, -40, -12, 36, 14, [[0, '#ffeab8'], [0.5, '#f6d28a'], [1, '#e8b25c']]) }]);
  // 小棕榈
  ctx.save();
  ctx.translate(2, -2);
  paintPalm(ctx, { height: 108, lean: 22, scale: 0.62, seed: 3, leafScale: 0.82 });
  ctx.restore();
  fillPath(ctx, (g) => ellipsePath(g, -28, 12, 5, 3), 'rgba(255,255,255,0.6)');
  paintSplash(ctx, 60, 16, 12, 41);
}

function paintBoat(ctx) {
  paintMiniFoam(ctx, 0, 26, 54, 18, 15);
  // 船身
  const hullP = (g) => smoothPath(g, [[-42, 6], [-36, 24], [0, 32], [36, 24], [44, 6], [30, 10], [0, 14], [-30, 10]], true);
  sticker(ctx, 5, [{ p: hullP, fill: (g) => lin(g, -40, 4, 40, 32, [[0, '#ff9a6a'], [0.5, '#ff6a45'], [1, '#d93a22']]) }]);
  fillPath(ctx, (g) => smoothPath(g, [[-32, 13], [0, 18], [32, 13], [28, 19], [0, 23], [-28, 19]], true), '#fff7e6');
  // 桅杆
  strokePath(ctx, (g) => { g.moveTo(0, 10); g.lineTo(0, -74); }, INK, 5.6);
  strokePath(ctx, (g) => { g.moveTo(0, 10); g.lineTo(0, -74); }, '#fff7e6', 2.6);
  // 主帆
  const sailP = (g) => smoothPath(g, [[6, -70], [46, -12], [8, -4]], true);
  sticker(ctx, 4.8, [{ p: sailP, fill: (g) => lin(g, 6, -70, 44, -10, [[0, '#ffffff'], [0.6, '#fff3c4'], [1, '#ffd83d']]) }]);
  ctx.save();
  ctx.strokeStyle = '#ff8a3c';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, -54);
  ctx.lineTo(33, -30);
  ctx.stroke();
  ctx.restore();
  // 小帆
  const jibP = (g) => smoothPath(g, [[-6, -62], [-34, -8], [-8, -2]], true);
  sticker(ctx, 4.6, [{ p: jibP, fill: '#ffd0e4' }]);
  // 小旗
  sticker(ctx, 3.6, [{ p: (g) => smoothPath(g, [[1, -74], [22, -68], [16, -62], [22, -56], [1, -62]], true), fill: '#ff5f9e' }]);
  paintSplash(ctx, 44, 20, 13, 55);
}

/* ================================================================
 * 天空 / 海报小件
 * ================================================================ */

function paintCloud(ctx, variant = 0) {
  // 贴纸云：白 + 浅青阴影 + 墨线
  const rng = makeRng(101 + variant * 17);
  const lumps = variant === 0
    ? [[-84, 12, 40], [-44, -8, 52], [6, -26, 58], [58, -10, 48], [98, 14, 36], [-4, 18, 58]]
    : [[-74, 14, 38], [-36, -6, 48], [12, -24, 54], [60, -6, 44], [94, 16, 32], [8, 20, 54]];
  const cloudP = (g) => {
    for (const [x, y, r] of lumps) {
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, TAU);
    }
    roundRectPath(g, -92, 16, 196, 42, 24);
  };
  ctx.save();
  ctx.fillStyle = INK;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  cloudP(ctx);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  cloudP(ctx);
  ctx.fillStyle = lin(ctx, 0, -80, 0, 62, [[0, '#ffffff'], [0.55, '#f4feff'], [1, '#c9f2fb']]);
  ctx.fill('nonzero');
  ctx.clip('nonzero');
  // 底部柔影
  ctx.fillStyle = 'rgba(118,214,238,0.45)';
  ctx.beginPath();
  ctx.ellipse(10, 58, 110, 26, 0, 0, TAU);
  ctx.fill();
  // 顶部高光
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(-24, -36, 42, 15, -0.18, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(44, -46, 26, 10, 0.12, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function paintSun(ctx) {
  // 柔光 + 太阳本体
  const g = ctx.createRadialGradient(0, 0, 20, 0, 0, 150);
  g.addColorStop(0, 'rgba(255,245,180,0.95)');
  g.addColorStop(0.32, 'rgba(255,236,140,0.62)');
  g.addColorStop(0.66, 'rgba(255,230,140,0.26)');
  g.addColorStop(1, 'rgba(255,230,140,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 150, 0, TAU);
  ctx.fill();
  const sunP = (g2) => ellipsePath(g2, 0, 0, 62, 62);
  sticker(ctx, 6, [{ p: sunP, fill: (g2) => lin(g2, -40, -52, 44, 56, [[0, '#fffbd8'], [0.4, '#ffee70'], [0.78, '#ffd83d'], [1, '#ffb52e']]) }]);
  ctx.save();
  ctx.beginPath();
  sunP(ctx);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(-22, -24, 20, 10, -0.55, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(-32, -8, 4.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,150,40,0.32)';
  ctx.beginPath();
  ctx.ellipse(26, 34, 40, 30, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 微笑？不画表情，保持太阳简洁
}

function paintSunRays(ctx) {
  // 12 道柔光（交替长短），无描边，半透明，运行时缓慢旋转
  ctx.save();
  ctx.translate(0, 0);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    const long = i % 2 === 0;
    const r0 = 78;
    const r1 = long ? 205 : 160;
    const w = long ? 0.085 : 0.055;
    const grad = ctx.createRadialGradient(0, 0, r0, 0, 0, r1);
    grad.addColorStop(0, 'rgba(255,240,150,0.6)');
    grad.addColorStop(1, 'rgba(255,240,150,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - w) * r0, Math.sin(a - w) * r0);
    ctx.lineTo(Math.cos(a - w * 0.4) * r1, Math.sin(a - w * 0.4) * r1);
    ctx.lineTo(Math.cos(a + w * 0.4) * r1, Math.sin(a + w * 0.4) * r1);
    ctx.lineTo(Math.cos(a + w) * r0, Math.sin(a + w) * r0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function paintGull(ctx, variant = 0) {
  // 两只小海鸥剪影
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.4;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const wing = (x, y, s, flip) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s * flip, s);
    ctx.beginPath();
    ctx.moveTo(-16, 2);
    ctx.quadraticCurveTo(-8, -11, 0, -3);
    ctx.quadraticCurveTo(8, -11, 16, 2);
    ctx.quadraticCurveTo(8, -5, 0, 3);
    ctx.quadraticCurveTo(-8, -5, -16, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  wing(0, 0, 1, 1);
  if (variant === 0) wing(30, 14, 0.62, -1);
  else wing(-28, 12, 0.58, 1);
  ctx.restore();
}

function paintDistIsland(ctx, variant = 0) {
  // 远处小岛剪影（贴纸风 + 雾化蓝绿），用在海平线
  const P = variant === 0
    ? [[-150, 26], [-130, 6], [-100, -10], [-66, -8], [-44, -26], [-14, -34], [16, -26], [40, -12], [72, -10], [102, 2], [130, 14], [150, 26], [90, 30], [-80, 30]]
    : [[-140, 26], [-112, 8], [-82, -8], [-48, -14], [-18, -32], [14, -38], [44, -30], [70, -16], [98, -6], [128, 10], [148, 26], [70, 30], [-70, 30]];
  const p = (g) => smoothPath(g, P, true);
  sticker(ctx, 5, [{ p, fill: (g) => lin(g, -140, -40, 140, 34, [[0, '#7fe3ef'], [0.5, '#4cc3df'], [1, '#2a9fc9']]) }]);
  // 高光与植被
  ctx.save();
  ctx.beginPath();
  p(ctx);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.32)';
  ctx.beginPath();
  ctx.ellipse(-30, -26, 60, 12, -0.08, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(24,140,176,0.45)';
  ctx.beginPath();
  ctx.ellipse(70, 22, 90, 22, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 岛上小棕榈剪影
  const palms = variant === 0 ? [[-28, -30, 1], [10, -36, 0.85]] : [[-10, -34, 1], [34, -28, 0.8]];
  for (const [x, y, s] of palms) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.strokeStyle = '#1c7ea4';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.quadraticCurveTo(2, -14, 6, -32);
    ctx.stroke();
    ctx.fillStyle = '#1c8fb2';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI + i * 0.62 - 0.2;
      ctx.save();
      ctx.translate(6, -32);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(15, 0, 17, 6.5, 0.25, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
  // 岸边白浪
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-120, 28);
  ctx.quadraticCurveTo(-70, 20, -20, 28);
  ctx.quadraticCurveTo(30, 36, 80, 28);
  ctx.stroke();
  ctx.restore();
}

function paintBunting(ctx) {
  // 一串彩旗（轻微下垂），锚点在绳子中点上方
  const flags = ['#ff5a36', '#ffd83d', '#19c6cb', '#ff5f9e', '#9be24a', '#ff9a2e', '#3f8cff', '#ff5f9e', '#ffd83d'];
  const n = flags.length;
  const w = 340;
  ctx.save();
  // 绳子：抛物线
  const ropeY = (x) => 46 * Math.pow((x / (w / 2)), 2) * 0.75;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const x = -w / 2 + (i / 20) * w;
    const y = ropeY(x);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = '#fff7e6';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const x = -w / 2 + (i / 20) * w;
    const y = ropeY(x);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  // 旗子
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 16 + (i / (n - 1)) * (w - 32);
    const y = ropeY(x) + 3;
    const flagP = (g) => {
      g.moveTo(x - 15, y);
      g.lineTo(x + 15, y);
      g.lineTo(x + 2, y + 34);
      g.closePath();
    };
    sticker(ctx, 4, [{ p: flagP, fill: flags[i] }]);
    // 小高光
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x - 5, y + 9, 4, 7, -0.35, 0, TAU);
    ctx.fill();
    ctx.restore();
    // 绳结
    fillPath(ctx, (g) => ellipsePath(g, x, y + 1, 4.2, 4.2), '#fff7e6');
    strokePath(ctx, (g) => ellipsePath(g, x, y + 1, 4.2, 4.2), INK, 2.6);
  }
  ctx.restore();
}

/** 海报前景的大浪花（可水平翻转使用）。锚点 = 底部中心。 */
function paintWaveCurl(ctx, variant = 0) {
  // 主浪体：从底部升起、浪尖向内卷
  const bodyP = (g) => smoothPath(g, [
    [-176, 78], [-180, 34], [-160, -14], [-124, -54], [-78, -84], [-26, -98], [24, -98], [68, -84], [100, -58], [116, -26], [116, 4], [102, 22], [82, 24], [68, 12], [66, -10], [76, -36], [62, -58], [36, -68], [4, -66], [-28, -54], [-56, -32], [-76, -2], [-86, 34], [-84, 68], [-68, 86], [-40, 92], [-8, 86], [16, 70], [36, 68], [46, 82], [40, 98], [14, 108], [-30, 112], [-80, 108], [-134, 100], [-166, 92],
  ], true);
  sticker(ctx, 7.5, [{
    p: bodyP,
    fill: (g) => lin(g, -120, -90, 80, 100, [[0, '#a6f6f8'], [0.3, '#5fe3ef'], [0.62, '#22c3e0'], [1, '#0f95c2']]),
  }]);
  // 浪体内部层次：卷心暗部 + 高光
  clipTo(ctx, bodyP, (g) => {
    const gr = g.createRadialGradient(30, 10, 6, 30, 10, 140);
    gr.addColorStop(0, 'rgba(10,110,156,0.5)');
    gr.addColorStop(0.6, 'rgba(10,110,156,0.18)');
    gr.addColorStop(1, 'rgba(10,110,156,0)');
    g.fillStyle = gr;
    g.fillRect(-200, -110, 400, 240);
    // 弧面高光
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = 13;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-150, 30);
    g.bezierCurveTo(-140, -30, -90, -74, -30, -86);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(-128, 16);
    g.bezierCurveTo(-118, -30, -80, -62, -38, -74);
    g.stroke();
    // 底部白浪边
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.ellipse(-88, 92, 86, 20, -0.06, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(214,253,255,0.95)';
    g.beginPath();
    g.ellipse(-58, 98, 60, 15, 0.04, 0, TAU);
    g.fill();
  });
  // 浪尖白色泡沫团
  const foam = [
    [78, -40, 34, 24, -0.5], [102, -18, 28, 22, -0.2], [112, 12, 26, 19, 0.15], [58, -70, 30, 20, -0.65],
    [22, -88, 26, 17, -0.3], [-16, -90, 22, 15, 0.1], [42, -46, 22, 16, -0.4],
  ];
  for (const [x, y, rx, ry, rot] of foam) {
    const fp = (g) => ellipsePath(g, x, y, rx, ry, rot);
    sticker(ctx, 5, [{ p: fp, fill: '#ffffff' }], (g) => {
      g.fillStyle = 'rgba(190,245,255,0.85)';
      g.beginPath();
      g.ellipse(x + rx * 0.15, y + ry * 0.4, rx * 0.65, ry * 0.45, rot, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.98)';
      g.beginPath();
      g.ellipse(x - rx * 0.25, y - ry * 0.28, rx * 0.42, ry * 0.32, rot, 0, TAU);
      g.fill();
    });
  }
  // 飞溅水珠
  const rng = makeRng(311 + variant);
  for (let i = 0; i < 9; i++) {
    const a = -1.9 + rng() * 1.7;
    const d = 96 + rng() * 60;
    const x = 30 + Math.cos(a) * d;
    const y = -20 + Math.sin(a) * d * 0.75;
    fillPath(ctx, (g) => ellipsePath(g, x, y, rr(rng, 4, 9), rr(rng, 4.6, 10), a), 'rgba(255,255,255,0.95)');
    strokePath(ctx, (g) => ellipsePath(g, x, y, rr(rng, 5, 8.5), rr(rng, 5.5, 9.5), a), INK, 2.6, 0.7);
  }
  // 底部泡沫
  for (let i = 0; i < 6; i++) {
    const x = -160 + i * 58 + rng() * 16;
    fillPath(ctx, (g) => ellipsePath(g, x, 100 + rng() * 8, rr(rng, 22, 38), rr(rng, 10, 16)), 'rgba(255,255,255,0.96)');
  }
}

function paintFoamArc(ctx) {
  // 一段横向泡沫浪带（海报底部用），可平铺/叠加
  const rng = makeRng(88);
  ctx.save();
  for (let i = 0; i < 16; i++) {
    const x = -180 + i * 24 + rng() * 10;
    const y = Math.sin(i * 0.7) * 7;
    const r = rr(rng, 12, 26);
    fillPath(ctx, (g) => ellipsePath(g, x, y, r, r * 0.62), 'rgba(255,255,255,0.96)');
    fillPath(ctx, (g) => ellipsePath(g, x + r * 0.2, y + r * 0.35, r * 0.7, r * 0.36), 'rgba(174,246,252,0.85)');
  }
  ctx.restore();
}

/* ================================================================
 * 彩色水上滑梯塔岛 (~360px)
 * ================================================================ */
function paintSlide(ctx) {
  paintFoamRing(ctx, 0, 22, 234, 76, 101, { bubbles: 24 });

  // 沙岛底座
  const sandP = (g) => smoothPath(g, [
    [-212, 6], [-206, -14], [-184, -32], [-144, -44], [-94, -50], [-36, -52], [24, -50],
    [82, -46], [134, -38], [180, -24], [208, -4], [212, 14], [190, 32], [142, 42], [84, 47],
    [20, 49], [-44, 47], [-108, 43], [-164, 35], [-198, 22],
  ], true);
  sticker(ctx, 7.5, [{ p: sandP, fill: (g) => lin(g, -200, -60, 120, 60, [[0, '#fff1c8'], [0.45, '#f9d992'], [1, '#e2ab52']]) }]);
  clipTo(ctx, sandP, (g) => {
    g.fillStyle = 'rgba(196,126,48,0.5)';
    g.beginPath();
    g.ellipse(0, 46, 216, 30, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.ellipse(-104, -30, 94, 15, -0.12, 0, TAU);
    g.fill();
    const rng = makeRng(303);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(198,132,54,0.55)' : 'rgba(255,246,214,0.8)';
      g.beginPath();
      g.arc(rr(rng, -196, 196), rr(rng, -20, 38), rr(rng, 1.6, 3.2), 0, TAU);
      g.fill();
    }
  });

  // 滑道支撑柱（蓝白条纹，位于滑道后方）
  const pillar = (x, y0, y1, r = 10) => {
    const p = (g) => capsulePath(g, x, y0, x, y1, r);
    sticker(ctx, 5.5, [{ p, fill: (g) => lin(g, x - r, 0, x + r, 0, [[0, '#7fc4ff'], [0.45, '#3f8cff'], [1, '#2258c8']]) }]);
    ctx.save();
    ctx.beginPath();
    p(ctx);
    ctx.clip();
    ctx.fillStyle = '#fff7e6';
    for (let i = 0; i < 4; i++) {
      const yy = y0 + ((i + 0.5) / 4) * (y1 - y0);
      ctx.fillRect(x - r - 2, yy - 5, r * 2 + 4, 10);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(x - r * 0.55, y0, 4, y1 - y0);
    ctx.restore();
    fillPath(ctx, (g) => ellipsePath(g, x, y1 + 2, r + 5, 5.5), 'rgba(180,110,40,0.35)');
  };
  pillar(106, -258, -16, 11);
  pillar(44, -138, -52, 9);
  pillar(152, -30, 2, 8);

  // ---- 塔楼 ----
  const bodyP = (g) => roundRectPath(g, -116, -330, 128, 290, 26);
  sticker(ctx, 7.5, [{ p: bodyP, fill: (g) => lin(g, -110, -330, 30, -40, [[0, '#fffdf2'], [0.45, '#fff3d8'], [1, '#ffd9a6']]) }]);
  clipTo(ctx, bodyP, (g) => {
    // 右侧与底部暖影
    g.fillStyle = 'rgba(255,150,80,0.3)';
    g.beginPath();
    g.ellipse(22, -120, 52, 180, 0.1, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,160,90,0.32)';
    g.beginPath();
    g.ellipse(-50, -42, 110, 36, 0, 0, TAU);
    g.fill();
    // 左侧高光
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.ellipse(-100, -250, 9, 70, 0.06, 0, TAU);
    g.fill();
    // 木纹装饰条
    g.strokeStyle = 'rgba(232,160,90,0.4)';
    g.lineWidth = 4;
    for (const y of [-300, -272]) {
      g.beginPath();
      g.moveTo(-108, y);
      g.quadraticCurveTo(-58, y + 6, -4, y);
      g.stroke();
    }
  });
  // 珊瑚色墙裙
  const skirtP = (g) => roundRectPath(g, -120, -92, 136, 54, 20);
  sticker(ctx, 6.5, [{ p: skirtP, fill: (g) => lin(g, -120, -92, 16, -38, [[0, '#ff9a6a'], [0.5, '#ff6a45'], [1, '#e84a2a']]) }]);
  clipTo(ctx, skirtP, (g) => {
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(-78, -80, 40, 7, -0.05, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(120,20,10,0.22)';
    g.beginPath();
    g.ellipse(-52, -38, 70, 14, 0, 0, TAU);
    g.fill();
  });
  // 小门
  const doorP = (g) => smoothPath(g, [[-62, -44], [-62, -86], [-58, -102], [-46, -110], [-34, -102], [-30, -86], [-30, -44]], true);
  sticker(ctx, 5.4, [{ p: doorP, fill: (g) => lin(g, -62, -110, -30, -44, [[0, '#4fc7e8'], [1, '#1c8fc0']]) }]);
  fillPath(ctx, (g) => roundRectPath(g, -54, -98, 16, 26, 7), 'rgba(255,255,255,0.32)');
  fillPath(ctx, (g) => ellipsePath(g, -39, -72, 4.5, 4.5), '#ffd83d');
  strokePath(ctx, (g) => ellipsePath(g, -39, -72, 4.5, 4.5), INK, 3.4);
  // 圆窗
  const winCx = -54, winCy = -232, winR = 29;
  sticker(ctx, 6, [{ p: (g) => ellipsePath(g, winCx, winCy, winR, winR), fill: (g) => lin(g, winCx - 28, winCy - 28, winCx + 28, winCy + 28, [[0, '#ffd83d'], [1, '#ff9a2e']]) }]);
  fillPath(ctx, (g) => ellipsePath(g, winCx, winCy, winR - 8, winR - 8), (g) => lin(g, winCx - 20, winCy - 20, winCx + 20, winCy + 20, [[0, '#c8fbff'], [0.5, '#5fe3ef'], [1, '#1aa9d2']]));
  // 窗内小海星 + 反光
  fillPath(ctx, (g) => starPath(g, winCx + 2, winCy + 1, 9, 4.2, 5, -Math.PI / 2), '#fff3a0');
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(winCx, winCy, winR - 12, Math.PI * 1.08, Math.PI * 1.4);
  ctx.stroke();
  ctx.restore();
  strokePath(ctx, (g) => ellipsePath(g, winCx, winCy, winR - 8, winR - 8), INK, 4);
  // 救生圈挂饰
  paintSwimRing(ctx, -90, -160, 20, 20, 7.5, { base: ['#ff9a80', '#e8402e'], stripe: ['#fff7e6', '#ff5a36'], n: 8, phase: 0.15, lw: 4.2 });
  fillPath(ctx, (g) => ellipsePath(g, -90, -160, 4, 4), '#143a55');

  // 梯子（左侧）
  const ladderRail = (x, y0, y1, bend) => {
    const p = (g) => capsulePath(g, x, y0, x + bend, y1, 6.5);
    sticker(ctx, 5, [{ p, fill: (g) => lin(g, x - 8, 0, x + 8, 0, [[0, '#7fe0f0'], [0.45, '#2ab4d8'], [1, '#0e7eae']]) }]);
    gloss(ctx, x - 2, (y0 + y1) / 2 - 30, 2.6, 34, 0.02, 0.55);
  };
  for (let i = 0; i < 8; i++) {
    const y = -60 - i * 36;
    const rungP = (g) => roundRectPath(g, -152 + (i * 0.6), y, 46, 9, 4.5);
    sticker(ctx, 4.2, [{ p: rungP, fill: (g) => lin(g, -150, y, -106, y + 9, [[0, '#fff3a0'], [1, '#ffc92f']]) }]);
  }
  ladderRail(-148, -44, -340, 8);
  ladderRail(-112, -44, -340, 8);

  // 平台
  const deckP = (g) => roundRectPath(g, -146, -352, 190, 28, 12);
  sticker(ctx, 6.5, [{ p: deckP, fill: (g) => lin(g, -146, -352, 44, -324, [[0, '#fff7e6'], [0.5, '#ffe9c4'], [1, '#f7c987']]) }]);
  fillPath(ctx, (g) => roundRectPath(g, -140, -348, 176, 8, 4), 'rgba(255,255,255,0.65)');
  // 平台小栏杆（左）
  for (const px of [-142, -110, -78]) {
    sticker(ctx, 4.6, [{ p: (g) => capsulePath(g, px, -352, px, -382, 5), fill: (g) => lin(g, px - 5, 0, px + 5, 0, [[0, '#7fe0f0'], [1, '#1aa9d2']]) }]);
  }
  sticker(ctx, 4.8, [{ p: (g) => capsulePath(g, -142, -380, -78, -380, 5.5), fill: '#ffd83d' }]);
  // 小三角旗（平台右）
  strokePath(ctx, (g) => { g.moveTo(38, -350); g.lineTo(38, -394); }, INK, 5);
  strokePath(ctx, (g) => { g.moveTo(38, -350); g.lineTo(38, -394); }, '#fff7e6', 2.4);
  sticker(ctx, 4, [{ p: (g) => smoothPath(g, [[40, -392], [68, -382], [58, -374], [68, -364], [40, -372]], true), fill: (g) => lin(g, 40, -392, 66, -364, [[0, '#ffd0e4'], [1, '#ff5f9e']]) }]);

  // ---- 屋顶（红黄条纹帐篷顶）----
  const roofP = (g) => smoothPath(g, [
    [-52, -478], [-78, -446], [-108, -406], [-138, -366], [-160, -338], [-154, -326],
    [-138, -332], [-124, -322], [-108, -334], [-92, -322], [-74, -336], [-56, -324], [-38, -338], [-20, -322], [-2, -336], [18, -324], [36, -338], [50, -330], [54, -340], [38, -370], [12, -412], [-16, -448], [-52, -478],
  ], true);
  sticker(ctx, 8, [{ p: roofP, fill: (g) => lin(g, -140, -470, 40, -330, [[0, '#ffb07c'], [0.35, '#ff7a45'], [1, '#e84a2a']]) }]);
  clipTo(ctx, roofP, (g) => {
    // 放射条纹
    const apex = [-52, -478];
    const bases = [-160, -130, -96, -62, -28, 6, 38, 58];
    for (let i = 0; i < bases.length - 1; i += 2) {
      g.beginPath();
      g.moveTo(apex[0], apex[1]);
      g.lineTo(bases[i], -318);
      g.lineTo(bases[i + 1], -318);
      g.closePath();
      g.fillStyle = '#ffd83d';
      g.fill();
    }
    // 左上高光
    g.fillStyle = 'rgba(255,255,255,0.34)';
    g.beginPath();
    g.moveTo(apex[0], apex[1]);
    g.lineTo(-160, -330);
    g.lineTo(-118, -330);
    g.closePath();
    g.fill();
    // 右下暗部
    g.fillStyle = 'rgba(150,40,16,0.22)';
    g.beginPath();
    g.ellipse(44, -350, 70, 80, -0.3, 0, TAU);
    g.fill();
  });
  // 屋顶底部黄边
  const trimP = (g) => roundRectPath(g, -162, -342, 220, 18, 9);
  sticker(ctx, 5.5, [{ p: trimP, fill: (g) => lin(g, -162, -342, 58, -324, [[0, '#fff3a0'], [0.5, '#ffd83d'], [1, '#ffb52e']]) }]);
  fillPath(ctx, (g) => roundRectPath(g, -154, -338, 196, 5, 2.5), 'rgba(255,255,255,0.6)');

  // 塔顶星星 + 旗杆
  strokePath(ctx, (g) => { g.moveTo(-52, -470); g.lineTo(-52, -530); }, INK, 6);
  strokePath(ctx, (g) => { g.moveTo(-52, -470); g.lineTo(-52, -530); }, '#fff7e6', 2.8);
  sticker(ctx, 4.4, [{ p: (g) => smoothPath(g, [[-50, -528], [-16, -516], [-28, -506], [-14, -494], [-50, -506]], true), fill: (g) => lin(g, -50, -528, -18, -496, [[0, '#fff3a0'], [0.5, '#ffd83d'], [1, '#ff9a2e']]) }]);
  sticker(ctx, 6, [{ p: (g) => starPath(g, -52, -476, 24, 11, 5, -Math.PI / 2), fill: (g) => lin(g, -72, -496, -32, -456, [[0, '#fffbd0'], [0.5, '#ffe45c'], [1, '#ffb52e']]) }]);
  gloss(ctx, -60, -486, 6, 3.4, -0.6, 0.9);

  // ---- 滑道（红边 + 黄滑面 + 蓝支撑）----
  const pts = [
    [6, -352], [46, -358], [82, -346], [108, -318], [116, -282], [104, -244], [76, -212],
    [46, -180], [34, -144], [42, -106], [64, -72], [100, -48], [142, -34], [178, -20], [200, -4],
  ];
  const outer = offsetPath(pts, 32);
  const outerP = (g) => smoothPath(g, [...outer.left, ...outer.right.slice().reverse()], true);
  sticker(ctx, 7.5, [{ p: outerP, fill: (g) => lin(g, 20, -360, 180, 0, [[0, '#ffb07c'], [0.35, '#ff7a45'], [0.7, '#ff5a36'], [1, '#e8452a']]) }]);
  // 滑道侧壁发光
  clipTo(ctx, outerP, (g) => {
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    const l = outer.left;
    g.moveTo(l[1][0] - 8, l[1][1]);
    for (let i = 2; i < 11; i++) g.lineTo(l[i][0] - 8, l[i][1] + 4);
    g.stroke();
    g.fillStyle = 'rgba(160,40,16,0.25)';
    g.beginPath();
    g.ellipse(120, -70, 90, 70, 0.6, 0, TAU);
    g.fill();
  });
  // 黄色滑面
  const lane = offsetPath(pts, 21);
  const laneP = (g) => smoothPath(g, [...lane.left, ...lane.right.slice().reverse()], true);
  sticker(ctx, 4.5, [{ p: laneP, fill: (g) => lin(g, 30, -360, 170, 0, [[0, '#fffbc8'], [0.4, '#ffe45c'], [0.75, '#ffd036'], [1, '#ffae2a']]) }]);
  clipTo(ctx, laneP, (g) => {
    // 横向防滑纹
    g.strokeStyle = 'rgba(214,130,16,0.5)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 2; i < pts.length - 1; i += 2) {
      const p = pts[i];
      const p0 = pts[i - 1] || p;
      const p1 = pts[i + 1] || p;
      const dx = p1[0] - p0[0];
      const dy = p1[1] - p0[1];
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l;
      const ny = dx / l;
      g.beginPath();
      g.moveTo(p[0] + nx * 18, p[1] + ny * 18);
      g.quadraticCurveTo(p[0], p[1] + 3, p[0] - nx * 18, p[1] - ny * 18);
      g.stroke();
    }
    // 滑面高光带
    g.strokeStyle = 'rgba(255,255,255,0.65)';
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    const l = lane.left;
    g.moveTo(l[2][0] + 4, l[2][1]);
    for (let i = 3; i < 12; i++) g.lineTo(l[i][0] + 4, l[i][1] + 2);
    g.stroke();
  });

  // 入口漏斗（蓝）
  const entryP = (g) => roundRectPath(g, -12, -380, 58, 48, 22);
  sticker(ctx, 6.5, [{ p: entryP, fill: (g) => lin(g, -10, -380, 44, -332, [[0, '#8fd0ff'], [0.45, '#3f8cff'], [1, '#2258c8']]) }]);
  fillPath(ctx, (g) => roundRectPath(g, -4, -372, 42, 14, 7), 'rgba(255,255,255,0.5)');
  fillPath(ctx, (g) => ellipsePath(g, 20, -346, 17, 9), '#123a66');
  strokePath(ctx, (g) => ellipsePath(g, 20, -346, 17, 9), INK, 4.4);

  // ---- 滑道出口水花 + 小黄鸭 ----
  sticker(ctx, 5, [{ p: (g) => ellipsePath(g, 202, 8, 64, 24), fill: (g) => lin(g, 150, -10, 250, 30, [[0, '#e8ffff'], [0.5, '#9af4f2'], [1, '#5fe3ef']]) }]);
  fillPath(ctx, (g) => ellipsePath(g, 202, 8, 50, 16), 'rgba(18,167,207,0.55)');
  // 水花冠
  const crown = [[168, -2, 22, 18], [190, -16, 24, 24], [216, -14, 22, 22], [238, 0, 20, 16], [204, 4, 30, 16]];
  for (const [x, y, rx, ry] of crown) {
    const fp = (g) => ellipsePath(g, x, y, rx, ry, -0.25);
    sticker(ctx, 4.6, [{ p: fp, fill: '#ffffff' }], (g) => {
      g.fillStyle = 'rgba(190,245,255,0.85)';
      g.beginPath();
      g.ellipse(x + rx * 0.15, y + ry * 0.42, rx * 0.62, ry * 0.4, -0.25, 0, TAU);
      g.fill();
    });
  }
  paintSplash(ctx, 214, -2, 40, 47);
  // 滑出来的小黄鸭
  ctx.save();
  ctx.translate(238, 14);
  paintDuckling(ctx, 0.66);
  ctx.restore();

  // 沙岛小装饰
  ctx.save();
  ctx.translate(-184, 8);
  ctx.scale(0.78, 0.78);
  paintStarfish(ctx);
  ctx.restore();
  ctx.save();
  ctx.translate(160, 26);
  ctx.scale(0.72, 0.72);
  paintShell(ctx);
  ctx.restore();

  // 星点
  const sp = makeSparkleSprite(64);
  for (const [x, y, s, a] of [[-176, -268, 0.9, 0.9], [118, -392, 1.0, 0.9], [258, -130, 0.7, 0.8], [-20, -510, 0.65, 0.85]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(sp, x - 32 * s, y - 32 * s, 64 * s, 64 * s);
    ctx.restore();
  }
}

/* ================================================================
 * 提基吧漂浮小屋 (~220px)
 * ================================================================ */
function paintTiki(ctx) {
  paintFoamRing(ctx, 0, 20, 158, 52, 131, { bubbles: 18 });

  // 木筏甲板
  const raftP = (g) => roundRectPath(g, -138, -8, 276, 50, 22);
  sticker(ctx, 7, [{ p: raftP, fill: (g) => lin(g, -138, -10, 138, 44, [[0, '#f2b47a'], [0.45, '#d98a55'], [1, '#a55c32']]) }]);
  clipTo(ctx, raftP, (g) => {
    // 木板缝
    g.strokeStyle = 'rgba(112,58,26,0.55)';
    g.lineWidth = 4.5;
    g.lineCap = 'round';
    for (const x of [-92, -46, 0, 46, 92]) {
      g.beginPath();
      g.moveTo(x, -8);
      g.lineTo(x + 4, 44);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(-50, 2, 70, 7, -0.02, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(90,40,16,0.3)';
    g.beginPath();
    g.ellipse(0, 40, 140, 14, 0, 0, TAU);
    g.fill();
    // 木纹
    g.strokeStyle = 'rgba(255,230,190,0.4)';
    g.lineWidth = 2.6;
    for (const [x, y] of [[-112, 16], [-68, 26], [52, 8], [74, 30], [110, 18]]) {
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 12, y + 4, x + 26, y + 1);
      g.stroke();
    }
  });
  // 两侧桶形浮筒
  for (const sx of [-1, 1]) {
    const drumP = (g) => roundRectPath(g, sx * 144 - 15, 2, 30, 36, 11);
    sticker(ctx, 5, [{ p: drumP, fill: (g) => lin(g, sx * 144 - 16, 0, sx * 144 + 16, 40, [[0, '#ffb09c'], [0.5, '#ff6a45'], [1, '#d93a22']]) }]);
    fillPath(ctx, (g) => roundRectPath(g, sx * 144 - 15, 14, 30, 10, 3), '#fff7e6');
    gloss(ctx, sx * 144 - 8, 10, 3.4, 8, 0.1, 0.7);
  }

  // 吧台后墙 + 暖光
  const wallP = (g) => roundRectPath(g, -98, -140, 196, 118, 16);
  sticker(ctx, 6, [{ p: wallP, fill: (g) => lin(g, 0, -140, 0, -22, [[0, '#8a4a2e'], [0.55, '#6b3520'], [1, '#4a2416']]) }]);
  clipTo(ctx, wallP, (g) => {
    const gr = g.createRadialGradient(0, -84, 6, 0, -84, 112);
    gr.addColorStop(0, 'rgba(255,214,120,0.62)');
    gr.addColorStop(0.6, 'rgba(255,190,90,0.24)');
    gr.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = gr;
    g.fillRect(-100, -140, 200, 120);
    // 酒瓶剪影
    for (const [x, c] of [[-62, '#9be24a'], [-40, '#ff8fbd'], [-18, '#ffd83d'], [44, '#5fe3ef'], [66, '#ff9a2e']]) {
      g.fillStyle = c;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.roundRect(x - 6, -98, 12, 28, 5);
      g.fill();
      g.fillRect(x - 2.5, -108, 5, 12);
      g.fillStyle = 'rgba(255,255,255,0.4)';
      g.fillRect(x - 3.5, -94, 2.4, 14);
      g.globalAlpha = 1;
    }
    // 层板
    g.fillStyle = 'rgba(60,28,14,0.75)';
    g.fillRect(-84, -70, 168, 7);
    g.fillStyle = 'rgba(255,220,160,0.3)';
    g.fillRect(-84, -70, 168, 2);
  });
  // 竹柱
  const post = (x, y0, y1, r = 7.5) => {
    const p = (g) => capsulePath(g, x, y0, x, y1, r);
    sticker(ctx, 5, [{ p, fill: (g) => lin(g, x - r, 0, x + r, 0, [[0, '#ffe4a0'], [0.5, '#f0c274'], [1, '#c98a45']]) }]);
    ctx.save();
    ctx.beginPath();
    p(ctx);
    ctx.clip();
    ctx.strokeStyle = 'rgba(150,92,36,0.65)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const yy = y0 + ((i + 0.5) / 6) * (y1 - y0);
      ctx.beginPath();
      ctx.moveTo(x - r - 1, yy);
      ctx.quadraticCurveTo(x, yy + 4, x + r + 1, yy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(x - r * 0.55, y0, 3.2, y1 - y0);
    ctx.restore();
  };
  post(-100, -150, -6, 8);
  post(96, -150, -6, 8);

  // 吧台
  const counterP = (g) => roundRectPath(g, -108, -62, 212, 48, 12);
  sticker(ctx, 6.5, [{ p: counterP, fill: (g) => lin(g, -108, -62, 104, -14, [[0, '#f7c58c'], [0.45, '#d98a55'], [1, '#a55c32']]) }]);
  clipTo(ctx, counterP, (g) => {
    g.strokeStyle = 'rgba(112,58,26,0.55)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (const x of [-80, -44, -8, 28, 64]) {
      g.beginPath();
      g.moveTo(x, -58);
      g.lineTo(x + 2, -16);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.34)';
    g.beginPath();
    g.ellipse(-52, -52, 60, 6, 0, 0, TAU);
    g.fill();
  });
  // 台面
  const topP = (g) => roundRectPath(g, -114, -74, 224, 18, 9);
  sticker(ctx, 5.5, [{ p: topP, fill: (g) => lin(g, -114, -74, 110, -56, [[0, '#fff3d0'], [0.5, '#ffe0a8'], [1, '#e8b25c']]) }]);
  fillPath(ctx, (g) => roundRectPath(g, -106, -71, 196, 5, 2.5), 'rgba(255,255,255,0.75)');

  // 饮品：椰子、粉色高杯、菠萝
  // 椰子
  {
    const cp = (g) => ellipsePath(g, -68, -88, 17, 15);
    sticker(ctx, 4.6, [{ p: cp, fill: (g) => lin(g, -84, -100, -54, -74, [[0, '#d99b62'], [0.5, '#b06a3a'], [1, '#7a4226']]) }]);
    fillPath(ctx, (g) => ellipsePath(g, -68, -99, 12, 5), '#fff7e6');
    strokePath(ctx, (g) => ellipsePath(g, -68, -99, 12, 5), INK, 3.2);
    // 吸管
    strokePath(ctx, (g) => { g.moveTo(-64, -98); g.lineTo(-56, -122); }, INK, 5.4);
    strokePath(ctx, (g) => { g.moveTo(-64, -98); g.lineTo(-56, -122); }, '#ff5f9e', 2.6);
    // 小伞
    strokePath(ctx, (g) => { g.moveTo(-74, -100); g.lineTo(-78, -120); }, INK, 3);
    sticker(ctx, 3, [{ p: (g) => smoothPath(g, [[-94, -118], [-78, -134], [-62, -118], [-78, -122]], true), fill: '#ffd83d' }]);
  }
  // 粉色高杯
  {
    const glassP = (g) => smoothPath(g, [[-32, -74], [-36, -106], [-26, -112], [-10, -112], [0, -106], [-4, -74]], true);
    sticker(ctx, 4.8, [{ p: glassP, fill: (g) => lin(g, -30, -112, -2, -74, [[0, '#ffd0e4'], [0.45, '#ff8fbd'], [1, '#ff5f9e']]) }]);
    fillPath(ctx, (g) => smoothPath(g, [[-32, -98], [-32, -74], [-4, -74], [-4, -98]], true), 'rgba(255,255,255,0.35)');
    // 杯口
    fillPath(ctx, (g) => ellipsePath(g, -18, -112, 11, 5), '#fff7e6');
    strokePath(ctx, (g) => ellipsePath(g, -18, -112, 11, 5), INK, 3.4);
    // 吸管 + 柠檬片
    strokePath(ctx, (g) => { g.moveTo(-14, -112); g.lineTo(-2, -136); }, INK, 4.8);
    strokePath(ctx, (g) => { g.moveTo(-14, -112); g.lineTo(-2, -136); }, '#9be24a', 2.4);
    sticker(ctx, 3.4, [{ p: (g) => ellipsePath(g, -27, -108, 9, 9), fill: '#ffe45c' }]);
    fillPath(ctx, (g) => ellipsePath(g, -27, -108, 5.4, 5.4), '#fff7b0');
    gloss(ctx, -26, -96, 2.6, 8, 0.2, 0.65);
  }
  // 菠萝
  {
    const pineP = (g) => smoothPath(g, [[30, -74], [28, -94], [34, -108], [42, -112], [50, -108], [56, -94], [54, -74]], true);
    sticker(ctx, 4.8, [{ p: pineP, fill: (g) => lin(g, 28, -112, 56, -74, [[0, '#fff3a0'], [0.5, '#ffd83d'], [1, '#f7a81f']]) }]);
    ctx.save();
    ctx.strokeStyle = 'rgba(190,110,16,0.6)';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(33 + i * 3, -100 + i * 8);
      ctx.lineTo(52 - i * 3, -96 + i * 8);
      ctx.stroke();
    }
    ctx.restore();
    // 叶冠
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.42;
      const leafP = (g) => smoothPath(g, [[42, -110], [42 + Math.cos(a) * 16 - 5, -110 + Math.sin(a) * 22], [42 + Math.cos(a) * 22, -110 + Math.sin(a) * 24], [42 + Math.cos(a) * 16 + 5, -110 + Math.sin(a) * 20]], true);
      sticker(ctx, 3.2, [{ p: leafP, fill: i % 2 ? '#9be24a' : '#5fce5f' }]);
    }
  }

  // ---- 茅草屋顶 ----
  // 底部草穗（锯齿边）
  const fringeP = (g) => {
    g.moveTo(-164, -142);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const x0 = -162 + (i / n) * 316;
      const x1 = -162 + ((i + 1) / n) * 316;
      const xm = (x0 + x1) / 2 + 4;
      g.lineTo(xm, -114 - (i % 2) * 5);
      g.lineTo(x1, -140);
    }
    g.lineTo(158, -150);
    g.lineTo(-164, -150);
    g.closePath();
  };
  sticker(ctx, 5.5, [{ p: fringeP, fill: (g) => lin(g, 0, -150, 0, -112, [[0, '#f7cf80'], [0.6, '#f2bd5a'], [1, '#d99b46']]) }]);
  // 屋顶主体
  const roofP = (g) => smoothPath(g, [
    [-10, -272], [-46, -252], [-94, -214], [-138, -172], [-168, -140], [-172, -126],
    [162, -126], [158, -142], [132, -172], [94, -212], [48, -248], [-10, -272],
  ], true);
  sticker(ctx, 8, [{ p: roofP, fill: (g) => lin(g, -120, -270, 60, -120, [[0, '#fff0b8'], [0.35, '#ffdf90'], [0.72, '#f6c66a'], [1, '#d99b46']]) }]);
  clipTo(ctx, roofP, (g) => {
    // 茅草层次：弧形层线 + 短草纹
    const rng = makeRng(411);
    g.strokeStyle = 'rgba(170,108,40,0.55)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (const y of [-222, -196, -170, -148]) {
      g.beginPath();
      g.moveTo(-166, y);
      g.quadraticCurveTo(-20, y - 16, 160, y);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,248,214,0.6)';
    g.lineWidth = 3.4;
    for (let i = 0; i < 26; i++) {
      const x = rr(rng, -150, 146);
      const y = rr(rng, -252, -140);
      if (y < -272 + Math.abs(x + 10) * 0.88) continue;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + rr(rng, -8, 8), y + rr(rng, 14, 26));
      g.stroke();
    }
    // 高光
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.beginPath();
    g.ellipse(-88, -196, 58, 16, -0.55, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(150,86,26,0.28)';
    g.beginPath();
    g.ellipse(110, -142, 70, 22, 0, 0, TAU);
    g.fill();
  });
  // 屋顶顶结
  sticker(ctx, 4.6, [{ p: (g) => ellipsePath(g, -10, -274, 16, 11), fill: (g) => lin(g, -10, -286, -10, -264, [[0, '#ffe9a8'], [1, '#e8b25c']]) }]);
  ctx.save();
  ctx.strokeStyle = '#8a4a2a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-24, -278);
  ctx.quadraticCurveTo(-10, -270, 4, -278);
  ctx.stroke();
  ctx.restore();
  // 屋顶小旗
  strokePath(ctx, (g) => { g.moveTo(-10, -282); g.lineTo(-10, -330); }, INK, 5);
  strokePath(ctx, (g) => { g.moveTo(-10, -282); g.lineTo(-10, -330); }, '#fff7e6', 2.4);
  sticker(ctx, 3.8, [{ p: (g) => smoothPath(g, [[-8, -328], [22, -318], [12, -310], [22, -300], [-8, -306]], true), fill: (g) => lin(g, -8, -328, 20, -302, [[0, '#fff3a0'], [0.5, '#ffd83d'], [1, '#ff9a2e']]) }]);

  // 提基面具（屋顶正中）
  ctx.save();
  ctx.translate(0, -166);
  // 叶子头冠
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.5;
    const leafP = (g) => smoothPath(g, [[0, -26], [Math.cos(a) * 24 - 8, -26 + Math.sin(a) * 28], [Math.cos(a) * 32, -26 + Math.sin(a) * 34], [Math.cos(a) * 22 + 8, -26 + Math.sin(a) * 26]], true);
    sticker(ctx, 3.6, [{ p: leafP, fill: i % 2 ? '#9be24a' : '#5fce5f' }]);
  }
  const maskP = (g) => smoothPath(g, [[-27, -22], [-30, -2], [-26, 20], [-14, 34], [0, 38], [14, 34], [26, 20], [30, -2], [27, -22], [14, -30], [0, -32], [-14, -30]], true);
  sticker(ctx, 5.2, [{ p: maskP, fill: (g) => lin(g, -26, -32, 26, 36, [[0, '#ffe9a0'], [0.5, '#ffc447'], [1, '#e88a2a']]) }]);
  // 眼睛
  for (const sx of [-1, 1]) {
    fillPath(ctx, (g) => ellipsePath(g, sx * 12, -9, 8.5, 9.5), '#fff7e6');
    strokePath(ctx, (g) => ellipsePath(g, sx * 12, -9, 8.5, 9.5), INK, 3.2);
    fillPath(ctx, (g) => ellipsePath(g, sx * 11, -7, 4.2, 4.6), INK);
    fillPath(ctx, (g) => ellipsePath(g, sx * 12.4, -8.6, 1.5, 1.5), '#fff');
    // 眉毛
    strokePath(ctx, (g) => { g.moveTo(sx * 22, -21); g.quadraticCurveTo(sx * 12, -24, sx * 3, -19); }, INK, 4.2);
  }
  // 鼻子 + 笑嘴
  fillPath(ctx, (g) => smoothPath(g, [[-6, -2], [0, -6], [6, -2], [4, 8], [0, 11], [-4, 8]], true), '#e88a2a');
  strokePath(ctx, (g) => smoothPath(g, [[-6, -2], [0, -6], [6, -2], [4, 8], [0, 11], [-4, 8]], true), INK, 3);
  fillPath(ctx, (g) => smoothPath(g, [[-17, 16], [0, 21], [17, 16], [13, 25], [0, 29], [-13, 25]], true), '#7a3a1e');
  strokePath(ctx, (g) => smoothPath(g, [[-17, 16], [0, 21], [17, 16], [13, 25], [0, 29], [-13, 25]], true), INK, 3);
  // 牙齿
  fillPath(ctx, (g) => roundRectPath(g, -11, 17, 22, 7, 3), '#fff7e6');
  strokePath(ctx, (g) => roundRectPath(g, -11, 17, 22, 7, 3), INK, 2.2);
  // 面纹
  strokePath(ctx, (g) => { g.moveTo(-24, 4); g.lineTo(-20, 10); g.moveTo(24, 4); g.lineTo(20, 10); }, '#c96a22', 3.4);
  ctx.restore();

  // 串灯（暖黄小灯泡）
  const bulbCols = ['#fff3a0', '#ffd83d', '#ff9a2e', '#ffd0e4', '#fff3a0', '#ffd83d', '#ff9a2e'];
  const wireY = (t) => -146 + Math.sin(t * Math.PI) * 22;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const x = -150 + t * 300;
    const y = wireY(t);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const x = -150 + t * 300;
    const y = wireY(t) + 7;
    const col = bulbCols[i];
    // 光晕
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 24);
    gr.addColorStop(0, 'rgba(255,236,150,0.75)');
    gr.addColorStop(1, 'rgba(255,236,150,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, TAU);
    ctx.fill();
    sticker(ctx, 2.8, [{ p: (g) => ellipsePath(g, x, y, 7, 8.6), fill: col }]);
    fillPath(ctx, (g) => ellipsePath(g, x - 2, y - 2.6, 2.2, 2.8), 'rgba(255,255,255,0.9)');
  }

  // 冲浪板（右侧斜靠）
  ctx.save();
  ctx.translate(160, 10);
  ctx.rotate(0.26);
  const boardP = (g) => {
    g.moveTo(0, -84);
    g.bezierCurveTo(20, -58, 27, -10, 20, 38);
    g.bezierCurveTo(15, 62, 6, 74, 0, 78);
    g.bezierCurveTo(-6, 74, -15, 62, -20, 38);
    g.bezierCurveTo(-27, -10, -20, -58, 0, -84);
    g.closePath();
  };
  sticker(ctx, 5.6, [{ p: boardP, fill: (g) => lin(g, -22, -80, 22, 74, [[0, '#ffb07c'], [0.4, '#ff7a45'], [1, '#e84a2a']]) }]);
  clipTo(ctx, boardP, (g) => {
    g.fillStyle = '#fff7e6';
    g.beginPath();
    g.moveTo(-5, -86);
    g.bezierCurveTo(4, -60, 6, -10, 4, 42);
    g.bezierCurveTo(3, 62, 1, 74, 0, 80);
    g.bezierCurveTo(-1, 74, -3, 62, -4, 42);
    g.bezierCurveTo(-6, -10, -4, -60, -5, -86);
    g.closePath();
    g.fill();
    g.fillStyle = '#19c6cb';
    g.beginPath();
    g.moveTo(9, -76);
    g.bezierCurveTo(17, -50, 21, -8, 16, 36);
    g.bezierCurveTo(13, 52, 9, 62, 6, 68);
    g.bezierCurveTo(11, 56, 14, 42, 15, 30);
    g.bezierCurveTo(19, -10, 16, -52, 9, -76);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.ellipse(-12, -34, 4, 26, 0.08, 0, TAU);
    g.fill();
  });
  ctx.restore();

  // 挂着的鸡尾酒招牌
  ctx.save();
  ctx.translate(112, -100);
  ctx.rotate(0.12);
  strokePath(ctx, (g) => { g.moveTo(-14, -34); g.lineTo(-10, -22); g.moveTo(14, -34); g.lineTo(10, -22); }, INK, 3.6);
  const signP = (g) => roundRectPath(g, -28, -24, 56, 46, 9);
  sticker(ctx, 4.8, [{ p: signP, fill: (g) => lin(g, -28, -24, 28, 22, [[0, '#ffe9c4'], [0.5, '#f2c48a'], [1, '#c98a52']]) }]);
  // 鸡尾酒杯图标
  const glassP = (g) => { g.moveTo(-11, -12); g.lineTo(11, -12); g.lineTo(0, 3); g.closePath(); };
  fillPath(ctx, glassP, '#ff5f9e');
  strokePath(ctx, glassP, INK, 3);
  strokePath(ctx, (g) => { g.moveTo(0, 3); g.lineTo(0, 12); g.moveTo(-7, 13); g.lineTo(7, 13); }, INK, 3.2);
  // 小吸管 + 柠檬
  strokePath(ctx, (g) => { g.moveTo(4, -12); g.lineTo(10, -20); }, '#9be24a', 3);
  fillPath(ctx, (g) => ellipsePath(g, 11, -13, 4, 4), '#ffe45c');
  strokePath(ctx, (g) => ellipsePath(g, 11, -13, 4, 4), INK, 2);
  ctx.restore();

  // 星点
  const sp = makeSparkleSprite(64);
  for (const [x, y, s, a] of [[-162, -252, 0.8, 0.9], [86, -286, 0.7, 0.85], [168, -148, 0.55, 0.8]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(sp, x - 32 * s, y - 32 * s, 64 * s, 64 * s);
    ctx.restore();
  }
  paintSplash(ctx, -150, 34, 16, 63);
}

/* ================================================================
 * 棕榈沙岛底座（棕榈树另由 palmA/B/C 叠加、运行时轻摆）
 * ================================================================ */
function paintIslandBase(ctx) {
  paintFoamRing(ctx, 0, 24, 176, 56, 151, { bubbles: 20 });
  const sandP = (g) => smoothPath(g, [
    [-168, 10], [-160, -10], [-138, -28], [-104, -40], [-64, -46], [-22, -48], [22, -46],
    [64, -44], [104, -40], [140, -30], [166, -14], [172, 6], [156, 24], [118, 36], [70, 42],
    [20, 46], [-30, 44], [-80, 42], [-126, 34], [-156, 22],
  ], true);
  sticker(ctx, 7.5, [{ p: sandP, fill: (g) => lin(g, -160, -56, 100, 52, [[0, '#fff3cc'], [0.42, '#fbe0a4'], [1, '#e6b05a']]) }]);
  clipTo(ctx, sandP, (g) => {
    g.fillStyle = 'rgba(198,128,50,0.5)';
    g.beginPath();
    g.ellipse(0, 42, 176, 28, 0, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.ellipse(-86, -30, 76, 13, -0.12, 0, TAU);
    g.fill();
    // 沙粒
    const rng = makeRng(515);
    for (let i = 0; i < 34; i++) {
      g.fillStyle = rng() > 0.5 ? 'rgba(198,132,54,0.55)' : 'rgba(255,248,220,0.85)';
      g.beginPath();
      g.arc(rr(rng, -164, 164), rr(rng, -34, 36), rr(rng, 1.5, 3), 0, TAU);
      g.fill();
    }
    // 湿沙线
    g.strokeStyle = 'rgba(255,247,230,0.65)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-150, 30);
    g.quadraticCurveTo(-60, 44, 40, 38);
    g.quadraticCurveTo(110, 34, 164, 18);
    g.stroke();
  });

  // 遮阳伞（倾斜，珊瑚/奶油条纹）
  ctx.save();
  ctx.translate(42, -40);
  // 伞杆
  const poleP = (g) => capsulePath(g, 0, 0, 16, -122, 5);
  sticker(ctx, 4.6, [{ p: poleP, fill: (g) => lin(g, -4, -120, 22, 0, [[0, '#fff7e6'], [0.5, '#ffe0a8'], [1, '#c98a52']]) }]);
  // 伞面（底面 + 扇面）
  ctx.save();
  ctx.translate(18, -132);
  ctx.rotate(-0.14);
  // 伞下阴影
  fillPath(ctx, (g) => ellipsePath(g, -12, 120, 74, 17, 0.1), 'rgba(180,110,40,0.3)');
  const canopyP = (g) => smoothPath(g, [[-80, 6], [-74, -14], [-52, -32], [-22, -42], [10, -44], [42, -38], [68, -24], [82, -4], [76, 12], [56, 20], [30, 24], [0, 26], [-30, 24], [-58, 18]], true);
  // 先画扇形分瓣
  sticker(ctx, 6.5, [{ p: canopyP, fill: (g) => lin(g, -70, -44, 60, 26, [[0, '#ffc49a'], [0.4, '#ff7a45'], [1, '#e84a2a']]) }]);
  clipTo(ctx, canopyP, (g) => {
    // 奶油色扇面
    const wedges = [[-80, -10, -46], [-18, 0, -10], [46, 6, 40], [76, 8, 76]];
    for (const [x0, x1, yb] of wedges) {
      g.beginPath();
      g.moveTo(-6, -46);
      g.lineTo(x0, 32);
      g.lineTo(x1, 32);
      g.closePath();
      g.fillStyle = '#fff7e6';
      g.fill();
    }
    // 顶部高光 + 下缘暗部
    g.fillStyle = 'rgba(255,255,255,0.42)';
    g.beginPath();
    g.ellipse(-28, -30, 36, 10, -0.35, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(140,36,12,0.24)';
    g.beginPath();
    g.ellipse(22, 22, 64, 14, 0.05, 0, TAU);
    g.fill();
  });
  // 伞沿波浪边
  const rimP = (g) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const x = -78 + i * 20;
      const y = 20 + Math.abs(i - 4) * -1.6 + 2;
      pts.push([x, y]);
    }
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i - 1][0] + pts[i][0]) / 2;
      g.quadraticCurveTo(mx, pts[i - 1][1] + 13, pts[i][0], pts[i][1]);
    }
  };
  strokePath(ctx, rimP, INK, 7.4);
  ctx.restore();
  // 伞顶小球
  ctx.save();
  ctx.translate(18 + 0, -132 - 0);
  ctx.rotate(-0.14);
  sticker(ctx, 4.4, [{ p: (g) => ellipsePath(g, -6, -48, 8, 8), fill: (g) => lin(g, -12, -56, 0, -40, [[0, '#fff3a0'], [1, '#ffb52e']]) }]);
  gloss(ctx, -8, -51, 2.6, 1.8, -0.5, 0.85);
  ctx.restore();
  ctx.restore();

  // 沙滩巾（条纹，右前）
  ctx.save();
  ctx.translate(96, -10);
  ctx.rotate(0.16);
  const towelP = (g) => roundRectPath(g, -48, -26, 96, 52, 12);
  sticker(ctx, 5, [{ p: towelP, fill: (g) => lin(g, -48, -26, 48, 26, [[0, '#fff7e6'], [0.5, '#ffe9b8'], [1, '#ffd08a']]) }]);
  clipTo(ctx, towelP, (g) => {
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? '#19c6cb' : '#ff5f9e';
      g.fillRect(-48 + i * 20, -26, 10, 52);
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(-20, -14, 30, 5, -0.08, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(90,40,16,0.16)';
    g.beginPath();
    g.ellipse(0, 22, 50, 8, 0, 0, TAU);
    g.fill();
  });
  // 流苏
  ctx.save();
  ctx.strokeStyle = '#fff7e6';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(-44 + i * 14, 25);
    ctx.lineTo(-46 + i * 14, 35);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  // 沙岛小物：海星、贝壳、小桶
  ctx.save();
  ctx.translate(-118, 14);
  ctx.scale(0.86, 0.86);
  paintStarfish(ctx);
  ctx.restore();
  ctx.save();
  ctx.translate(-12, 22);
  ctx.scale(0.86, 0.86);
  paintShell(ctx);
  ctx.restore();
  // 小沙桶
  ctx.save();
  ctx.translate(142, 2);
  ctx.rotate(0.1);
  const bucketP = (g) => smoothPath(g, [[-16, -12], [16, -12], [12, 18], [-12, 18]], true);
  sticker(ctx, 4.8, [{ p: bucketP, fill: (g) => lin(g, -16, -12, 16, 18, [[0, '#ffd0e4'], [0.5, '#ff7fb4'], [1, '#e33f7e']]) }]);
  fillPath(ctx, (g) => ellipsePath(g, 0, -12, 16, 6), '#ffb3d1');
  strokePath(ctx, (g) => ellipsePath(g, 0, -12, 16, 6), INK, 4);
  strokePath(ctx, (g) => { g.arc(0, -12, 15, Math.PI * 1.05, Math.PI * 1.95); }, INK, 4);
  fillPath(ctx, (g) => ellipsePath(g, -6, 2, 4, 9, 0.1), 'rgba(255,255,255,0.55)');
  ctx.restore();

  // 星点
  const sp = makeSparkleSprite(64);
  for (const [x, y, s, a] of [[-150, -84, 0.7, 0.9], [136, -96, 0.85, 0.85], [4, 42, 0.5, 0.8]]) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.drawImage(sp, x - 32 * s, y - 32 * s, 64 * s, 64 * s);
    ctx.restore();
  }
}

/* ================================================================
 * 汇总：构建全部贴图
 * ================================================================ */
export function buildScenerySprites(seed = 20261215) {
  const S = {};
  S.sparkle = makeSparkleSprite(96);
  S.foamBlob = makeFoamBlobSprite(96, seed + 5);

  // 大件
  S.duck = makeSprite(560, 580, 280, 370, paintGiantDuck);
  S.slide = makeSprite(580, 670, 290, 560, paintSlide);
  S.tiki = makeSprite(400, 460, 200, 370, paintTiki);
  S.island = makeSprite(440, 330, 220, 220, paintIslandBase);

  // 小件
  S.donut = makeSprite(170, 160, 85, 92, paintDonut);
  S.flamingo = makeSprite(220, 220, 110, 132, paintFlamingo);
  S.unicorn = makeSprite(240, 270, 120, 190, paintUnicorn);
  S.beachball = makeSprite(92, 92, 46, 52, paintBeachball);
  S.noodle = makeSprite(160, 100, 80, 50, paintNoodle);
  S.lily = makeSprite(190, 130, 95, 74, paintLily);
  S.miniDuck = makeSprite(90, 94, 45, 58, (ctx) => paintDuckling(ctx, 1));
  S.starfish = makeSprite(64, 68, 32, 34, paintStarfish);
  S.shell = makeSprite(54, 46, 27, 26, paintShell);

  // 棕榈
  S.palmA = makeSprite(320, 420, 140, 390, (ctx) => paintPalm(ctx, { height: 244, lean: 52, seed: 5, leafScale: 1 }));
  S.palmB = makeSprite(320, 400, 160, 370, (ctx) => paintPalm(ctx, { height: 186, lean: -38, seed: 9, leafScale: 0.88 }));
  S.palmC = makeSprite(260, 340, 120, 310, (ctx) => paintPalm(ctx, { height: 152, lean: 32, seed: 15, leafScale: 0.76 }));

  // 边绳浮标
  S.buoyRed = makeSprite(52, 76, 26, 38, (ctx) => paintBuoy(ctx, 'red'));
  S.buoyYellow = makeSprite(52, 76, 26, 38, (ctx) => paintBuoy(ctx, 'yellow'));
  S.buoyBig = makeSprite(80, 124, 40, 76, paintBuoyBig);

  // 远海 / 天空
  S.waveCrest = makeSprite(170, 92, 85, 64, paintWaveCrest);
  S.islet = makeSprite(220, 230, 110, 160, paintIslet);
  S.boat = makeSprite(130, 160, 65, 104, paintBoat);
  S.cloudA = makeSprite(300, 190, 150, 100, (ctx) => paintCloud(ctx, 0));
  S.cloudB = makeSprite(300, 190, 150, 100, (ctx) => paintCloud(ctx, 1));
  S.sun = makeSprite(300, 300, 150, 150, paintSun);
  S.sunRays = makeSprite(440, 440, 220, 220, paintSunRays);
  S.gullA = makeSprite(70, 40, 35, 22, (ctx) => paintGull(ctx, 0));
  S.gullB = makeSprite(56, 36, 28, 20, (ctx) => paintGull(ctx, 1));
  S.distIslandA = makeSprite(340, 140, 170, 96, (ctx) => paintDistIsland(ctx, 0));
  S.distIslandB = makeSprite(340, 140, 170, 96, (ctx) => paintDistIsland(ctx, 1));
  S.bunting = makeSprite(380, 120, 190, 14, paintBunting);
  S.waveCurl = makeSprite(400, 260, 200, 140, (ctx) => paintWaveCurl(ctx, 0));
  S.foamArc = makeSprite(400, 70, 200, 36, paintFoamArc);
  return S;
}

export { paintDuckling };
