// 角色 / 敌人 / 拾取物 / 水柱 / 巨浪 / 准星 的程序化美术
// 静态造型预渲染到离屏 canvas（2x），运行时用变换 + 叠加做动画，兼顾质感与性能。
import {
  TAU, PI, clamp, clamp01, lerp, rand, hexA, font, FONT, heartPath, starPath, rr,
} from './utils.js';
import { COLORS as C } from './config.js';

const INK = C.ink;
const SPR_SCALE = 2;

let S = null;
let inited = false;

export function initSprites() {
  if (inited) return S;
  const sp = {};
  sp.player = makeSprite(146, 146, drawPlayerBody);
  sp.gun = makeSprite(88, 56, drawGunBody);
  sp.sand = makeSprite(92, 92, (g) => drawSandBody(g));
  sp.fire = [
    makeSprite(86, 96, (g) => drawFireBody(g, 0)),
    makeSprite(86, 96, (g) => drawFireBody(g, 1)),
  ];
  sp.mud = makeSprite(124, 116, drawMudBody);
  sp.king = makeSprite(196, 186, drawKingBody);
  sp.puffer = makeSprite(102, 116, drawPufferBody);
  sp.crate = makeSprite(108, 122, drawCrateBody);
  sp.duck = makeSprite(68, 64, drawDuckBody);
  sp.heart = makeSprite(54, 54, drawHeartBody);
  sp.power = {};
  for (const k of ['rapid', 'spread', 'shield', 'double']) {
    sp.power[k] = makeSprite(74, 74, (g) => drawPowerupBody(g, k));
  }
  // 白色剪影（受击闪白用）
  for (const key of ['sand', 'mud', 'king', 'puffer', 'crate', 'duck', 'heart']) {
    sp[key + 'W'] = whiteOf(sp[key]);
  }
  sp.fireW = sp.fire.map(whiteOf);
  sp.playerW = whiteOf(sp.player);
  sp.powerW = {};
  for (const k of ['rapid', 'spread', 'shield', 'double']) sp.powerW[k] = whiteOf(sp.power[k]);
  S = sp;
  inited = true;
  return S;
}

// ---------- 离屏精灵工具 ----------
function makeSprite(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * SPR_SCALE);
  c.height = Math.ceil(h * SPR_SCALE);
  const g = c.getContext('2d');
  g.scale(SPR_SCALE, SPR_SCALE);
  g.translate(w / 2, h / 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  draw(g);
  return { c, w, h };
}
function whiteOf(spr) {
  const c = document.createElement('canvas');
  c.width = spr.c.width; c.height = spr.c.height;
  const g = c.getContext('2d');
  g.drawImage(spr.c, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  return { c, w: spr.w, h: spr.h };
}

function ell(g, x, y, rx, ry, rot = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
}
function blob(g, pts, close = true) {
  // pts: [[x,y], ...] 用二次曲线顺滑连接
  const n = pts.length;
  if (n < 3) return;
  g.beginPath();
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let m = mid(pts[n - 1], pts[0]);
  g.moveTo(m[0], m[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    const mm = mid(p, q);
    g.quadraticCurveTo(p[0], p[1], mm[0], mm[1]);
  }
  if (close) g.closePath();
}
function fillStroke(g, fill, lw = 3.6, stroke = INK) {
  g.fillStyle = fill;
  g.fill();
  if (lw > 0) {
    g.strokeStyle = stroke;
    g.lineWidth = lw;
    g.stroke();
  }
}
function gloss(g, x, y, rx, ry, rot = -0.5, alpha = 0.55) {
  g.save();
  g.globalAlpha *= alpha;
  g.fillStyle = '#ffffff';
  ell(g, x, y, rx, ry, rot);
  g.fill();
  g.restore();
}

// ============================== 玩家 · 浪仔 ==============================
function drawPlayerBody(g) {
  // 泳圈
  g.save();
  g.translate(0, 14);
  ell(g, 0, 0, 47, 38);
  g.fillStyle = INK; g.fill();
  ell(g, 0, 0, 43, 34);
  const rg = g.createLinearGradient(-38, -30, 32, 38);
  rg.addColorStop(0, '#ffe98a'); rg.addColorStop(0.45, '#ffd83d'); rg.addColorStop(1, '#ffa726');
  g.fillStyle = rg; g.fill();
  // 泳圈条纹
  g.save();
  ell(g, 0, 0, 43, 34); g.clip();
  const stripes = ['#ff9a3d', '#fff7e6', '#ff7a45', '#fff7e6', '#ff9a3d', '#fff7e6', '#ff7a45', '#fff7e6'];
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate(i * (TAU / 8) + 0.2);
    g.globalAlpha = 0.92;
    g.fillStyle = stripes[i];
    g.fillRect(-5.5, -44, 11, 88);
    g.restore();
  }
  // 底部暗面
  const sh = g.createLinearGradient(0, 4, 0, 40);
  sh.addColorStop(0, 'rgba(120,50,0,0)'); sh.addColorStop(1, 'rgba(120,50,0,0.28)');
  g.fillStyle = sh; g.fillRect(-46, 2, 92, 44);
  g.restore();
  // 泳圈内孔
  ell(g, 0, -4, 29, 22);
  g.fillStyle = INK; g.fill();
  ell(g, 0, -4, 25, 18);
  g.fillStyle = '#2fd4ea'; g.fill();
  g.save(); ell(g, 0, -4, 25, 18); g.clip();
  g.fillStyle = 'rgba(255,255,255,0.4)';
  ell(g, -10, -10, 14, 5, -0.25); g.fill();
  g.restore();
  // 泳圈高光
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = 4.2; g.lineCap = 'round';
  g.beginPath(); g.ellipse(0, 0, 35, 26, 0, Math.PI * 1.06, Math.PI * 1.48); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 3;
  g.beginPath(); g.ellipse(0, 0, 37, 28, 0, Math.PI * 0.14, Math.PI * 0.36); g.stroke();
  // 小黄鸭头装饰（泳圈左前）
  g.save();
  g.translate(-28, 27);
  g.rotate(-0.25);
  ell(g, 0, 0, 9.5, 8.5); g.fillStyle = '#ffe14d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke();
  g.beginPath(); g.moveTo(-8, 2); g.quadraticCurveTo(-17, 0, -15, 5); g.quadraticCurveTo(-11, 7, -7, 6); g.closePath(); g.fillStyle = '#ff9a3d'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke();
  ell(g, -2.5, -2, 1.8, 2.2); g.fillStyle = '#16304d'; g.fill();
  g.restore();
  g.restore();

  // 身体
  g.save();
  const tg = g.createLinearGradient(0, -10, 0, 36);
  tg.addColorStop(0, '#ffd6e7'); tg.addColorStop(0.55, '#ffabc9'); tg.addColorStop(1, '#ff8fbd');
  ell(g, 0, 12, 25, 26);
  fillStroke(g, tg, 3.8);
  g.globalAlpha = 0.75;
  ell(g, 0, 18, 14, 14); g.fillStyle = '#fff0f6'; g.fill();
  g.restore();

  // 头
  g.save();
  const hg = g.createLinearGradient(-6, -48, 8, 10);
  hg.addColorStop(0, '#ffe0ed'); hg.addColorStop(0.5, '#ffb3d1'); hg.addColorStop(1, '#ff8fbd');
  ell(g, 0, -19, 30, 28);
  fillStroke(g, hg, 4);
  // 脸部高光
  gloss(g, -13, -38, 9.5, 4.2, -0.45, 0.6);
  // 腮红
  g.fillStyle = 'rgba(255,95,158,0.45)';
  ell(g, -20, -8, 7.5, 4.6); g.fill();
  ell(g, 20, -8, 7.5, 4.6); g.fill();
  // 眼睛（大眼 + 高光）
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * 11.8, -21);
    ell(g, 0, 0, 6.9, 8.8); g.fillStyle = '#142b47'; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.arc(-2.2, -3.2, 3, 0, TAU); g.fill();
    g.beginPath(); g.arc(2.3, 2.8, 1.4, 0, TAU); g.fill();
    g.restore();
  }
  // 小眉毛（开心）
  g.strokeStyle = '#d95c91'; g.lineWidth = 2.2; g.lineCap = 'round';
  g.beginPath(); g.arc(-11.8, -31, 5, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  g.beginPath(); g.arc(11.8, -31, 5, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
  // 笑嘴
  g.beginPath();
  g.moveTo(-7.2, -7.2);
  g.quadraticCurveTo(0, 1.6, 7.2, -7.2);
  g.quadraticCurveTo(0, -4.5, -7.2, -7.2);
  g.closePath();
  g.fillStyle = '#6d1f3b'; g.fill();
  g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke();
  g.save();
  g.beginPath(); g.moveTo(-5.6, -7.2); g.quadraticCurveTo(0, 1.6, 5.6, -7.2); g.closePath(); g.clip();
  g.fillStyle = '#ff86ab'; ell(g, 0, -2.2, 5.6, 3.8); g.fill();
  g.restore();
  // 头顶小水滴呆毛
  g.save();
  g.translate(8, -49);
  g.rotate(0.15);
  g.beginPath();
  g.moveTo(0, -11);
  g.bezierCurveTo(6, -3, 7, 4, 0, 4);
  g.bezierCurveTo(-7, 4, -6, -3, 0, -11);
  g.closePath();
  g.fillStyle = '#5fe3ef'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke();
  gloss(g, -1.8, -1.5, 1.8, 3, 0.2, 0.9);
  g.restore();
  g.restore();
}

function drawGunBody(g) {
  // 指向右方，中心为握把附近
  // 水箱
  const tg = g.createLinearGradient(-24, -22, -6, 0);
  tg.addColorStop(0, '#b8fbff'); tg.addColorStop(0.5, '#5fe3ef'); tg.addColorStop(1, '#1ec8e6');
  ell(g, -16, -9, 11.5, 11.5);
  fillStroke(g, tg, 3.2);
  gloss(g, -20, -13, 4, 2.4, -0.5, 0.85);
  // 握把
  g.save();
  g.translate(-9, 7);
  g.rotate(-0.16);
  rr(g, -7, -2, 14, 23, 6);
  fillStroke(g, '#ffd23f', 3.2);
  g.strokeStyle = '#d99a1e'; g.lineWidth = 2; g.beginPath(); g.moveTo(-4, 4); g.lineTo(4, 4); g.stroke(); g.beginPath(); g.moveTo(-4, 9); g.lineTo(4, 9); g.stroke();
  g.restore();
  // 枪身
  const bg = g.createLinearGradient(0, -14, 0, 12);
  bg.addColorStop(0, '#ffb06a'); bg.addColorStop(0.45, '#ff7a45'); bg.addColorStop(1, '#f0502e');
  rr(g, -24, -13, 42, 24, 10);
  fillStroke(g, bg, 3.4);
  gloss(g, -10, -7, 11, 3.2, -0.07, 0.62);
  // 枪管
  const brg = g.createLinearGradient(0, -11, 0, 6);
  brg.addColorStop(0, '#ffffff'); brg.addColorStop(0.6, '#e8ffff'); brg.addColorStop(1, '#a9f2f8');
  rr(g, 12, -10, 27, 14, 7);
  fillStroke(g, brg, 3.2);
  // 枪口
  rr(g, 34, -12, 9, 18, 4.5);
  fillStroke(g, '#ff5a36', 3);
  ell(g, 39, -3, 2.2, 4.6); g.fillStyle = '#0b3355'; g.fill();
  // 枪管装饰环
  g.fillStyle = '#ffd23f'; rr(g, 22, -10, 4, 14, 2); g.fill();
  // 小爱心标
  g.save(); g.translate(-6, 0); g.scale(0.42, 0.42); heartPath(g, 0, 0, 20); g.fillStyle = '#fff7e6'; g.fill(); g.restore();
}

function drawGills(ctx, t, p, scale = 1) {
  // 六角恐龙外鳃：在身体后面，随时间摆动
  const sway = p.hurtT > 0 ? 0.2 : 1;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const baseX = s * 23 * scale, baseY = (-25 + i * 7.5) * scale;
      const sw = Math.sin(t * 4.2 + i * 1.25 + (s > 0 ? 0.7 : 0)) * 3.4 * sway;
      const tipX = s * (46 + i * 3.5) * scale, tipY = (-37 + i * 12.5 + sw) * scale;
      const ctrlX = s * (37 + i * 2) * scale, ctrlY = (-34 + i * 9.5 + sw * 0.5) * scale;
      ctx.strokeStyle = INK; ctx.lineWidth = 10.5 * scale; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY); ctx.stroke();
      ctx.strokeStyle = i === 0 ? '#ff6ba1' : '#ff5b93'; ctx.lineWidth = 6.2 * scale;
      ctx.beginPath(); ctx.moveTo(baseX, baseY); ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2 * scale;
      ctx.beginPath(); ctx.moveTo(baseX + s * 2, baseY - 1); ctx.quadraticCurveTo(ctrlX, ctrlY - 2, tipX - s * 2, tipY - 1); ctx.stroke();
      ctx.beginPath(); ctx.arc(tipX, tipY, 4.6 * scale, 0, TAU); ctx.fillStyle = '#ff5b93'; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2 * scale; ctx.stroke();
    }
  }
  void p;
}

function drawSprite(ctx, spr, x, y, opts = {}) {
  const { scale = 1, sx = 1, sy = 1, rot = 0, alpha = 1, flash = 0, white = null } = opts;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(scale * sx, scale * sy);
  ctx.globalAlpha *= alpha;
  ctx.drawImage(spr.c, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
  if (flash > 0 && white) {
    ctx.globalAlpha = Math.min(1, flash) * alpha;
    ctx.drawImage(white.c, -spr.w / 2, -spr.h / 2, spr.w, spr.h);
  }
  ctx.restore();
}

export function drawShadow(ctx, x, y, rx, ry, alpha = 0.26) {
  ctx.save();
  ctx.fillStyle = '#04293f';
  ctx.globalAlpha *= alpha;
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
  ctx.globalAlpha *= 0.5;
  ctx.beginPath(); ctx.ellipse(x, y + 1, rx * 0.7, ry * 0.7, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

export function drawPlayer(ctx, p, t) {
  const spr = S.player;
  const bob = Math.sin(t * 3.1 + 0.4) * 2.2 + (p.dashing ? 0 : Math.sin(t * 5 + 1) * 0.8);
  const speed = Math.hypot(p.vx, p.vy);
  const lean = clamp(p.vx / 900, -1, 1) * 0.13;
  const leanY = clamp(p.vy / 900, -1, 1) * 0.07;
  // 影子
  drawShadow(ctx, p.x, p.y + 38, 40, 16, p.waveInvuln > 0 ? 0.32 : 0.26);

  // 水面尾迹（移动时）
  ctx.save();
  ctx.translate(p.x, p.y + bob + 8);

  // 冲刺拉伸
  let sx = 1, sy = 1;
  if (p.dashing) { sx = 1.14; sy = 0.9; }
  const breathe = 1 + Math.sin(t * 3.1) * 0.012;
  sy *= breathe;

  // 受击/无敌闪烁
  let alpha = 1;
  if (p.invulnT > 0 && p.dashT <= 0) alpha = 0.62 + 0.38 * Math.abs(Math.sin(t * 26));

  // 巨浪后冲浪姿态：微微后仰
  const waveTilt = p.waveInvuln > 0 ? -0.1 : 0;

  // 鳃（在身体后面）
  ctx.save();
  ctx.rotate(lean * 0.5);
  drawGills(ctx, t, p, 1);
  ctx.restore();

  // 身体
  // 受击变红：叠加一层
  drawSprite(ctx, spr, 0, -2, {
    sx, sy, rot: lean + leanY + waveTilt, alpha,
    flash: p.hurtT > 0 ? Math.min(1, p.hurtT / 0.18) * 0.6 : 0, white: S.playerW,
  });

  // 道具光环
  if (p.rapidT > 0) {
    ctx.save();
    ctx.globalAlpha = 0.5 + 0.25 * Math.sin(t * 12);
    ctx.strokeStyle = '#ffb63d'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(0, 14, 51, 40, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  if (p.spreadT > 0) {
    ctx.save();
    ctx.globalAlpha = 0.45 + 0.22 * Math.sin(t * 9 + 1);
    ctx.strokeStyle = '#5fe3ef'; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.arc(0, 14, 50 + i * 5, t * 3 + i * 2.1, t * 3 + i * 2.1 + 1.1); ctx.stroke();
    }
    ctx.restore();
  }
  if (p.doubleT > 0) {
    ctx.save();
    ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 10);
    ctx.fillStyle = '#ff5f9e';
    for (let i = 0; i < 4; i++) {
      const a = t * 2.4 + i * (TAU / 4);
      const x = Math.cos(a) * 48, y = 8 + Math.sin(a) * 34;
      starPath(ctx, x, y, 4, 5, 2, a); ctx.fill();
    }
    ctx.restore();
  }
  // 水泡护盾
  if (p.shieldCharges > 0 && p.shieldT > 0) {
    ctx.save();
    const pulse = 1 + Math.sin(t * 5) * 0.025;
    const r = 58 * pulse;
    ctx.globalAlpha = 0.85;
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 4, r);
    g.addColorStop(0, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.6, 'rgba(155,226,74,0.14)');
    g.addColorStop(0.86, 'rgba(200,255,255,0.28)');
    g.addColorStop(1, 'rgba(255,255,255,0.02)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 4, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(210,255,255,0.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 4, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 4, r - 8, -2.5, -1.65); ctx.stroke();
    // 护盾充能小点
    for (let i = 0; i < p.shieldCharges; i++) {
      const a = -PI * 0.5 + (i - (p.shieldCharges - 1) / 2) * 0.5;
      ctx.beginPath(); ctx.arc(Math.cos(a) * (r - 2), 4 + Math.sin(a) * (r - 2), 5.5, 0, TAU);
      ctx.fillStyle = '#c9f56b'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // 水枪 + 手臂（世界坐标，指向瞄准方向）
  const ax = p.aimX, ay = p.aimY;
  const gx = p.x + Math.cos(ax) * 12 - Math.sin(ax) * -2;
  const gy = p.y - 7 + Math.sin(ax) * 12 + Math.cos(ax) * -2 - bob * 0.5;
  const recoil = p.recoil || 0;
  const gunX = gx - Math.cos(ax) * recoil * 4;
  const gunY = gy - Math.sin(ax) * recoil * 4;
  // 手臂
  ctx.save();
  ctx.strokeStyle = INK; ctx.lineWidth = 10; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(p.x + Math.cos(ax) * 6 + 7, p.y - 5 + Math.sin(ax) * 6); ctx.lineTo(gunX - Math.cos(ax) * 4, gunY + 1); ctx.stroke();
  ctx.strokeStyle = '#ffabc9'; ctx.lineWidth = 5.6;
  ctx.beginPath(); ctx.moveTo(p.x + Math.cos(ax) * 6 + 7, p.y - 5 + Math.sin(ax) * 6); ctx.lineTo(gunX - Math.cos(ax) * 4, gunY + 1); ctx.stroke();
  ctx.restore();
  drawSprite(ctx, S.gun, gunX, gunY, { rot: ax, scale: 1, alpha });

  // 巨浪特效时：脚下浪花
  if (p.waveInvuln > 0 && p.waveT > 0) {
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 32, 52, 20, 0, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}

// ============================== 敌人 ==============================
function drawSandBody(g) {
  // 沙沙怪：圆滚滚沙团 + 生气脸 + 小拳头
  for (const s of [-1, 1]) {
    ell(g, s * 28, 8, 10, 9);
    fillStroke(g, '#e8b25c', 3.2);
    g.strokeStyle = 'rgba(120,75,20,0.55)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(s * 28 - 3, 6); g.lineTo(s * 28 + 3, 6); g.moveTo(s * 28 - 3, 10); g.lineTo(s * 28 + 3, 10); g.stroke();
  }
  const pts = [
    [-27, 6], [-29, -6], [-22, -18], [-10, -24], [2, -26], [15, -22], [25, -14], [30, -2],
    [28, 10], [22, 20], [10, 25], [-4, 26], [-18, 22], [-26, 15],
  ];
  blob(g, pts);
  const bg = g.createLinearGradient(-20, -30, 18, 34);
  bg.addColorStop(0, '#ffe0a3'); bg.addColorStop(0.45, '#f2bd6a'); bg.addColorStop(1, '#cf9443');
  fillStroke(g, bg, 4);
  // 沙粒
  g.fillStyle = 'rgba(140,90,30,0.35)';
  for (const [x, y, r] of [[-16, 12, 2], [14, 16, 2.4], [-4, 19, 1.8], [17, -4, 2], [-20, -2, 1.6], [4, -18, 1.8]]) {
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  // 高光
  gloss(g, -12, -17, 11, 5, -0.5, 0.5);
  // 眉毛（怒）
  g.strokeStyle = '#6b4413'; g.lineWidth = 4.2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-19, -13); g.lineTo(-7, -8); g.stroke();
  g.beginPath(); g.moveTo(19, -13); g.lineTo(7, -8); g.stroke();
  // 眼睛
  for (const s of [-1, 1]) {
    ell(g, s * 10.5, -3, 7.2, 8.2);
    fillStroke(g, '#ffffff', 2.6);
    ell(g, s * 9.2, -2, 3.4, 4.2); g.fillStyle = '#172c46'; g.fill();
    g.beginPath(); g.arc(s * 9.2 - 1.2, -3.6, 1.2, 0, TAU); g.fillStyle = '#fff'; g.fill();
  }
  // 咬牙
  rr(g, -7.5, 8, 15, 8, 3.4);
  fillStroke(g, '#fff7e6', 2.4);
  g.strokeStyle = '#6b4413'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(-2.5, 8.4); g.lineTo(-2.5, 15.6); g.moveTo(2.5, 8.4); g.lineTo(2.5, 15.6); g.stroke();
  // 头顶干裂纹
  g.strokeStyle = 'rgba(120,75,20,0.6)'; g.lineWidth = 2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-5, -25); g.lineTo(-2, -20); g.lineTo(-6, -16); g.stroke();
}

function drawFireBody(g, frame) {
  // 火火怪：跳动的火苗 + 生气脸
  const f = frame === 0 ? 0 : 1;
  // 后层火舌
  g.save();
  const pts = [
    [-19, 18], [-24, 4], [-19, -8], [-25 - f * 2, -24], [-12, -19], [-11 + f * 3, -37], [0, -26],
    [9 - f * 3, -42], [13, -24], [25 + f * 2, -31], [22, -10], [27, 4], [21, 18],
  ];
  blob(g, pts);
  const fg = g.createLinearGradient(0, -44, 0, 26);
  fg.addColorStop(0, '#fff6a8'); fg.addColorStop(0.35, '#ffe05a'); fg.addColorStop(0.72, '#ff9a2e'); fg.addColorStop(1, '#ff5a36');
  fillStroke(g, fg, 3.8);
  // 内焰
  g.save();
  g.globalAlpha = 0.85;
  const inner = [
    [-10, 16], [-13, 4], [-7, -6], [-9 + f * 2, -18], [0, -12], [5 - f * 2, -24], [9, -8], [14, 0], [12, 14],
  ];
  blob(g, inner);
  g.fillStyle = 'rgba(255,250,190,0.85)'; g.fill();
  g.restore();
  g.restore();
  // 眼睛
  for (const s of [-1, 1]) {
    ell(g, s * 9.5, -4, 6.8, 7.6);
    fillStroke(g, '#ffffff', 2.4);
    ell(g, s * 8.6, -3, 3.1, 3.9); g.fillStyle = '#3a1b0c'; g.fill();
    g.beginPath(); g.arc(s * 8.6 - 1.1, -4.4, 1.1, 0, TAU); g.fillStyle = '#fff'; g.fill();
  }
  // 怒眉
  g.strokeStyle = '#8a2a12'; g.lineWidth = 3.8; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-17, -13); g.lineTo(-7, -9); g.stroke();
  g.beginPath(); g.moveTo(17, -13); g.lineTo(7, -9); g.stroke();
  // 小嘴（鼓气）
  ell(g, 0, 9, 4.4, 3.6);
  fillStroke(g, '#7a1f13', 2.2);
  g.fillStyle = '#ffb199'; g.beginPath(); g.ellipse(0, 10.2, 2.6, 1.8, 0, 0, TAU); g.fill();
  // 小手
  for (const s of [-1, 1]) {
    ell(g, s * 26, 6, 7.5, 6.5);
    fillStroke(g, '#ff8a2e', 3);
  }
  // 高光
  gloss(g, -9, -22, 8, 4, -0.6, 0.45);
}

function drawMudBody(g) {
  // 泥泥怪：大块泥巴 + 干叶 + 大牙
  // 干叶芽
  g.save();
  g.translate(0, -28);
  g.strokeStyle = INK; g.lineWidth = 5; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, 10); g.quadraticCurveTo(-2, -2, 4, -10); g.stroke();
  g.strokeStyle = '#a9783f'; g.lineWidth = 2.6;
  g.beginPath(); g.moveTo(0, 10); g.quadraticCurveTo(-2, -2, 4, -10); g.stroke();
  g.save(); g.translate(8, -11); g.rotate(0.5);
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(12, -9, 20, -2); g.quadraticCurveTo(12, 8, 0, 0); g.closePath();
  g.fillStyle = '#c99a4f'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.8; g.stroke();
  g.strokeStyle = '#8a5f28'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(2, -1); g.lineTo(16, -3); g.stroke();
  g.restore();
  g.restore();

  // 大拳头
  for (const s of [-1, 1]) {
    ell(g, s * 40, 14, 15, 13.5);
    fillStroke(g, '#8a5a3b', 3.6);
    g.strokeStyle = 'rgba(50,28,16,0.6)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(s * 40 - 6, 10); g.lineTo(s * 40 - 6, 16); g.moveTo(s * 40, 8); g.lineTo(s * 40, 15); g.moveTo(s * 40 + 6, 10); g.lineTo(s * 40 + 6, 16); g.stroke();
    gloss(g, s * 40 - 5, 7, 6, 3.4, -0.4, 0.28);
  }
  // 身体
  const pts = [
    [-36, 12], [-40, -6], [-30, -22], [-14, -30], [4, -32], [22, -27], [36, -15], [40, 2],
    [38, 18], [28, 32], [10, 38], [-10, 39], [-28, 33], [-38, 24],
  ];
  blob(g, pts);
  const bg = g.createLinearGradient(-28, -36, 26, 44);
  bg.addColorStop(0, '#b9885c'); bg.addColorStop(0.5, '#93623f'); bg.addColorStop(1, '#6d452c');
  fillStroke(g, bg, 4.6);
  // 泥斑 & 高光
  g.fillStyle = 'rgba(70,40,22,0.4)';
  for (const [x, y, rx, ry, r] of [[-20, 8, 10, 7, 0.3], [16, 22, 12, 8, -0.2], [20, -12, 9, 6, 0.4], [-16, -18, 8, 5, -0.3]]) {
    g.beginPath(); g.ellipse(x, y, rx, ry, r, 0, TAU); g.fill();
  }
  g.fillStyle = 'rgba(230,190,140,0.28)';
  g.beginPath(); g.ellipse(-16, -16, 12, 7, -0.5, 0, TAU); g.fill();
  gloss(g, -15, -23, 10, 4.4, -0.5, 0.35);
  // 眉毛
  g.strokeStyle = '#3c2314'; g.lineWidth = 5.4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-25, -12); g.lineTo(-8, -4); g.stroke();
  g.beginPath(); g.moveTo(25, -12); g.lineTo(8, -4); g.stroke();
  // 眼睛
  for (const s of [-1, 1]) {
    ell(g, s * 14, 0, 8.8, 9.6);
    fillStroke(g, '#ffffff', 2.8);
    ell(g, s * 12.4, 1, 3.8, 4.8); g.fillStyle = '#2a1a12'; g.fill();
    g.beginPath(); g.arc(s * 12.4 - 1.4, -0.6, 1.4, 0, TAU); g.fillStyle = '#fff'; g.fill();
  }
  // 大嘴 + 下颚牙
  rr(g, -17, 14, 34, 15, 7);
  fillStroke(g, '#4a2a1c', 3);
  // 上排牙
  g.fillStyle = '#fff7e6';
  for (const x of [-10, -3.4, 3.4, 10]) {
    rr(g, x - 2.8, 14.8, 5.6, 5.2, 2); g.fill(); g.strokeStyle = '#4a2a1c'; g.lineWidth = 1.4; g.stroke();
  }
  // 舌头
  g.fillStyle = '#b85a5a'; ell(g, 0, 25.5, 8, 3.4); g.fill();
  // 泥滴
  for (const [x, y, r] of [[-32, 38, 4], [26, 40, 3.4], [6, 44, 2.8]]) {
    g.beginPath(); g.moveTo(x, y - r); g.quadraticCurveTo(x + r, y + r, x, y + r); g.quadraticCurveTo(x - r, y + r, x, y - r); g.fillStyle = '#7a4e33'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke();
  }
}

function drawKingBody(g) {
  // 披风
  g.save();
  g.beginPath();
  g.moveTo(-46, -8);
  g.quadraticCurveTo(-66, 24, -62, 62);
  g.quadraticCurveTo(-52, 56, -44, 64);
  g.quadraticCurveTo(-34, 56, -26, 64);
  g.lineTo(26, 64);
  g.quadraticCurveTo(34, 56, 44, 64);
  g.quadraticCurveTo(52, 56, 62, 62);
  g.quadraticCurveTo(66, 24, 46, -8);
  g.closePath();
  const cg = g.createLinearGradient(0, -10, 0, 66);
  cg.addColorStop(0, '#e8515a'); cg.addColorStop(1, '#a82c44');
  fillStroke(g, cg, 4.2);
  // 金边
  g.strokeStyle = '#ffd83d'; g.lineWidth = 4; g.setLineDash([8, 7]);
  g.beginPath(); g.moveTo(-50, 2); g.quadraticCurveTo(-58, 28, -56, 52); g.stroke();
  g.beginPath(); g.moveTo(50, 2); g.quadraticCurveTo(58, 28, 56, 52); g.stroke();
  g.setLineDash([]);
  g.restore();

  // 大拳头
  for (const s of [-1, 1]) {
    ell(g, s * 56, 20, 18, 16.5);
    fillStroke(g, '#e8b25c', 4);
    g.strokeStyle = 'rgba(120,75,20,0.6)'; g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(s * 56 - 7, 15); g.lineTo(s * 56 - 7, 23); g.moveTo(s * 56, 13); g.lineTo(s * 56, 22); g.moveTo(s * 56 + 7, 15); g.lineTo(s * 56 + 7, 23); g.stroke();
    gloss(g, s * 56 - 6, 11, 7, 4, -0.4, 0.4);
  }

  // 身体（大沙团）
  const pts = [
    [-46, 18], [-52, 0], [-42, -22], [-26, -36], [-6, -42], [16, -40], [34, -30], [48, -14],
    [54, 6], [50, 26], [38, 44], [20, 54], [-2, 58], [-24, 54], [-40, 42],
  ];
  blob(g, pts);
  const bg = g.createLinearGradient(-40, -44, 34, 62);
  bg.addColorStop(0, '#ffe0a3'); bg.addColorStop(0.45, '#f0bc68'); bg.addColorStop(1, '#c98a3b');
  fillStroke(g, bg, 5);
  // 沙粒/裂纹
  g.fillStyle = 'rgba(140,90,30,0.38)';
  for (const [x, y, r] of [[-28, 20, 3], [30, 30, 3.4], [-8, 42, 2.6], [38, 8, 2.8], [-36, 4, 2.4], [10, -28, 2.6]]) {
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  gloss(g, -22, -28, 16, 6.5, -0.5, 0.48);
  // 皇冠
  g.save();
  g.translate(0, -48);
  g.rotate(-0.08);
  g.beginPath();
  g.moveTo(-26, 10); g.lineTo(-30, -16); g.lineTo(-14, -4); g.lineTo(-8, -24); g.lineTo(0, -6);
  g.lineTo(9, -26); g.lineTo(15, -4); g.lineTo(30, -17); g.lineTo(26, 10); g.closePath();
  const kg = g.createLinearGradient(0, -26, 0, 12);
  kg.addColorStop(0, '#fff3a6'); kg.addColorStop(0.45, '#ffd83d'); kg.addColorStop(1, '#f0a51e');
  fillStroke(g, kg, 3.8);
  // 宝石
  g.strokeStyle = INK; g.lineWidth = 2.2;
  ell(g, 0, 2, 5.2, 5.2); g.fillStyle = '#ff5f9e'; g.fill(); g.stroke();
  ell(g, -18, 3, 3.6, 3.6); g.fillStyle = '#5fe3ef'; g.fill(); g.stroke();
  ell(g, 18, 3, 3.6, 3.6); g.fillStyle = '#9be24a'; g.fill(); g.stroke();
  gloss(g, -12, -16, 5, 2, -0.5, 0.7);
  g.restore();

  // 眼睛
  for (const s of [-1, 1]) {
    ell(g, s * 18, -8, 11, 12);
    fillStroke(g, '#ffffff', 3.4);
    ell(g, s * 15.5, -7, 5, 6); g.fillStyle = '#2b1c0c'; g.fill();
    g.beginPath(); g.arc(s * 15.5 - 1.8, -9.2, 1.8, 0, TAU); g.fillStyle = '#fff'; g.fill();
  }
  // 怒眉
  g.strokeStyle = '#6b4413'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-34, -22); g.lineTo(-9, -13); g.stroke();
  g.beginPath(); g.moveTo(34, -22); g.lineTo(9, -13); g.stroke();
  // 大胡子
  g.save();
  g.strokeStyle = '#5b3a20'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-4, 8); g.quadraticCurveTo(-22, 6, -32, 16); g.stroke();
  g.beginPath(); g.moveTo(4, 8); g.quadraticCurveTo(22, 6, 32, 16); g.stroke();
  g.strokeStyle = '#8a5f36'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(-4, 8); g.quadraticCurveTo(-22, 6, -32, 16); g.stroke();
  g.beginPath(); g.moveTo(4, 8); g.quadraticCurveTo(22, 6, 32, 16); g.stroke();
  g.restore();
  // 嘴巴 + 大牙
  rr(g, -19, 20, 38, 17, 8);
  fillStroke(g, '#3f2113', 3.4);
  g.fillStyle = '#fff7e6';
  for (const x of [-12, -4, 4, 12]) {
    rr(g, x - 3.2, 21.2, 6.4, 6.4, 2.4); g.fill(); g.strokeStyle = '#3f2113'; g.lineWidth = 1.6; g.stroke();
  }
  g.fillStyle = '#c25b5b'; ell(g, 0, 33, 9, 3.4); g.fill();
  // 金牙
  g.fillStyle = '#ffd83d'; rr(g, 8.5, 27, 6, 6, 1.6); g.fill(); g.strokeStyle = '#a06a10'; g.lineWidth = 1.5; g.stroke();
}

function drawPufferBody(g) {
  // 河豚炸弹：粉红刺豚 + 引信
  // 引信绳
  g.strokeStyle = INK; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(2, -28); g.quadraticCurveTo(4, -42, 14, -45); g.stroke();
  g.strokeStyle = '#e8d5a8'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(2, -28); g.quadraticCurveTo(4, -42, 14, -45); g.stroke();
  // 刺（先画，压在身体后面）
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.26;
    const bx = Math.cos(a) * 24, by = 4 + Math.sin(a) * 23;
    const tx = Math.cos(a) * 38, ty = 4 + Math.sin(a) * 35;
    const px = Math.cos(a + 0.35) * 8, py = Math.sin(a + 0.35) * 8;
    g.beginPath();
    g.moveTo(bx - Math.sin(a) * 8 * 0.8 + px * 0.4, by + Math.cos(a) * 8 * 0.8 + py * 0.4);
    g.lineTo(tx, ty);
    g.lineTo(bx + Math.sin(a) * 8 * 0.8, by - Math.cos(a) * 8 * 0.8);
    g.closePath();
    const sg = g.createLinearGradient(bx, by, tx, ty);
    sg.addColorStop(0, '#ffe98a'); sg.addColorStop(1, '#ffd23f');
    fillStroke(g, sg, 3);
  }
  // 小鳍
  for (const s of [-1, 1]) {
    g.save(); g.translate(s * 25, 10); g.rotate(s * 0.5);
    ell(g, s * 6, 0, 11, 6.5);
    fillStroke(g, '#ff8fbd', 3);
    g.restore();
  }
  // 身体
  const bg = g.createRadialGradient(-9, -8, 3, 0, 4, 32);
  bg.addColorStop(0, '#ffd1e2'); bg.addColorStop(0.45, '#ff9bbd'); bg.addColorStop(1, '#ff5f86');
  ell(g, 0, 4, 26, 25);
  fillStroke(g, bg, 4);
  // 肚皮
  ell(g, 0, 15, 15, 11); g.fillStyle = 'rgba(255,244,220,0.8)'; g.fill();
  // 高光
  gloss(g, -11, -10, 8, 4.2, -0.5, 0.7);
  // 眼睛（紧张）
  for (const s of [-1, 1]) {
    ell(g, s * 9.5, -3, 6.8, 7.8);
    fillStroke(g, '#ffffff', 2.6);
    ell(g, s * 8.6, -2, 3.1, 4); g.fillStyle = '#2b1c0c'; g.fill();
    g.beginPath(); g.arc(s * 8.6 - 1.1, -3.4, 1.1, 0, TAU); g.fillStyle = '#fff'; g.fill();
  }
  // 怒眉（八字）
  g.strokeStyle = '#8a2a3e'; g.lineWidth = 3.4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-17, -12); g.lineTo(-7, -9); g.stroke();
  g.beginPath(); g.moveTo(17, -12); g.lineTo(7, -9); g.stroke();
  // 鼓腮
  g.fillStyle = 'rgba(255,120,150,0.55)';
  ell(g, -17, 7, 5.5, 4.6); g.fill();
  ell(g, 17, 7, 5.5, 4.6); g.fill();
  // 小嘴
  ell(g, 0, 11, 4, 3.2);
  fillStroke(g, '#6d1f3b', 2.2);
  // 头顶引信接口
  ell(g, 2, -22, 6, 4);
  fillStroke(g, '#ffd23f', 2.6);
}

function drawCrateBody(g) {
  // 沙堡
  // 底座
  rr(g, -40, 14, 80, 36, 12);
  const bg = g.createLinearGradient(0, 10, 0, 52);
  bg.addColorStop(0, '#ffe0a3'); bg.addColorStop(0.5, '#f2c072'); bg.addColorStop(1, '#d19a48');
  fillStroke(g, bg, 4);
  // 左右塔
  for (const s of [-1, 1]) {
    rr(g, s * 24 - 11, -8, 22, 30, 5);
    fillStroke(g, '#f6c97a', 3.4);
    // 城垛
    for (const dx of [-8, 0, 8]) {
      rr(g, s * 24 + dx - 3.4, -15, 6.8, 10, 2.4);
      fillStroke(g, '#ffd695', 2.8);
    }
    // 窗
    rr(g, s * 24 - 4, 1, 8, 10, 4); g.fillStyle = '#8a5a2a'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  }
  // 中央主塔
  rr(g, -16, -30, 32, 52, 6);
  fillStroke(g, '#ffd695', 3.6);
  for (const dx of [-11, 0, 11]) {
    rr(g, dx - 4.4, -39, 8.8, 12, 2.8);
    fillStroke(g, '#ffe0a3', 3);
  }
  // 门
  g.beginPath(); g.moveTo(-10, 50); g.lineTo(-10, 32); g.quadraticCurveTo(0, 20, 10, 32); g.lineTo(10, 50); g.closePath();
  fillStroke(g, '#7a4a22', 3.2);
  // 窗
  rr(g, -5, -20, 10, 12, 5); g.fillStyle = '#8a5a2a'; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.2; g.stroke();
  // 沙纹
  g.strokeStyle = 'rgba(140,90,30,0.4)'; g.lineWidth = 2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-33, 42); g.quadraticCurveTo(-28, 38, -22, 41); g.stroke();
  g.beginPath(); g.moveTo(20, 44); g.quadraticCurveTo(27, 40, 34, 44); g.stroke();
  // 旗杆 + 旗
  g.strokeStyle = INK; g.lineWidth = 4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(0, -38); g.lineTo(0, -60); g.stroke();
  g.strokeStyle = '#e8d5a8'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -38); g.lineTo(0, -60); g.stroke();
  g.beginPath();
  g.moveTo(0, -60); g.quadraticCurveTo(13, -62, 22, -55); g.quadraticCurveTo(12, -51, 0, -48); g.closePath();
  fillStroke(g, '#ff5a36', 2.8);
  // 高光
  gloss(g, -10, -26, 8, 3.4, -0.3, 0.5);
  gloss(g, -30, 20, 9, 3.6, -0.3, 0.5);
}

function drawDuckBody(g) {
  // 小黄鸭（朝左）
  // 尾巴
  g.beginPath(); g.moveTo(16, 2); g.quadraticCurveTo(28, -8, 30, 2); g.quadraticCurveTo(24, 10, 16, 8); g.closePath();
  fillStroke(g, '#ffd83d', 3);
  // 身体
  ell(g, 2, 8, 23, 16, -0.06);
  const bg = g.createLinearGradient(-12, -8, 12, 24);
  bg.addColorStop(0, '#fff3a6'); bg.addColorStop(0.45, '#ffe14d'); bg.addColorStop(1, '#f5b81f');
  fillStroke(g, bg, 3.6);
  // 翅膀
  g.beginPath(); g.moveTo(-2, 4); g.quadraticCurveTo(8, 0, 16, 8); g.quadraticCurveTo(8, 16, -2, 10); g.closePath();
  fillStroke(g, '#ffc928', 2.8);
  // 头
  ell(g, -12, -10, 15, 14.5);
  fillStroke(g, bg, 3.6);
  // 嘴
  g.beginPath(); g.moveTo(-25, -9); g.quadraticCurveTo(-40, -8, -39, -3); g.quadraticCurveTo(-33, -1, -25, -3); g.closePath();
  fillStroke(g, '#ff9a3d', 3);
  g.beginPath(); g.moveTo(-25, -3); g.quadraticCurveTo(-34, -1, -32, 3); g.quadraticCurveTo(-26, 4, -23, 1); g.closePath();
  fillStroke(g, '#ffb347', 2.6);
  // 眼睛
  ell(g, -17, -14, 3.2, 3.8); g.fillStyle = '#16304d'; g.fill();
  g.beginPath(); g.arc(-18, -15.4, 1.2, 0, TAU); g.fillStyle = '#fff'; g.fill();
  // 腮红 & 高光
  ell(g, -21, -7, 3.4, 2.2); g.fillStyle = 'rgba(255,95,158,0.5)'; g.fill();
  gloss(g, -6, -3, 8, 3.4, -0.35, 0.65);
  gloss(g, -15, -19, 5, 2.4, -0.5, 0.8);
}

function drawHeartBody(g) {
  heartPath(g, 0, 0, 40);
  const hg = g.createLinearGradient(-12, -16, 10, 18);
  hg.addColorStop(0, '#ffb3cc'); hg.addColorStop(0.5, '#ff6f9d'); hg.addColorStop(1, '#f53d76');
  fillStroke(g, hg, 3.8);
  gloss(g, -8, -8, 6, 3.6, -0.6, 0.85);
  g.fillStyle = 'rgba(255,255,255,0.55)'; ell(g, 6, -10, 2.6, 1.8, -0.4); g.fill();
}

function drawPowerupBody(g, kind) {
  const conf = { rapid: '#ffb63d', spread: '#5fe3ef', shield: '#9be24a', double: '#ff5f9e' }[kind];
  // 泡泡
  const bg = g.createRadialGradient(-9, -10, 2, 0, 0, 28);
  bg.addColorStop(0, 'rgba(255,255,255,0.85)');
  bg.addColorStop(0.45, hexA(conf, 0.42));
  bg.addColorStop(0.86, hexA(conf, 0.28));
  bg.addColorStop(1, 'rgba(255,255,255,0.1)');
  ell(g, 0, 0, 26, 26);
  g.fillStyle = bg; g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 3; g.stroke();
  g.strokeStyle = hexA(INK, 0.35); g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 27.5, 0, TAU); g.stroke();
  // 高光
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 4.5; g.lineCap = 'round';
  g.beginPath(); g.arc(0, 0, 19.5, -2.55, -1.7); g.stroke();
  g.beginPath(); g.arc(0, 0, 19.5, 0.55, 0.9); g.stroke();

  // 图标
  if (kind === 'rapid') {
    g.beginPath();
    g.moveTo(4, -16); g.lineTo(-9, 2); g.lineTo(-1, 2); g.lineTo(-4, 16); g.lineTo(10, -3); g.lineTo(2, -3); g.closePath();
    fillStroke(g, '#ffb63d', 3.2);
    gloss(g, 1, -8, 2.5, 5, 0.3, 0.6);
  } else if (kind === 'spread') {
    for (const [dx, dy, rot] of [[-9, 4, -0.55], [9, 4, 0.55], [0, -6, 0]]) {
      g.save(); g.translate(dx, dy); g.rotate(rot);
      g.beginPath(); g.moveTo(0, -13); g.bezierCurveTo(8, -3, 8, 5, 0, 8); g.bezierCurveTo(-8, 5, -8, -3, 0, -13); g.closePath();
      fillStroke(g, '#5fe3ef', 2.8);
      gloss(g, -2.4, 0, 2, 3, 0.2, 0.85);
      g.restore();
    }
  } else if (kind === 'shield') {
    g.beginPath();
    g.moveTo(0, -16); g.quadraticCurveTo(12, -13, 15, -11); g.quadraticCurveTo(16, 6, 0, 17); g.quadraticCurveTo(-16, 6, -15, -11); g.quadraticCurveTo(-12, -13, 0, -16); g.closePath();
    fillStroke(g, '#9be24a', 3.2);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3.4; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-6, 1); g.lineTo(-1, 6); g.lineTo(7, -5); g.stroke();
    gloss(g, -6, -9, 5, 2.4, -0.5, 0.7);
  } else {
    // ×2
    g.font = font(27, 700, FONT.num);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeText('×2', 0, 1);
    g.fillStyle = '#ff5f9e'; g.fillText('×2', 0, 1);
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillText('×2', 0, 0);
  }
}

// ---------- 运行时绘制：敌人 ----------
export function drawEnemy(ctx, e, t) {
  if (!S) return;
  const k = e.kind;
  const alpha = e.spawnT > 0 ? clamp01(1 - e.spawnT / 0.32) * 0.4 + 0.6 : 1;
  // 出水时的缩放 & 透明度
  let spawnScale = 1;
  let spawnAlpha = 1;
  if (e.spawnT > 0) {
    const sk = 1 - clamp01(e.spawnT / 0.46);
    spawnScale = 0.35 + 0.65 * (1 - Math.pow(1 - sk, 3));
    spawnAlpha = clamp01(sk * 2.4 + 0.15);
  }
  const bob = Math.sin(t * (2.2 + (e.bob || 0.6)) + e.seed * 6.28) * (e.bobAmp ?? 1.6);

  if (k === 'crate') {
    const sx = clamp(0.78 + 0.22 * (e.hp / e.maxHp), 0.78, 1);
    drawShadow(ctx, e.x, e.y + 26, 36, 13, 0.24);
    const shake = e.hitFlash > 0 ? Math.sin(t * 80 + e.seed) * 2.2 * e.hitFlash : 0;
    drawSprite(ctx, S.crate, e.x + shake, e.y - 6 + bob * 0.4, {
      sx: spawnScale * sx, sy: spawnScale * (0.9 + 0.1 * sx), alpha: spawnAlpha,
      flash: e.hitFlash * 0.7, white: S.crateW,
    });
    if (e.hp < e.maxHp * 0.55 && e.hp > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(80,50,20,0.7)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(e.x - 10, e.y - 20); ctx.lineTo(e.x - 3, e.y - 8); ctx.lineTo(e.x - 8, e.y + 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(e.x + 12, e.y - 4); ctx.lineTo(e.x + 5, e.y + 8); ctx.stroke();
      ctx.restore();
    }
    return;
  }

  const sprMap = { sand: S.sand, mud: S.mud, king: S.king, puffer: S.puffer };
  const whiteMap = { sand: S.sandW, mud: S.mudW, king: S.kingW, puffer: S.pufferW };
  let spr = sprMap[k], white = whiteMap[k];
  if (k === 'fire') {
    const fi = Math.floor(t * 9 + e.seed * 4) % 2;
    spr = S.fire[fi]; white = S.fireW[fi];
  }
  if (!spr) return;

  const radius = e.radius;
  // 影子
  drawShadow(ctx, e.x, e.y + radius * 0.92, radius * 1.22, radius * 0.44, 0.26);

  // 河豚：引信火花 + 膨胀/闪烁
  let scale = spawnScale;
  let rot = 0;
  let flash = e.hitFlash * 0.85;
  if (k === 'puffer') {
    if (e.fuse > 0) {
      const fk = 1 - e.fuse / e.fuseMax;
      scale *= 1 + fk * 0.38 + Math.sin(t * 34) * 0.03;
      flash = Math.max(flash, fk > 0.35 && Math.sin(t * 36) > 0 ? 0.65 : 0);
      rot = Math.sin(t * 42) * 0.07;
    }
    const fx = e.x + Math.cos(-0.5) * 22 * scale, fy = e.y - 38 * scale + bob * 0.5;
    // 火花
    const flick = 0.7 + 0.3 * Math.sin(t * 28 + e.seed * 9);
    ctx.save();
    ctx.globalAlpha = 0.9;
    starPath(ctx, fx, fy, 4, 8 * flick, 3 * flick, t * 5); ctx.fillStyle = '#fff6a8'; ctx.fill();
    starPath(ctx, fx, fy, 4, 5 * flick, 2 * flick, -t * 4); ctx.fillStyle = '#ff9a2e'; ctx.fill();
    ctx.restore();
  }

  // 挤压/受击形变
  let sx = 1, sy = 1;
  if (e.hitFlash > 0.05) { sx = 1 + e.hitFlash * 0.1; sy = 1 - e.hitFlash * 0.08; }
  if (e.squashT > 0) { const q = e.squashT / 0.16; sx *= 1 + q * 0.16; sy *= 1 - q * 0.13; }
  // 移动倾斜
  const lean = clamp(e.vx / 420, -1, 1) * (k === 'king' ? 0.05 : 0.11);

  const bobScale = k === 'fire' ? 1 : 1;
  drawSprite(ctx, spr, e.x, e.y + bob - (k === 'fire' ? 4 : 0), {
    scale: scale * bobScale, sx, sy, rot: rot + lean, alpha: spawnAlpha,
    flash: clamp(flash, 0, 1), white,
  });

  // 沙雕王：血条
  if (k === 'king' && e.hp < e.maxHp) {
    drawHpBar(ctx, e.x, e.y - 84, 110, 12, e.hp / e.maxHp, '#ffd83d', '#ff5a36');
  }
  // 泥泥怪受击裂纹（HP 低时）
  if (k === 'mud' && e.hp < e.maxHp * 0.5) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#3c2314'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    const s = e.x, y = e.y;
    ctx.beginPath(); ctx.moveTo(s - 18, y - 12); ctx.lineTo(s - 10, y - 2); ctx.lineTo(s - 16, y + 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s + 16, y + 4); ctx.lineTo(s + 8, y + 12); ctx.stroke();
    ctx.restore();
  }
  // 火火怪湿身/蒸汽小滴由粒子负责
  // v1.1.1：被巨浪冲晕 → 头顶转圈小星星
  if ((e.stunT || 0) > 0) {
    const rr0 = (e.radius || 24) * 0.7 + 8;
    ctx.save();
    ctx.translate(e.x, e.y - (e.radius || 24) - 10);
    ctx.rotate(t * 4);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      starPath(ctx, Math.cos(a) * rr0, Math.sin(a) * 6, 4, 5.5, 2.4, t * 2 + i);
    }
    ctx.fillStyle = '#ffe14d'; ctx.fill();
    ctx.strokeStyle = '#0b3355'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }
}

export function drawHpBar(ctx, x, y, w, h, ratio, color, backColor) {
  const r = clamp01(ratio);
  ctx.save();
  rr(ctx, x - w / 2 - 3, y - 3, w + 6, h + 6, (h + 6) / 2);
  ctx.fillStyle = 'rgba(7,35,58,0.85)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,247,230,0.9)'; ctx.lineWidth = 2.4; ctx.stroke();
  if (r > 0.001) {
    rr(ctx, x - w / 2, y, Math.max(h, w * r), h, h / 2);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#fff3a6'); g.addColorStop(0.35, color); g.addColorStop(1, backColor);
    ctx.fillStyle = g;
    ctx.fill();
    rr(ctx, x - w / 2 + 2, y + 2, Math.max(0, w * r - 4), h * 0.32, h * 0.18);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
  }
  ctx.restore();
}

// ---------- 拾取物 ----------
export function drawPickup(ctx, p, t) {
  if (!S) return;
  const bob = Math.sin(t * 3.4 + p.seed * 7) * 3;
  if (p.kind === 'duck') {
    drawShadow(ctx, p.x, p.y + 16, 20, 7, 0.2);
    const sc = p.collectT > 0 ? 1 + p.collectT * 3 : 1;
    drawSprite(ctx, S.duck, p.x, p.y - 4 + bob, {
      scale: p.scale || 1, rot: Math.sin(t * 2 + p.seed * 5) * 0.12, alpha: p.expireT > 0 && p.expireT < 2 ? 0.45 + 0.55 * Math.abs(Math.sin(t * 10)) : 1,
      flash: p.flash || 0, white: S.duckW,
    });
    // 闪光
    const tw = 0.5 + 0.5 * Math.sin(t * 5 + p.seed * 9);
    if (tw > 0.72) {
      ctx.save(); ctx.globalAlpha = (tw - 0.72) * 3;
      starPath(ctx, p.x + 14, p.y - 20 + bob, 4, 7, 2.4, t * 2); ctx.fillStyle = '#fff6a8'; ctx.fill();
      ctx.restore();
    }
    void sc;
  } else if (p.kind === 'heart') {
    drawShadow(ctx, p.x, p.y + 16, 15, 5.5, 0.18);
    const pulse = 1 + Math.sin(t * 6 + p.seed) * 0.08;
    drawSprite(ctx, S.heart, p.x, p.y - 6 + bob, { scale: pulse, alpha: p.expireT > 0 && p.expireT < 2 ? 0.45 + 0.55 * Math.abs(Math.sin(t * 10)) : 1 });
  } else {
    // 道具泡泡
    const spr = S.power[p.kind];
    if (!spr) return;
    drawShadow(ctx, p.x, p.y + 20, 17, 6, 0.16);
    const pulse = 1 + Math.sin(t * 4 + p.seed) * 0.06;
    drawSprite(ctx, spr, p.x, p.y - 6 + bob, {
      scale: pulse, rot: Math.sin(t * 2.4 + p.seed * 3) * 0.1,
      alpha: p.expireT > 0 && p.expireT < 2 ? 0.45 + 0.55 * Math.abs(Math.sin(t * 10)) : 1,
    });
    // 泡泡小星
    ctx.save(); ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 7 + p.seed);
    starPath(ctx, p.x + 20, p.y - 26 + bob, 4, 6, 2, t * 1.5); ctx.fillStyle = '#fff6a8'; ctx.fill();
    ctx.restore();
  }
}

// ---------- 水柱 ----------
export function drawBeam(ctx, beams, t, opts = {}) {
  const strength = opts.strength ?? 1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let bi = 0; bi < beams.length; bi++) {
    const b = beams[bi];
    const dx = b.x2 - b.x1, dy = b.y2 - b.y1;
    const len = Math.hypot(dx, dy);
    if (len < 6) continue;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const seed = b.seed || 0;
    const steps = Math.max(6, Math.round(len / 26));
    const mkPath = (amp, phase) => {
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const wob = Math.sin(f * 7.5 - t * 21 + seed + phase) * amp * (0.15 + f * 0.95);
        const x = b.x1 + dx * f + nx * wob;
        const y = b.y1 + dy * f + ny * wob;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    };
    const w = (b.width || 1) * strength;
    // 外发光
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#5fe3ef';
    ctx.lineWidth = 34 * w;
    mkPath(9, 0); ctx.stroke();
    // 中层
    ctx.globalAlpha = 0.58;
    ctx.strokeStyle = '#8ff2ff';
    ctx.lineWidth = 21 * w;
    mkPath(6.5, 0.8); ctx.stroke();
    // 内层
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = '#dbffff';
    ctx.lineWidth = 11 * w;
    mkPath(4, 1.6); ctx.stroke();
    // 高光核心
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.6 * w;
    mkPath(2.4, 2.2); ctx.stroke();
    // 流动水纹
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.2 * w;
    ctx.setLineDash([16, 30]);
    ctx.lineDashOffset = -t * 720 - seed * 40;
    mkPath(5.5, 0.4); ctx.stroke();
    ctx.setLineDash([]);
    // 枪口小水花
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(b.x1, b.y1, 8 * w + Math.sin(t * 30 + bi) * 1.5, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#9af4f2';
    ctx.beginPath(); ctx.arc(b.x1 - ux * 5, b.y1 - uy * 5, 12 * w, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

// ---------- 准星 ----------
export function drawReticle(ctx, x, y, t, opts = {}) {
  const active = opts.active;
  const hostile = opts.hostile;
  const col = hostile ? '#ffd83d' : '#ffffff';
  ctx.save();
  ctx.translate(x, y);
  const pulse = 1 + (active ? Math.sin(t * 16) * 0.07 : 0);
  ctx.scale(pulse, pulse);
  // 阴影底
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = '#0b3355'; ctx.lineWidth = 7.5;
  ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.stroke();
  // 外环缺口
  ctx.globalAlpha = 1;
  ctx.strokeStyle = col; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = t * 0.9 + i * (TAU / 4) + 0.35;
    ctx.beginPath(); ctx.arc(0, 0, 17, a, a + 0.9); ctx.stroke();
  }
  // 四向刻度
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.8;
  for (let i = 0; i < 4; i++) {
    const a = i * (TAU / 4);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 22, Math.sin(a) * 22);
    ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 28);
    ctx.stroke();
  }
  // 中心点
  ctx.fillStyle = '#ff7a45';
  ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, TAU); ctx.stroke();
  ctx.restore();
}

// ---------- 超级巨浪 ----------
export function drawWave(ctx, wv, t) {
  const k = clamp01(wv.age / wv.life);
  const e = 1 - Math.pow(1 - k, 2.4);
  const R = Math.max(1, wv.maxR * e);
  const fade = 1 - Math.pow(k, 3);
  const isEnd = wv.type === 'end';
  ctx.save();
  // 水幕
  if (R > 8) {
    const gr = ctx.createRadialGradient(wv.x, wv.y, R * 0.35, wv.x, wv.y, R);
    if (isEnd) {
      gr.addColorStop(0, 'rgba(255,246,180,0)');
      gr.addColorStop(0.72, 'rgba(255,236,140,0.10)');
      gr.addColorStop(0.92, 'rgba(255,255,255,0.26)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      gr.addColorStop(0, 'rgba(190,250,255,0)');
      gr.addColorStop(0.7, 'rgba(150,245,255,0.10)');
      gr.addColorStop(0.9, 'rgba(240,255,255,0.28)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
    }
    ctx.globalAlpha = fade;
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.arc(wv.x, wv.y, R, 0, TAU); ctx.fill();
  }
  // 多层波浪环
  const layers = [
    { off: 0, w: 26, col: isEnd ? '#fff3a6' : '#ffffff', amp: 12, alpha: 0.95 },
    { off: 26, w: 18, col: isEnd ? '#ffe98a' : '#bffbff', amp: 10, alpha: 0.8 },
    { off: 58, w: 12, col: '#ffffff', amp: 8, alpha: 0.6 },
    { off: 96, w: 8, col: isEnd ? '#ffe98a' : '#9af4f2', amp: 6, alpha: 0.45 },
  ];
  for (let li = 0; li < layers.length; li++) {
    const L = layers[li];
    const rad = R - L.off;
    if (rad <= 20) continue;
    ctx.globalAlpha = L.alpha * fade;
    ctx.strokeStyle = L.col;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, L.w * (1 - k * 0.45));
    ctx.beginPath();
    const segs = 84;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const wob = Math.sin(a * 9 + t * 7 + li * 1.4) * L.amp * (0.5 + 0.5 * Math.sin(k * PI)) + Math.sin(a * 17 - t * 11 + li) * L.amp * 0.32;
      const rr = rad + wob;
      const x = wv.x + Math.cos(a) * rr;
      const y = wv.y + Math.sin(a) * rr * 0.86;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }
  // 浪尖泡沫团
  ctx.globalAlpha = fade;
  ctx.fillStyle = isEnd ? '#fff8c9' : '#ffffff';
  const foamN = 26;
  for (let i = 0; i < foamN; i++) {
    const a = (i / foamN) * TAU + Math.sin(i * 3.3 + t) * 0.08;
    const rad = R + Math.sin(a * 9 + t * 7) * 12 - 4;
    const x = wv.x + Math.cos(a) * rad;
    const y = wv.y + Math.sin(a) * rad * 0.86;
    const s = 8 + 9 * Math.abs(Math.sin(i * 2.3 + t * 3));
    ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
