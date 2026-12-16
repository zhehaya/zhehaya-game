/**
 * 疯狂水世界 — 音频引擎（src/audio.js）
 * ============================================================================
 * 纯 WebAudio 合成：零外部采样、零网络请求、零第三方依赖。
 *
 * 组成：
 *   1) JS DSP 合成器（modal / Karplus-Strong / additive / noise shaping）在首次 unlock 时
 *      预渲染成 AudioBuffer：马林巴、钢鼓、尤克里里拨弦、贝斯、长笛、铃音、铜管 + 整套鼓组。
 *      预渲染 = 音色可控、节点开销低、循环稳定；运行时全部由 WebAudio 节点完成混音/滤波/混响。
 *   2) 28 个原创音效（水感 / 泡泡 / 橡皮鸭 / 蒸汽 / 爆炸 / 巨浪…），支持 volume / pitch / pan。
 *   3) 两套原创无缝循环音乐：game（126 BPM / 32 小节 ≈ 60.95s）与 menu（120 BPM / 24 小节 = 48s）。
 *      用 16 分音符网格编排，带 humanize 微时序；循环边界由 lookahead 调度器无缝衔接；
 *      setIntensity 通过 4 条分层总线（core / L1 / L2 / L3）平滑叠加，越打越有劲。
 *   4) 喷水循环：粉噪/白噪多段带通 + 慢速"咕噜"共振 + 7Hz 脉动 + 随机水滴/水珠颗粒，非白噪音。
 *
 * 契约见 docs/ARCH.md 第 4 节；接入与调音说明见 docs/AUDIO.md。
 * 自测：node tests/audio-check.mjs （headless Chromium，离线渲染 + 实时抓取 + 截图）。
 */

export const AUDIO_VERSION = '1.0.0';

/** 全部受支持的音效名（顺序与文档一致）。未知名字会静默忽略。 */
export const SFX_NAMES = Object.freeze([
  'ui_click', 'ui_hover',
  'countdown', 'go',
  'hit', 'pop', 'pop_big', 'steam', 'explode', 'puffer_fuse',
  'duck', 'heart', 'powerup', 'dash', 'hurt', 'combo',
  'wave_ready', 'wave_cast', 'wave_sweep', 'tick', 'end_wave',
  'rank', 'new_record', 'banner', 'crate', 'shield_pop',
  'pause', 'resume',
]);

const GAME_BPM = 126;
const GAME_BARS = 32;
const MENU_BPM = 120;
const MENU_BARS = 24;

function loopSecondsOf(bpm, bars) {
  return (bars * 4 * 60) / bpm;
}

/** 只读音乐元信息，供 UI / 测试 / 文档引用。 */
export const MUSIC_INFO = Object.freeze({
  game: Object.freeze({
    bpm: GAME_BPM, bars: GAME_BARS, beatsPerBar: 4,
    loopSeconds: loopSecondsOf(GAME_BPM, GAME_BARS),
    sections: Object.freeze([
      { name: 'A', bars: [1, 8], mood: '开场律动：马林巴 + 尤克里里 skank + 钢鼓主旋律' },
      { name: 'B', bars: [9, 16], mood: '抬升：皇家进行 F-G-Em-Am，16 分拨弦琶音进入' },
      { name: 'C', bars: [17, 24], mood: '对比：Am 起句，马林巴/沙锤变疏，留出呼吸' },
      { name: 'D', bars: [25, 32], mood: '高潮再现：铜管切分 + 铃音高琶音（第二遍起）+ 过门' },
    ]),
  }),
  menu: Object.freeze({
    bpm: MENU_BPM, bars: MENU_BARS, beatsPerBar: 4,
    loopSeconds: loopSecondsOf(MENU_BPM, MENU_BARS),
    sections: Object.freeze([
      { name: 'A', bars: [1, 8], mood: '度假村 Bossa：长笛主旋律 + 马林巴 + 轻沙锤' },
      { name: 'B', bars: [9, 16], mood: '抬升：钢鼓点缀 + 康加 + 轻拍手' },
      { name: 'C', bars: [17, 24], mood: '收束：钢鼓（第二遍起）叠长笛，循环前小过门 + 小黄鸭彩蛋' },
    ]),
  }),
});

/** 连击音高建议函数：combo 越大越高，但封顶 1.55，避免刺耳。 */
export function comboPitch(combo) {
  const c = Math.max(0, Number.isFinite(+combo) ? +combo : 0);
  return 1 + 0.55 * (1 - Math.exp(-c / 35));
}

/* ========================================================================== *
 * 0. 小工具
 * ========================================================================== */

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, t) => a + (b - a) * t;

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noteToMidi(name) {
  const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(String(name || ''));
  if (!m) return 60;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()] ?? 0;
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (parseInt(m[3], 10) + 1) + base + acc;
}

/* ========================================================================== *
 * 1. 纯 JS DSP 工具（离线合成到 Float32Array）
 * ========================================================================== */

/** RBJ biquad 系数。type: lowpass | highpass | bandpass（0dB 峰值） */
function biquadCoeffs(type, sr, freq, q = 0.707) {
  const f = clamp(freq, 10, sr * 0.45);
  const w0 = (2 * Math.PI * f) / sr;
  const cw = Math.cos(w0);
  const sw = Math.sin(w0);
  const alpha = sw / (2 * Math.max(0.05, q));
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lowpass') {
    b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
  } else if (type === 'highpass') {
    b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
  } else { // bandpass, constant 0 dB peak
    b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** 对 Float32Array 就地做一次 biquad 滤波。 */
function filterArray(data, sr, type, freq, q = 0.707) {
  const c = biquadCoeffs(type, sr, freq, q);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = c.b0 * x + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    data[i] = y;
  }
  return data;
}

function fadeIn(buf, sr, sec) {
  const n = Math.min(buf.length, Math.max(1, Math.floor(sec * sr)));
  for (let i = 0; i < n; i++) buf[i] *= i / n;
}

function fadeOut(buf, sr, sec) {
  const n = Math.min(buf.length, Math.max(1, Math.floor(sec * sr)));
  const start = buf.length - n;
  for (let i = 0; i < n; i++) {
    const k = 1 - i / n;
    buf[start + i] *= k * k; // 平滑收尾
  }
  if (buf.length) buf[buf.length - 1] = 0;
}

function normalizePeak(buf, target = 0.9) {
  let peak = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > peak) peak = a;
  }
  if (peak < 1e-9) return buf;
  const g = target / peak;
  for (let i = 0; i < buf.length; i++) buf[i] *= g;
  return buf;
}

function whiteNoise(n, rng) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  return out;
}

/** Paul Kellet 粉噪（-3dB/oct），比白噪更"水"、更耐听。 */
function pinkNoiseArray(n, rng) {
  const out = new Float32Array(n);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = rng() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return out;
}

/** 生成可无缝循环的噪声循环缓冲（首尾等功率交叉淡化，接缝连续）。 */
function makeLoopNoise(sr, seconds, kind, seed, fadeSec = 0.45) {
  const n = Math.floor(seconds * sr);
  const f = Math.max(16, Math.floor(fadeSec * sr));
  const rng = mulberry32(seed);
  const raw = kind === 'pink' ? pinkNoiseArray(n + f, rng) : whiteNoise(n + f, rng);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (i < f) {
      const a = i / f;
      out[i] = raw[i] * a + raw[n + i] * (1 - a);
    } else out[i] = raw[i];
  }
  filterArray(out, sr, 'highpass', 80, 0.707);
  if (kind === 'white') filterArray(out, sr, 'lowpass', 8500, 0.707);
  // RMS 归一 + 软限幅，避免峰值超过 1
  let sum = 0;
  for (let i = 0; i < n; i++) sum += out[i] * out[i];
  const rms = Math.sqrt(sum / Math.max(1, n));
  const g = 0.24 / (rms || 1);
  for (let i = 0; i < n; i++) {
    const v = out[i] * g;
    out[i] = Math.tanh(v * 1.15) / 1.15;
  }
  return out;
}

/* ========================================================================== *
 * 2. 乐器渲染（全部是本文件内原创的加法 / 模态 / Karplus-Strong 合成）
 * ========================================================================== */

/** 马林巴（modal）：基频 + 4 倍频 + 10 倍频，木槌敲击瞬态，温暖圆润。 */
function renderMarimba(sr, midi) {
  const f = midiToFreq(midi);
  const tau = clamp(0.34 * Math.pow(262 / f, 0.45), 0.1, 0.58);
  const dur = Math.min(1.5, tau * 5.4 + 0.1);
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const rng = mulberry32(midi * 977 + 13);
  const partials = [
    [1.0, 1.0, tau],
    [2.0, 0.07, tau * 0.5],
    [3.93, 0.22, tau * 0.28],
    [9.2, 0.042, tau * 0.1],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.0016);
    let s = 0;
    for (const [r, a, ptau] of partials) {
      if (f * r > sr * 0.42) continue;
      s += a * Math.sin(2 * Math.PI * f * r * t + 0.3 * r) * Math.exp(-t / ptau);
    }
    const click = (rng() * 2 - 1) * Math.exp(-t / 0.0028) * 0.09;
    out[i] = s * atk + (t < 0.03 ? click : 0);
  }
  filterArray(out, sr, 'lowpass', 6200, 0.7);
  filterArray(out, sr, 'highpass', 80, 0.7);
  fadeOut(out, sr, Math.min(0.08, dur * 0.3));
  return normalizePeak(out, 0.88);
}

/** 钢鼓 / steel pan：基频 + 微失谐拍频 + 八度/十二度泛音 + 金属敲击瞬态 + 起音微升。 */
function renderSteelPan(sr, midi) {
  const f = midiToFreq(midi);
  const tau = clamp(0.42 * Math.pow(392 / f, 0.4), 0.16, 0.72);
  const dur = Math.min(1.9, tau * 5 + 0.12);
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const rng = mulberry32(midi * 613 + 7);
  const partials = [
    [1.0, 1.0, tau, 0.2],
    [1.004, 0.24, tau * 0.95, 1.1],
    [2.0, 0.3, tau * 0.5, 0.4],
    [2.008, 0.09, tau * 0.45, 1.4],
    [3.01, 0.11, tau * 0.32, 0.7],
    [4.18, 0.05, tau * 0.2, 0.1],
    [5.45, 0.024, tau * 0.12, 0.9],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.0022);
    // 起音略偏高 ~15cent，快速回落：钢鼓"叮"的金属感
    const pe = t + 0.0007 * (1 - Math.exp(-t / 0.018));
    let s = 0;
    for (const [r, a, ptau, ph] of partials) {
      if (f * r > 5200) continue;
      s += a * Math.sin(2 * Math.PI * f * r * pe + ph) * Math.exp(-t / ptau);
    }
    const ping = (rng() * 2 - 1) * Math.exp(-t / 0.0045) * 0.09;
    out[i] = s * atk + ping;
  }
  filterArray(out, sr, 'lowpass', 5000, 0.7);
  filterArray(out, sr, 'highpass', 110, 0.7);
  fadeOut(out, sr, 0.09);
  return normalizePeak(out, 0.86);
}

/** 尤克里里拨弦（Karplus-Strong 扩展）：分数延迟保证音准，低通噪声激励 + 拨片瞬态。 */
function renderPluck(sr, midi) {
  const f = midiToFreq(midi);
  const D = sr / f - 0.5;
  const dur = clamp(1.35 - Math.max(0, midi - 55) * 0.012, 0.7, 1.4);
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const rng = mulberry32(midi * 233 + 91);
  const exLen = Math.max(8, Math.ceil(D) + 2);
  const exc = new Float32Array(exLen);
  for (let i = 0; i < exLen; i++) exc[i] = rng() * 2 - 1;
  filterArray(exc, sr, 'lowpass', 2300 + Math.max(0, midi - 55) * 35, 0.8);
  filterArray(exc, sr, 'highpass', 140, 0.7);
  let mean = 0;
  for (let i = 0; i < exLen; i++) mean += exc[i];
  mean /= exLen;
  let pk = 0;
  for (let i = 0; i < exLen; i++) {
    exc[i] -= mean;
    if (Math.abs(exc[i]) > pk) pk = Math.abs(exc[i]);
  }
  const norm = pk > 1e-9 ? 0.55 / pk : 1;
  for (let i = 0; i < exLen; i++) exc[i] *= norm;

  const fb = 0.9968;
  const startAt = Math.floor(D) + 2;
  for (let i = 0; i < n; i++) {
    if (i < startAt) {
      out[i] = exc[i % exLen] + (i < 5 ? (rng() * 2 - 1) * 0.3 * (1 - i / 5) : 0);
    } else {
      const idx = i - D;
      const i0 = Math.floor(idx);
      const fr = idx - i0;
      const a = out[i0] * (1 - fr) + (out[i0 + 1] || 0) * fr;
      const idx2 = idx - 1;
      const j0 = Math.floor(idx2);
      const fr2 = idx2 - j0;
      const b = out[j0] * (1 - fr2) + (out[j0 + 1] || 0) * fr2;
      out[i] = fb * 0.5 * (a + b);
    }
  }
  filterArray(out, sr, 'lowpass', 5200, 0.7);
  filterArray(out, sr, 'highpass', 110, 0.7);
  fadeIn(out, sr, 0.0012);
  fadeOut(out, sr, 0.1);
  return normalizePeak(out, 0.85);
}

/** 贝斯：加法谐波 + 低通 + 轻饱和，圆润有弹性的 calypso/soca 贝斯。 */
function renderBass(sr, midi) {
  const f = midiToFreq(midi);
  const dur = 0.8;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const harm = [[1, 1.0], [2, 0.42], [3, 0.22], [4, 0.12], [5, 0.075], [6, 0.045], [7, 0.028], [8, 0.018]];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const phase = 2 * Math.PI * f * (t + 0.0006 * (1 - Math.exp(-t / 0.012)));
    let s = 0;
    for (const [h, a] of harm) {
      if (f * h > 2400) continue;
      s += a * Math.sin(phase * h + (h % 2 ? 0.2 : 0));
    }
    const atk = 1 - Math.exp(-t / 0.004);
    const env = atk * (0.28 + 0.72 * Math.exp(-t / 0.25));
    out[i] = s * env;
  }
  filterArray(out, sr, 'lowpass', 520 + f * 2.4, 0.9);
  filterArray(out, sr, 'highpass', 32, 0.7);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.3) / 1.3;
  fadeOut(out, sr, 0.08);
  return normalizePeak(out, 0.9);
}

/** 长笛 / 排箫：正弦 + 少量泛音 + 气声 + 延迟进入的 5.1Hz 颤音，柔和松弛。 */
function renderFlute(sr, midi) {
  const f = midiToFreq(midi);
  const dur = 1.6;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const rng = mulberry32(midi * 191 + 3);
  const breath = whiteNoise(n, rng);
  filterArray(breath, sr, 'bandpass', 2100, 0.9);
  filterArray(breath, sr, 'highpass', 900, 0.7);
  const rate = 5.1;
  const depth = 0.008;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const vib = depth * Math.min(1, Math.max(0, (t - 0.12) / 0.25));
    const phase = 2 * Math.PI * f * t - (f * vib / rate) * Math.cos(2 * Math.PI * rate * t);
    const atk = 1 - Math.exp(-t / 0.035);
    const rel = t > dur - 0.22 ? Math.max(0, (dur - t) / 0.22) : 1;
    const env = atk * rel * (0.82 + 0.18 * Math.sin(2 * Math.PI * 0.7 * t));
    let s = Math.sin(phase) + 0.16 * Math.sin(2 * phase + 0.3) + 0.05 * Math.sin(3 * phase);
    s += breath[i] * (0.11 + 0.06 * Math.exp(-t / 0.06));
    out[i] = s * env;
  }
  filterArray(out, sr, 'lowpass', 4600, 0.7);
  filterArray(out, sr, 'highpass', 140, 0.7);
  fadeOut(out, sr, 0.05);
  return normalizePeak(out, 0.82);
}

/** 铃音 / 钟琴：非谐泛音（1 : 2.76 : 5.4 : 8.93），清亮但不尖。 */
function renderBell(sr, midi) {
  const f = midiToFreq(midi);
  const tau = clamp(0.5 * Math.pow(880 / f, 0.4), 0.18, 0.85);
  const dur = Math.min(2.0, tau * 5.2 + 0.12);
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const partials = [
    [1.0, 1.0, tau],
    [2.76, 0.28, tau * 0.42],
    [5.4, 0.11, tau * 0.22],
    [8.93, 0.045, tau * 0.12],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.0018);
    let s = 0;
    for (const [r, a, ptau] of partials) {
      if (f * r > 9000) continue;
      s += a * Math.sin(2 * Math.PI * f * r * t + r) * Math.exp(-t / ptau);
    }
    out[i] = s * atk;
  }
  filterArray(out, sr, 'lowpass', 6800, 0.7);
  filterArray(out, sr, 'highpass', 250, 0.7);
  fadeOut(out, sr, 0.1);
  return normalizePeak(out, 0.8);
}

/** 合成铜管 / 号角：双振荡器加法锯齿 + 低通 + 轻饱和 + 颤音，用于切分 stab 与 fanfare。 */
function renderBrass(sr, midi) {
  const f = midiToFreq(midi);
  const dur = 1.0;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const maxH = Math.min(18, Math.floor(5200 / f));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.018);
    const rel = t > dur - 0.2 ? Math.max(0, (dur - t) / 0.2) : 1;
    const env = atk * rel * (0.65 + 0.35 * Math.exp(-t / 0.25));
    const vib = 0.003 * Math.min(1, Math.max(0, (t - 0.1) / 0.2));
    const ph = 2 * Math.PI * f * t - (f * vib / 4.6) * Math.cos(2 * Math.PI * 4.6 * t);
    let s = 0;
    for (let h = 1; h <= maxH; h++) {
      const a = 1 / Math.pow(h, 1.15);
      s += a * (Math.sin(ph * h) + 0.35 * Math.sin(ph * h * 1.004 + 0.5));
    }
    out[i] = s * env * 0.5;
  }
  filterArray(out, sr, 'lowpass', 1850 + f * 2.2, 0.9);
  filterArray(out, sr, 'highpass', 90, 0.7);
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.4) / 1.4;
  fadeOut(out, sr, 0.06);
  return normalizePeak(out, 0.85);
}

const INST_RENDERERS = {
  marimba: renderMarimba,
  steelpan: renderSteelPan,
  pluck: renderPluck,
  bass: renderBass,
  flute: renderFlute,
  bell: renderBell,
  brass: renderBrass,
};

/* ========================================================================== *
 * 3. 鼓组 / 打击乐渲染
 * ========================================================================== */

function renderKick(sr, soft = false) {
  const rng = mulberry32(soft ? 0x51 : 0x52);
  const dur = 0.55;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const f0 = soft ? 108 : 150;
  const f1 = soft ? 48 : 46;
  const ptau = soft ? 0.045 : 0.036;
  const decay = soft ? 0.17 : 0.135;
  const click = soft ? 0.08 : 0.22;
  const drive = soft ? 0.3 : 0.55;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / ptau);
    phase += (2 * Math.PI * f) / sr;
    const atk = 1 - Math.exp(-t / 0.0018);
    let s = Math.sin(phase) * atk * Math.exp(-t / decay);
    s += 0.12 * Math.sin(2 * phase) * Math.exp(-t / 0.035) * atk;
    if (t < 0.025) s += (rng() * 2 - 1) * Math.exp(-t / 0.0016) * click;
    out[i] = Math.tanh(s * (1 + drive)) / Math.tanh(1 + drive);
  }
  filterArray(out, sr, 'lowpass', soft ? 1100 : 4500, 0.7);
  filterArray(out, sr, 'highpass', 28, 0.7);
  fadeOut(out, sr, 0.04);
  return normalizePeak(out, soft ? 0.82 : 0.95);
}

function renderSnare(sr) {
  const rng = mulberry32(0x5A4E);
  const dur = 0.36;
  const n = Math.ceil(dur * sr);
  const noise = whiteNoise(n, rng);
  filterArray(noise, sr, 'bandpass', 1900, 0.8);
  filterArray(noise, sr, 'highpass', 450, 0.7);
  filterArray(noise, sr, 'lowpass', 7000, 0.7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.0012);
    const env = 0.85 * Math.exp(-t / 0.075) + 0.15 * Math.exp(-t / 0.015);
    const tone = Math.sin(2 * Math.PI * (185 + 60 * Math.exp(-t / 0.02)) * t) * Math.exp(-t / 0.05) * 0.55;
    out[i] = noise[i] * env * atk + tone * (1 - Math.exp(-t / 0.002));
  }
  fadeOut(out, sr, 0.03);
  return normalizePeak(out, 0.9);
}

function renderClap(sr) {
  const rng = mulberry32(0xC1A9);
  const dur = 0.42;
  const n = Math.ceil(dur * sr);
  const noise = whiteNoise(n, rng);
  filterArray(noise, sr, 'bandpass', 1250, 0.9);
  filterArray(noise, sr, 'highpass', 550, 0.7);
  filterArray(noise, sr, 'lowpass', 6500, 0.7);
  const noise2 = whiteNoise(n, mulberry32(0x77));
  filterArray(noise2, sr, 'bandpass', 2600, 1.1);
  filterArray(noise2, sr, 'highpass', 1400, 0.7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let e = 0;
    for (const [dt, amp, tau] of [[0, 0.9, 0.006], [0.011, 0.75, 0.007], [0.023, 0.65, 0.008]]) {
      if (t >= dt) e += amp * Math.exp(-(t - dt) / tau);
    }
    if (t >= 0.028) e += 0.5 * Math.exp(-(t - 0.028) / 0.085);
    e *= 1 - Math.exp(-t / 0.0008);
    out[i] = noise[i] * e + noise2[i] * e * 0.35;
  }
  fadeOut(out, sr, 0.04);
  return normalizePeak(out, 0.88);
}

function renderHat(sr, open = false) {
  const rng = mulberry32(open ? 0x0A0 : 0x0B0);
  const dur = open ? 0.55 : 0.16;
  const n = Math.ceil(dur * sr);
  const noise = whiteNoise(n, rng);
  filterArray(noise, sr, 'highpass', 6400, 0.8);
  filterArray(noise, sr, 'bandpass', 8800, 0.7);
  filterArray(noise, sr, 'lowpass', 12000, 0.7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.001);
    const env = atk * Math.exp(-t / (open ? 0.135 : 0.027));
    const metal = 0.16 * Math.sin(2 * Math.PI * 7350 * t) * Math.exp(-t / (open ? 0.1 : 0.02));
    out[i] = noise[i] * env + metal * atk;
  }
  fadeOut(out, sr, open ? 0.12 : 0.03);
  return normalizePeak(out, open ? 0.68 : 0.72);
}

function renderShaker(sr, accent = false) {
  const rng = mulberry32(accent ? 0x5AC1 : 0x5AC0);
  const dur = 0.18;
  const n = Math.ceil(dur * sr);
  const noise = whiteNoise(n, rng);
  filterArray(noise, sr, 'bandpass', accent ? 4600 : 4100, 1.15);
  filterArray(noise, sr, 'highpass', 1700, 0.7);
  filterArray(noise, sr, 'lowpass', 8800, 0.7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / (accent ? 0.012 : 0.016));
    const env = atk * Math.exp(-t / (accent ? 0.056 : 0.042));
    out[i] = noise[i] * env;
  }
  fadeOut(out, sr, 0.03);
  return normalizePeak(out, accent ? 0.72 : 0.68);
}

function renderConga(sr, high = true) {
  const rng = mulberry32(high ? 0xC0A1 : 0xC0A0);
  const dur = 0.34;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const f0 = high ? 300 : 205;
  const f1 = f0 * 0.8;
  const ptau = 0.025;
  const decay = high ? 0.085 : 0.11;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / ptau);
    phase += (2 * Math.PI * f) / sr;
    const atk = 1 - Math.exp(-t / 0.0018);
    let s = Math.sin(phase) * atk * Math.exp(-t / decay);
    s += 0.1 * Math.sin(2 * phase) * Math.exp(-t / 0.02) * atk;
    if (t < 0.02) s += (rng() * 2 - 1) * Math.exp(-t / 0.003) * 0.25;
    out[i] = s;
  }
  filterArray(out, sr, 'lowpass', 4200, 0.7);
  filterArray(out, sr, 'highpass', 70, 0.7);
  fadeOut(out, sr, 0.04);
  return normalizePeak(out, 0.88);
}

function renderRim(sr) {
  const rng = mulberry32(0x21A);
  const dur = 0.15;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.0008);
    let s = 0.8 * Math.sin(2 * Math.PI * 1180 * t) * Math.exp(-t / 0.012);
    s += 0.45 * Math.sin(2 * Math.PI * 2320 * t) * Math.exp(-t / 0.006);
    s += 0.18 * Math.sin(2 * Math.PI * 360 * t) * Math.exp(-t / 0.025);
    s += (rng() * 2 - 1) * Math.exp(-t / 0.003) * 0.4;
    out[i] = s * atk;
  }
  filterArray(out, sr, 'lowpass', 7000, 0.7);
  filterArray(out, sr, 'highpass', 220, 0.7);
  fadeOut(out, sr, 0.02);
  return normalizePeak(out, 0.8);
}

function renderWoodblock(sr) {
  const dur = 0.16;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.001);
    const f = 880 * (1 + 0.1 * Math.exp(-t / 0.012));
    let s = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.04);
    s += 0.35 * Math.sin(2 * Math.PI * f * 2.02 * t) * Math.exp(-t / 0.018);
    s += 0.18 * Math.sin(2 * Math.PI * 390 * t) * Math.exp(-t / 0.02);
    out[i] = s * atk;
  }
  filterArray(out, sr, 'lowpass', 5500, 0.7);
  filterArray(out, sr, 'highpass', 180, 0.7);
  fadeOut(out, sr, 0.025);
  return normalizePeak(out, 0.82);
}

function renderTambourine(sr) {
  const rng = mulberry32(0x7A3B);
  const dur = 0.32;
  const n = Math.ceil(dur * sr);
  const noise = whiteNoise(n, rng);
  filterArray(noise, sr, 'highpass', 5200, 0.8);
  filterArray(noise, sr, 'bandpass', 7800, 0.6);
  filterArray(noise, sr, 'lowpass', 12000, 0.7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.002);
    const env = atk * Math.exp(-t / 0.085);
    const jingle = 0.62 + 0.38 * Math.abs(Math.sin(2 * Math.PI * 31 * t + 0.7));
    out[i] = noise[i] * env * jingle;
  }
  fadeOut(out, sr, 0.05);
  return normalizePeak(out, 0.7);
}

function renderCrash(sr) {
  const rng = mulberry32(0xC2A5);
  const dur = 1.6;
  const n = Math.ceil(dur * sr);
  const noise = whiteNoise(n, rng);
  filterArray(noise, sr, 'highpass', 4200, 0.7);
  filterArray(noise, sr, 'bandpass', 6800, 0.55);
  filterArray(noise, sr, 'lowpass', 12000, 0.7);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.004);
    const env = atk * (0.75 * Math.exp(-t / 0.42) + 0.25 * Math.exp(-t / 0.09));
    out[i] = noise[i] * env;
  }
  fadeOut(out, sr, 0.35);
  return normalizePeak(out, 0.68);
}

function renderTom(sr, high = true) {
  const rng = mulberry32(high ? 0x7011 : 0x7010);
  const dur = 0.5;
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  const f0 = high ? 185 : 125;
  const f1 = f0 * 0.62;
  const ptau = 0.055;
  const decay = high ? 0.14 : 0.17;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / ptau);
    phase += (2 * Math.PI * f) / sr;
    const atk = 1 - Math.exp(-t / 0.002);
    let s = Math.sin(phase) * atk * Math.exp(-t / decay);
    s += 0.14 * Math.sin(2 * phase) * Math.exp(-t / 0.04) * atk;
    if (t < 0.025) s += (rng() * 2 - 1) * Math.exp(-t / 0.004) * 0.28;
    out[i] = s;
  }
  filterArray(out, sr, 'lowpass', 2400, 0.7);
  filterArray(out, sr, 'highpass', 45, 0.7);
  fadeOut(out, sr, 0.06);
  return normalizePeak(out, 0.9);
}

const PERC_RENDERERS = {
  kick: (sr) => renderKick(sr, false),
  kickSoft: (sr) => renderKick(sr, true),
  snare: (sr) => renderSnare(sr),
  clap: (sr) => renderClap(sr),
  hat: (sr) => renderHat(sr, false),
  hatOpen: (sr) => renderHat(sr, true),
  shaker: (sr) => renderShaker(sr, false),
  shakerAccent: (sr) => renderShaker(sr, true),
  congaHi: (sr) => renderConga(sr, true),
  congaLo: (sr) => renderConga(sr, false),
  rim: (sr) => renderRim(sr),
  woodblock: (sr) => renderWoodblock(sr),
  tambourine: (sr) => renderTambourine(sr),
  crash: (sr) => renderCrash(sr),
  tomHi: (sr) => renderTom(sr, true),
  tomLo: (sr) => renderTom(sr, false),
};

/* ========================================================================== *
 * 4. 混响脉冲响应（程序生成）
 * ========================================================================== */

/**
 * 生成种子化的立体声混响 IR：衰减噪声 + 稀疏早期反射 + 高频阻尼 + 高通清底。
 * 全部在 JS 里算，无外部 IR 文件。
 */
function renderImpulse(sr, { seconds = 1.7, decay = 3.1, damp = 4200, seed = 1, hp = 230 } = {}) {
  const n = Math.floor(seconds * sr);
  const chans = [new Float32Array(n), new Float32Array(n)];
  for (let ch = 0; ch < 2; ch++) {
    const rng = mulberry32(seed + ch * 101);
    const buf = chans[ch];
    const a = Math.exp((-2 * Math.PI * damp) / sr);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const white = rng() * 2 - 1;
      lp = a * lp + (1 - a) * white;
      let env = Math.exp(-t * decay) * (1 - Math.exp(-t / 0.012));
      // 稀疏早期反射：给一点房间感
      for (const [dt, amp, tau] of [[0.013, 0.55, 0.02], [0.027, 0.38, 0.025], [0.041, 0.3, 0.03], [0.061, 0.22, 0.035]]) {
        if (t >= dt) env += amp * Math.exp(-(t - dt) / tau) * 0.55;
      }
      buf[i] = lp * env;
    }
    filterArray(buf, sr, 'highpass', hp, 0.7);
    filterArray(buf, sr, 'lowpass', 6500, 0.7);
    fadeOut(buf, sr, 0.12);
    normalizePeak(buf, 0.5);
  }
  return chans;
}

/* ========================================================================== *
 * 5. 原创曲目编排：和弦、旋律、节奏型（全部手写，非算法随机生成）
 * ========================================================================== */

/**
 * 和弦声位（全部按 C 大调配置，四音 voicing，适合 ukulele skank / 马林巴 / 钢鼓 / 铜管）。
 *   tones[0..2] 用于三音 skank（保证是干净三和弦），tones 全 4 音用于琶音/铃音。
 *   bass 为贝斯根音 MIDI。
 */
const CHORD_DEFS = {
  C:  { bass: 36, tones: [60, 64, 67, 71] }, // Cmaj7
  Am: { bass: 45, tones: [57, 60, 64, 67] }, // Am7
  F:  { bass: 41, tones: [57, 60, 65, 69] }, // Fmaj7
  G:  { bass: 43, tones: [55, 59, 62, 65] }, // G7
  Em: { bass: 40, tones: [59, 64, 67, 71] }, // Em7
  Dm: { bass: 38, tones: [57, 62, 65, 69] }, // Dm7
};

const DEFAULT_PAN = {
  marimba: -0.22, steelpan: 0.2, pluck: 0.32, bass: 0, flute: -0.12, bell: 0.36, brass: -0.26,
  kick: 0, kickSoft: 0, snare: 0.04, clap: -0.04, hat: 0.2, hatOpen: 0.24,
  shaker: -0.3, shakerAccent: -0.26, congaHi: 0.36, congaLo: 0.28, rim: -0.32,
  woodblock: 0.3, tambourine: 0.34, crash: -0.18, tomHi: -0.28, tomLo: 0.24,
};

/* --- game：32 小节，126 BPM，约 60.95s -------------------------------------
 * 和声走向（每小节一和弦）：
 *   A  C  Am  F  G  | C  Am  Dm G        I-vi-IV-V / I-vi-ii-V
 *   B  F  G  Em Am  | F  G  C  C         皇家进行，抬升
 *   C  Am F  C  G   | Am F  Dm G          Am 起句，留白对比
 *   D  C  Am F  G   | C  Am Dm G          高潮再现 + 回环
 * 钢鼓主旋律采用 3-3-2 卡利普索切分（16 分格上的 0/3/6/8/11/14）。
 */
const GAME_CHORDS = [
  'C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G',
  'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C',
  'Am', 'F', 'C', 'G', 'Am', 'F', 'Dm', 'G',
  'C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G',
];

const GAME_MELODY = {
  1: [[0, 'E5'], [3, 'G5'], [6, 'A5'], [8, 'G5'], [11, 'E5'], [14, 'D5']],
  2: [[0, 'E5'], [3, 'C5'], [6, 'E5'], [8, 'A5'], [11, 'G5'], [14, 'E5']],
  3: [[0, 'F5'], [3, 'A5'], [6, 'C6'], [8, 'A5'], [11, 'G5'], [14, 'F5']],
  4: [[0, 'G5'], [3, 'B5'], [6, 'A5'], [8, 'G5'], [11, 'F5'], [14, 'D5']],
  5: [[0, 'E5'], [3, 'G5'], [6, 'A5'], [8, 'G5'], [11, 'E5'], [14, 'G5']],
  6: [[0, 'A5'], [3, 'E5'], [6, 'C6'], [8, 'A5'], [11, 'G5'], [14, 'E5']],
  7: [[0, 'D5'], [3, 'F5'], [6, 'A5'], [8, 'F5'], [11, 'D5'], [14, 'F5']],
  8: [[0, 'G5'], [3, 'B5'], [6, 'A5'], [8, 'G5'], [11, 'F5'], [14, 'D5']],
  9: [[0, 'A5'], [3, 'C6'], [6, 'A5'], [8, 'F5'], [11, 'A5'], [14, 'G5']],
  10: [[0, 'G5'], [3, 'B5'], [6, 'A5'], [8, 'G5'], [11, 'F5'], [14, 'D5']],
  11: [[0, 'E5'], [3, 'G5'], [6, 'B5'], [8, 'G5'], [11, 'E5'], [14, 'D5']],
  12: [[0, 'E5'], [3, 'A5'], [6, 'C6'], [8, 'A5'], [11, 'G5'], [14, 'E5']],
  13: [[0, 'A5'], [3, 'C6'], [6, 'A5'], [8, 'G5'], [11, 'F5'], [14, 'A5']],
  14: [[0, 'G5'], [3, 'B5'], [6, 'A5'], [8, 'G5'], [11, 'F5'], [14, 'D5']],
  15: [[0, 'E5'], [3, 'G5'], [6, 'C6'], [8, 'G5'], [11, 'E5'], [14, 'D5']],
  16: [[0, 'G5'], [3, 'E5'], [6, 'G5'], [8, 'C6'], [11, 'A5'], [14, 'E5']],
  17: [[0, 'E5'], [3, 'A5'], [6, 'G5'], [8, 'E5'], [11, 'C5'], [14, 'E5']],
  18: [[0, 'F5'], [3, 'A5'], [6, 'C6'], [8, 'A5'], [11, 'F5'], [14, 'E5']],
  19: [[0, 'E5'], [3, 'G5'], [6, 'A5'], [8, 'G5'], [11, 'E5'], [14, 'D5']],
  20: [[0, 'D5'], [3, 'G5'], [6, 'B5'], [8, 'A5'], [11, 'G5'], [14, 'F5']],
  21: [[0, 'E5'], [3, 'A5'], [8, 'C6'], [11, 'B5'], [14, 'A5']],
  22: [[0, 'A5'], [3, 'F5'], [6, 'A5'], [8, 'C6'], [11, 'A5'], [14, 'G5']],
  23: [[0, 'D5'], [3, 'F5'], [6, 'A5'], [8, 'F5'], [11, 'A5'], [14, 'C6']],
  24: [[0, 'D5'], [3, 'G5'], [6, 'B5'], [8, 'A5'], [11, 'G5'], [14, 'F5']],
  25: [[0, 'E5'], [3, 'G5'], [6, 'A5'], [8, 'G5'], [11, 'E5'], [13, 'D5'], [14, 'E5']],
  26: [[0, 'E5'], [3, 'C5'], [6, 'E5'], [8, 'A5'], [11, 'G5'], [14, 'E5']],
  27: [[0, 'F5'], [3, 'A5'], [6, 'C6'], [8, 'A5'], [11, 'G5'], [14, 'F5']],
  28: [[0, 'G5'], [3, 'B5'], [6, 'A5'], [8, 'G5'], [11, 'F5'], [13, 'D5'], [14, 'E5']],
  29: [[0, 'E5'], [3, 'G5'], [6, 'A5'], [8, 'G5'], [11, 'E5'], [14, 'G5']],
  30: [[0, 'A5'], [3, 'E5'], [6, 'C6'], [8, 'A5'], [11, 'G5'], [14, 'E5']],
  31: [[0, 'D5'], [3, 'F5'], [6, 'A5'], [8, 'F5'], [11, 'A5'], [14, 'C6']],
  32: [[0, 'G5'], [3, 'B5'], [6, 'A5'], [8, 'G5'], [11, 'F5'], [14, 'D5']],
};

// 贝斯型：[16 分步, 相对根音半音, 时值(16 分步)] —— 卡利普索/索卡式弹性律动
const BASS_GAME_A = [[0, 0, 2], [3, 0, 1], [6, 7, 2], [8, 0, 2], [10, 0, 1], [12, 12, 2], [14, 7, 1.25]];
const BASS_GAME_C = [[0, 0, 2], [3, 0, 1], [6, 7, 2], [8, 0, 2], [11, 0, 1.5], [14, 7, 1.25]];

/* --- menu：24 小节，120 BPM，48s ------------------------------------------
 * 度假村 Bossa / 轻摇摆：长笛主旋律 + 马林巴 + 尤克里里 + 轻 kick + 沙锤 + 康加。
 * 和声：A/B 同 game，C 段也复用 game C（Am F C G | Am F Dm G），整体统一世界观。
 */
const MENU_CHORDS = [
  'C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G',
  'F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C',
  'Am', 'F', 'C', 'G', 'Am', 'F', 'Dm', 'G',
];

const MENU_MELODY = {
  1: [[0, 'E5'], [4, 'G5'], [6, 'A5'], [8, 'G5'], [12, 'E5']],
  2: [[0, 'C5'], [4, 'E5'], [6, 'G5'], [8, 'E5'], [12, 'C5']],
  3: [[0, 'F5'], [4, 'A5'], [6, 'C6'], [8, 'A5'], [12, 'F5']],
  4: [[0, 'D5'], [4, 'G5'], [6, 'B5'], [8, 'A5'], [12, 'G5']],
  5: [[0, 'E5'], [4, 'G5'], [6, 'A5'], [8, 'G5'], [12, 'C6']],
  6: [[0, 'E5'], [4, 'C5'], [6, 'E5'], [8, 'A5'], [12, 'G5']],
  7: [[0, 'F5'], [4, 'A5'], [6, 'F5'], [8, 'D5'], [12, 'F5']],
  8: [[0, 'G5'], [4, 'B5'], [6, 'A5'], [8, 'G5'], [12, 'D5']],
  9: [[0, 'A5'], [4, 'C6'], [6, 'A5'], [8, 'G5'], [12, 'F5']],
  10: [[0, 'G5'], [4, 'B5'], [6, 'A5'], [8, 'G5'], [12, 'D5']],
  11: [[0, 'E5'], [4, 'G5'], [6, 'B5'], [8, 'A5'], [12, 'G5']],
  12: [[0, 'E5'], [4, 'A5'], [6, 'C6'], [8, 'A5'], [12, 'E5']],
  13: [[0, 'A5'], [4, 'C6'], [8, 'A5'], [10, 'G5'], [12, 'F5']],
  14: [[0, 'G5'], [4, 'B5'], [6, 'A5'], [8, 'G5'], [12, 'F5']],
  15: [[0, 'E5'], [4, 'G5'], [6, 'C6'], [8, 'G5'], [12, 'E5']],
  16: [[0, 'G5'], [4, 'E5'], [8, 'G5'], [10, 'A5'], [12, 'C6']],
  17: [[0, 'E5'], [4, 'A5'], [6, 'G5'], [8, 'E5'], [12, 'A5']],
  18: [[0, 'F5'], [4, 'A5'], [6, 'C6'], [8, 'A5'], [12, 'F5']],
  19: [[0, 'E5'], [4, 'G5'], [8, 'A5'], [10, 'G5'], [12, 'E5']],
  20: [[0, 'D5'], [4, 'G5'], [6, 'B5'], [8, 'A5'], [12, 'G5']],
  21: [[0, 'E5'], [4, 'A5'], [6, 'C6'], [8, 'A5'], [12, 'E5']],
  22: [[0, 'A5'], [4, 'F5'], [6, 'A5'], [8, 'C6'], [12, 'A5']],
  23: [[0, 'D5'], [4, 'F5'], [6, 'A5'], [8, 'F5'], [12, 'D5']],
  24: [[0, 'G5'], [4, 'B5'], [6, 'A5'], [8, 'G5'], [12, 'D5']],
};

const BASS_MENU = [[0, 0, 2.5], [3, 7, 1.5], [6, 0, 2], [8, 0, 2.5], [11, 7, 1.5], [14, 0, 1.25]];

/* --- 编排器 ---------------------------------------------------------------- */

function createPlanBuilder(mode, bpm, bars, seed) {
  const beatSec = 60 / bpm;
  const loopSeconds = loopSecondsOf(bpm, bars);
  const rng = mulberry32(seed);
  const events = [];
  const noteSet = new Map();

  function pushEvent(bar, step, data, jitter) {
    const beat = (bar - 1) * 4 + step * 0.25;
    const gain = Math.max(0.005, (data.gain ?? 0.3) * (1 + (rng() - 0.5) * 0.1));
    events.push({
      ...data,
      beat,
      gain,
      offsetSec: (rng() - 0.5) * jitter,
    });
  }
  function addNote(bar, step, inst, midi, o = {}) {
    pushEvent(bar, step, {
      kind: 'note', inst, midi,
      layer: o.layer ?? 0,
      pan: o.pan ?? DEFAULT_PAN[inst] ?? 0,
      send: o.send ?? 0,
      durBeats: o.durBeats ?? null,
      release: o.release ?? 0.07,
      rate: o.rate ?? 1,
      loopMin: o.loopMin,
      loopParity: o.loopParity,
    }, o.jitter ?? 0.018);
    if (!noteSet.has(inst)) noteSet.set(inst, new Set());
    noteSet.get(inst).add(midi);
  }
  function addPerc(bar, step, inst, o = {}) {
    pushEvent(bar, step, {
      kind: 'perc', inst,
      layer: o.layer ?? 0,
      pan: o.pan ?? DEFAULT_PAN[inst] ?? 0,
      rate: o.rate ?? 1,
      send: o.send ?? 0,
      loopMin: o.loopMin,
      loopParity: o.loopParity,
    }, o.jitter ?? 0.008);
  }
  function addBloop(bar, step, o = {}) {
    pushEvent(bar, step, {
      kind: 'bloop',
      layer: o.layer ?? 2,
      pan: o.pan ?? 0,
      freq: o.freq ?? 820,
      send: o.send ?? 0.28,
      loopMin: o.loopMin,
      loopParity: o.loopParity,
    }, o.jitter ?? 0.02);
  }
  function addDuck(bar, step, o = {}) {
    pushEvent(bar, step, {
      kind: 'duck',
      layer: o.layer ?? 1,
      pan: o.pan ?? 0.35,
      loopMin: o.loopMin,
      loopParity: o.loopParity,
    }, 0.004);
  }
  function addStab(bar, step, midis, o = {}) {
    midis.forEach((midi, i) => addNote(bar, step + i * 0.05, 'brass', midi, { ...o, jitter: 0.006 }));
  }

  return {
    mode, bpm, bars, beatSec, loopSeconds, events, noteSet,
    addNote, addPerc, addBloop, addDuck, addStab,
    finish() {
      events.sort((a, b) => a.beat - b.beat || a.layer - b.layer);
      const notes = {};
      for (const [inst, set] of noteSet) notes[inst] = [...set].sort((a, b) => a - b);
      return {
        mode, bpm, bars, beatSec, loopSeconds,
        events,
        notes,
      };
    },
  };
}

function buildGamePlan() {
  const b = createPlanBuilder('game', GAME_BPM, GAME_BARS, 0x51A7C0DE);
  const { addNote, addPerc, addBloop, addStab } = b;
  const chordOf = (bar) => CHORD_DEFS[GAME_CHORDS[bar - 1]];
  const secOf = (bar) => (bar <= 8 ? 'A' : bar <= 16 ? 'B' : bar <= 24 ? 'C' : 'D');

  for (let bar = 1; bar <= GAME_BARS; bar++) {
    const sec = secOf(bar);
    const ch = chordOf(bar);

    /* ---- 核心律动：四踩底鼓 + 16 分沙锤 + 8 分踩镲 + 边击 ---- */
    for (const s of [0, 4, 8, 12]) addPerc(bar, s, 'kick', { gain: s === 0 || s === 8 ? 0.9 : 0.84, layer: 0, jitter: 0.004 });
    for (let s = 0; s < 16; s++) {
      if (sec === 'C' && (s & 1)) continue; // C 段沙锤变疏，留出呼吸
      const acc = s % 4 === 0;
      addPerc(bar, s, 'shaker', {
        gain: acc ? 0.30 : s % 2 === 0 ? 0.22 : 0.13,
        layer: 0, rate: acc ? 0.95 : 1.03, jitter: 0.008,
      });
    }
    for (const s of [0, 2, 4, 6, 8, 10, 12, 14]) {
      addPerc(bar, s, 'hat', { gain: s % 4 === 2 ? 0.27 : 0.18, layer: 0, rate: s % 4 === 2 ? 0.97 : 1.04, jitter: 0.006 });
    }
    addPerc(bar, 4, 'rim', { gain: 0.26, layer: 0, jitter: 0.004 });
    addPerc(bar, 12, 'rim', { gain: 0.28, layer: 0, jitter: 0.004 });

    /* ---- 贝斯：3-3-2 切分弹性 bass ---- */
    const bassPat = sec === 'C' ? BASS_GAME_C : BASS_GAME_A;
    for (const [s, off, len] of bassPat) {
      addNote(bar, s, 'bass', ch.bass + off, {
        gain: off === 0 ? 0.62 : off === 7 ? 0.56 : 0.58,
        layer: 0, durBeats: len * 0.25 * 0.88, release: 0.045, send: 0.02, pan: 0, jitter: 0.005,
      });
    }

    /* ---- 马林巴：8 分/切分琶音，暖色中频铺垫 ---- */
    let mpat;
    if (sec === 'A' || sec === 'D') {
      const even = bar % 2 === 1;
      const idxs = even ? [0, 2, 1, 3, 2, 1, 3, 2] : [0, 1, 2, 3, 1, 2, 0, 1];
      mpat = [0, 2, 4, 6, 8, 10, 12, 14].map((s, k) => [s, idxs[k]]);
    } else if (sec === 'B') {
      mpat = [[0, 0], [2, 2], [3, 1], [6, 2], [8, 3], [10, 2], [11, 1], [14, 2]];
    } else {
      mpat = [[0, 0], [3, 2], [6, 1], [8, 2], [11, 3], [14, 1]];
    }
    for (const [s, ti] of mpat) {
      addNote(bar, s, 'marimba', ch.tones[ti], {
        gain: s === 0 ? 0.33 : s === 8 ? 0.31 : 0.24,
        layer: 0, send: 0.1, pan: s % 4 === 0 ? -0.26 : -0.16, jitter: 0.012,
      });
    }

    /* ---- 尤克里里 skank：反拍三音扫弦 ---- */
    for (const [s, acc] of [[2, 0.86], [6, 1.12], [10, 0.86], [14, 1.12]]) {
      for (let j = 0; j < 3; j++) {
        addNote(bar, s + j * 0.09, 'pluck', ch.tones[j], {
          gain: 0.115 * acc, layer: 0, durBeats: 0.46, release: 0.07, send: 0.08,
          pan: 0.3 + j * 0.03, jitter: 0.004,
        });
      }
    }

    /* ---- L1：拍手 + 钢鼓主旋律 ---- */
    addPerc(bar, 4, 'clap', { gain: 0.54, layer: 1, jitter: 0.004 });
    addPerc(bar, 12, 'clap', { gain: 0.58, layer: 1, jitter: 0.004 });
    for (const [s, name] of GAME_MELODY[bar]) {
      addNote(bar, s, 'steelpan', noteToMidi(name), {
        gain: (s === 0 || s === 8 ? 0.52 : s === 3 ? 0.46 : 0.44) * (sec === 'D' ? 1.08 : 1),
        layer: 1, send: 0.22, pan: 0.2, jitter: 0.014,
      });
    }

    /* ---- L2：康加 + 开镲 + 鬼镲 + 拨弦高琶音 / 铃音点缀 ---- */
    addPerc(bar, 3, 'congaLo', { gain: 0.30, layer: 2 });
    addPerc(bar, 6, 'congaHi', { gain: 0.32, layer: 2 });
    addPerc(bar, 10, 'congaLo', { gain: 0.25, layer: 2 });
    addPerc(bar, 11, 'congaHi', { gain: 0.29, layer: 2 });
    addPerc(bar, 14, 'congaHi', { gain: 0.30, layer: 2 });
    for (const s of [2, 6, 10, 14]) addPerc(bar, s, 'hatOpen', { gain: 0.20, layer: 2, jitter: 0.006 });
    const ghosts = sec === 'A' || sec === 'C' ? [3, 7, 11, 15] : [1, 3, 5, 7, 9, 11, 13, 15];
    for (const s of ghosts) addPerc(bar, s, 'hat', { gain: 0.11, layer: 2, rate: 1.08, jitter: 0.008 });
    if (sec === 'B' || sec === 'D') {
      addPerc(bar, 7, 'snare', { gain: 0.16, layer: 2 });
      addPerc(bar, 15, 'snare', { gain: 0.20, layer: 2 });
      const idxs = [0, 2, 1, 3, 2, 0, 3, 1];
      [1, 3, 5, 7, 9, 11, 13, 15].forEach((s, k) => {
        addNote(bar, s, 'pluck', ch.tones[idxs[k]] + 12, {
          gain: 0.13, layer: 2, durBeats: 0.30, release: 0.05, send: 0.14,
          pan: k % 2 ? 0.36 : 0.14, jitter: 0.012,
        });
      });
    } else if (sec === 'A') {
      addNote(bar, 6, 'bell', ch.tones[2] + 12, { gain: 0.10, layer: 2, send: 0.3, pan: 0.38, jitter: 0.012 });
      addNote(bar, 14, 'bell', ch.tones[3] + 12, { gain: 0.10, layer: 2, send: 0.3, pan: 0.38, jitter: 0.012 });
    } else {
      addNote(bar, 3, 'bell', ch.tones[1] + 12, { gain: 0.10, layer: 2, send: 0.3, pan: 0.38, jitter: 0.012 });
      addNote(bar, 11, 'bell', ch.tones[2] + 12, { gain: 0.10, layer: 2, send: 0.3, pan: 0.38, jitter: 0.012 });
    }

    /* ---- L3：铃鼓 + 加花沙锤 + 铜管切分（B/D 段）---- */
    for (const s of [2, 6, 10, 14]) {
      addPerc(bar, s, 'tambourine', { gain: s === 6 || s === 14 ? 0.20 : 0.16, layer: 3 });
    }
    for (const s of [1, 5, 9, 13]) addPerc(bar, s, 'shakerAccent', { gain: 0.15, layer: 3 });
    if (sec === 'B') {
      for (const s of [6, 14]) {
        addStab(bar, s, [ch.tones[1] + 12, ch.tones[2] + 12, ch.tones[3] + 12], {
          gain: 0.09, layer: 3, durBeats: 0.38, release: 0.06, send: 0.16,
        });
      }
    } else if (sec === 'D') {
      for (const s of [2, 6, 10, 14]) {
        addStab(bar, s, [ch.tones[1] + 12, ch.tones[2] + 12], {
          gain: 0.095, layer: 3, durBeats: 0.34, release: 0.06, send: 0.16,
        });
      }
    }

    /* ---- 段落过门 ---- */
    if (bar === 8 || bar === 16 || bar === 24) {
      addPerc(bar, 13, 'snare', { gain: 0.20, layer: 2, rate: 1.0 });
      addPerc(bar, 14, 'snare', { gain: 0.26, layer: 2, rate: 1.03 });
      addPerc(bar, 15, 'snare', { gain: 0.32, layer: 2, rate: 1.06 });
      addPerc(bar, 14, 'kick', { gain: 0.55, layer: 2, jitter: 0.004 });
    }
    if (bar === 32) {
      addPerc(bar, 8, 'tomHi', { gain: 0.28, layer: 2 });
      addPerc(bar, 10, 'tomLo', { gain: 0.30, layer: 2 });
      addPerc(bar, 11, 'tomHi', { gain: 0.30, layer: 2 });
      addPerc(bar, 12, 'snare', { gain: 0.34, layer: 2 });
      addPerc(bar, 13, 'tomHi', { gain: 0.30, layer: 2 });
      addPerc(bar, 14, 'snare', { gain: 0.36, layer: 2 });
      addPerc(bar, 15, 'tomLo', { gain: 0.38, layer: 2 });
      addPerc(bar, 14, 'kick', { gain: 0.60, layer: 2, jitter: 0.004 });
    }

    /* ---- 水珠彩蛋（C 段 / A 段偶发）---- */
    if (sec === 'C' && bar % 2 === 0) addBloop(bar, 13, { gain: 0.09, layer: 2, pan: -0.34, freq: 840 });
    if (sec === 'A' && (bar === 3 || bar === 7)) addBloop(bar, 13, { gain: 0.08, layer: 2, pan: 0.36, freq: 960 });
  }

  /* ---- 镲片与第二遍循环的加码（loopMin:1 = 第 2 遍起）---- */
  addPerc(25, 0, 'crash', { gain: 0.19, layer: 3 });
  addPerc(17, 0, 'crash', { gain: 0.11, layer: 3, loopMin: 1 });
  addPerc(1, 0, 'crash', { gain: 0.13, layer: 3, loopMin: 1 });
  for (let bar = 25; bar <= 32; bar++) {
    const ch = chordOf(bar);
    const idxs = [2, 3, 1, 2, 3, 2, 1, 3];
    [0, 2, 4, 6, 8, 10, 12, 14].forEach((s, k) => {
      addNote(bar, s, 'bell', ch.tones[idxs[k]] + 12, {
        gain: 0.075, layer: 3, send: 0.3, pan: 0.38, loopMin: 1, jitter: 0.012,
      });
    });
  }
  addPerc(32, 9, 'tomHi', { gain: 0.22, layer: 3, loopMin: 1 });
  addPerc(32, 13, 'snare', { gain: 0.24, layer: 3, loopMin: 1 });

  return b.finish();
}

function buildMenuPlan() {
  const b = createPlanBuilder('menu', MENU_BPM, MENU_BARS, 0xD0C4A11);
  const { addNote, addPerc, addBloop, addDuck } = b;
  const chordOf = (bar) => CHORD_DEFS[MENU_CHORDS[bar - 1]];

  for (let bar = 1; bar <= MENU_BARS; bar++) {
    const sec = bar <= 8 ? 'A' : bar <= 16 ? 'B' : 'C';
    const ch = chordOf(bar);

    /* ---- 轻 kick / 边击 / 沙锤 ---- */
    for (const [s, g] of [[0, 0.64], [8, 0.60], [6, 0.30], [11, 0.26]]) {
      addPerc(bar, s, 'kickSoft', { gain: g, layer: 0, jitter: 0.005 });
    }
    addPerc(bar, 4, 'rim', { gain: 0.24, layer: 0, jitter: 0.004 });
    addPerc(bar, 12, 'rim', { gain: 0.26, layer: 0, jitter: 0.004 });
    for (let s = 0; s < 16; s++) {
      const acc = s % 4 === 0;
      const mid = s % 4 === 2;
      addPerc(bar, s, 'shaker', {
        gain: acc ? 0.25 : mid ? 0.18 : 0.12,
        layer: 0, rate: acc ? 0.95 : 1.04, jitter: 0.01,
      });
    }

    /* ---- 贝斯：Bossa 型 ---- */
    for (const [s, off, len] of BASS_MENU) {
      addNote(bar, s, 'bass', ch.bass + off, {
        gain: off === 0 ? 0.52 : 0.46,
        layer: 0, durBeats: len * 0.25 * 0.86, release: 0.05, send: 0.02, pan: 0, jitter: 0.006,
      });
    }

    /* ---- 马林巴：6 音切分琶音 ---- */
    const idxs = bar % 2 === 1 ? [0, 1, 2, 1, 2, 3] : [0, 2, 1, 3, 2, 1];
    [0, 3, 6, 8, 11, 14].forEach((s, k) => {
      addNote(bar, s, 'marimba', ch.tones[idxs[k]], {
        gain: s === 0 ? 0.30 : s === 8 ? 0.28 : 0.23,
        layer: 0, send: 0.12, pan: s % 4 === 0 ? -0.26 : -0.16, jitter: 0.013,
      });
    });

    /* ---- 尤克里里轻扫弦 ---- */
    for (const [s, acc] of [[2, 0.86], [6, 1.1], [10, 0.86], [14, 1.1]]) {
      for (let j = 0; j < 3; j++) {
        addNote(bar, s + j * 0.09, 'pluck', ch.tones[j], {
          gain: 0.095 * acc, layer: 0, durBeats: 0.5, release: 0.09, send: 0.09,
          pan: 0.32 + j * 0.025, jitter: 0.005,
        });
      }
    }

    /* ---- L1：木鱼 + 长笛主旋律 ---- */
    addPerc(bar, 3, 'woodblock', { gain: 0.14, layer: 1, pan: 0.3 });
    addPerc(bar, 10, 'woodblock', { gain: 0.13, layer: 1, pan: 0.3 });
    const mel = MENU_MELODY[bar];
    for (let k = 0; k < mel.length; k++) {
      const [s, name] = mel[k];
      const nextS = k + 1 < mel.length ? mel[k + 1][0] : 16;
      const gapBeats = (nextS - s) * 0.25;
      const durBeats = Math.max(0.34, Math.min(1.5, gapBeats * 0.92));
      addNote(bar, s, 'flute', noteToMidi(name), {
        gain: 0.40, layer: 1, durBeats, release: 0.13, send: 0.34, pan: -0.12, jitter: 0.016,
      });
    }

    /* ---- L2：康加 + 轻踩镲 + 铃鼓 + 轻拍手 + 钢鼓点缀 + 过门 ---- */
    addPerc(bar, 3, 'congaLo', { gain: 0.22, layer: 2 });
    addPerc(bar, 7, 'congaHi', { gain: 0.24, layer: 2 });
    addPerc(bar, 11, 'congaHi', { gain: 0.20, layer: 2 });
    addPerc(bar, 14, 'congaLo', { gain: 0.22, layer: 2 });
    for (const s of [2, 6, 10, 14]) addPerc(bar, s, 'hat', { gain: 0.13, layer: 2, rate: 1.0, jitter: 0.008 });
    for (const s of [2, 6, 10, 14]) addPerc(bar, s, 'tambourine', { gain: 0.10, layer: 2, jitter: 0.008 });
    addPerc(bar, 4, 'clap', { gain: 0.22, layer: 2, jitter: 0.006 });
    addPerc(bar, 12, 'clap', { gain: 0.24, layer: 2, jitter: 0.006 });
    addNote(bar, 3, 'steelpan', ch.tones[2] + 12, { gain: 0.10, layer: 2, send: 0.32, pan: 0.26, jitter: 0.014 });
    addNote(bar, 10, 'steelpan', ch.tones[1] + 12, { gain: 0.10, layer: 2, send: 0.32, pan: 0.26, jitter: 0.014 });
    if (bar === 8 || bar === 16 || bar === 24) {
      addPerc(bar, 13, 'congaHi', { gain: 0.20, layer: 2 });
      addPerc(bar, 14, 'congaLo', { gain: 0.22, layer: 2 });
      addPerc(bar, 15, 'congaHi', { gain: 0.20, layer: 2 });
      addPerc(bar, 15, 'rim', { gain: 0.16, layer: 2 });
    }

    /* ---- L3：铃音琶音 + 开镲 + 加花沙锤 ---- */
    const bIdx = [2, 3, 2, 1];
    [1, 5, 9, 13].forEach((s, k) => {
      addNote(bar, s, 'bell', ch.tones[bIdx[k]] + 12, {
        gain: 0.07, layer: 3, send: 0.36, pan: 0.38, jitter: 0.012,
      });
    });
    for (const s of [2, 6, 10, 14]) addPerc(bar, s, 'hatOpen', { gain: 0.10, layer: 3, jitter: 0.008 });
    for (const s of [3, 7, 11, 15]) addPerc(bar, s, 'shakerAccent', { gain: 0.13, layer: 3 });

    /* ---- 水珠气泡彩蛋 ---- */
    if (bar === 4) addBloop(bar, 7, { gain: 0.09, layer: 2, pan: -0.36, freq: 900 });
    if (bar === 12) addBloop(bar, 13, { gain: 0.08, layer: 2, pan: 0.42, freq: 760 });
    if (bar === 20) addBloop(bar, 5, { gain: 0.09, layer: 2, pan: -0.26, freq: 1040 });
    if (bar === 23) addBloop(bar, 9, { gain: 0.07, layer: 2, pan: 0.3, freq: 880 });
  }

  /* ---- 第二遍循环起：C 段钢鼓叠长笛 + 循环前小黄鸭"嘎" ---- */
  for (let bar = 17; bar <= 24; bar++) {
    for (const [s, name] of MENU_MELODY[bar]) {
      addNote(bar, s, 'steelpan', noteToMidi(name), {
        gain: 0.16, layer: 2, send: 0.34, pan: 0.24, loopMin: 1, jitter: 0.014,
      });
    }
  }
  addDuck(24, 13.5, { gain: 0.18, layer: 1, pan: 0.38, loopMin: 1 });

  return b.finish();
}

const PLAN_CACHE = new Map();
function getPlan(mode) {
  const key = mode === 'menu' ? 'menu' : 'game';
  if (!PLAN_CACHE.has(key)) {
    PLAN_CACHE.set(key, key === 'menu' ? buildMenuPlan() : buildGamePlan());
  }
  return PLAN_CACHE.get(key);
}

/* ========================================================================== *
 * 6. 分层：intensity 0..1 → L1/L2/L3 增益（core 永远 1）
 * ========================================================================== */

/** 每层随 intensity 平滑开启：L1 主旋律 0.08→0.20 ｜ L2 律动加层 0.42→0.56 ｜ L3 高潮层 0.74→0.88 */
function layerTargets(intensity) {
  const i = clamp01(intensity);
  const ramp = (a, b) => clamp01((i - a) / (b - a));
  return [1, ramp(0.08, 0.2), ramp(0.42, 0.56), ramp(0.74, 0.88)];
}

/* ========================================================================== *
 * 7. 音频引擎工厂
 * ========================================================================== */

/**
 * 创建音频引擎。
 * @param {object} [opts]
 * @param {number} [opts.musicVolume=0.62] 音乐音量 0..1（可后续 setVolumes 覆盖）
 * @param {number} [opts.sfxVolume=0.80]   音效/喷水音量 0..1
 * @param {boolean} [opts.muted=false]     初始静音
 * @param {number} [opts.intensity=0.55]   初始激烈度 0..1（决定 L1/L2/L3 叠层）
 * @param {boolean} [opts.suspendOnPause=true] 暂停时是否 suspend AudioContext（默认 true，见 docs/AUDIO.md）
 * @param {boolean} [opts.prewarm=true]    unlock 时预热乐器缓冲（降低第一拍延迟）
 * @param {AudioContext|OfflineAudioContext} [opts.context] 注入 context（测试 / 离线渲染用）
 * @param {number} [opts.offlineDuration=8] 注入 OfflineAudioContext 时预排程时长（秒）
 */
export function createAudio(opts = {}) {
  opts = opts && typeof opts === 'object' ? opts : {};

  const opt = {
    musicVolume: clamp01(Number.isFinite(+opts.musicVolume) ? +opts.musicVolume : 0.7),
    sfxVolume: clamp01(Number.isFinite(+opts.sfxVolume) ? +opts.sfxVolume : 0.85),
    muted: !!opts.muted,
    intensity: clamp01(Number.isFinite(+opts.intensity) ? +opts.intensity : 0.55),
    suspendOnPause: opts.suspendOnPause !== false,
    prewarm: opts.prewarm !== false,
    // 0 = 自动取注入 OfflineAudioContext 的整段长度
    offlineDuration: Number.isFinite(+opts.offlineDuration) && +opts.offlineDuration > 0 ? +opts.offlineDuration : 0,
    context: opts.context || null,
  };

  /* ---- 状态 ---- */
  let ctx = null;
  let ownContext = false;
  let offline = false;
  let unlocked = false;
  let disposed = false;
  let paused = false;
  let muted = opt.muted;
  let intensity = opt.intensity;
  const volumes = { music: opt.musicVolume, sfx: opt.sfxVolume };

  let queuedMusicMode = null;
  let switchAfterPause = null;
  let switchTo = null;
  let switchTimer = null;
  let suspendTimer = null;
  let musicMode = null;
  let musicPlaying = false;
  let musicPlan = null;
  let musicStartTime = 0;
  let musicEventIndex = 0;
  let musicLoopIndex = 0;
  let musicPauseRef = 0;
  let schedulerTimer = null;
  let musicGen = 0;
  let offlineSched = null;

  let sprayOn = false;
  let sprayIntensity = 0.62;
  let sprayDropletTimer = null;
  let sprayGraph = null;

  let unlockPromise = null;

  const stats = {
    sfxPlayed: 0, lastSfx: null, musicEvents: 0,
    unlockMs: 0, assetMs: 0, prewarmMs: 0, firstNoteMs: 0,
  };

  /* ---- 节点 ---- */
  let masterInput = null, glueComp = null, masterGain = null, limiter = null, muteGain = null, outTap = null, analyser = null;
  let musicMix = null, trackGain = null, musicVolGain = null, musicVerbSend = null, musicConvolver = null, musicVerbReturn = null;
  let sfxMix = null, sfxVolGain = null, sfxVerbSend = null, sfxConvolver = null, sfxVerbReturn = null;
  let layerGains = [null, null, null, null];

  /* ---- 资产缓存 ---- */
  const assets = { perc: {}, noise: {}, spray: {}, ir: {} };
  const instCache = new Map();

  /* ---- 实时抓取（测试/调试用） ---- */
  let captureNode = null;
  let captureState = null;
  let lastCaptureStats = null;

  const SPRAY_BASE = 1.35;
  // 音乐总线校准：volumes.music=1 时 = 原始混音电平；默认 0.7 → 约 -17.5 dBFS RMS 的铺底
  const MUSIC_CAL = 0.62;
  // 音效相对电平校准（以离线渲染峰值/听感调过；见 docs/AUDIO.md 的电平表）
  const SFX_TRIM = {
    ui_click: 2.0, ui_hover: 2.8, countdown: 1.1, go: 0.9, hit: 3.8, pop: 2.5, pop_big: 1.55,
    steam: 1.4, explode: 1.05, puffer_fuse: 1.3, duck: 1.85, heart: 0.85, powerup: 0.9,
    dash: 1.65, hurt: 1.35, combo: 0.95, wave_ready: 0.95, wave_cast: 0.95, wave_sweep: 1.15,
    tick: 2.8, end_wave: 0.92, rank: 1.0, new_record: 1.0, banner: 0.85, crate: 1.35,
    shield_pop: 1.55, pause: 0.95, resume: 0.9,
  };

  /** 离线模式下的排程时长：优先 opts.offlineDuration，否则取注入 context 的整段长度。 */
  function offlineTotal() {
    if (!offline || !ctx) return 0.5;
    const byCtx = typeof ctx.length === 'number' && ctx.sampleRate ? ctx.length / ctx.sampleRate : 0;
    if (opt.offlineDuration > 0) return byCtx > 0 ? Math.min(opt.offlineDuration, byCtx) : opt.offlineDuration;
    return byCtx > 0 ? byCtx : 8;
  }

  /* ======================================================================== *
   * 7.1 小工具 / 节点连接
   * ======================================================================== */

  function rampParam(param, target, dur = 0.1) {
    if (!ctx || !param) return;
    const t = ctx.currentTime;
    try {
      if (offline) {
        param.cancelScheduledValues(t);
        param.setValueAtTime(target, t);
        return;
      }
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(t);
      else { param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); }
      param.linearRampToValueAtTime(target, t + Math.max(0.001, dur));
    } catch {
      try { param.value = target; } catch {}
    }
  }

  function applyPercEnv(param, when, { peak = 0.3, attack = 0.004, decay = 0.08, hold = 0 } = {}) {
    const a = Math.max(0.0008, attack);
    const p0 = Math.max(0.0001, peak);
    param.setValueAtTime(0.0001, when);
    param.linearRampToValueAtTime(p0, when + a);
    if (hold > 0) param.setValueAtTime(p0, when + a + hold);
    const dStart = when + a + hold;
    param.setTargetAtTime(0.0001, dStart, Math.max(0.006, decay));
    return dStart + Math.max(0.05, decay * 6) + 0.04;
  }

  function applySwellEnv(param, when, { peak = 0.3, attack = 0.2, hold = 0, release = 0.2 } = {}) {
    const a = Math.max(0.005, attack);
    const r = Math.max(0.01, release);
    const p0 = Math.max(0.0001, peak);
    param.setValueAtTime(0.0001, when);
    param.exponentialRampToValueAtTime(p0, when + a);
    param.setValueAtTime(p0, when + a + hold);
    param.exponentialRampToValueAtTime(0.0001, when + a + hold + r);
    return when + a + hold + r + 0.04;
  }

  function safeDisconnect(nodes) {
    for (const n of nodes) { try { if (n && n.disconnect) n.disconnect(); } catch {} }
  }

  /** 创建音效输出总线：out(音量) → pan → sfxMix；可选发送到混响。返回输入 gain 节点。 */
  function makeSfxOut(volume, pan, verb, trim = 1) {
    const out = ctx.createGain();
    out.gain.value = clamp(volume, 0, 2) * trim;
    let tail = out;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      out.connect(p);
      tail = p;
    }
    tail.connect(sfxMix);
    if (verb > 0) {
      const s = ctx.createGain();
      s.gain.value = verb;
      tail.connect(s);
      s.connect(sfxVerbSend);
    }
    return out;
  }

  /**
   * 单音振荡器（正弦/三角/锯齿…），支持滑音、指数衰减/膨胀包络、颤音。
   * 返回预计结束时间。
   */
  function playOsc(out, o = {}) {
    const when = o.when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    const f0 = Math.max(8, o.freq ?? 440);
    osc.frequency.setValueAtTime(f0, when);
    if (o.endFreq != null) {
      const gld = o.glide ?? 0.08;
      if (gld > 0) osc.frequency.exponentialRampToValueAtTime(Math.max(8, o.endFreq), when + gld);
      else osc.frequency.setValueAtTime(Math.max(8, o.endFreq), when);
    }
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    let end;
    if (o.swell) {
      end = applySwellEnv(g.gain, when, {
        peak: o.gain ?? 0.25, attack: o.swell.attack ?? 0.2, hold: o.swell.hold ?? 0, release: o.swell.release ?? 0.2,
      });
    } else {
      end = applyPercEnv(g.gain, when, {
        peak: o.gain ?? 0.25, attack: o.attack ?? 0.004, decay: o.decay ?? 0.08, hold: o.hold ?? 0,
      });
    }
    osc.connect(g);
    g.connect(out);
    osc.start(when);
    osc.stop(end + 0.04);
    let lfo = null, lg = null;
    if (o.vibrato) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = o.vibrato.rate ?? 6;
      lg = ctx.createGain();
      lg.gain.value = o.vibrato.depth ?? 15;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(when);
      lfo.stop(end + 0.04);
    }
    osc.onended = () => safeDisconnect([osc, g, lfo, lg]);
    return end;
  }

  /** 噪声片段：走 1..n 个 biquad（可扫频），带 perc/swell 包络。 */
  function playNoise(out, o = {}) {
    const when = o.when ?? ctx.currentTime;
    const dur = o.dur ?? 0.3;
    const kind = o.kind === 'pink' ? 'pink' : 'white';
    const buf = assets.noise[kind];
    if (!buf) return 0;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (o.rate) src.playbackRate.value = o.rate;
    const off = o.offset != null ? o.offset : Math.random() * Math.max(0.001, buf.duration - dur - 0.08);
    const nodes = [src];
    let node = src;
    const filters = o.filters || [{ type: 'bandpass', freq: 1800, q: 0.8 }];
    for (const f of filters) {
      const bq = ctx.createBiquadFilter();
      bq.type = f.type || 'bandpass';
      bq.Q.value = f.q ?? 0.8;
      const f0 = Math.max(20, f.freq ?? 1000);
      bq.frequency.setValueAtTime(f0, when);
      if (f.endFreq != null) {
        const gl = f.glide ?? dur * 0.8;
        bq.frequency.exponentialRampToValueAtTime(Math.max(20, f.endFreq), when + Math.max(0.01, gl));
      }
      node.connect(bq);
      node = bq;
      nodes.push(bq);
    }
    const g = ctx.createGain();
    nodes.push(g);
    let end;
    if (o.swell) {
      end = applySwellEnv(g.gain, when, {
        peak: o.gain ?? 0.25, attack: o.swell.attack ?? 0.2, hold: o.swell.hold ?? 0, release: o.swell.release ?? 0.2,
      });
    } else {
      end = applyPercEnv(g.gain, when, {
        peak: o.gain ?? 0.25, attack: o.attack ?? 0.004, decay: o.decay ?? 0.08, hold: o.hold ?? 0,
      });
    }
    node.connect(g);
    g.connect(out);
    src.start(when, off);
    src.stop(Math.max(when + dur, end) + 0.05);
    src.onended = () => safeDisconnect(nodes);
    return end;
  }

  /** 从缓存播放一个音色音符（可选 durSec 做 gate 包络）。 */
  function playNote(out, inst, midi, o = {}) {
    const when = o.when ?? ctx.currentTime;
    const gain = o.gain ?? 0.35;
    const rate = o.rate ?? 1;
    let buf;
    try { buf = getInstBuffer(inst, midi); } catch { return; }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    if (o.durSec != null) {
      const attack = o.attack ?? 0.006;
      const release = Math.max(0.02, o.release ?? 0.07);
      const holdStart = when + Math.max(attack + 0.01, o.durSec * 0.94);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(gain, when + attack);
      g.gain.setValueAtTime(gain, holdStart);
      g.gain.setTargetAtTime(0.0001, holdStart, Math.max(0.008, release / 3));
      src.connect(g);
      g.connect(out);
      src.start(when);
      src.stop(holdStart + release * 3 + 0.08);
    } else {
      g.gain.value = gain;
      src.connect(g);
      g.connect(out);
      src.start(when);
    }
    src.onended = () => safeDisconnect([src, g]);
  }

  /** 播放预渲染打击乐。 */
  function playPerc(out, inst, o = {}) {
    const when = o.when ?? ctx.currentTime;
    const buf = assets.perc[inst];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = o.gain ?? 0.3;
    src.connect(g);
    g.connect(out);
    src.start(when);
    src.onended = () => safeDisconnect([src, g]);
  }

  /**
   * 橡皮鸭"嘎嘎~"：锯齿波经鼻腔共振峰（~1.2kHz / ~2.6kHz）+ 38Hz 喉音 AM，
   * 两次"嘎"音高先上后下，尾部带橡皮玩具上挑 squeak。有梗但不过分尖。
   */
  function playQuack(out, when, pitch = 1, gainScale = 1) {
    const p = clamp(pitch, 0.5, 2.2);
    const pf = clamp(Math.pow(p, 0.6), 0.72, 1.75);
    const quacks = [
      { dt: 0.0, f: [520, 810, 635], g: 1.0, len: 0.19 },
      { dt: 0.115, f: [560, 870, 660], g: 0.8, len: 0.17 },
    ];
    for (const qk of quacks) {
      const t = when + qk.dt;
      const end = t + qk.len + 0.12;
      const saw = ctx.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.setValueAtTime(qk.f[0] * p, t);
      saw.frequency.exponentialRampToValueAtTime(qk.f[1] * p, t + 0.055);
      saw.frequency.exponentialRampToValueAtTime(qk.f[2] * p, t + qk.len * 0.92);
      const band1 = ctx.createBiquadFilter(); band1.type = 'bandpass'; band1.frequency.value = 1150 * pf; band1.Q.value = 2.3;
      const band2 = ctx.createBiquadFilter(); band2.type = 'bandpass'; band2.frequency.value = 2550 * pf; band2.Q.value = 3.0;
      const body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 4300; body.Q.value = 0.7;
      const g1 = ctx.createGain(); g1.gain.value = 0.85;
      const g2 = ctx.createGain(); g2.gain.value = 0.42;
      const g3 = ctx.createGain(); g3.gain.value = 0.55;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.3 * qk.g * gainScale, t + 0.012);
      env.gain.setValueAtTime(0.27 * qk.g * gainScale, t + 0.05);
      env.gain.setTargetAtTime(0.0001, t + 0.062, 0.05);
      const am = ctx.createGain(); am.gain.value = 0.82;
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 38;
      const lg = ctx.createGain(); lg.gain.value = 0.18;
      lfo.connect(lg); lg.connect(am.gain);
      saw.connect(band1); band1.connect(g1); g1.connect(env);
      saw.connect(band2); band2.connect(g2); g2.connect(env);
      saw.connect(body); body.connect(g3); g3.connect(env);
      env.connect(am); am.connect(out);
      saw.start(t); saw.stop(end);
      lfo.start(t); lfo.stop(end);
      saw.onended = () => safeDisconnect([saw, band1, band2, body, g1, g2, g3, env, am, lfo, lg]);
    }
    // 橡皮玩具尾音：上挑 squeak
    playOsc(out, { when: when + 0.30, type: 'triangle', freq: 980 * p, endFreq: 1500 * p, glide: 0.07, gain: 0.09 * gainScale, attack: 0.008, decay: 0.045 });
    playNoise(out, {
      when: when + 0.30, dur: 0.12, kind: 'white',
      filters: [{ type: 'bandpass', freq: 2900 * pf, q: 1.5 }, { type: 'lowpass', freq: 6500, q: 0.7 }],
      gain: 0.04 * gainScale, attack: 0.01, decay: 0.03,
    });
  }

  /* ======================================================================== *
   * 7.2 音效设计（28 个）
   * ======================================================================== */

  const SFX_VERB = {
    countdown: 0.12, go: 0.16, pop_big: 0.16, steam: 0.1, explode: 0.22,
    duck: 0.16, heart: 0.16, powerup: 0.2, hurt: 0.08, combo: 0.2,
    wave_ready: 0.22, wave_cast: 0.28, wave_sweep: 0.16, end_wave: 0.26,
    rank: 0.22, new_record: 0.24, banner: 0.12, crate: 0.12, shield_pop: 0.12,
    tick: 0.06, pause: 0.1, resume: 0.1,
  };
  const SFX_PAN_JITTER = { hit: 0.16, pop: 0.14, pop_big: 0.06, shield_pop: 0.1, crate: 0.08, tick: 0.05 };

  const SFX_DEFS = {
    /* 按钮：清脆气泡"啵"（上行 bloop + 微小气点） */
    ui_click(o) {
      const { when: t, p, out } = o;
      playOsc(out, { when: t, type: 'sine', freq: 560 * p, endFreq: 1180 * p, glide: 0.05, gain: 0.34, attack: 0.002, decay: 0.045 });
      playOsc(out, { when: t, type: 'sine', freq: 1120 * p, endFreq: 2360 * p, glide: 0.05, gain: 0.08, attack: 0.002, decay: 0.024 });
      playNoise(out, { when: t, dur: 0.03, filters: [{ type: 'bandpass', freq: 3600 * p, q: 1.2 }], gain: 0.06, attack: 0.001, decay: 0.008 });
    },

    /* 悬停：更轻更短的小气泡，高频收住不刺耳 */
    ui_hover(o) {
      const { when: t, p, out } = o;
      playOsc(out, { when: t, type: 'sine', freq: 880 * p, endFreq: 1420 * p, glide: 0.035, gain: 0.13, attack: 0.003, decay: 0.03 });
      playNoise(out, { when: t, dur: 0.02, filters: [{ type: 'bandpass', freq: 4200 * p, q: 1.4 }], gain: 0.022, attack: 0.002, decay: 0.006 });
    },

    /* 倒计时：短促木鱼 + 马林巴（默认 E5，可 pitch 做 3-2-1 递进）+ 上扬小水泡 */
    countdown(o) {
      const { when: t, p, out } = o;
      playPerc(out, 'woodblock', { when: t, gain: 0.22, rate: p });
      playNote(out, 'marimba', 76, { when: t, gain: 0.52, rate: p });
      playOsc(out, { when: t + 0.025, type: 'sine', freq: 520 * p, endFreq: 940 * p, glide: 0.07, gain: 0.1, attack: 0.006, decay: 0.045 });
    },

    /* 开始：钢鼓上行琶音 C-E-G-C + 水花 + 上扬 whoosh（"浪起来！"） */
    go(o) {
      const { when: t, p, out } = o;
      const arp = [[72, 0, 0.46], [76, 0.06, 0.46], [79, 0.12, 0.48], [84, 0.18, 0.62]];
      for (const [midi, dt, g] of arp) playNote(out, 'steelpan', midi, { when: t + dt, gain: g, rate: p });
      playNote(out, 'marimba', 72, { when: t + 0.18, gain: 0.3, rate: p });
      playNote(out, 'bell', 84, { when: t + 0.18, gain: 0.18, rate: p });
      playNoise(out, {
        when: t, dur: 0.55, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 800 * p, endFreq: 2800 * p, q: 0.7, glide: 0.28 }, { type: 'lowpass', freq: 6000, q: 0.7 }],
        gain: 0.16, attack: 0.08, decay: 0.16,
      });
      playOsc(out, { when: t + 0.3, type: 'sine', freq: 680 * p, endFreq: 1280 * p, glide: 0.09, gain: 0.11, attack: 0.005, decay: 0.07 });
    },

    /* 水柱命中：短促"啪嗤"水花 + 低 thump + 小水滴；随机音高/声像，可高频叠放 */
    hit(o) {
      const { when: t, p, out } = o;
      const q = p * (0.93 + Math.random() * 0.14);
      playNoise(out, {
        when: t, dur: 0.1,
        filters: [{ type: 'bandpass', freq: 1700 * q, endFreq: 1100 * q, q: 0.75, glide: 0.04 }, { type: 'lowpass', freq: 5200, q: 0.7 }],
        gain: 0.25, attack: 0.002, decay: 0.02,
      });
      playOsc(out, { when: t, type: 'sine', freq: 290 * q, endFreq: 150 * q, glide: 0.05, gain: 0.2, attack: 0.002, decay: 0.027 });
      playOsc(out, { when: t, type: 'sine', freq: 620 * q, endFreq: 900 * q, glide: 0.03, gain: 0.1, attack: 0.002, decay: 0.028 });
    },

    /* 小怪冲走：泡泡爆裂（上扬 bloop）+ 小水花 + 亮音；pitch 随连击升高（建议 comboPitch(combo)） */
    pop(o) {
      const { when: t, p, out } = o;
      const q = p * (0.95 + Math.random() * 0.1);
      playOsc(out, { when: t, type: 'sine', freq: 300 * q, endFreq: 720 * q, glide: 0.045, gain: 0.4, attack: 0.002, decay: 0.055, hold: 0.008 });
      playOsc(out, { when: t, type: 'triangle', freq: 600 * q, endFreq: 1440 * q, glide: 0.045, gain: 0.1, attack: 0.002, decay: 0.03 });
      playNoise(out, {
        when: t, dur: 0.13,
        filters: [{ type: 'bandpass', freq: 2300 * q, endFreq: 1500 * q, q: 0.9, glide: 0.05 }, { type: 'lowpass', freq: 6000, q: 0.7 }],
        gain: 0.18, attack: 0.002, decay: 0.03,
      });
      playNoise(out, { when: t + 0.012, dur: 0.1, filters: [{ type: 'highpass', freq: 3200, q: 0.7 }], gain: 0.04, attack: 0.004, decay: 0.025 });
    },

    /* 泥泥怪/沙雕王/大连击：大泡泡 + 低音 boom + 水花 + 尾随气泡 */
    pop_big(o) {
      const { when: t, p, out } = o;
      const q = p;
      playOsc(out, { when: t, type: 'sine', freq: 150 * q, endFreq: 58 * q, glide: 0.22, gain: 0.65, attack: 0.004, decay: 0.22 });
      playOsc(out, { when: t, type: 'sine', freq: 240 * q, endFreq: 560 * q, glide: 0.09, gain: 0.36, attack: 0.003, decay: 0.1, hold: 0.01 });
      playOsc(out, { when: t, type: 'triangle', freq: 480 * q, endFreq: 1120 * q, glide: 0.09, gain: 0.12, attack: 0.003, decay: 0.06 });
      playNoise(out, {
        when: t, dur: 0.55, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 1400 * q, endFreq: 700 * q, q: 0.6, glide: 0.22 }, { type: 'lowpass', freq: 4500, q: 0.7 }],
        gain: 0.34, attack: 0.004, decay: 0.13,
      });
      for (let i = 0; i < 4; i++) {
        playOsc(out, { when: t + 0.12 + i * 0.055, type: 'sine', freq: (360 + i * 90) * q, endFreq: (700 + i * 130) * q, glide: 0.04, gain: 0.1 - i * 0.015, attack: 0.003, decay: 0.045 });
      }
    },

    /* 火火怪熄灭：蒸汽"嘶——"，带状噪声 + 3 个呼吸脉冲，压住 7kHz 以上 */
    steam(o) {
      const { when: t, p, out } = o;
      const q = p;
      playNoise(out, {
        when: t, dur: 0.72,
        filters: [{ type: 'bandpass', freq: 3000 * q, endFreq: 2100 * q, q: 1.2, glide: 0.35 }, { type: 'lowpass', freq: 7200, q: 0.7 }],
        gain: 0.3, attack: 0.018, hold: 0.1, decay: 0.15,
      });
      playNoise(out, {
        when: t, dur: 0.6, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 1300 * q, q: 0.9 }],
        gain: 0.18, attack: 0.035, decay: 0.12,
      });
      for (let i = 0; i < 3; i++) {
        playNoise(out, {
          when: t + i * 0.07, dur: 0.16,
          filters: [{ type: 'bandpass', freq: 3800 * q, q: 1.4 }, { type: 'lowpass', freq: 7000, q: 0.7 }],
          gain: 0.11, attack: 0.012, decay: 0.032,
        });
      }
    },

    /* 河豚爆炸：大水量轰 + 低频 sub + 水花 + 余波气泡 */
    explode(o) {
      const { when: t, p, out } = o;
      const q = p;
      playOsc(out, { when: t, type: 'sine', freq: 110 * q, endFreq: 32 * q, glide: 0.42, gain: 0.72, attack: 0.004, decay: 0.3 });
      playNoise(out, { when: t, dur: 1.2, kind: 'pink', filters: [{ type: 'lowpass', freq: 900, q: 0.8 }], gain: 0.55, attack: 0.004, decay: 0.26 });
      playNoise(out, {
        when: t, dur: 1.0,
        filters: [{ type: 'bandpass', freq: 1800 * q, endFreq: 700 * q, q: 0.6, glide: 0.3 }, { type: 'lowpass', freq: 5000, q: 0.7 }],
        gain: 0.4, attack: 0.003, decay: 0.17,
      });
      playOsc(out, { when: t, type: 'triangle', freq: 160 * q, endFreq: 60 * q, glide: 0.15, gain: 0.25, attack: 0.004, decay: 0.18 });
      for (let i = 0; i < 5; i++) {
        playOsc(out, { when: t + 0.18 + i * 0.07, type: 'sine', freq: (220 + i * 40) * q, endFreq: (480 + i * 60) * q, glide: 0.05, gain: 0.07, attack: 0.003, decay: 0.05 });
      }
      playNoise(out, {
        when: t + 0.06, dur: 0.5,
        filters: [{ type: 'bandpass', freq: 2600 * q, q: 0.6 }, { type: 'highpass', freq: 1400, q: 0.7 }],
        gain: 0.13, attack: 0.012, decay: 0.11,
      });
    },

    /* 河豚引信：三连"嘀嘀嘀"，三角波为主 + 2 倍频，略上行加速 */
    puffer_fuse(o) {
      const { when: t, p, out } = o;
      const beeps = [[0, 940], [0.085, 1060], [0.16, 1210]];
      for (const [dt, f] of beeps) {
        const q = f * p;
        playOsc(out, { when: t + dt, type: 'triangle', freq: q, gain: 0.2, attack: 0.002, decay: 0.018, hold: 0.012 });
        playOsc(out, { when: t + dt, type: 'sine', freq: q * 2, gain: 0.07, attack: 0.002, decay: 0.014, hold: 0.01 });
        playNoise(out, { when: t + dt, dur: 0.03, filters: [{ type: 'bandpass', freq: 2600 * p, q: 1.2 }], gain: 0.035, attack: 0.001, decay: 0.006 });
      }
    },

    /* 小黄鸭：橡皮鸭"嘎嘎~"（重要有梗音） */
    duck(o) {
      const { when: t, p, out } = o;
      playQuack(out, t, p, 1.0);
      playOsc(out, { when: t + 0.02, type: 'sine', freq: 680 * p, endFreq: 1150 * p, glide: 0.05, gain: 0.06, attack: 0.003, decay: 0.035 });
    },

    /* 回血：温暖上行两音 E5→A5（马林巴 + 铃 + 暖 sine） */
    heart(o) {
      const { when: t, p, out } = o;
      playNote(out, 'marimba', 76, { when: t, gain: 0.42, rate: p });
      playNote(out, 'bell', 76, { when: t, gain: 0.17, rate: p });
      playOsc(out, { when: t, type: 'sine', freq: 330 * p, endFreq: 440 * p, glide: 0.16, gain: 0.1, attack: 0.02, decay: 0.12 });
      playNote(out, 'marimba', 81, { when: t + 0.13, gain: 0.44, rate: p });
      playNote(out, 'bell', 81, { when: t + 0.13, gain: 0.2, rate: p });
      playOsc(out, { when: t + 0.13, type: 'sine', freq: 440 * p, endFreq: 660 * p, glide: 0.16, gain: 0.08, attack: 0.02, decay: 0.14 });
      playOsc(out, { when: t + 0.15, type: 'sine', freq: 700 * p, endFreq: 1050 * p, glide: 0.06, gain: 0.06, attack: 0.004, decay: 0.04 });
    },

    /* 拾取道具：闪亮上行琶音（钢鼓 C-E-G-C-E + 铃 + 高频微光） */
    powerup(o) {
      const { when: t, p, out } = o;
      const arp = [[72, 0, 0.28], [76, 0.055, 0.28], [79, 0.11, 0.3], [84, 0.165, 0.36], [88, 0.225, 0.26]];
      for (const [midi, dt, g] of arp) playNote(out, 'steelpan', midi, { when: t + dt, gain: g, rate: p });
      playNote(out, 'bell', 84, { when: t + 0.11, gain: 0.16, rate: p });
      playNote(out, 'bell', 88, { when: t + 0.22, gain: 0.13, rate: p });
      playNoise(out, {
        when: t + 0.05, dur: 0.45,
        filters: [{ type: 'bandpass', freq: 5200, q: 0.8 }, { type: 'highpass', freq: 3500, q: 0.7 }],
        gain: 0.06, attack: 0.16, decay: 0.08,
      });
      playOsc(out, { when: t, type: 'sine', freq: 520 * p, endFreq: 1040 * p, glide: 0.22, gain: 0.09, attack: 0.02, decay: 0.1 });
    },

    /* 冲刺：短促水流 whoosh（上扫 + 下扫 + 低 whoomp） */
    dash(o) {
      const { when: t, p, out } = o;
      const q = p;
      playNoise(out, {
        when: t, dur: 0.35, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 500 * q, endFreq: 2300 * q, q: 0.7, glide: 0.14 }],
        gain: 0.26, attack: 0.045, decay: 0.075,
      });
      playNoise(out, {
        when: t + 0.02, dur: 0.35,
        filters: [{ type: 'bandpass', freq: 2500 * q, endFreq: 900 * q, q: 0.8, glide: 0.18 }, { type: 'lowpass', freq: 6500, q: 0.7 }],
        gain: 0.14, attack: 0.03, decay: 0.08,
      });
      playOsc(out, { when: t, type: 'sine', freq: 190 * q, endFreq: 90 * q, glide: 0.16, gain: 0.16, attack: 0.02, decay: 0.09 });
      playOsc(out, { when: t + 0.05, type: 'sine', freq: 620 * q, endFreq: 1300 * q, glide: 0.1, gain: 0.06, attack: 0.01, decay: 0.05 });
    },

    /* 受伤：闷响 + 下滑音 + 卡通 boing，不惨不刺 */
    hurt(o) {
      const { when: t, p, out } = o;
      const q = p;
      playOsc(out, { when: t, type: 'sine', freq: 190 * q, endFreq: 85 * q, glide: 0.18, gain: 0.42, attack: 0.004, decay: 0.12 });
      playNoise(out, { when: t, dur: 0.25, kind: 'pink', filters: [{ type: 'lowpass', freq: 700, q: 0.7 }], gain: 0.28, attack: 0.004, decay: 0.065 });
      playOsc(out, { when: t + 0.03, type: 'triangle', freq: 520 * q, endFreq: 300 * q, glide: 0.2, gain: 0.15, attack: 0.008, decay: 0.1, vibrato: { rate: 16, depth: 26 } });
      playOsc(out, { when: t + 0.03, type: 'sine', freq: 380 * q, endFreq: 700 * q, glide: 0.06, gain: 0.08, attack: 0.005, decay: 0.04 });
    },

    /* 连击里程碑：铃音 G-C-E 上行 + 马林巴/钢鼓 + 微光；建议 pitch 1.0→1.2 递进 */
    combo(o) {
      const { when: t, p, out } = o;
      playNote(out, 'bell', 79, { when: t, gain: 0.26, rate: p });
      playNote(out, 'bell', 84, { when: t + 0.065, gain: 0.28, rate: p });
      playNote(out, 'bell', 88, { when: t + 0.13, gain: 0.24, rate: p });
      playNote(out, 'marimba', 79, { when: t, gain: 0.3, rate: p });
      playNote(out, 'steelpan', 84, { when: t + 0.13, gain: 0.26, rate: p });
      playNoise(out, {
        when: t + 0.04, dur: 0.4,
        filters: [{ type: 'bandpass', freq: 5200, q: 0.9 }, { type: 'highpass', freq: 3600, q: 0.7 }],
        gain: 0.07, attack: 0.08, decay: 0.08,
      });
      playOsc(out, { when: t, type: 'sine', freq: 600 * p, endFreq: 1200 * p, glide: 0.18, gain: 0.07, attack: 0.02, decay: 0.08 });
    },

    /* 巨浪充能满：上行钢鼓琶音 + 铃 + 上升水汽 */
    wave_ready(o) {
      const { when: t, p, out } = o;
      const q = p;
      const arp = [[72, 0.0, 0.28], [76, 0.06, 0.28], [79, 0.12, 0.3], [84, 0.18, 0.38]];
      for (const [midi, dt, g] of arp) playNote(out, 'steelpan', midi, { when: t + dt, gain: g, rate: q });
      playNote(out, 'bell', 84, { when: t + 0.18, gain: 0.2, rate: q });
      playNote(out, 'bell', 88, { when: t + 0.26, gain: 0.16, rate: q });
      playNoise(out, {
        when: t, dur: 0.65, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 700 * q, endFreq: 3600 * q, q: 0.7, glide: 0.42 }],
        gain: 0.16, attack: 0.3, decay: 0.08,
      });
      playOsc(out, { when: t + 0.04, type: 'sine', freq: 500 * q, endFreq: 1500 * q, glide: 0.35, gain: 0.09, attack: 0.1, decay: 0.1 });
    },

    /* 释放超级巨浪：起浪上涌 → 拍下大 boom → 飞溅 → 钢鼓号角 + "woo-hoo" 欢呼 + 小黄鸭彩蛋 */
    wave_cast(o) {
      const { when: t, p, out } = o;
      const q = p;
      playNoise(out, {
        when: t, dur: 0.95, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 350 * q, endFreq: 2600 * q, q: 0.65, glide: 0.38 }],
        gain: 0.36, attack: 0.3, hold: 0.04, decay: 0.14,
      });
      playOsc(out, { when: t, type: 'sine', freq: 75 * q, endFreq: 130 * q, glide: 0.3, gain: 0.3, attack: 0.12, decay: 0.2 });
      playNoise(out, {
        when: t + 0.32, dur: 1.45,
        filters: [{ type: 'lowpass', freq: 2800, q: 0.7 }, { type: 'bandpass', freq: 1500 * q, endFreq: 500 * q, q: 0.55, glide: 0.6 }],
        gain: 0.56, attack: 0.012, decay: 0.3,
      });
      playOsc(out, { when: t + 0.32, type: 'sine', freq: 105 * q, endFreq: 38 * q, glide: 0.5, gain: 0.62, attack: 0.01, decay: 0.3 });
      playNoise(out, {
        when: t + 0.38, dur: 0.9, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 3200 * q, q: 0.7 }, { type: 'highpass', freq: 1800, q: 0.7 }],
        gain: 0.2, attack: 0.02, decay: 0.2,
      });
      const arp = [[72, 0.34, 0.32], [76, 0.4, 0.32], [79, 0.46, 0.34], [84, 0.52, 0.42], [88, 0.6, 0.28]];
      for (const [midi, dt, g] of arp) playNote(out, 'steelpan', midi, { when: t + dt, gain: g, rate: q });
      playNote(out, 'bell', 84, { when: t + 0.52, gain: 0.22, rate: q });
      playNote(out, 'bell', 88, { when: t + 0.6, gain: 0.18, rate: q });
      playOsc(out, { when: t + 0.42, type: 'sine', freq: 600 * q, endFreq: 1080 * q, glide: 0.16, gain: 0.11, attack: 0.03, decay: 0.08, vibrato: { rate: 7, depth: 28 } });
      playOsc(out, { when: t + 0.62, type: 'sine', freq: 920 * q, endFreq: 600 * q, glide: 0.2, gain: 0.07, attack: 0.04, decay: 0.1, vibrato: { rate: 7, depth: 22 } });
      // 彩蛋：浪里被冲走的小黄鸭
      playQuack(out, t + 0.5, 1.02 * p, 0.46);
    },

    /* 巨浪扫过/命中：中低频大水流 + 气泡（可与 wave_cast 连用） */
    wave_sweep(o) {
      const { when: t, p, out } = o;
      const q = p;
      playNoise(out, {
        when: t, dur: 1.25, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 1300 * q, endFreq: 380 * q, q: 0.55, glide: 0.7 }, { type: 'lowpass', freq: 3000, q: 0.7 }],
        gain: 0.48, attack: 0.08, hold: 0.1, decay: 0.24,
      });
      playOsc(out, { when: t, type: 'sine', freq: 92 * q, endFreq: 42 * q, glide: 0.5, gain: 0.36, attack: 0.06, decay: 0.28 });
      playNoise(out, {
        when: t + 0.08, dur: 0.8,
        filters: [{ type: 'bandpass', freq: 3500 * q, q: 0.8 }, { type: 'highpass', freq: 2200, q: 0.7 }],
        gain: 0.1, attack: 0.05, decay: 0.16,
      });
      for (let i = 0; i < 6; i++) {
        playOsc(out, { when: t + 0.15 + i * 0.08, type: 'sine', freq: (300 + i * 45) * q, endFreq: (620 + i * 70) * q, glide: 0.05, gain: 0.06, attack: 0.004, decay: 0.05 });
      }
    },

    /* 最后 10 秒倒数：木鱼 + 短促 940Hz 提示音，紧迫但不吵 */
    tick(o) {
      const { when: t, p, out } = o;
      playPerc(out, 'woodblock', { when: t, gain: 0.32, rate: p });
      playOsc(out, { when: t, type: 'sine', freq: 940 * p, endFreq: 840 * p, glide: 0.025, gain: 0.2, attack: 0.002, decay: 0.028 });
      playNoise(out, { when: t, dur: 0.03, filters: [{ type: 'bandpass', freq: 2600 * p, q: 1.4 }], gain: 0.04, attack: 0.001, decay: 0.006 });
    },

    /* 时间到谢幕巨浪：起浪 → 巨浪拍下收束 → 铜管号角 + 钢鼓 + 铃 + 气泡尾音 */
    end_wave(o) {
      const { when: t, p, out } = o;
      const q = p;
      playNoise(out, {
        when: t, dur: 1.05, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 300 * q, endFreq: 2400 * q, q: 0.65, glide: 0.5 }],
        gain: 0.33, attack: 0.42, hold: 0.05, decay: 0.16,
      });
      playOsc(out, { when: t, type: 'sine', freq: 70 * q, endFreq: 120 * q, glide: 0.45, gain: 0.26, attack: 0.2, decay: 0.2 });
      playOsc(out, { when: t + 0.48, type: 'sine', freq: 100 * q, endFreq: 34 * q, glide: 0.55, gain: 0.68, attack: 0.012, decay: 0.36 });
      playNoise(out, {
        when: t + 0.48, dur: 1.8,
        filters: [{ type: 'lowpass', freq: 2600, q: 0.7 }, { type: 'bandpass', freq: 1400 * q, endFreq: 420 * q, q: 0.6, glide: 0.8 }],
        gain: 0.5, attack: 0.014, decay: 0.36,
      });
      playNoise(out, {
        when: t + 0.52, dur: 1.0, kind: 'pink',
        filters: [{ type: 'bandpass', freq: 3300 * q, q: 0.7 }, { type: 'highpass', freq: 2000, q: 0.7 }],
        gain: 0.18, attack: 0.03, decay: 0.22,
      });
      for (const [dt, midi] of [[0, 60], [0, 67], [0.02, 72], [0.04, 76]]) {
        playNote(out, 'brass', midi, { when: t + 0.62 + dt, gain: 0.2, rate: q, durSec: 0.72, release: 0.1 });
      }
      const arp = [[72, 0.62, 0.3], [76, 0.68, 0.3], [79, 0.74, 0.32], [84, 0.8, 0.4], [88, 0.88, 0.28]];
      for (const [midi, dt, g] of arp) playNote(out, 'steelpan', midi, { when: t + dt, gain: g, rate: q });
      playNote(out, 'bell', 84, { when: t + 0.8, gain: 0.22, rate: q });
      playNote(out, 'bell', 88, { when: t + 0.88, gain: 0.18, rate: q });
      for (let i = 0; i < 5; i++) {
        playOsc(out, { when: t + 0.9 + i * 0.07, type: 'sine', freq: (300 + i * 60) * q, endFreq: (650 + i * 90) * q, glide: 0.05, gain: 0.07, attack: 0.004, decay: 0.05 });
      }
    },

    /* 结算评级：军鼓滚奏 + 落地 + 号角 fanfare + 钢鼓/铃/镲 */
    rank(o) {
      const { when: t, p, out } = o;
      const q = p;
      for (let i = 0; i < 8; i++) {
        playPerc(out, 'snare', { when: t + i * 0.045, gain: 0.1 + i * 0.028, rate: 0.96 + i * 0.012 });
      }
      playPerc(out, 'tomLo', { when: t + 0.36, gain: 0.4, rate: 1 });
      playPerc(out, 'crash', { when: t + 0.4, gain: 0.24, rate: 1 });
      const fan = [
        [0.38, [72, 76, 79], 0.22, 0.2],
        [0.52, [84], 0.26, 0.22],
        [0.64, [79, 84], 0.24, 0.2],
        [0.82, [72, 76, 79, 84], 0.5, 0.18],
      ];
      for (const [dt, midis, durSec, g] of fan) {
        for (const m of midis) playNote(out, 'brass', m, { when: t + dt, gain: g, rate: q, durSec, release: 0.09 });
      }
      playNote(out, 'steelpan', 84, { when: t + 0.52, gain: 0.28, rate: q });
      playNote(out, 'steelpan', 88, { when: t + 0.64, gain: 0.22, rate: q });
      playNote(out, 'bell', 84, { when: t + 0.82, gain: 0.22, rate: q });
      playNote(out, 'bell', 88, { when: t + 0.9, gain: 0.18, rate: q });
      playNoise(out, {
        when: t + 0.8, dur: 0.6,
        filters: [{ type: 'bandpass', freq: 5600, q: 0.8 }, { type: 'highpass', freq: 4000, q: 0.7 }],
        gain: 0.05, attack: 0.05, decay: 0.14,
      });
    },

    /* 新纪录：更亮更短的"ta-da"号角 + 铃琶音 + 彩带微光 + 镲 + 气泡 */
    new_record(o) {
      const { when: t, p, out } = o;
      const q = p;
      const fan = [
        [0.0, [72, 76, 79], 0.2, 0.22],
        [0.14, [84], 0.22, 0.24],
        [0.27, [79, 84], 0.22, 0.22],
        [0.43, [72, 76, 79, 84], 0.55, 0.2],
      ];
      for (const [dt, midis, durSec, g] of fan) {
        for (const m of midis) playNote(out, 'brass', m, { when: t + dt, gain: g, rate: q, durSec, release: 0.09 });
      }
      const bellArp = [[84, 0.14, 0.24], [88, 0.21, 0.22], [91, 0.28, 0.16]];
      for (const [midi, dt, g] of bellArp) playNote(out, 'bell', midi, { when: t + dt, gain: g, rate: q });
      playNote(out, 'steelpan', 84, { when: t + 0.43, gain: 0.32, rate: q });
      playNote(out, 'steelpan', 88, { when: t + 0.5, gain: 0.26, rate: q });
      playNote(out, 'steelpan', 91, { when: t + 0.57, gain: 0.2, rate: q });
      playNoise(out, {
        when: t + 0.1, dur: 0.9,
        filters: [{ type: 'bandpass', freq: 6200, q: 0.9 }, { type: 'highpass', freq: 4200, q: 0.7 }],
        gain: 0.07, attack: 0.12, decay: 0.2,
      });
      playPerc(out, 'crash', { when: t + 0.43, gain: 0.18, rate: 1 });
      for (let i = 0; i < 3; i++) {
        playOsc(out, { when: t + 0.44 + i * 0.05, type: 'sine', freq: (700 + i * 120) * q, endFreq: (1100 + i * 150) * q, glide: 0.05, gain: 0.08, attack: 0.004, decay: 0.04 });
      }
    },

    /* 事件横幅：轻快两音（马林巴 E5 → 钢鼓 A5）+ 小气泡 */
    banner(o) {
      const { when: t, p, out } = o;
      playNote(out, 'marimba', 76, { when: t, gain: 0.36, rate: p });
      playNote(out, 'steelpan', 81, { when: t + 0.085, gain: 0.3, rate: p });
      playNote(out, 'bell', 81, { when: t + 0.085, gain: 0.16, rate: p });
      playOsc(out, { when: t + 0.02, type: 'sine', freq: 600 * p, endFreq: 1000 * p, glide: 0.06, gain: 0.08, attack: 0.004, decay: 0.04 });
    },

    /* 沙堡被冲垮：沙子哗啦（颗粒噪声下扫）+ 塌陷 thud */
    crate(o) {
      const { when: t, p, out } = o;
      const q = p;
      playNoise(out, {
        when: t, dur: 1.0,
        filters: [{ type: 'bandpass', freq: 2100 * q, endFreq: 900 * q, q: 0.8, glide: 0.45 }, { type: 'highpass', freq: 500, q: 0.7 }, { type: 'lowpass', freq: 6000, q: 0.7 }],
        gain: 0.3, attack: 0.02, hold: 0.08, decay: 0.22,
      });
      for (let i = 0; i < 9; i++) {
        const dt = 0.03 + i * 0.055 + Math.random() * 0.025;
        playNoise(out, {
          when: t + dt, dur: 0.09,
          filters: [{ type: 'bandpass', freq: 1400 + Math.random() * 1500, q: 1.4 }],
          gain: 0.1 - i * 0.006, attack: 0.004, decay: 0.018,
        });
      }
      playOsc(out, { when: t + 0.02, type: 'sine', freq: 130 * q, endFreq: 62 * q, glide: 0.2, gain: 0.32, attack: 0.004, decay: 0.14 });
      playPerc(out, 'tomLo', { when: t, gain: 0.26, rate: 1.05 });
    },

    /* 护盾破：水泡破 + 湿润 glug + 小亮音 */
    shield_pop(o) {
      const { when: t, p, out } = o;
      const q = p;
      playOsc(out, { when: t, type: 'sine', freq: 260 * q, endFreq: 640 * q, glide: 0.07, gain: 0.42, attack: 0.003, decay: 0.07, hold: 0.01 });
      playOsc(out, { when: t, type: 'sine', freq: 520 * q, endFreq: 1280 * q, glide: 0.07, gain: 0.12, attack: 0.003, decay: 0.04 });
      playNoise(out, {
        when: t, dur: 0.25,
        filters: [{ type: 'bandpass', freq: 1600 * q, endFreq: 900 * q, q: 0.8, glide: 0.1 }, { type: 'lowpass', freq: 5500, q: 0.7 }],
        gain: 0.22, attack: 0.003, decay: 0.06,
      });
      playOsc(out, { when: t + 0.07, type: 'sine', freq: 320 * q, endFreq: 180 * q, glide: 0.08, gain: 0.18, attack: 0.01, decay: 0.07 });
      playOsc(out, { when: t + 0.02, type: 'sine', freq: 1700 * q, endFreq: 1200 * q, glide: 0.08, gain: 0.05, attack: 0.004, decay: 0.05 });
    },

    /* 暂停：轻下行两音 G5→C5（短促、不拖尾），避免 suspend 冻结长尾音 */
    pause(o) {
      const { when: t, p, out } = o;
      playNote(out, 'marimba', 79, { when: t, gain: 0.34, rate: p, durSec: 0.11, release: 0.05 });
      playOsc(out, { when: t, type: 'sine', freq: 790 * p, endFreq: 660 * p, glide: 0.09, gain: 0.05, attack: 0.004, decay: 0.05 });
      playNote(out, 'marimba', 72, { when: t + 0.1, gain: 0.34, rate: p, durSec: 0.16, release: 0.06 });
    },

    /* 继续：轻上行两音 C5→G5 + 铃 + 气泡 */
    resume(o) {
      const { when: t, p, out } = o;
      playNote(out, 'marimba', 72, { when: t, gain: 0.34, rate: p, durSec: 0.1, release: 0.05 });
      playNote(out, 'marimba', 79, { when: t + 0.09, gain: 0.36, rate: p, durSec: 0.18, release: 0.07 });
      playNote(out, 'bell', 84, { when: t + 0.13, gain: 0.17, rate: p });
      playOsc(out, { when: t + 0.05, type: 'sine', freq: 520 * p, endFreq: 980 * p, glide: 0.1, gain: 0.08, attack: 0.004, decay: 0.06 });
    },
  };

  /* ======================================================================== *
   * 7.3 资产预渲染 & 乐器缓存
   * ======================================================================== */

  function toAudioBuffer(channels, sr) {
    const len = channels[0].length;
    const buf = ctx.createBuffer(channels.length, len, sr);
    for (let c = 0; c < channels.length; c++) buf.copyToChannel(channels[c], c);
    return buf;
  }

  function renderAssets() {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const sr = ctx.sampleRate;

    // 鼓组 / 打击乐
    for (const name of Object.keys(PERC_RENDERERS)) {
      assets.perc[name] = toAudioBuffer([PERC_RENDERERS[name](sr)], sr);
    }
    // 单声道噪声源（音效用，随机偏移取段）
    const white = whiteNoise(Math.floor(4 * sr), mulberry32(0xA11CE));
    normalizePeak(white, 0.9);
    assets.noise.white = toAudioBuffer([white], sr);
    const pink = pinkNoiseArray(Math.floor(4 * sr), mulberry32(0xBEEF));
    filterArray(pink, sr, 'highpass', 60, 0.7);
    normalizePeak(pink, 0.9);
    assets.noise.pink = toAudioBuffer([pink], sr);
    // 喷水循环噪声（立体声，首尾等功率交叉淡化 → 无缝）
    assets.spray.pink = toAudioBuffer([makeLoopNoise(sr, 2.6, 'pink', 0x5A1), makeLoopNoise(sr, 2.6, 'pink', 0x5A2)], sr);
    assets.spray.white = toAudioBuffer([makeLoopNoise(sr, 2.6, 'white', 0x5A3), makeLoopNoise(sr, 2.6, 'white', 0x5A4)], sr);
    // 混响 IR
    assets.ir.music = toAudioBuffer(renderImpulse(sr, { seconds: 1.8, decay: 3.0, damp: 4200, seed: 0x1234, hp: 240 }), sr);
    assets.ir.sfx = toAudioBuffer(renderImpulse(sr, { seconds: 1.35, decay: 3.8, damp: 4600, seed: 0x5678, hp: 220 }), sr);

    stats.assetMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;
  }

  function getInstBuffer(inst, midi) {
    const key = inst + ':' + midi;
    let buf = instCache.get(key);
    if (buf) return buf;
    const renderer = INST_RENDERERS[inst];
    if (!renderer) throw new Error('unknown instrument: ' + inst);
    const sr = ctx.sampleRate;
    const data = renderer(sr, midi);
    buf = ctx.createBuffer(1, data.length, sr);
    buf.copyToChannel(data, 0);
    instCache.set(key, buf);
    return buf;
  }

  /** unlock 时预热两套曲子用到的音色（铜管较长，留给调度器按需渲染）。 */
  function prewarmNotes() {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const seen = new Set();
    for (const mode of ['game', 'menu']) {
      const plan = getPlan(mode);
      for (const [inst, midis] of Object.entries(plan.notes || {})) {
        if (inst === 'brass') continue;
        for (const midi of midis) {
          const key = inst + ':' + midi;
          if (seen.has(key)) continue;
          seen.add(key);
          getInstBuffer(inst, midi);
        }
      }
    }
    for (const [inst, midi] of [
      ['marimba', 72], ['marimba', 76], ['marimba', 79], ['marimba', 81],
      ['steelpan', 72], ['steelpan', 76], ['steelpan', 79], ['steelpan', 84], ['steelpan', 88],
      ['bell', 79], ['bell', 84], ['bell', 88], ['bell', 91],
    ]) {
      const key = inst + ':' + midi;
      if (seen.has(key)) continue;
      seen.add(key);
      getInstBuffer(inst, midi);
    }
    stats.prewarmMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;
  }

  /* ======================================================================== *
   * 7.4 总线图：层 → 曲目淡入淡出 → 音量 → 母带压缩/限幅 → 静音 → 输出
   * ======================================================================== */

  function buildGraph() {
    // 母带链：glue 压缩 → 0.88 → 安全限幅 → mute → out
    masterInput = ctx.createGain(); masterInput.gain.value = 1;
    glueComp = ctx.createDynamicsCompressor();
    glueComp.threshold.value = -16; glueComp.knee.value = 12; glueComp.ratio.value = 3; glueComp.attack.value = 0.006; glueComp.release.value = 0.18;
    masterGain = ctx.createGain(); masterGain.gain.value = 0.88;
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -2.5; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.0015; limiter.release.value = 0.09;
    muteGain = ctx.createGain(); muteGain.gain.value = muted ? 0 : 1;
    outTap = ctx.createGain(); outTap.gain.value = 1;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.55;
    analyser.minDecibels = -90;
    analyser.maxDecibels = -10;

    masterInput.connect(glueComp);
    glueComp.connect(masterGain);
    masterGain.connect(limiter);
    limiter.connect(muteGain);
    muteGain.connect(outTap);
    outTap.connect(ctx.destination);
    outTap.connect(analyser);

    // 音乐总线：4 条层 → musicMix → trackGain → musicVol → masterInput
    musicMix = ctx.createGain(); musicMix.gain.value = 1;
    trackGain = ctx.createGain(); trackGain.gain.value = 0.0001;
    musicVolGain = ctx.createGain(); musicVolGain.gain.value = volumes.music * MUSIC_CAL;
    const targets = layerTargets(intensity);
    layerGains = [0, 1, 2, 3].map((l) => {
      const g = ctx.createGain();
      g.gain.value = l === 0 ? 1 : targets[l];
      g.connect(musicMix);
      return g;
    });
    musicMix.connect(trackGain);
    trackGain.connect(musicVolGain);
    musicVolGain.connect(masterInput);
    // 音乐混响发送（高通清底，避免糊）
    musicVerbSend = ctx.createGain(); musicVerbSend.gain.value = 1;
    musicConvolver = ctx.createConvolver();
    musicConvolver.normalize = true;
    musicConvolver.buffer = assets.ir.music;
    musicVerbReturn = ctx.createGain(); musicVerbReturn.gain.value = 1.0;
    const mVerbHp = ctx.createBiquadFilter(); mVerbHp.type = 'highpass'; mVerbHp.frequency.value = 260; mVerbHp.Q.value = 0.7;
    musicVerbSend.connect(mVerbHp);
    mVerbHp.connect(musicConvolver);
    musicConvolver.connect(musicVerbReturn);
    musicVerbReturn.connect(trackGain); // 湿声也跟随暂停/换曲淡出

    // 音效总线：sfxMix → sfxVol → masterInput；混响返回到 sfxVol（受音效音量控制）
    sfxMix = ctx.createGain(); sfxMix.gain.value = 1;
    sfxVolGain = ctx.createGain(); sfxVolGain.gain.value = volumes.sfx;
    sfxMix.connect(sfxVolGain);
    sfxVolGain.connect(masterInput);
    sfxVerbSend = ctx.createGain(); sfxVerbSend.gain.value = 1;
    sfxConvolver = ctx.createConvolver();
    sfxConvolver.normalize = true;
    sfxConvolver.buffer = assets.ir.sfx;
    sfxVerbReturn = ctx.createGain(); sfxVerbReturn.gain.value = 0.9;
    const sVerbHp = ctx.createBiquadFilter(); sVerbHp.type = 'highpass'; sVerbHp.frequency.value = 200; sVerbHp.Q.value = 0.7;
    sfxVerbSend.connect(sVerbHp);
    sVerbHp.connect(sfxConvolver);
    sfxConvolver.connect(sfxVerbReturn);
    sfxVerbReturn.connect(sfxVolGain);
  }

  /* ======================================================================== *
   * 7.5 喷水循环：多段噪声 + 咕噜共振 + 脉动 + 随机水滴/颗粒
   * ======================================================================== */

  function sprayTarget() {
    return SPRAY_BASE * (0.82 + 0.36 * clamp01(sprayIntensity));
  }

  function rampSprayTo(target, dur = 0.1) {
    if (!ctx || !sprayGraph) return;
    if (offline) {
      const t = ctx.currentTime;
      try { sprayGraph.bus.gain.cancelScheduledValues(t); sprayGraph.bus.gain.setValueAtTime(target, t); } catch {}
      return;
    }
    rampParam(sprayGraph.bus.gain, target, dur);
  }

  function ensureSprayGraph() {
    if (sprayGraph || !ctx || !sfxMix || !assets.spray.pink) return;
    const sp = {};
    sp.bus = ctx.createGain(); sp.bus.gain.value = 0.0001; sp.bus.connect(sfxMix);
    sp.mix = ctx.createGain(); sp.mix.gain.value = 0.9; sp.mix.connect(sp.bus);
    sp.chug = ctx.createGain(); sp.chug.gain.value = 0.86; sp.chug.connect(sp.mix);

    sp.pinkSrc = ctx.createBufferSource(); sp.pinkSrc.buffer = assets.spray.pink; sp.pinkSrc.loop = true;
    sp.whiteSrc = ctx.createBufferSource(); sp.whiteSrc.buffer = assets.spray.white; sp.whiteSrc.loop = true;

    const mkBand = (src, type, freq, q, gain) => {
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain;
      src.connect(f); f.connect(g); g.connect(sp.chug);
      return { filter: f, gain: g };
    };
    // 水流主体：低频"水柱" + 中频"水流" + 高频"喷口嘶声" + 共振"咕噜" + 低频压力
    sp.low = mkBand(sp.pinkSrc, 'lowpass', 170, 0.9, 0.6);
    sp.body = mkBand(sp.pinkSrc, 'bandpass', 420, 0.9, 1.0);
    sp.mid = mkBand(sp.pinkSrc, 'bandpass', 1150, 0.8, 0.68);
    sp.hiss = mkBand(sp.whiteSrc, 'bandpass', 3600, 0.95, 0.2);
    sp.gurgle = mkBand(sp.whiteSrc, 'bandpass', 680, 3.2, 0.4);

    // 7Hz 左右的"压力脉动"（喷水不是一条直线，而是一股一股的）
    sp.chugLfo = ctx.createOscillator(); sp.chugLfo.frequency.value = 6.2;
    sp.chugLfoGain = ctx.createGain(); sp.chugLfoGain.gain.value = 0.13;
    sp.chugLfo.connect(sp.chugLfoGain); sp.chugLfoGain.connect(sp.chug.gain);
    // 咕噜共振频率慢扫（1.25Hz ±190Hz）
    sp.gurgleLfo = ctx.createOscillator(); sp.gurgleLfo.frequency.value = 1.25;
    sp.gurgleLfoGain = ctx.createGain(); sp.gurgleLfoGain.gain.value = 190;
    sp.gurgleLfo.connect(sp.gurgleLfoGain); sp.gurgleLfoGain.connect(sp.gurgle.filter.frequency);
    // 嘶声层轻微呼吸
    sp.slowLfo = ctx.createOscillator(); sp.slowLfo.frequency.value = 0.65;
    sp.slowLfoGain = ctx.createGain(); sp.slowLfoGain.gain.value = 0.055;
    sp.slowLfo.connect(sp.slowLfoGain); sp.slowLfoGain.connect(sp.hiss.gain);

    const t = ctx.currentTime;
    try {
      sp.pinkSrc.start(t, 0.37);
      sp.whiteSrc.start(t, 1.13);
      sp.chugLfo.start(t);
      sp.gurgleLfo.start(t);
      sp.slowLfo.start(t);
    } catch {}
    sprayGraph = sp;
    updateSprayParams(0);
  }

  function updateSprayParams(ramp = 0.08) {
    if (!sprayGraph || !ctx) return;
    const i = clamp01(sprayIntensity);
    const t = ctx.currentTime;
    const set = (param, v) => {
      if (!param) return;
      try {
        if (offline) { param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
        else param.setTargetAtTime(v, t, Math.max(0.015, ramp));
      } catch {}
    };
    set(sprayGraph.hiss.gain.gain, 0.1 + 0.24 * i);
    set(sprayGraph.gurgle.gain.gain, 0.32 + 0.2 * i);
    set(sprayGraph.gurgleLfo.frequency, 1.0 + 0.7 * i);
    set(sprayGraph.chugLfo.frequency, 5.8 + 2.4 * i);
    set(sprayGraph.chugLfoGain.gain, 0.1 + 0.08 * i);
    set(sprayGraph.body.gain.gain, 0.82 + 0.22 * i);
    set(sprayGraph.low.gain.gain, 0.52 + 0.14 * i);
  }

  function sprayOnset() {
    if (!ctx || !sfxMix) return;
    const t = ctx.currentTime + 0.004;
    const k = 0.75 + 0.45 * sprayIntensity;
    playNoise(sfxMix, {
      when: t, dur: 0.2,
      filters: [{ type: 'bandpass', freq: 900, endFreq: 2600, q: 0.7, glide: 0.1 }, { type: 'lowpass', freq: 6000, q: 0.7 }],
      gain: 0.11 * k, attack: 0.012, decay: 0.045,
    });
    playOsc(sfxMix, { when: t, type: 'sine', freq: 420, endFreq: 760, glide: 0.07, gain: 0.07 * k, attack: 0.004, decay: 0.04 });
  }

  /** 一颗随机水滴/水珠：60% 上滑小气泡，40% 短促水珠噪声。 */
  function playDroplet(when, level) {
    if (!ctx || !sprayGraph) return;
    const i = clamp01(level);
    const t = when;
    const pan = (Math.random() * 2 - 1) * 0.55;
    if (Math.random() < 0.64) {
      const f = 480 + Math.random() * 900;
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * (1.35 + Math.random() * 0.6), t + 0.03 + Math.random() * 0.02);
      const g = ctx.createGain();
      const peak = (0.035 + Math.random() * 0.035) * (0.7 + 0.6 * i);
      const decay = 0.012 + Math.random() * 0.016;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.003);
      g.gain.setTargetAtTime(0.0001, t + 0.004, decay);
      o.connect(g);
      let clean = [o, g];
      if (ctx.createStereoPanner) {
        const pn = ctx.createStereoPanner(); pn.pan.value = pan;
        g.connect(pn); pn.connect(sprayGraph.bus);
        clean.push(pn);
      } else g.connect(sprayGraph.bus);
      o.start(t); o.stop(t + 0.09);
      o.onended = () => safeDisconnect(clean);
    } else {
      playNoise(sprayGraph.bus, {
        when: t, dur: 0.06,
        filters: [{ type: 'bandpass', freq: 2400 + Math.random() * 2000, q: 1.5 }, { type: 'highpass', freq: 1400, q: 0.7 }],
        gain: (0.018 + Math.random() * 0.02) * (0.7 + 0.5 * i), attack: 0.003, decay: 0.012,
      });
    }
  }

  function startSprayDropletTimer() {
    if (sprayDropletTimer || offline || !ctx) return;
    sprayDropletTimer = setInterval(() => {
      if (!sprayOn || paused || disposed || !unlocked || !ctx) return;
      if (ctx.state !== 'running') return;
      if (Math.random() < 0.6 + 0.32 * sprayIntensity) playDroplet(ctx.currentTime + 0.005, sprayIntensity);
      if (sprayIntensity > 0.65 && Math.random() < 0.45) playDroplet(ctx.currentTime + 0.05 + Math.random() * 0.02, sprayIntensity);
    }, 85);
  }

  function stopSprayDropletTimer() {
    if (sprayDropletTimer) { clearInterval(sprayDropletTimer); sprayDropletTimer = null; }
  }

  function scheduleOfflineDroplets() {
    if (!offline || !ctx || !sprayGraph) return;
    const dur = offlineTotal();
    const rng = mulberry32(0x5FA7);
    let t = 0.12;
    let guard = 0;
    while (t < dur && guard++ < 2000) {
      playDroplet(t, sprayIntensity);
      t += 0.08 + rng() * 0.1;
    }
  }

  function startSpray() {
    if (disposed || sprayOn) return;
    sprayOn = true;
    if (!unlocked || !ctx) return;
    ensureSprayGraph();
    if (offline) {
      rampSprayTo(sprayTarget(), 0.05);
      sprayOnset();
      scheduleOfflineDroplets();
      return;
    }
    if (paused) return; // 恢复时再起
    rampSprayTo(sprayTarget(), 0.1);
    startSprayDropletTimer();
    sprayOnset();
  }

  function stopSpray() {
    sprayOn = false;
    stopSprayDropletTimer();
    if (!ctx || !sprayGraph) return;
    rampSprayTo(0, 0.13);
  }

  function setSprayIntensity(x) {
    const v = +x;
    if (Number.isFinite(v)) sprayIntensity = clamp01(v);
    if (ctx && sprayGraph) {
      updateSprayParams(0.08);
      if (sprayOn && !paused) rampSprayTo(sprayTarget(), 0.12);
    }
  }

  /* ======================================================================== *
   * 7.6 音乐调度（lookahead 无缝循环 + 离线整段预排程）
   * ======================================================================== */

  const LOOKAHEAD = 0.28;
  const SCHED_INTERVAL = 40;

  function shouldPlayEvent(ev, loop) {
    if (ev.loopMin != null && loop < ev.loopMin) return false;
    if (ev.loopParity === 'odd' && loop % 2 === 0) return false;
    if (ev.loopParity === 'even' && loop % 2 === 1) return false;
    return true;
  }

  function layerEnabled(layer) {
    if (!layer) return true;
    return layerTargets(intensity)[layer] > 0.001;
  }

  function cleanupOnEnded(src, nodes) {
    src.onended = () => safeDisconnect([src, ...nodes]);
  }

  /** 把事件输出接到对应 layer，并处理 pan / 混响发送；返回需回收的额外节点。 */
  function musicOut(gainNode, { pan = 0, layer = 0, send = 0 } = {}) {
    let tail = gainNode;
    const extras = [];
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      tail.connect(p);
      tail = p;
      extras.push(p);
    }
    const lg = layerGains[clamp(layer | 0, 0, 3)] || layerGains[0];
    tail.connect(lg);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      tail.connect(s);
      s.connect(musicVerbSend);
      extras.push(s);
    }
    return extras;
  }

  function scheduleMusicNote(ev, when) {
    const beatSec = musicPlan ? musicPlan.beatSec : 60 / 126;
    let buf;
    try { buf = getInstBuffer(ev.inst, ev.midi); } catch { return; }
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = ev.rate || 1;
    const g = ctx.createGain();
    let stopAt = null;
    const attack = ev.inst === 'flute' ? 0.025 : ev.inst === 'bass' ? 0.005 : 0.006;
    if (ev.durBeats != null) {
      const durSec = ev.durBeats * beatSec;
      const rel = Math.max(0.02, ev.release ?? 0.07);
      const holdStart = when + Math.max(attack + 0.008, durSec * 0.94);
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(ev.gain, when + attack);
      g.gain.setValueAtTime(ev.gain, holdStart);
      g.gain.setTargetAtTime(0.0001, holdStart, Math.max(0.008, rel / 3));
      stopAt = holdStart + rel * 3 + 0.08;
    } else {
      g.gain.value = ev.gain;
    }
    src.connect(g);
    const extras = musicOut(g, { pan: ev.pan, layer: ev.layer, send: ev.send });
    src.start(when);
    if (stopAt != null) src.stop(stopAt);
    cleanupOnEnded(src, [g, ...extras]);
  }

  function scheduleMusicPerc(ev, when) {
    const buf = assets.perc[ev.inst];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = ev.rate || 1;
    const g = ctx.createGain();
    g.gain.value = ev.gain;
    src.connect(g);
    const extras = musicOut(g, { pan: ev.pan, layer: ev.layer, send: ev.send || 0 });
    src.start(when);
    cleanupOnEnded(src, [g, ...extras]);
  }

  /** 音乐里的水滴气泡（与 ui_click 同族但更轻，带混响）。 */
  function scheduleMusicBloop(ev, when) {
    const g = ctx.createGain();
    g.gain.value = 1;
    const extras = musicOut(g, { pan: ev.pan, layer: ev.layer, send: ev.send || 0 });
    const f = ev.freq || 820;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, when);
    o.frequency.exponentialRampToValueAtTime(f * 1.9, when + 0.055);
    const og = ctx.createGain();
    const peak = Math.max(0.01, ev.gain);
    og.gain.setValueAtTime(0.0001, when);
    og.gain.linearRampToValueAtTime(peak, when + 0.003);
    og.gain.setTargetAtTime(0.0001, when + 0.006, 0.02);
    o.connect(og);
    og.connect(g);
    o.start(when);
    o.stop(when + 0.14);
    cleanupOnEnded(o, [og, g, ...extras]);

    const src = ctx.createBufferSource();
    src.buffer = assets.noise.white;
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass'; nf.frequency.value = f * 4; nf.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, when);
    ng.gain.linearRampToValueAtTime(peak * 0.22, when + 0.002);
    ng.gain.setTargetAtTime(0.0001, when + 0.003, 0.008);
    src.connect(nf); nf.connect(ng); ng.connect(g);
    src.start(when, Math.random() * 3);
    src.stop(when + 0.06);
    cleanupOnEnded(src, [nf, ng]);
  }

  /** 音乐里的小黄鸭彩蛋（菜单第二遍循环末尾）。 */
  function scheduleMusicDuck(ev, when) {
    const g = ctx.createGain();
    g.gain.value = 1;
    musicOut(g, { pan: ev.pan, layer: ev.layer, send: 0.18 });
    playQuack(g, when, 1, ev.gain);
    if (!offline) setTimeout(() => { try { g.disconnect(); } catch {} }, 900);
  }

  function scheduleMusicEvent(ev, when) {
    if (!ctx) return;
    try {
      if (ev.kind === 'note') scheduleMusicNote(ev, when);
      else if (ev.kind === 'perc') scheduleMusicPerc(ev, when);
      else if (ev.kind === 'bloop') scheduleMusicBloop(ev, when);
      else if (ev.kind === 'duck') scheduleMusicDuck(ev, when);
    } catch {}
  }

  function stopScheduler() {
    if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
  }

  function startScheduler() {
    stopScheduler();
    if (offline || paused || disposed || !ctx || !musicMode || !musicPlan) return;
    schedulerTimer = setInterval(scheduleTick, SCHED_INTERVAL);
    scheduleTick();
  }

  function scheduleTick() {
    if (!ctx || !musicMode || !musicPlan || paused || disposed || offline) return;
    const now = ctx.currentTime;
    const horizon = now + LOOKAHEAD;
    let guard = 0;
    while (guard++ < 12000) {
      if (!musicPlan.events.length) break;
      if (musicEventIndex >= musicPlan.events.length) {
        musicEventIndex = 0;
        musicLoopIndex++;
      }
      const ev = musicPlan.events[musicEventIndex];
      const when = musicStartTime + musicLoopIndex * musicPlan.loopSeconds + ev.beat * musicPlan.beatSec + ev.offsetSec;
      if (when > horizon) break;
      if (shouldPlayEvent(ev, musicLoopIndex) && layerEnabled(ev.layer)) {
        if (when >= now - 0.12) {
          const w = Math.max(when, now + 0.004);
          scheduleMusicEvent(ev, w);
          stats.musicEvents++;
        }
      }
      musicEventIndex++;
    }
  }

  /**
   * 离线模式：与实时调度器共用同一事件表，但用 OfflineAudioContext.suspend() 分块排程
   * （每 ~0.8s 唤醒一次排下一段）。这样离线渲染时图里同时存在的节点数与实时接近，
   * 2 分钟离线渲染只需几秒，也让离线验证更贴近真实运行时行为。
   */
  function scheduleOfflineWindow(until) {
    if (!offline || !ctx || !musicPlan || !offlineSched) return;
    const { plan, dur } = offlineSched;
    const start = 0.02;
    let guard = 0;
    while (guard++ < 30000) {
      if (offlineSched.index >= plan.events.length) { offlineSched.loop++; offlineSched.index = 0; }
      if (start + offlineSched.loop * plan.loopSeconds >= dur) { offlineSched.done = true; break; }
      const ev = plan.events[offlineSched.index];
      const when = start + offlineSched.loop * plan.loopSeconds + ev.beat * plan.beatSec + ev.offsetSec;
      if (when >= until) break;
      if (when >= 0.002 && when <= dur && shouldPlayEvent(ev, offlineSched.loop) && layerEnabled(ev.layer)) {
        scheduleMusicEvent(ev, when);
        stats.musicEvents++;
      }
      offlineSched.index++;
    }
  }

  function beginOfflineSchedule() {
    if (!offline || !ctx || !musicPlan) return;
    const plan = musicPlan;
    const dur = offlineTotal();
    const start = 0.02;
    musicStartTime = start;
    offlineSched = { plan, dur, loop: 0, index: 0, done: false };
    scheduleOfflineWindow(Math.min(dur, 0.85));
    let next = 0.75;
    const step = () => {
      if (!offlineSched || offlineSched.done || disposed || !musicPlan) return;
      if (next >= dur - 0.05) { offlineSched.done = true; return; }
      const t = next;
      next += 0.8;
      let suspended;
      try { suspended = ctx.suspend(t); } catch { return; }
      if (!suspended || !suspended.then) return;
      suspended.then(() => {
        if (disposed || !musicPlan || !offlineSched) { try { ctx.resume(); } catch {} return; }
        scheduleOfflineWindow(Math.min(dur, t + 1.0));
        step();
        try { ctx.resume(); } catch {}
      }).catch(() => {});
    };
    step();
  }

  function fadeTrackTo(target, dur = 0.25) {
    if (!trackGain || !ctx) return;
    rampParam(trackGain.gain, target, dur);
  }

  function applyLayerTargets(dur = 0.28) {
    if (!ctx || !layerGains[0]) return;
    const targets = layerTargets(intensity);
    for (let l = 1; l < 4; l++) {
      const node = layerGains[l];
      if (!node) continue;
      if (offline || !unlocked) {
        const t = ctx.currentTime;
        try { node.gain.cancelScheduledValues(t); node.gain.setValueAtTime(targets[l], t); } catch {}
      } else {
        rampParam(node.gain, targets[l], dur);
      }
    }
  }

  function beginTrack(mode) {
    stopScheduler();
    const plan = getPlan(mode);
    musicMode = mode;
    musicPlan = plan;
    musicPlaying = true;
    switchTo = null;
    switchAfterPause = null;
    musicEventIndex = 0;
    musicLoopIndex = 0;
    musicStartTime = ctx.currentTime + (offline ? 0.02 : 0.16);
    const t = ctx.currentTime;
    if (trackGain) {
      if (offline) {
        try {
          trackGain.gain.cancelScheduledValues(t);
          trackGain.gain.setValueAtTime(0.0001, t);
          trackGain.gain.linearRampToValueAtTime(1, t + 0.03);
        } catch {}
      } else if (paused) {
        try { trackGain.gain.cancelScheduledValues(t); trackGain.gain.setValueAtTime(0, t); } catch {}
      } else {
        rampParam(trackGain.gain, 1, 0.34);
      }
    }
    applyLayerTargets(0.28);
    if (offline) beginOfflineSchedule();
    else if (!paused) startScheduler();
  }

  function startMusic(mode = 'game') {
    if (mode !== 'menu' && mode !== 'game') mode = 'game';
    if (disposed) return;
    if (!unlocked || !ctx) { queuedMusicMode = mode; return; }
    if (offline) {
      if (musicMode === mode && musicPlaying) return;
      beginTrack(mode);
      return;
    }
    if (paused) {
      if (musicPlaying) {
        if (musicMode === mode) switchAfterPause = null;
        else switchAfterPause = mode;
      } else {
        queuedMusicMode = mode;
      }
      return;
    }
    if (musicMode === mode && musicPlaying && !switchTo && !switchAfterPause) return;
    if (switchTimer) {
      if (mode === musicMode) {
        // 取消切换，恢复旧曲
        clearTimeout(switchTimer); switchTimer = null; switchTo = null; musicGen++;
        rampParam(trackGain.gain, 1, 0.2);
        startScheduler();
        return;
      }
      switchTo = mode;
      return;
    }
    if (musicMode && musicPlaying && musicMode !== mode) {
      // 淡出旧曲 → 新曲延迟接入（旧曲 lookahead 内剩余事件在 gain≈0 时播完）
      switchTo = mode;
      stopScheduler();
      fadeTrackTo(0, 0.16);
      const gen = ++musicGen;
      switchTimer = setTimeout(() => {
        switchTimer = null;
        if (gen !== musicGen || disposed || !unlocked || !ctx) return;
        if (paused) { switchAfterPause = switchTo || mode; switchTo = null; return; }
        const target = switchTo || mode;
        switchTo = null;
        beginTrack(target);
      }, 230);
      return;
    }
    queuedMusicMode = null;
    beginTrack(mode);
  }

  function stopMusic(fadeMs = 300) {
    if (disposed) return;
    queuedMusicMode = null;
    switchAfterPause = null;
    switchTo = null;
    if (switchTimer) { clearTimeout(switchTimer); switchTimer = null; }
    musicGen++;
    musicPlaying = false;
    if (!ctx) { musicMode = null; musicPlan = null; return; }
    stopScheduler();
    musicMode = null;
    musicPlan = null;
    const fade = Math.max(0.02, Math.min(3, (Number.isFinite(+fadeMs) ? +fadeMs : 300) / 1000));
    fadeTrackTo(0, fade);
  }

  function setIntensity(level) {
    const v = +level;
    if (Number.isFinite(v)) intensity = clamp01(v);
    applyLayerTargets(0.28);
  }

  /* ======================================================================== *
   * 7.7 暂停 / 静音 / 音量
   * ======================================================================== */

  function cancelSuspendTimer() {
    if (suspendTimer) { clearTimeout(suspendTimer); suspendTimer = null; }
  }

  function scheduleSuspendTimer() {
    if (offline || !opt.suspendOnPause || !ctx) return;
    cancelSuspendTimer();
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (!paused || disposed || !unlocked || !ctx || offline) return;
      if (ctx.state !== 'running') return;
      musicPauseRef = ctx.currentTime;
      try {
        const p = ctx.suspend();
        if (p && p.catch) p.catch(() => {});
      } catch {}
    }, 280);
  }

  function setPaused(next) {
    const v = !!next;
    if (paused === v) return;
    paused = v;
    if (disposed || !ctx || !unlocked) return;
    if (offline) {
      if (paused) {
        if (musicMode) fadeTrackTo(0, 0.05);
        if (sprayGraph) rampSprayTo(0, 0.05);
      } else {
        if (musicMode) fadeTrackTo(1, 0.06);
        if (sprayOn && sprayGraph) rampSprayTo(sprayTarget(), 0.06);
      }
      return;
    }
    if (paused) {
      // 切换中暂停：记住目标，恢复时直接起新曲
      if (switchTimer) {
        clearTimeout(switchTimer); switchTimer = null; musicGen++;
        if (switchTo) { switchAfterPause = switchTo; switchTo = null; }
      }
      musicPauseRef = ctx.currentTime;
      if (musicMode && musicPlaying) { stopScheduler(); fadeTrackTo(0, 0.07); }
      if (sprayGraph) rampSprayTo(0, 0.07);
      stopSprayDropletTimer();
      scheduleSuspendTimer();
    } else {
      cancelSuspendTimer();
      const wasSuspended = ctx.state === 'suspended';
      const finish = () => {
        if (disposed || !unlocked || !ctx) return;
        const now = ctx.currentTime;
        if (switchAfterPause || queuedMusicMode) {
          const mode = switchAfterPause || queuedMusicMode;
          switchAfterPause = null;
          queuedMusicMode = null;
          beginTrack(mode);
        } else if (musicPlaying && musicMode && musicPlan) {
          const shift = Math.max(0, now - musicPauseRef);
          if (shift > 0.0005) musicStartTime += shift;
          fadeTrackTo(1, 0.12);
          startScheduler();
        }
        if (sprayOn) {
          ensureSprayGraph();
          rampSprayTo(sprayTarget(), 0.12);
          startSprayDropletTimer();
        }
      };
      if (wasSuspended) {
        let done = false;
        const run = () => { if (!done) { done = true; finish(); } };
        try {
          const p = ctx.resume();
          if (p && p.then) p.then(run).catch(run);
          else run();
        } catch { run(); }
      } else {
        finish();
      }
    }
  }

  function setMuted(next) {
    muted = !!next;
    if (!ctx || !muteGain || disposed) return;
    const t = ctx.currentTime;
    const g = muteGain.gain;
    try {
      g.cancelScheduledValues(t);
      if (offline || ctx.state === 'suspended') {
        g.setValueAtTime(muted ? 0 : 1, t);
      } else {
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(muted ? 0 : 1, t + (muted ? 0.02 : 0.06));
      }
    } catch {}
  }

  function applyVolumes(dur = 0.06) {
    if (!ctx || !musicVolGain || !sfxVolGain) return;
    if (offline || !unlocked) {
      const t = ctx.currentTime;
      try {
        musicVolGain.gain.cancelScheduledValues(t); musicVolGain.gain.setValueAtTime(volumes.music * MUSIC_CAL, t);
        sfxVolGain.gain.cancelScheduledValues(t); sfxVolGain.gain.setValueAtTime(volumes.sfx, t);
      } catch {}
      return;
    }
    rampParam(musicVolGain.gain, volumes.music * MUSIC_CAL, dur);
    rampParam(sfxVolGain.gain, volumes.sfx, dur);
  }

  function setVolumes(v = {}) {
    if (v && typeof v === 'object') {
      if (v.music !== undefined && Number.isFinite(+v.music)) volumes.music = clamp01(+v.music);
      if (v.sfx !== undefined && Number.isFinite(+v.sfx)) volumes.sfx = clamp01(+v.sfx);
    }
    applyVolumes(0.06);
  }

  /* ======================================================================== *
   * 7.8 音效入口
   * ======================================================================== */

  function sfx(name, options = {}) {
    if (disposed || typeof name !== 'string') return;
    const def = SFX_DEFS[name];
    if (!def) return; // 未知名字静默忽略
    if (!unlocked || !ctx) return; // unlock 前安全 no-op
    if (muted) return;
    const o = options && typeof options === 'object' ? options : {};
    let vol = o.volume === undefined ? 1 : +o.volume;
    if (!Number.isFinite(vol)) vol = 1;
    vol = clamp(vol, 0, 2);
    if (vol <= 0) return;
    let p = o.pitch === undefined ? 1 : +o.pitch;
    if (!Number.isFinite(p)) p = 1;
    p = clamp(p, 0.35, 3);
    let pan = o.pan === undefined ? 0 : +o.pan;
    if (!Number.isFinite(pan)) pan = 0;
    pan = clamp(pan, -1, 1);

    // 暂停中（含 context 已 suspend）：唤醒 context 播 UI 音效；音乐保持静音（trackGain=0 且调度器已停）
    if (paused) {
      cancelSuspendTimer();
      if (ctx.state === 'suspended') {
        try { const r = ctx.resume(); if (r && r.catch) r.catch(() => {}); } catch {}
      }
    }

    const jitter = SFX_PAN_JITTER[name] || 0;
    if (jitter) pan = clamp(pan + (Math.random() * 2 - 1) * jitter, -1, 1);

    let when;
    if (o.at != null && Number.isFinite(+o.at)) when = Math.max(offline ? 0 : ctx.currentTime + 0.001, +o.at);
    else when = ctx.currentTime + (offline ? 0.01 : 0.006);

    let out;
    try { out = makeSfxOut(vol, pan, SFX_VERB[name] || 0, SFX_TRIM[name] ?? 1); } catch { return; }
    try { def({ when, p, out, volume: vol, pan }); } catch { /* 任何异常都不外抛 */ }
    stats.sfxPlayed++;
    stats.lastSfx = name;
  }

  /* ======================================================================== *
   * 7.9 实时抓取（ScriptProcessor 采样，仅测试/调试用）
   * ======================================================================== */

  function computeCaptureStats(st) {
    if (!st) return null;
    const sr = ctx ? ctx.sampleRate : 44100;
    const n = Math.min(st.samples, st.cap);
    let peak = 0, sumSq = 0, sum = 0, clipped = 0, maxDelta = 0;
    let prevL = 0, prevR = 0;
    for (let i = 0; i < n; i++) {
      const l = st.L[i], r = st.R[i];
      const m = (l + r) * 0.5;
      const al = Math.max(Math.abs(l), Math.abs(r));
      if (al > peak) peak = al;
      if (al >= 0.999) clipped++;
      sumSq += m * m;
      sum += m;
      const d = Math.max(Math.abs(l - prevL), Math.abs(r - prevR));
      if (d > maxDelta) maxDelta = d;
      prevL = l; prevR = r;
    }
    const rms = n ? Math.sqrt(sumSq / n) : 0;
    const w = Math.max(1, Math.round(sr * 0.02));
    const rmsWindows = [];
    let acc = 0, cnt = 0;
    for (let i = 0; i < n; i++) {
      const m = (st.L[i] + st.R[i]) * 0.5;
      acc += m * m; cnt++;
      if (cnt === w) { rmsWindows.push(+(Math.sqrt(acc / w)).toFixed(5)); acc = 0; cnt = 0; }
    }
    if (cnt) rmsWindows.push(+(Math.sqrt(acc / cnt)).toFixed(5));
    return {
      active: !!captureNode,
      samples: n,
      durationSec: +(n / sr).toFixed(3),
      startTime: +((st.startTime || 0)).toFixed(3),
      peak: +peak.toFixed(5),
      peakDb: peak > 0 ? +(20 * Math.log10(peak)).toFixed(2) : -99,
      rms: +rms.toFixed(5),
      rmsDb: rms > 0 ? +(20 * Math.log10(rms)).toFixed(2) : -99,
      clipped,
      maxDelta: +maxDelta.toFixed(5),
      dc: n ? +(sum / n).toFixed(6) : 0,
      rmsWindows,
      windowMs: 20,
      truncated: st.samples > st.cap,
    };
  }

  function startCapture(options = {}) {
    if (!ctx || !outTap || disposed) return false;
    // 复用已存在的抓取节点：反复 stop/start ScriptProcessor 在 headless 下可能触发音频渲染器错误，
    // 且重置计数即可满足所有测试场景（只需一次 startCapture，之后 resetCapture/getCapture）。
    if (captureNode && captureState) {
      captureState.samples = 0;
      captureState.startTime = ctx.currentTime;
      lastCaptureStats = null;
      return true;
    }
    stopCapture();
    const maxSeconds = clamp(Number.isFinite(+options.maxSeconds) ? +options.maxSeconds : 8, 0.5, 30);
    const sr = ctx.sampleRate;
    const cap = Math.ceil(maxSeconds * sr);
    const st = {
      L: new Float32Array(cap), R: new Float32Array(cap), cap,
      samples: 0, startTime: ctx.currentTime,
    };
    let sp;
    try { sp = ctx.createScriptProcessor(2048, 2, 1); } catch { return false; }
    sp.onaudioprocess = (e) => {
      try {
        const inBuf = e.inputBuffer;
        const outBuf = e.outputBuffer;
        for (let c = 0; c < outBuf.numberOfChannels; c++) outBuf.getChannelData(c).fill(0);
        const a = inBuf.getChannelData(0);
        const b = inBuf.numberOfChannels > 1 ? inBuf.getChannelData(1) : a;
        const n = a.length;
        const room = st.cap - st.samples;
        if (room <= 0) return;
        const cnt = Math.min(n, room);
        if (st.samples === 0) st.startTime = ctx.currentTime - n / sr;
        for (let i = 0; i < cnt; i++) {
          st.L[st.samples + i] = a[i];
          st.R[st.samples + i] = b[i];
        }
        st.samples += cnt;
      } catch {}
    };
    try {
      outTap.connect(sp);
      sp.connect(ctx.destination);
    } catch { try { sp.disconnect(); } catch {} return false; }
    captureNode = sp;
    captureState = st;
    lastCaptureStats = null;
    return true;
  }

  function stopCapture() {
    if (!captureNode) return lastCaptureStats;
    const st = captureState;
    try { captureNode.disconnect(); } catch {}
    captureNode = null;
    captureState = null;
    lastCaptureStats = st ? computeCaptureStats(st) : null;
    return lastCaptureStats;
  }

  function getCapture() {
    if (captureState) return computeCaptureStats(captureState);
    return lastCaptureStats;
  }

  function resetCapture() {
    if (!captureState || !ctx) return false;
    const st = captureState;
    st.samples = 0;
    st.startTime = ctx.currentTime;
    return true;
  }

  /* ======================================================================== *
   * 7.10 unlock / dispose / getState
   * ======================================================================== */

  async function unlock() {
    if (disposed) return false;
    if (unlocked && ctx) {
      if (!offline && ctx.state === 'suspended' && !paused) {
        try { await ctx.resume(); } catch {}
      }
      return true;
    }
    if (unlockPromise) return unlockPromise;
    unlockPromise = (async () => {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      try {
        if (!ctx) {
          if (opt.context) { ctx = opt.context; ownContext = false; }
          else {
            const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
            if (!AC) return false;
            try { ctx = new AC({ latencyHint: 'interactive' }); } catch { ctx = new AC(); }
            ownContext = true;
          }
          offline = typeof ctx.startRendering === 'function';
          renderAssets();
          buildGraph();
        }
        if (!offline && ctx.state === 'suspended') {
          try { await ctx.resume(); } catch {}
        }
        unlocked = true;
        if (!offline && opt.prewarm) {
          try { prewarmNotes(); } catch {}
        }
        stats.unlockMs = Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 10) / 10;

        try {
          if (muteGain) {
            const t = ctx.currentTime;
            muteGain.gain.cancelScheduledValues(t);
            muteGain.gain.setValueAtTime(muted ? 0 : 1, t);
          }
        } catch {}
        applyVolumes(0);
        applyLayerTargets(0);

        if (paused) {
          musicPauseRef = ctx.currentTime;
          if (sprayOn) ensureSprayGraph();
          if (!offline) scheduleSuspendTimer();
        } else {
          if (queuedMusicMode) {
            const m = queuedMusicMode;
            queuedMusicMode = null;
            beginTrack(m);
          }
          if (sprayOn) {
            ensureSprayGraph();
            if (offline) {
              rampSprayTo(sprayTarget(), 0.05);
              sprayOnset();
              scheduleOfflineDroplets();
            } else {
              rampSprayTo(sprayTarget(), 0.1);
              startSprayDropletTimer();
              sprayOnset();
            }
          }
        }
        return true;
      } catch {
        return false;
      } finally {
        unlockPromise = null;
      }
    })();
    try { return await unlockPromise; } catch { return false; }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelSuspendTimer();
    stopScheduler();
    stopSprayDropletTimer();
    if (switchTimer) { clearTimeout(switchTimer); switchTimer = null; }
    musicGen++;
    musicPlaying = false;
    musicMode = null;
    musicPlan = null;
    switchTo = null;
    switchAfterPause = null;
    queuedMusicMode = null;
    sprayOn = false;
    try { if (captureNode) { captureNode.disconnect(); captureNode = null; captureState = null; } } catch {}
    offlineSched = null;
    if (sprayGraph) {
      const sp = sprayGraph;
      try { sp.pinkSrc.stop(); sp.whiteSrc.stop(); sp.chugLfo.stop(); sp.gurgleLfo.stop(); sp.slowLfo.stop(); } catch {}
      try { sp.bus.disconnect(); } catch {}
      sprayGraph = null;
    }
    try { if (musicMix) musicMix.disconnect(); } catch {}
    try { if (sfxMix) sfxMix.disconnect(); } catch {}
    try { if (masterInput) masterInput.disconnect(); } catch {}
    try { if (outTap) outTap.disconnect(); } catch {}
    try { if (analyser) analyser.disconnect(); } catch {}
    if (ctx && ownContext) {
      try {
        const p = ctx.close();
        if (p && p.catch) p.catch(() => {});
      } catch {}
    }
    unlocked = false;
  }

  function getState() {
    const targets = layerTargets(intensity);
    let pos = 0, loopIdx = 0;
    if (ctx && musicPlan) {
      const ref = paused ? musicPauseRef : ctx.currentTime;
      const elapsed = ref - musicStartTime;
      if (elapsed > 0) {
        loopIdx = Math.floor(elapsed / musicPlan.loopSeconds);
        pos = elapsed - loopIdx * musicPlan.loopSeconds;
      }
    }
    const modeReported = switchTo || switchAfterPause || musicMode || queuedMusicMode || null;
    return {
      version: AUDIO_VERSION,
      unlocked,
      contextCreated: !!ctx,
      contextState: ctx ? ctx.state : 'none',
      offline,
      disposed,
      muted,
      paused,
      musicPlaying: !!(musicMode || switchTo || switchAfterPause || queuedMusicMode),
      mode: modeReported,
      queuedMode: queuedMusicMode || null,
      intensity,
      layers: {
        active: [true, targets[1] > 0.001, targets[2] > 0.001, targets[3] > 0.001],
        target: targets,
      },
      music: musicPlan ? {
        mode: musicMode,
        bpm: musicPlan.bpm,
        bars: musicPlan.bars,
        loopSeconds: +musicPlan.loopSeconds.toFixed(4),
        positionSec: +pos.toFixed(3),
        loopIndex: loopIdx,
        startTime: +musicStartTime.toFixed(3),
        eventsPerLoop: musicPlan.events.length,
      } : null,
      spray: {
        active: sprayOn,
        intensity: sprayIntensity,
        audible: sprayOn && !paused && !!sprayGraph,
      },
      volumes: { music: volumes.music, sfx: volumes.sfx },
      sampleRate: ctx ? ctx.sampleRate : 0,
      stats: { ...stats },
      analyserAvailable: !!analyser,
      captureActive: !!captureNode,
    };
  }

  return {
    // —— 契约 API ——
    unlock,
    sfx,
    startSpray,
    stopSpray,
    setSprayIntensity,
    startMusic,
    stopMusic,
    setIntensity,
    setMuted,
    setVolumes,
    setPaused,
    dispose,
    getState,
    // —— 扩展（调试 / 测试 / demo 用，不改变契约） ——
    sfxNames: SFX_NAMES,
    musicInfo: MUSIC_INFO,
    comboPitch,
    getAnalyser() { return analyser || null; },
    startCapture,
    stopCapture,
    getCapture,
    resetCapture,
    getMusicPlanInfo(mode) {
      const p = getPlan(mode === 'menu' ? 'menu' : 'game');
      return { mode: p.mode, bpm: p.bpm, bars: p.bars, loopSeconds: +p.loopSeconds.toFixed(4), events: p.events.length };
    },
  };
}



