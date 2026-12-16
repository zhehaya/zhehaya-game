/**
 * scenery-life.js — 水下点缀：小鱼、海龟、珊瑚、海草、礁石、小海星。
 * 这些贴图在 drawBack 里以略低透明度绘制，营造「水下」层次。
 */
import {
  PAL, INK, TAU, makeSprite, makeRng, rr,
  lin, sticker, fillPath, strokePath, clipTo, gloss,
  ellipsePath, smoothPath, starPath, capsulePath, paintFoamRing, paintShadow, paintSplash,
} from './scenery-core.js';

const C = PAL;

/* ---------------- 小鱼（朝右） ---------------- */
function makeFishSprite(w, h, colors = {}) {
  return makeSprite(w, h, w / 2, h / 2, (ctx) => {
    const {
      body = ['#fff3a0', '#ffb52e'], fin = '#ff9a2e', stripe = '#ffffff',
      eye = '#0b3355', scales = 0.2,
    } = colors;
    const tailP = (g) => smoothPath(g, [[-15, 0], [-28, -11], [-24, 0], [-28, 11]], true);
    const bodyP = (g) => smoothPath(g, [[-17, 0], [-12, -9], [-2, -13], [10, -12], [20, -5], [24, 0], [20, 5], [10, 12], [-2, 13], [-12, 9]], true);
    const dorsalP = (g) => smoothPath(g, [[-3, -11], [3, -20], [12, -12]], true);
    const bellyP = (g) => smoothPath(g, [[1, 11], [8, 18], [12, 9]], true);
    sticker(ctx, 3.6, [
      { p: tailP, fill: fin },
      { p: dorsalP, fill: fin },
      { p: bellyP, fill: fin },
      { p: bodyP, fill: (g) => lin(g, -12, -14, 16, 14, [[0, body[0]], [0.55, body[1]], [1, body[0]]]) },
    ]);
    // 条纹
    clipTo(ctx, bodyP, (g) => {
      g.fillStyle = stripe;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.ellipse(-1, 0, 5, 16, 0.12, 0, TAU);
      g.fill();
      g.beginPath();
      g.ellipse(7, 0, 3.2, 15, 0.12, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
      // 腹部阴影 + 背部高光
      g.fillStyle = 'rgba(10,50,80,0.2)';
      g.beginPath();
      g.ellipse(2, 11, 18, 7, 0.1, 0, TAU);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.65)';
      g.beginPath();
      g.ellipse(8, -8, 9, 3.4, -0.25, 0, TAU);
      g.fill();
    });
    // 眼睛
    fillPath(ctx, (g) => ellipsePath(g, 13, -3.4, 4.2, 4.4), '#ffffff');
    strokePath(ctx, (g) => ellipsePath(g, 13, -3.4, 4.2, 4.4), INK, 2.2);
    fillPath(ctx, (g) => ellipsePath(g, 13.8, -3.2, 2.3, 2.5), eye);
    fillPath(ctx, (g) => ellipsePath(g, 14.6, -4.2, 0.9, 0.9), '#ffffff');
    // 小高光
    gloss(ctx, -6, -5, 5, 2.4, -0.4, 0.65);
  });
}

/* ---------------- 小海龟（俯视，朝右） ---------------- */
function paintTurtle(ctx) {
  // 四肢
  const flipperP = (x, y, rx, ry, rot) => (g) => ellipsePath(g, x, y, rx, ry, rot);
  sticker(ctx, 4, [
    { p: flipperP(20, -26, 16, 8, 0.55), fill: (g) => lin(g, 8, -34, 34, -20, [[0, '#a8e27a'], [1, '#5fae4a']]) },
    { p: flipperP(20, 26, 16, 8, -0.55), fill: (g) => lin(g, 8, 20, 34, 34, [[0, '#a8e27a'], [1, '#5fae4a']]) },
    { p: flipperP(-24, -22, 13, 7, -0.5), fill: '#5fae4a' },
    { p: flipperP(-24, 22, 13, 7, 0.5), fill: '#5fae4a' },
    { p: (g) => ellipsePath(g, 44, 0, 14, 11), fill: (g) => lin(g, 34, -10, 54, 12, [[0, '#b6ea86'], [0.6, '#7cc95e'], [1, '#4f9a40']]) },
    { p: (g) => smoothPath(g, [[-40, 0], [-50, -5], [-46, 0], [-50, 5]], true), fill: '#5fae4a' },
  ]);
  // 龟壳
  const shellP = (g) => ellipsePath(g, 0, 0, 37, 29);
  sticker(ctx, 5, [{ p: shellP, fill: (g) => lin(g, -28, -28, 28, 28, [[0, '#9be24a'], [0.45, '#5fc35a'], [1, '#2f8f4a']]) }]);
  clipTo(ctx, shellP, (g) => {
    // 龟甲纹
    g.strokeStyle = 'rgba(24,90,54,0.75)';
    g.lineWidth = 3.4;
    g.lineCap = 'round';
    g.beginPath();
    g.ellipse(0, 0, 18, 14, 0, 0, TAU);
    g.stroke();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(a) * 18, Math.sin(a) * 14);
      g.lineTo(Math.cos(a) * 36, Math.sin(a) * 28);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath();
    g.ellipse(-12, -12, 16, 8, -0.5, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(8,60,40,0.22)';
    g.beginPath();
    g.ellipse(10, 14, 26, 12, 0.2, 0, TAU);
    g.fill();
  });
  // 头部细节
  fillPath(ctx, (g) => ellipsePath(g, 48, -3.6, 3, 3.4), '#ffffff');
  fillPath(ctx, (g) => ellipsePath(g, 49, -3.4, 1.7, 2), INK);
  gloss(ctx, 38, -8, 7, 3.4, -0.4, 0.6);
}

/* ---------------- 珊瑚 / 海草 / 礁石 ---------------- */
function paintCoralA(ctx) {
  // 鹿角珊瑚：几根圆头分支
  const baseP = (g) => smoothPath(g, [[-30, 8], [-24, -4], [0, -8], [24, -4], [32, 8], [18, 14], [-16, 14]], true);
  sticker(ctx, 4.4, [{ p: baseP, fill: (g) => lin(g, -28, -8, 28, 14, [[0, '#ffe0a8'], [0.5, '#e8b25c'], [1, '#c98a45']]) }]);
  const branches = [
    { pts: [[-2, -4], [-6, -34], [-10, -58]], r: 9 },
    { pts: [[-4, -22], [-28, -34], [-34, -52]], r: 8 },
    { pts: [[2, -26], [24, -38], [30, -56]], r: 8 },
    { pts: [[-8, -48], [-18, -64], [-16, -80]], r: 7 },
    { pts: [[-6, -44], [8, -62], [10, -76]], r: 7 },
    { pts: [[-26, -36], [-38, -30], [-44, -20]], r: 6.5 },
    { pts: [[22, -38], [36, -34], [42, -24]], r: 6.5 },
  ];
  for (const b of branches) {
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = b.r * 2 + 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(b.pts[0][0], b.pts[0][1]);
    for (let i = 1; i < b.pts.length; i++) {
      const p = b.pts[i];
      ctx.lineTo(p[0], p[1]);
    }
    ctx.stroke();
    ctx.restore();
  }
  for (const b of branches) {
    ctx.save();
    ctx.strokeStyle = '#ff8a5c';
    ctx.lineWidth = b.r * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(b.pts[0][0], b.pts[0][1]);
    for (let i = 1; i < b.pts.length; i++) ctx.lineTo(b.pts[i][0], b.pts[i][1]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,200,170,0.8)';
    ctx.lineWidth = b.r * 0.7;
    ctx.beginPath();
    ctx.moveTo(b.pts[0][0] - b.r * 0.35, b.pts[0][1] - 2);
    for (let i = 1; i < b.pts.length; i++) ctx.lineTo(b.pts[i][0] - b.r * 0.35, b.pts[i][1] - 2);
    ctx.stroke();
    ctx.restore();
    const tip = b.pts[b.pts.length - 1];
    sticker(ctx, 3.4, [{ p: (g) => ellipsePath(g, tip[0], tip[1], b.r, b.r), fill: '#ff9a70' }]);
    fillPath(ctx, (g) => ellipsePath(g, tip[0] - b.r * 0.3, tip[1] - b.r * 0.35, b.r * 0.35, b.r * 0.28, -0.5), 'rgba(255,255,255,0.8)');
  }
  // 小点
  for (const [x, y] of [[-18, -34], [14, -44], [-6, -60], [26, -30], [-32, -30]]) {
    fillPath(ctx, (g) => ellipsePath(g, x, y, 2.8, 2.8), 'rgba(255,247,230,0.9)');
  }
}

function paintCoralB(ctx) {
  // 扇形珊瑚（紫粉）
  const fanP = (g) => smoothPath(g, [
    [-8, 8], [-38, 0], [-52, -22], [-50, -46], [-36, -64], [-16, -74], [6, -78], [28, -70], [46, -54], [54, -32], [48, -10], [26, 4], [8, 10],
  ], true);
  sticker(ctx, 5, [{ p: fanP, fill: (g) => lin(g, -40, -74, 40, 12, [[0, '#ffb3e0'], [0.4, '#ff7fc4'], [0.8, '#d85aa8'], [1, '#a83f8a']]) }]);
  clipTo(ctx, fanP, (g) => {
    g.strokeStyle = 'rgba(120,32,96,0.55)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.9 + (i / 6) * Math.PI * 0.8;
      g.beginPath();
      g.moveTo(0, 8);
      g.quadraticCurveTo(Math.cos(a) * 30, 8 + Math.sin(a) * 40, Math.cos(a) * 56, 8 + Math.sin(a) * 76);
      g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.42)';
    g.beginPath();
    g.ellipse(-22, -44, 28, 12, -0.55, 0, TAU);
    g.fill();
    g.fillStyle = 'rgba(90,20,70,0.2)';
    g.beginPath();
    g.ellipse(24, 0, 30, 14, 0.2, 0, TAU);
    g.fill();
  });
  // 圆点
  const rng = makeRng(13);
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI * 0.85 + rng() * Math.PI * 0.7;
    const d = 22 + rng() * 30;
    fillPath(ctx, (g) => ellipsePath(g, Math.cos(a) * d, 4 + Math.sin(a) * d, 2.6, 2.6), 'rgba(255,247,230,0.9)');
  }
  // 底座
  sticker(ctx, 4, [{ p: (g) => smoothPath(g, [[-22, 6], [-16, -4], [14, -4], [24, 6], [14, 14], [-12, 14]], true), fill: (g) => lin(g, -20, -4, 20, 14, [[0, '#ffe0a8'], [1, '#d99b46']]) }]);
}

function paintCoralC(ctx) {
  // 管状珊瑚（橙黄）
  const tubes = [
    { x: -22, h: 40, w: 15, col: ['#ffe45c', '#ffb52e'] },
    { x: 0, h: 62, w: 17, col: ['#ffc447', '#ff8a2a'] },
    { x: 22, h: 46, w: 15, col: ['#ffd0e4', '#ff7fb4'] },
    { x: -4, h: 32, w: 13, col: ['#b8f0ff', '#5fe3ef'] },
  ];
  const baseP = (g) => smoothPath(g, [[-34, 6], [-28, -4], [0, -8], [28, -4], [36, 6], [24, 14], [-22, 14]], true);
  sticker(ctx, 4.4, [{ p: baseP, fill: (g) => lin(g, -30, -8, 30, 14, [[0, '#ffe0a8'], [1, '#d99b46']]) }]);
  for (const tb of tubes) {
    const p = (g) => roundRectPathLocal(g, tb.x - tb.w / 2, -tb.h, tb.w, tb.h + 4, tb.w / 2);
    sticker(ctx, 4, [{ p, fill: (g) => lin(g, tb.x - tb.w, -tb.h, tb.x + tb.w, 0, [[0, tb.col[0]], [0.6, tb.col[1]], [1, tb.col[1]]]) }]);
    fillPath(ctx, (g) => ellipsePath(g, tb.x, -tb.h, tb.w * 0.62, tb.w * 0.34), 'rgba(90,40,20,0.7)');
    strokePath(ctx, (g) => ellipsePath(g, tb.x, -tb.h, tb.w * 0.62, tb.w * 0.34), INK, 3.2);
    gloss(ctx, tb.x - tb.w * 0.26, -tb.h * 0.6, 2, tb.h * 0.22, 0.05, 0.6);
  }
  for (const [x, y] of [[-20, 2], [8, 4], [26, 2]]) fillPath(ctx, (g) => ellipsePath(g, x, y, 2.4, 2.4), 'rgba(255,255,255,0.85)');
}

function roundRectPathLocal(ctx, x, y, w, h, r) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paintSeaweed(ctx, variant = 0) {
  const blades = [
    { x: -16, h: 76, w: 12, bend: -20, col: ['#9be24a', '#3fbf6a'] },
    { x: 2, h: 98, w: 14, bend: 8, col: ['#b6ef6a', '#2fa85a'] },
    { x: 18, h: 68, w: 11, bend: 24, col: ['#7ed957', '#1f8f5a'] },
  ];
  for (const b of blades) {
    const p = (g) => {
      g.moveTo(b.x, 6);
      g.bezierCurveTo(b.x + b.bend * 0.4 - b.w, 6 - b.h * 0.35, b.x + b.bend * 0.8 - b.w * 0.6, 6 - b.h * 0.72, b.x + b.bend, 6 - b.h);
      g.bezierCurveTo(b.x + b.bend * 0.8 + b.w * 0.6, 6 - b.h * 0.72, b.x + b.bend * 0.4 + b.w, 6 - b.h * 0.35, b.x, 6);
      g.closePath();
    };
    sticker(ctx, 3.8, [{ p, fill: (g) => lin(g, b.x, 6, b.x + b.bend, 6 - b.h, [[0, b.col[1]], [0.5, b.col[0]], [1, b.col[1]]]) }]);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,200,0.55)';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x - 2, 0);
    ctx.quadraticCurveTo(b.x + b.bend * 0.5 - 2, 6 - b.h * 0.5, b.x + b.bend - 2, 6 - b.h + 6);
    ctx.stroke();
    ctx.restore();
  }
  // 小水泡
  fillPath(ctx, (g) => ellipsePath(g, -26, -36, 4, 4), 'rgba(255,255,255,0.75)');
  strokePath(ctx, (g) => ellipsePath(g, -26, -36, 4, 4), 'rgba(214,253,255,0.95)', 2);
  fillPath(ctx, (g) => ellipsePath(g, 30, -56, 3, 3), 'rgba(255,255,255,0.7)');
  strokePath(ctx, (g) => ellipsePath(g, 30, -56, 3, 3), 'rgba(214,253,255,0.95)', 1.8);
}

function paintRock(ctx) {
  paintFoamRing(ctx, 0, 18, 52, 20, 81, { bubbles: 9 });
  const rocks = [
    { x: -24, y: 2, rx: 26, ry: 22, c: ['#a8cfe0', '#6596b2', '#3f6f8c'] },
    { x: 14, y: 4, rx: 30, ry: 25, c: ['#b8dcea', '#6fa3bd', '#44758f'] },
    { x: 38, y: 12, rx: 18, ry: 14, c: ['#9ec4d6', '#5f90ad', '#3c6f8c'] },
  ];
  for (const r of rocks) {
    const p = (g) => smoothPath(g, [
      [r.x - r.rx, r.y + r.ry * 0.25], [r.x - r.rx * 0.9, r.y - r.ry * 0.45], [r.x - r.rx * 0.35, r.y - r.ry],
      [r.x + r.rx * 0.3, r.y - r.ry * 0.95], [r.x + r.rx * 0.85, r.y - r.ry * 0.35], [r.x + r.rx, r.y + r.ry * 0.3],
      [r.x + r.rx * 0.6, r.y + r.ry * 0.85], [r.x, r.y + r.ry], [r.x - r.rx * 0.6, r.y + r.ry * 0.8],
    ], true);
    sticker(ctx, 5, [{ p, fill: (g) => lin(g, r.x - r.rx, r.y - r.ry, r.x + r.rx, r.y + r.ry, [[0, r.c[0]], [0.5, r.c[1]], [1, r.c[2]]]) }]);
    gloss(ctx, r.x - r.rx * 0.35, r.y - r.ry * 0.45, r.rx * 0.32, r.ry * 0.2, -0.5, 0.7);
    fillPath(ctx, (g) => ellipsePath(g, r.x + r.rx * 0.3, r.y + r.ry * 0.45, r.rx * 0.34, r.ry * 0.18, 0.1), 'rgba(10,60,90,0.3)');
  }
  paintSplash(ctx, 46, 10, 12, 12);
}

export function buildLifeSprites() {
  const S = {};
  S.fishOrange = makeFishSprite(62, 44, { body: ['#fff3a0', '#ff9a2e'], fin: '#ff7a45', stripe: '#fff7e6' });
  S.fishYellow = makeFishSprite(56, 40, { body: ['#fffbc8', '#ffd83d'], fin: '#ffb52e', stripe: '#fff7e6' });
  S.fishBlue = makeFishSprite(58, 40, { body: ['#c8f4ff', '#3f8cff'], fin: '#2463d8', stripe: '#e8ffff' });
  S.fishPink = makeFishSprite(54, 38, { body: ['#ffd0e4', '#ff5f9e'], fin: '#e33f7e', stripe: '#fff7e6' });
  S.fishMint = makeFishSprite(54, 38, { body: ['#e8ffd0', '#5fce7a'], fin: '#2f9a56', stripe: '#fff7e6' });
  S.fishTiny = makeSprite(26, 16, 13, 8, (ctx) => {
    // 水下小鱼剪影
    ctx.fillStyle = '#063f60';
    ctx.beginPath();
    ctx.ellipse(1, 0, 8, 4.6, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(-13, -5);
    ctx.lineTo(-11, 0);
    ctx.lineTo(-13, 5);
    ctx.closePath();
    ctx.fill();
  });
  S.turtle = makeSprite(120, 100, 60, 50, paintTurtle);
  S.coralA = makeSprite(110, 104, 55, 86, paintCoralA);
  S.coralB = makeSprite(130, 110, 65, 92, paintCoralB);
  S.coralC = makeSprite(100, 106, 50, 90, paintCoralC);
  S.seaweedA = makeSprite(80, 120, 40, 106, (ctx) => paintSeaweed(ctx, 0));
  S.seaweedB = makeSprite(80, 120, 40, 106, (ctx) => paintSeaweed(ctx, 1));
  S.rock = makeSprite(140, 90, 70, 66, paintRock);
  return S;
}
