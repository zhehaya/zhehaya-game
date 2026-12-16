// 《疯狂水世界》 — 全局配置、数值与文案
// 数值都集中在这里，方便调平衡。

export const CFG = {
  version: '1.1.2',
  title: '疯狂水世界',
  titleEn: 'CRAZY WATER WORLD',
  tagline: '三分钟一局 · 巨爽巨解压',

  world: { w: 2600, h: 1500, margin: 72 },
  round: {
    time: 180,          // 标准/地狱一局 3 分钟（无尽模式不使用）
    countdown: 2.4,      // 3-2-1-浪起来！
    ending: 2.5,         // 结算前演出
    doubleAt: 60,        // 限时模式剩余 60 秒进入双倍积分
    lastTen: 10,
  },

  // ===== 模式（v1.1）=====
  // 所有模式共用同一套战斗/敌人/事件/评级；差异集中在下面这些字段。
  // 新增模式：在 modes 里加一项并加入 modeOrder，再在 UI 的 MODE_ICON 里补图标即可。
  modeOrder: ['standard', 'hell', 'endless'],
  modes: {
    standard: {
      key: 'standard', name: '标准模式', short: '标准',
      cardTag: '3 分钟 · 5 心',
      tip: '水枪按住不放，连击越高越浪；把旱魃统统洗白白！',
      time: 180, timed: true, maxHearts: 5,
      spawnMul: 1, cap: 82, eventMul: 1, scoreMul: 1, doubleAt: 60,
      growthSeconds: 0, maxRate: 999, eventLoop: 0,
      initialWave: 4, extraCrates: 0,
      heartPity: 15, crateHeartPity: 12, heartDropMul: 1, powerDropMul: 1,
      shieldWeight: 1, firstCrateShield: false,
      color: '#5fe3ef', glow: '#9af4f2', icon: 'wave',
      hudTag: '标准模式',
      pauseHint: '小提示：按住左键不放，连击越高得分越浪；巨浪充能满就按 E！',
      countdownSub: '准备造浪 · 3 分钟巨爽局',
      countdownTop: '洗白白行动 · 三分钟一局 · 巨爽巨解压',
      diedSub: '下次记得多喝水，别让旱魃近身～',
      timeSub: '谢幕巨浪已帮你清场',
      resultRibbon: '造浪结算',
    },
    hell: {
      key: 'hell', name: '地狱模式', short: '地狱',
      cardTag: '2 心 · 刷怪 ×2.5',
      tip: '只有 2 滴血！优先捡护盾、别被围；刷怪 ×2.5，得分 ×1.5！',
      time: 180, timed: true, maxHearts: 2,
      spawnMul: 2.5, cap: 150, eventMul: 1.8, scoreMul: 1.5, doubleAt: 60,
      growthSeconds: 0, maxRate: 999, eventLoop: 0,
      initialWave: 8, extraCrates: 0,
      heartPity: 22, crateHeartPity: 18, heartDropMul: 0.55, powerDropMul: 1.4,
      shieldWeight: 3, firstCrateShield: true,
      color: '#ff5a36', glow: '#ffb06a', icon: 'flame',
      hudTag: '地狱模式 · 刷怪×2.5',
      pauseHint: '小提示：护盾能挡 2 次伤害；只有 2 滴血，优先捡护盾、别恋战！',
      countdownSub: '准备造浪 · 地狱模式 · 只有 2 滴血！',
      countdownTop: '地狱模式 · 刷怪大幅增加 · 护盾保命',
      diedSub: '地狱模式 · 下次记得多喝水～',
      timeSub: '谢幕巨浪已帮你清场 · 地狱模式',
      resultRibbon: '地狱结算',
    },
    endless: {
      key: 'endless', name: '无尽模式', short: '无尽',
      cardTag: '无限 · 越浪越疯',
      tip: '没有倒计时，刷怪会越来越快；撑得越久，分数越高！',
      time: 0, timed: false, maxHearts: 5,
      spawnMul: 1, cap: 160, eventMul: 1, scoreMul: 1, doubleAt: 0,
      growthSeconds: 180, maxRate: 16, eventLoop: 180,
      initialWave: 4, extraCrates: 0,
      heartPity: 15, crateHeartPity: 12, heartDropMul: 1, powerDropMul: 1,
      shieldWeight: 1, firstCrateShield: false,
      color: '#ffd83d', glow: '#fff3a6', icon: 'infinity',
      hudTag: '无尽模式',
      pauseHint: '小提示：刷怪会越来越快，巨浪留给最危险的时候！',
      countdownSub: '准备造浪 · 无尽模式 · 越浪越疯',
      countdownTop: '无尽模式 · 刷怪随时间增长 · 看你能浪多久',
      diedSub: '无尽模式 · 浪到尽头，下次再战！',
      timeSub: '',
      resultRibbon: '无尽结算',
    },
  },

  player: {
    radius: 23,
    speed: 338,
    accel: 13,
    brake: 9,
    startX: 1300,
    startY: 800,
    maxHearts: 5,
    iframes: 1.25,
    hurtKnockback: 430,
    // 水柱
    sprayRange: 560,
    sprayDps: 90,
    sprayHalfWidth: 17,
    sprayKnockback: 150,
    sprayMuzzle: 38,
    spraySpread: 0.19,
    // 冲刺
    dashSpeed: 1020,
    dashTime: 0.16,
    dashCooldown: 0.95,
    dashRadius: 42,
    dashDamage: 12,
    // 超级巨浪（v1.1.1：伤害降低 + 强击退/眩晕；每次释放后充能变慢）
    waveDuration: 1.08,
    waveRadius: 1000,
    waveDamage: 34,          // 普通敌人伤害：沙沙 30/火火 20 直接冲走；泥泥 132 存活被击退
    waveKingDamage: 60,      // 沙雕王伤害（原 130；主要靠击退+眩晕争取空间）
    waveKnock: 1300,         // 普通敌人击退冲量（按质量折算）
    waveKingKnock: 900,      // 沙雕王击退冲量
    waveStun: 0.9,           // 被巨浪冲到且存活的敌人眩晕（不追击）秒数
    waveChargeDecay: 0.75,   // 每次释放后，后续充能速率 ×0.75（v1.1.2：原 ×0.8）
    waveChargeMin: 0.2,      // 充能速率下限（v1.1.2：原 0.3）
    waveScoreMul: 1.5,
    waveIdle: 0.35,      // 释放后无敌余韵
    // 受击/连击
    hurtShake: 0.5,
    comboWindow: 2.6,
    comboStep: 0.05,
    comboCap: 5,
    magnetRadius: 105,
    magnetRadiusPower: 230,
    startWave: 24,
  },

  powerups: {
    rapid: { name: '加特林水枪', short: '加特林', duration: 9, color: '#ffb63d', icon: 'rapid', desc: '水压全开，攻速暴涨！' },
    spread: { name: '三叉水枪', short: '三叉', duration: 9, color: '#5fe3ef', icon: 'spread', desc: '三道水柱，横扫千军！' },
    shield: { name: '水泡护盾', short: '护盾', duration: 12, charges: 2, color: '#9be24a', icon: 'shield', desc: '挡下两次伤害，稳如老狗！' },
    double: { name: '双倍积分', short: '双倍', duration: 10, color: '#ff5f9e', icon: 'double', desc: '得分翻倍，浪到飞起！' },
  },
  powerupOrder: ['rapid', 'spread', 'shield', 'double'],

  // 怪物阵亡后的随机掉落（v1.1.2：整体下调，减少道具泛滥；保底/固定掉落不受影响）
  // dropMul 统一乘到 rollDrops / 河豚爆炸的随机掉落概率上；沙雕王固定掉落、地狱首沙堡护盾、爱心保底不变。
  loot: {
    dropMul: 0.55,
  },

  enemies: {
    sand: {
      name: '沙沙怪', hp: 30, speed: 94, radius: 21, score: 50, mass: 1.0,
      waveGain: 0.4, damage: 1, bob: 1.0,
    },
    fire: {
      name: '火火怪', hp: 20, speed: 168, radius: 17, score: 80, mass: 0.72,
      waveGain: 0.5, damage: 1, bob: 1.6,
      steam: { radius: 96, damage: 46, delay: 0.03 },
    },
    mud: {
      name: '泥泥怪', hp: 132, speed: 62, radius: 36, score: 160, mass: 2.5,
      waveGain: 1.0, damage: 1, bob: 0.8, split: 2,
    },
    king: {
      name: '沙雕王', hp: 520, speed: 56, radius: 54, score: 800, mass: 7.5,
      waveGain: 8, damage: 1, bob: 0.6, elite: true,
    },
    puffer: {
      name: '河豚炸弹', hp: 1, speed: 44, radius: 24, score: 0, mass: 1.3,
      waveGain: 0, damage: 1, bob: 1.8,
      fuse: 0.62,
      // v1.1.2：河豚爆炸会伤到玩家（1 心；护盾/无敌帧/冲刺/巨浪无敌照常生效）
      explode: { radius: 178, damage: 150, playerDamage: 1 },
    },
    crate: {
      name: '沙堡', hp: 46, speed: 0, radius: 30, score: 40, mass: 99,
      waveGain: 0.4, damage: 0, static: true,
    },
  },

  // 各阶段刷怪权重 & 速率（按 elapsed 秒）
  spawn: {
    cap: 82,
    phases: [
      { from: 0, to: 25, rate: 1.5, weights: { sand: 1 } },
      { from: 25, to: 55, rate: 2.2, weights: { sand: 0.68, fire: 0.32 } },
      { from: 55, to: 90, rate: 2.8, weights: { sand: 0.50, fire: 0.29, mud: 0.14, puffer: 0.07 } },
      { from: 90, to: 120, rate: 3.2, weights: { sand: 0.42, fire: 0.31, mud: 0.17, puffer: 0.10 } },
      { from: 120, to: 150, rate: 3.75, weights: { sand: 0.34, fire: 0.34, mud: 0.20, puffer: 0.12 } },
      { from: 150, to: 999, rate: 4.25, weights: { sand: 0.30, fire: 0.35, mud: 0.21, puffer: 0.14 } },
    ],
    spawnT: 0.46,        // 出水动画
    initialCrates: [
      { x: 1085, y: 610 }, { x: 1515, y: 600 }, { x: 1265, y: 1015 },
      { x: 890, y: 430 }, { x: 1735, y: 435 }, { x: 790, y: 1085 },
      { x: 1870, y: 1095 }, { x: 2180, y: 760 },
    ],
  },

  // 事件时间线（elapsed 秒）
  events: [
    { at: 22, banner: '火火怪来啦！', tone: 'fire', spawn: { kind: 'fire', count: 5, dist: 430 } },
    { at: 48, banner: '沙雕王出现！', tone: 'gold', spawn: { kind: 'king', count: 1, dist: 360 } },
    { at: 58, banner: '小黄鸭大迁徙！', tone: 'duck', ducks: 9 },
    { at: 76, banner: '泥泥怪出没！', tone: 'mud', spawn: { kind: 'mud', count: 4, dist: 430 } },
    { at: 88, banner: '河豚派对！', tone: 'pink', spawn: { kind: 'puffer', count: 6, dist: 260, cluster: true } },
    { at: 96, banner: '沙雕王又来了！', tone: 'gold', spawn: { kind: 'king', count: 1, dist: 360 } },
    { at: 112, banner: '快接住小黄鸭！', tone: 'duck', ducks: 9 },
    { at: 120, banner: '最后60秒！双倍积分！', tone: 'rainbow', crates: 2, spawn: { kind: 'fire', count: 4, dist: 440 } },
    { at: 134, banner: '河豚大爆炸！', tone: 'pink', spawn: { kind: 'puffer', count: 8, dist: 250, cluster: true } },
    { at: 144, banner: '沙雕王暴走！', tone: 'gold', spawn: { kind: 'king', count: 1, dist: 340 } },
    { at: 152, banner: '小黄鸭大军！', tone: 'duck', ducks: 11 },
    { at: 165, banner: '最后冲刺！', tone: 'rainbow', spawn: { kind: 'puffer', count: 6, dist: 260, cluster: true } },
  ],

  // 评级线（finalScore = score + 爱心奖励 + 连击奖励）
  ranks: [
    { key: 'S+', name: '浪神', min: 500000, color: '#ffd83d', line: '你就是今天的浪神！' },
    { key: 'S', name: '浪王', min: 300000, color: '#ff7a45', line: '浪到飞起，无人能挡！' },
    { key: 'A', name: '浪人', min: 150000, color: '#5fe3ef', line: '浪王预备役，再来一局！' },
    { key: 'B', name: '浪花', min: 60000, color: '#9be24a', line: '浪花一朵朵，手感在升温！' },
    { key: 'C', name: '旱鸭子', min: 0, color: '#c9d9e6', line: '旱鸭子也能学会游泳！' },
  ],
  bonuses: { heart: 150, maxCombo: 10 },

  // 连击里程碑
  comboMilestones: [
    { at: 10, text: '好爽！', bonus: 3 },
    { at: 25, text: '洗白白！', bonus: 4 },
    { at: 50, text: '浪到飞起！', bonus: 5 },
    { at: 75, text: '根本停不下来！', bonus: 6 },
    { at: 100, text: '无敌浪神！', bonus: 8 },
    { at: 150, text: '水世界由你守护！', bonus: 10 },
  ],
  exclaims: ['好爽！', '洗白白！', '沙雕退散！', '浪到飞起！', '嘎嘎嘎！', 'WAHOO!', '滋——爽！', '冲走它！'],

  // 存档 key（各模式独立最高分；标准沿用 v1 的 key 保持兼容）
  storage: {
    best: 'ww.best.v1',
    bestHell: 'ww.best.hell.v1',
    bestEndless: 'ww.best.endless.v1',
    muted: 'ww.muted.v1',
  },

  // 调试/测试
  debug: { maxSpeed: 8 },
};

export const COLORS = {
  ink: '#0b3355',
  inkSoft: '#123f63',
  deep: '#073c5c',
  deep2: '#0a6e9c',
  water: '#12a7cf',
  waterLight: '#1ec8e6',
  shallow: '#5fe3ef',
  foam: '#ffffff',
  foamTint: '#e8ffff',
  cream: '#fff7e6',
  sun: '#ffd83d',
  sunLight: '#ffe98a',
  coral: '#ff7a45',
  coralDark: '#ff5a36',
  pink: '#ff5f9e',
  pinkLight: '#ff8fbd',
  lime: '#9be24a',
  limeLight: '#c9f56b',
  sand: '#f6d28a',
  sandDark: '#e8b25c',
  purple: '#7b6cf6',
  panel: 'rgba(7,45,74,0.82)',
  panelDeep: 'rgba(5,32,54,0.92)',
  white: '#ffffff',
  red: '#ff4d4d',
};

// 文案
export const TEXT = {
  menu: {
    tagline: '三分钟一局 · 巨爽巨解压',
    start: '开始造浪！',
    startHint: '按 Enter / 空格 开始 · 1/2/3 切换模式',
    best: '最高纪录',
    noBest: '还没造过浪，快来第一局！',
    modeTitle: '选择模式',
    modeHint: '1 / 2 / 3 切换模式',
    bestHell: '地狱最高纪录',
    bestEndless: '无尽最高纪录',
    noBestHell: '地狱模式还没人浪过，来第一局！',
    noBestEndless: '无尽模式还没人浪过，来第一局！',
    controls: [
      ['WASD', '移动'],
      ['鼠标', '瞄准 · 按住左键喷水'],
      ['空格', '冲刺'],
      ['E / 右键', '超级巨浪'],
      ['P / Esc', '暂停'],
      ['M', '静音'],
    ],
    tip: '水枪按住不放，连击越高越浪；把旱魃统统洗白白！',
    howto: '玩法',
    soundOn: '音效：开',
    soundOff: '音效：关',
    fullscreen: '全屏',
  },
  countdown: ['3', '2', '1', '浪起来！'],
  hud: {
    score: '造浪值',
    combo: '连击',
    multiplier: '倍率',
    wave: '超级巨浪',
    waveReady: '就绪！按 E 释放',
    waveCharge: '充能中',
    dash: '冲刺',
    double: '双倍积分',
    lastTen: '最后冲刺',
    paused: '暂停中',
    elapsed: '已存活',
    spawnPower: '刷怪强度',
    mode: '模式',
  },
  pause: {
    title: '暂停中',
    sub: '喘口气，水世界等你回来浪',
    resume: '继续造浪',
    restart: '重新开始',
    home: '回首页',
    hint: '小提示：按住左键不放，连击越高得分越浪；巨浪充能满就按 E！',
  },
  results: {
    titleTime: '时间到！',
    titleDied: '被烤干啦！',
    titleEndless: '浪到尽头！',
    subTime: '谢幕巨浪已帮你清场',
    subDied: '下次记得多喝水，别让旱魃近身～',
    subEndlessPrefix: '无尽模式 · 你坚持了 ',
    survived: '存活时间',
    newRecord: '新纪录！',
    total: '总分',
    breakdown: '造浪值',
    heartBonus: '爱心奖励',
    comboBonus: '连击奖励',
    stats: [
      ['洗净怪物', 'kills', '只'],
      ['最高连击', 'maxCombo', '连'],
      ['小黄鸭', 'ducks', '只'],
      ['超级巨浪', 'waveCasts', '次'],
      ['剩余爱心', 'hearts', '颗'],
    ],
    again: '再来一局！',
    againHint: '按 R / Enter',
    home: '回首页',
    share: '分享战绩',
    shared: '已复制，快去炫耀！',
    shareFail: '复制失败，截个图吧！',
    best: '历史最高',
  },
  banners: {
    waveReady: '巨浪就绪！按 E 释放',
    waveCast: '超级巨浪！！',
    endWave: '谢幕巨浪！！',
    timeUp: '时间到！',
    died: '被烤干啦！',
    double: '双倍积分中！',
  },
  hints: {
    move: 'WASD 移动',
    spray: '鼠标瞄准 · 按住左键喷水',
    dash: '空格 冲刺',
    wave: 'E / 右键 超级巨浪',
    touchMove: '左半屏拖动移动',
    touchSpray: '右半屏按住喷水',
  },
  powerupToast: {
    rapid: '加特林水枪！',
    spread: '三叉水枪！',
    shield: '水泡护盾！',
    double: '双倍积分！',
    heal: '爱心 +1',
    fullHeal: '爱心已满 +200',
  },
  comboEnd: '连击结束',
};
