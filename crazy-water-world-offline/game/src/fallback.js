// 后备 scenery / audio：当正式模块尚未就绪或加载失败时保证游戏可运行
import { TAU, rand } from './utils.js';

export function createFallbackScenery({ width = 2600, height = 1500 } = {}) {
  const bubbles = Array.from({ length: 26 }, () => ({ x: rand(width), y: rand(height), r: rand(4, 16), ph: rand(TAU), sp: rand(0.4, 1.4) }));
  return {
    width, height, props: [],
    drawWater(ctx, cam, t) {
      const w = cam.w, h = cam.h;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#27cfe6');
      g.addColorStop(0.55, '#12a7cf');
      g.addColorStop(1, '#0a6e9c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        const yy = (i * 120 + ((t * 20) % 120)) - 40 - ((cam.y - h / 2) * 0.2) % 120;
        for (let x = -40; x <= w + 40; x += 24) {
          const y = yy + Math.sin(x * 0.012 + t * 1.2 + i * 1.7) * 14;
          if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    },
    drawBack(ctx, cam, t) {
      const ox = cam.w / 2 - cam.x + cam.shakeX, oy = cam.h / 2 - cam.y + cam.shakeY;
      ctx.save();
      ctx.translate(ox, oy);
      // world bounds
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 14;
      ctx.setLineDash([40, 30]);
      ctx.strokeRect(40, 40, width - 80, height - 80);
      ctx.setLineDash([]);
      for (const b of bubbles) {
        const x = b.x + Math.sin(t * b.sp + b.ph) * 30;
        const y = b.y - ((t * 20 * b.sp) % height);
        ctx.globalAlpha = 0.18;
        ctx.beginPath(); ctx.arc(x, (y + height) % height, b.r, 0, TAU); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.restore();
    },
    drawFront(ctx, cam, t) {},
    drawMenuScene(ctx, w, h, t) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#36d8ec');
      g.addColorStop(0.6, '#12a7cf');
      g.addColorStop(1, '#0a6e9c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 5;
        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += 26) {
          const y = h * 0.72 + i * 28 + Math.sin(x * 0.01 + t * 1.1 + i) * 16;
          if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }
    },
  };
}

export function createFallbackAudio() {
  let muted = false, music = null;
  return {
    async unlock() {},
    sfx() {},
    startSpray() {},
    stopSpray() {},
    setSprayIntensity() {},
    startMusic(mode) { music = mode; },
    stopMusic() { music = null; },
    setIntensity() {},
    setMuted(m) { muted = !!m; },
    setVolumes() {},
    setPaused() {},
    dispose() {},
    getState() { return { unlocked: false, muted, musicPlaying: !!music, mode: music, fallback: true }; },
  };
}
