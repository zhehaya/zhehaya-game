// Platform independent rules. All coordinates are axial [q, r].
export type Hex = [number, number]
export type Side = 0 | 1
export type Mission = 'wings' | 'pressure'
export type Terrain = 'plain' | 'forest' | 'hill' | 'water' | 'ruin'
export const rules = {
  version: '0.5',
  rounds: 60,
  coreHp: 10,
  coreSight: 0,
  scanRange: 3,
  scanCost: 0,
  scanRounds: 3,
  ambushBonus: 1,
  revealRounds: 2,
  cutHpFloor: 1,
  postHp: 4,
  startingEnergy: 5,
  maxEnergy: 12,
  baseIncome: 1,
  siteIncome: 1,
  objectiveBonus: 2,
  postCost: 2,
  maxUnits: 14,
  maxPosts: 6,
} as const
export const stats = {
  scout: { hp: 2, steps: 2, range: 1, atk: 1, sight: 3, cost: 5, name: '斥候' },
  guard: { hp: 5, steps: 1, range: 2, atk: 3, sight: 2, cost: 7, name: '守卫' },
  rider: { hp: 4, steps: 2, range: 2, atk: 2, sight: 2, cost: 8, name: '游骑' },
  engineer: { hp: 3, steps: 1, range: 1, atk: 1, sight: 2, cost: 6, name: '工程车' },
}
export type Kind = keyof typeof stats
export type Force = {
  id: string
  side: Side
  class: Kind
  at: Hex
  hp: number
  supplied: boolean
  cut: number
}
export type Base = {
  id: string
  side: Side
  kind: 'core' | 'post'
  at: Hex
  hp: number
  online: boolean
  initial: boolean
}
export type Site = { kind: 'relay' | 'power'; at: Hex; owner: Side | null; name: string }
export type Cost = { energy: number; slots: number }
export type Action =
  | { type: 'march'; path: Hex[] }
  | { type: 'attack' | 'build' | 'scan'; at: Hex }
  | { type: 'repair'; target: string }
  | { type: 'wait' }
export type Predicate = 'enemyVisibleAt' | 'confirmedEmptyAt' | 'enemyVisibleNear'
export type Test = { type: Predicate; at: Hex }
export type Order =
  | ({ unitId: string } & (Action | { type: 'conditional'; if: Test; then: Action; else?: Action }))
  | { type: 'deploy'; baseId: string; class: Kind }
export type Player = {
  energy: number
  objective: Mission
  known: boolean
  streak: number
  done: boolean
}
export type Outcome = { winner: Side | null; reason: 'core' | 'limit' | 'training' }
// 'until' is inclusive. Only the observer receives the mark.
export type Mark = { id: string; source: 'scan' | 'fire'; until: number }
export type Game = {
  marks: [Mark[], Mark[]]
  seed: number
  round: number
  terrain: Terrain[]
  units: Force[]
  bases: Base[]
  sites: Site[]
  players: [Player, Player]
  result: Outcome | null
  training: boolean
}
export type Contact = Pick<Force, 'id' | 'side' | 'class' | 'at' | 'hp'>
export type Intel = {
  phase: string
  round: number
  side: Side | null
  text: string
  kind: string
  zone?: string
  dir?: Hex
  step?: number
  bonus?: number
  at?: Hex
}
export type Memory = Contact & { round: number; phase: string }
export type View = {
  contacts: Mark[]
  ownUnits: Force[]
  visibleEnemies: Contact[]
  visibleCells: Hex[]
  resources: Cost
  ownSecretObjective: Mission
  terrain: Terrain[]
  bases: Base[]
  sites: Site[]
  players: (Omit<Player, 'objective'> & { objective?: Mission })[]
  side: Side
  round: number
  seed: number
  result: Outcome | null
  lastSeen: Memory[]
  events: Intel[]
}
export type Frame = { phase: string; views: [View, View]; game: Game; events: Intel[] }
export const sides: Side[] = [0, 1]
export const other = (p: Side): Side => (p === 0 ? 1 : 0)
export const all: Hex[] = Array.from({ length: 121 }, (_, i) => [i % 11, Math.floor(i / 11)])
export const index = ([q, r]: Hex) => r * 11 + q
export const eq = (a: Hex, b: Hex) => a[0] === b[0] && a[1] === b[1]
export const valid = (a: unknown): a is Hex =>
  Array.isArray(a) && a.length === 2 && a.every((i) => Number.isInteger(i) && i >= 0 && i <= 10)
export const dist = (a: Hex, b: Hex) =>
  Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[0] + a[1] - b[0] - b[1]))
export const rotate = ([q, r]: Hex): Hex => [10 - q, 10 - r]
export const directions: Hex[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
]
const neighbors = all.map(([q, r]) => directions.map(([a, b]): Hex => [q + a, r + b]).filter(valid))
export const near = (a: Hex) => neighbors[index(a)]
export const loc = (a: Hex) => '(' + a.join(',') + ')'
export const zone = ([q, r]: Hex) => 'ABC'[q < 4 ? 0 : q < 7 ? 1 : 2] + (r < 4 ? 1 : r < 7 ? 2 : 3)
export const faction = ['极光', '暗影']
export const missions = { wings: '双翼', pressure: '压制' }
export const verb = {
  march: '行军',
  attack: '攻击',
  wait: '待机',
  scan: '侦察',
  build: '建造',
  repair: '修复',
  deploy: '部署',
  conditional: '条件',
}
export const tests = {
  enemyVisibleAt: '该格看见敌军',
  confirmedEmptyAt: '该格确认空置',
  enemyVisibleNear: '该格或邻格看见敌军',
}
export const terrains = { plain: '平原', forest: '林地', hill: '高地', water: '浅水', ruin: '废墟' }
export const getAt = <T extends { at: Hex }>(list: T[], at: Hex) => list.find((t) => eq(t.at, at))
export const byId = <T extends { id: string }>(list: T[], id: string) => list.find((t) => t.id === id)
export const coreHp = (v: Pick<Game, 'bases'>, p: Side) =>
  v.bases.find((b) => b.side === p && b.kind === 'core')?.hp ?? 0
export const income = (v: Pick<Game, 'sites'>, p: Side) =>
  rules.baseIncome + rules.siteIncome * v.sites.filter((s) => s.owner === p).length
export const unit = (id: string, side: Side, kind: Kind, at: Hex): Force => ({
  id,
  side,
  class: kind,
  at,
  hp: stats[kind].hp,
  supplied: true,
  cut: 0,
})
export const base = (id: string, side: Side, kind: Base['kind'], at: Hex, initial = true): Base => ({
  id,
  side,
  kind,
  at,
  hp: kind === 'core' ? rules.coreHp : rules.postHp,
  online: true,
  initial,
})
export function random(seed: number) {
  let x = seed >>> 0
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0
    return x / 4294967296
  }
}
const newPlayer = (objective: Mission): Player => ({
  energy: rules.startingEnergy,
  objective,
  known: false,
  streak: 0,
  done: false,
})
export function start(
  seed = 38174,
  goals: [Mission, Mission] = ['wings', 'pressure'],
  training = false,
): Game {
  const sites: Site[] = [
    { kind: 'relay', at: [5, 2], owner: null, name: '北站' },
    { kind: 'relay', at: [5, 5], owner: null, name: '中央站' },
    { kind: 'relay', at: [5, 8], owner: null, name: '南站' },
    { kind: 'power', at: [3, 6], owner: null, name: '西能源站' },
    { kind: 'power', at: [7, 4], owner: null, name: '东能源站' },
  ]
  const bases: Base[] = [],
    units: Force[] = []
  for (const p of sides) {
    const pos = (q: number, r: number): Hex => (p ? rotate([q, r]) : [q, r])
    bases.push(
      base('c' + p, p, 'core', pos(1, 5)),
      base('n' + p, p, 'post', pos(2, 2)),
      base('s' + p, p, 'post', pos(2, 8)),
    )
    const spawn: [Kind, number, number][] = [
      ['scout', 3, 2],
      ['scout', 2, 7],
      ['guard', 3, 3],
      ['guard', 3, 7],
      ['rider', 2, 5],
      ['engineer', 1, 6],
    ]
    spawn.forEach(([k, q, r], i) => units.push(unit('u' + p + i, p, k, pos(q, r))))
  }
  if (training)
    units.splice(0, units.length, unit('u02', 0, 'guard', [4, 5]), unit('u10', 1, 'scout', [6, 5]))
  const fixed = new Set([...bases, ...sites, ...units].map((t) => index(t.at)))
  const terrain: Terrain[] = Array(121).fill('plain')
  // Reject layouts in which a ground unit cannot reach an objective.
  for (let trial = 0; trial < 40; trial++) {
    const rng = random(seed + trial * 13007)
    for (let i = 0; i <= 60; i++) {
      const v = rng()
      terrain[i] = terrain[120 - i] =
        fixed.has(i) || training || trial === 39
          ? 'plain'
          : v < 0.22
            ? 'forest'
            : v < 0.38
              ? 'hill'
              : v < 0.49
                ? 'water'
                : v < 0.58
                  ? 'ruin'
                  : 'plain'
    }
    if (
      sides.every((p) => {
        const open = [bases[p * 3].at],
          seen = new Set(open.map(index))
        for (const a of open)
          for (const b of near(a))
            if (!seen.has(index(b)) && terrain[index(b)] !== 'water' && getAt(bases, b)?.side !== other(p)) {
              open.push(b)
              seen.add(index(b))
            }
        return [...sites, ...units.filter((u) => u.side === p), ...bases.filter((b) => b.side === p)].every(
          (t) => seen.has(index(t.at)),
        )
      })
    )
      break
  }
  const g: Game = {
    marks: [[], []],
    seed,
    round: 1,
    terrain,
    units,
    bases,
    sites,
    players: [newPlayer(goals[0]), newPlayer(goals[1])],
    result: null,
    training,
  }
  supply(g)
  if (g.units.some((u) => !u.supplied) || g.bases.some((b) => !b.online)) throw Error('INITIAL_SUPPLY')
  return g
}

// Walk the DAG of decreasing distances; one open shortest path is sufficient.
export function clearLine(a: Hex, b: Hex, blocked: Set<number>): boolean {
  const d = dist(a, b)
  return (
    d <= 1 || near(a).some((c) => dist(c, b) === d - 1 && !blocked.has(index(c)) && clearLine(c, b, blocked))
  )
}
export function supply(g: Game) {
  for (const p of sides) {
    const blocked = new Set([...g.units, ...g.bases].filter((x) => x.side !== p).map((x) => index(x.at)))
    const bs = g.bases.filter((b) => b.side === p)
    for (const b of bs) b.online = b.kind === 'core'
    const network = bs.filter((b) => b.online)
    for (const a of network)
      for (const b of bs)
        if (!b.online && dist(a.at, b.at) <= 4 && clearLine(a.at, b.at, blocked)) {
          b.online = true
          network.push(b)
        }
    for (const u of g.units)
      if (u.side === p)
        u.supplied = network.some((b) => dist(b.at, u.at) <= 3 && clearLine(b.at, u.at, blocked))
  }
}
export function sight(g: Game, p: Side, scan: Hex[] = []): Hex[] {
  const sources = g.units
    .filter((u) => u.side === p)
    .map((u) => ({ at: u.at, r: stats[u.class].sight + Number(g.terrain[index(u.at)] === 'hill') }))
  for (const b of g.bases) if (b.side === p && b.kind === 'post') sources.push({ at: b.at, r: 1 })
  const lit = new Set(scan.map(index))
  for (const m of g.marks[p]) {
    const u = m.until >= g.round && byId(g.units, m.id)
    if (u && u.side !== p) lit.add(index(u.at))
  }
  return all.filter(
    (a, i) => lit.has(i) || sources.some((s) => dist(a, s.at) <= (g.terrain[i] === 'forest' ? 1 : s.r)),
  )
}
const visible = (u: Force): Contact => ({ id: u.id, at: u.at, class: u.class, hp: u.hp, side: u.side })
export function observe(
  g: Game,
  p: Side,
  history: Intel[] = [],
  memory: Memory[] = [],
  scans: Hex[] = [],
  phase = '计划',
): View {
  const visibleCells = sight(g, p, scans),
    set = new Set(visibleCells.map(index))
  const ownUnits = g.units.filter((u) => u.side === p)
  const visibleEnemies = g.units.filter((u) => u.side !== p && set.has(index(u.at))).map(visible)
  const prev =
    phase === '计划' && g.round === 1 && !memory.length
      ? g.units.filter((u) => u.side !== p).map((u) => ({ ...visible(u), round: 1, phase: '开局' }))
      : memory
  const lastSeen = prev.filter((m) => !set.has(index(m.at)) && !byId(visibleEnemies, m.id))
  for (const v of visibleEnemies) lastSeen.push({ ...v, round: g.round, phase })
  return {
    side: p,
    round: g.round,
    seed: g.seed,
    terrain: g.terrain,
    bases: g.bases,
    sites: g.sites,
    result: g.result,
    ownUnits,
    visibleEnemies,
    visibleCells,
    contacts: g.marks[p]
      .filter((m) => m.until >= g.round && byId(visibleEnemies, m.id))
      .map((m) => ({ ...m })),
    lastSeen,
    events: history,
    resources: { slots: 6, energy: g.players[p].energy },
    ownSecretObjective: g.players[p].objective,
    players: g.players.map(({ objective, ...info }, i) => ({
      ...info,
      ...(i === p || info.known ? { objective } : {}),
    })),
  }
}
export function check(v: View, t: Test) {
  if (t.type === 'enemyVisibleAt') return !!getAt(v.visibleEnemies, t.at)
  if (t.type === 'enemyVisibleNear') return v.visibleEnemies.some((u) => dist(u.at, t.at) <= 1)
  return v.visibleCells.some((a) => eq(a, t.at)) && !getAt([...v.ownUnits, ...v.visibleEnemies], t.at)
}
export const energy = (a: Action | Order): number =>
  a.type === 'conditional'
    ? Math.max(energy(a.then), a.else ? energy(a.else) : 0)
    : a.type === 'deploy'
      ? stats[a.class].cost
      : a.type === 'build'
        ? rules.postCost
        : a.type === 'scan'
          ? rules.scanCost
          : a.type === 'repair'
            ? 1
            : 0
export const cost = (orders: Order[]): Cost =>
  orders.reduce(
    (sum, o) => ({ energy: sum.energy + energy(o), slots: sum.slots + (o.type === 'conditional' ? 2 : 1) }),
    { energy: 0, slots: 0 },
  )
export const target = (a: Action | Order, v: View): Hex | undefined =>
  a.type === 'deploy'
    ? byId(v.bases, a.baseId)?.at
    : a.type === 'march'
      ? a.path.at(-1)
      : a.type === 'repair'
        ? [...v.ownUnits, ...v.bases].find((t) => t.id === a.target)?.at
        : a.type === 'conditional'
          ? a.if.at
          : a.type === 'wait'
            ? undefined
            : a.at
export const branches = (o: Order): Action[] =>
  o.type === 'conditional' ? [o.then, o.else ?? { type: 'wait' }] : o.type === 'deploy' ? [] : [o]
export function walkable(v: View, u: Force, a: Hex) {
  return (
    valid(a) &&
    (v.terrain[index(a)] !== 'water' || u.class === 'scout') &&
    getAt(v.bases, a)?.side !== other(u.side)
  )
}
export const errors: Record<string, string> = {
  BAD_PLAN: '计划格式错误',
  SLOT_LIMIT: '命令位不足，最多使用 6 位',
  ENERGY_LIMIT: '剩余能量不足以预留费用',
  UNIT_LIMIT: '部队数量已达上限',
  POST_LIMIT: '前哨数量已达上限',
  DUPLICATE_UNIT: '同一单位只能接受一条命令',
  INVALID_UNIT: '找不到己方单位',
  INVALID_BRANCH: '条件或分支无效',
  INVALID_ACTION: '该单位无法执行此命令，检查距离与地形',
  DUPLICATE_TARGET: '该位置已安排建造或该目标已安排修复',
  INVALID_DEPLOY: '每轮只能从联网建筑部署一次',
}

const shape = (o: object, ...keys: string[]) =>
  o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k))
export function legalAction(v: View, u: Force, a: Action, branch = false) {
  if (!a || typeof a !== 'object') return false
  const keys = ['type', ...(branch ? [] : ['unitId'])]
  switch (a.type) {
    case 'wait':
      return shape(a, ...keys)
    case 'march':
      return (
        shape(a, ...keys, 'path') &&
        Array.isArray(a.path) &&
        a.path.length > 0 &&
        a.path.length <= stats[u.class].steps &&
        a.path.every((to, i) => walkable(v, u, to) && dist(to, i ? a.path[i - 1] : u.at) === 1)
      )
    case 'attack':
      return (
        shape(a, ...keys, 'at') &&
        valid(a.at) &&
        dist(u.at, a.at) > 0 &&
        dist(u.at, a.at) <= stats[u.class].range
      )
    case 'scan':
      return (
        !branch &&
        shape(a, ...keys, 'at') &&
        valid(a.at) &&
        u.class === 'scout' &&
        dist(u.at, a.at) <= rules.scanRange
      )
    case 'build':
      return (
        shape(a, ...keys, 'at') &&
        valid(a.at) &&
        u.class === 'engineer' &&
        dist(u.at, a.at) === 1 &&
        v.terrain[index(a.at)] === 'plain' &&
        !getAt(v.bases, a.at) &&
        !getAt(v.sites, a.at)
      )
    case 'repair':
      return (
        shape(a, ...keys, 'target') &&
        u.class === 'engineer' &&
        [...v.ownUnits, ...v.bases].some(
          (t) => t.side === u.side && t.id === a.target && dist(u.at, t.at) === 1,
        )
      )
    default:
      return false
  }
}
// Validate from the observation alone. No true occupancy test here.
export function validate(v: View, plan: Order[]): string | null {
  if (!Array.isArray(plan)) return 'BAD_PLAN'
  let slots = 0,
    added = 0,
    deployed = false
  const units = new Set<string>(),
    targets = new Set<string>()
  for (const o of plan) {
    if (!o || typeof o !== 'object') return 'BAD_PLAN'
    slots += o.type === 'conditional' ? 2 : 1
    if (slots > 6) return 'SLOT_LIMIT'
    if (o.type === 'deploy') {
      const b = byId(v.bases, o.baseId)
      if (
        !shape(o, 'type', 'baseId', 'class') ||
        deployed ||
        !b ||
        b.side !== v.side ||
        !b.online ||
        typeof o.class !== 'string' ||
        !Object.hasOwn(stats, o.class)
      )
        return 'INVALID_DEPLOY'
      if (v.ownUnits.length >= rules.maxUnits) return 'UNIT_LIMIT'
      deployed = true
      continue
    }
    if (units.has(o.unitId)) return 'DUPLICATE_UNIT'
    const u = byId(v.ownUnits, o.unitId)
    if (!u) return 'INVALID_UNIT'
    units.add(u.id)
    if (o.type === 'conditional') {
      if (
        !shape(o, 'unitId', 'type', 'if', 'then', 'else') ||
        !shape(o.if, 'type', 'at') ||
        !valid(o.if.at) ||
        typeof o.if.type !== 'string' ||
        !Object.hasOwn(tests, o.if.type) ||
        !legalAction(v, u, o.then, true) ||
        (o.else !== undefined && !legalAction(v, u, o.else, true))
      )
        return 'INVALID_BRANCH'
    } else if (!legalAction(v, u, o)) return 'INVALID_ACTION'
    const list = branches(o)
    if (list.some((a) => a.type === 'build')) added++
    const local = new Set(
      list.flatMap((a) =>
        a.type === 'build' ? ['b' + index(a.at)] : a.type === 'repair' ? ['r' + a.target] : [],
      ),
    )
    for (const k of local) {
      if (targets.has(k)) return 'DUPLICATE_TARGET'
      targets.add(k)
    }
  }
  if (v.bases.filter((b) => b.side === v.side && b.kind === 'post').length + added > rules.maxPosts)
    return 'POST_LIMIT'
  return cost(plan).energy > v.resources.energy ? 'ENERGY_LIMIT' : null
}
export function templates(v: View, u: Force): Action[] {
  const out: Action[] = []
  const maybe = (a: Action) => {
    if (legalAction(v, u, a)) out.push(a)
  }
  for (const a of near(u.at)) {
    maybe({ type: 'march', path: [a] })
    if (stats[u.class].steps === 2) for (const b of near(a)) maybe({ type: 'march', path: [a, b] })
    if (u.class === 'engineer') maybe({ type: 'build', at: a })
  }
  if (u.class === 'engineer')
    for (const t of [...v.bases, ...v.ownUnits]) maybe({ type: 'repair', target: t.id })
  for (const a of all) {
    if (dist(u.at, a) <= stats[u.class].range) maybe({ type: 'attack', at: a })
    if (u.class === 'scout' && dist(u.at, a) <= rules.scanRange) maybe({ type: 'scan', at: a })
  }
  return out
}
export function describe(a: Action | Order, v: View): string {
  if (a.type === 'march') return '行军 ' + a.path.map(loc).join(' → ')
  if (a.type === 'conditional')
    return (
      tests[a.if.type] +
      loc(a.if.at) +
      ' → ' +
      describe(a.then, v) +
      '，否则' +
      describe(a.else ?? { type: 'wait' }, v)
    )
  const dest = target(a, v)
  return verb[a.type] + (a.type === 'deploy' ? stats[a.class].name : '') + (dest ? ' ' + loc(dest) : '')
}
// Both the planner and the referee use the same step-start occupancy and collision rules.
// The caller supplies the positions it knows. Planning never needs the referee's Game.
type March = { unitId: string; path: Hex[] }
export type MarchStep<T extends March> = { move: T; to: Hex; occupiedBy?: string; blocked: boolean }[]
export function marchSteps<T extends March>(start: ReadonlyMap<string, Hex>, moves: T[]) {
  const positions = new Map(start)
  const steps: MarchStep<T>[] = []
  let active = moves
  for (let i = 0; i < 2; i++) {
    const attempts = active.filter((m) => m.path[i])
    if (!attempts.length) break
    const taken = new Map<number, string>()
    for (const [id, at] of positions) taken.set(index(at), id)
    const step = attempts.map((move) => {
      const to = move.path[i]
      const occupiedBy = taken.get(index(to))
      const blocked = occupiedBy !== undefined || attempts.some((m) => m !== move && eq(m.path[i], to))
      return { move, to, occupiedBy, blocked }
    })
    steps.push(step)
    active = []
    for (const { move, to, blocked } of step) {
      if (blocked) continue
      positions.set(move.unitId, to)
      active.push(move)
    }
  }
  return { positions, steps }
}

type Job = { u: Force; a: Action; late: boolean }
const pair = <T>(fn: (p: Side) => T): [T, T] => [fn(0), fn(1)]
export function resolve(input: Game, plans: [Order[], Order[]], previous?: [View, View], record = true) {
  const g = structuredClone(input),
    r = g.round,
    frames: Frame[] = []
  const reports: Intel[][] = [[], []],
    scans: Hex[][] = [[], []]
  let views = pair((p) => observe(g, p, [], previous?.[p].lastSeen))
  for (const p of sides) {
    const error = validate(views[p], plans[p])
    if (error) throw Error(error)
  }
  const jobs: Job[] = []
  let phase = '锁定信号'
  type Note = Pick<Intel, 'step' | 'dir' | 'at' | 'zone' | 'bonus'>
  let fresh: { event: Intel; only?: Side }[] = []
  function emit(side: Side | null, text: string, kind = 'info', data: Note = {}, only?: Side) {
    fresh.push({ event: { side, phase, round: r, text, kind, ...data }, only })
  }
  function expose(p: Side, u: Force, source: Mark['source']) {
    const until = r + (source === 'scan' ? rules.scanRounds : rules.revealRounds) - 1
    const marks = g.marks[p]
    const prior = marks.find((m) => m.id === u.id && m.source === source)
    if (prior && prior.until >= until) return
    if (prior) prior.until = until
    else {
      marks.push({ id: u.id, source, until })
      // The order of simultaneous commands must not influence replay checksums.
      marks.sort((a, b) => (a.id === b.id ? (a.source < b.source ? -1 : 1) : a.id < b.id ? -1 : 1))
    }
    const scan = source === 'scan'
    emit(
      u.side,
      stats[u.class].name + ' ' + loc(u.at) + (scan ? ' 侦察追踪至第 ' : ' 开火暴露至第 ') + until + ' 轮末',
      scan ? 'tracked' : 'reveal',
      { at: u.at },
      p,
    )
  }
  function pruneMarks() {
    for (const p of sides) g.marks[p] = g.marks[p].filter((m) => m.until >= g.round && byId(g.units, m.id))
  }
  function snap(name: string) {
    // Sample the single watched hex at every step, including deployment and conditional moves.
    for (const p of sides)
      if (scans[p].length)
        for (const u of g.units) if (u.side !== p && scans[p].some((at) => eq(at, u.at))) expose(p, u, 'scan')
    const ordered = fresh.sort((a, b) => {
      const x = JSON.stringify(a.event),
        y = JSON.stringify(b.event)
      return x > y ? 1 : x < y ? -1 : 0
    })
    for (const { event, only } of ordered)
      for (const p of sides) if (only == null || p === only) reports[p].push(event)
    if (record) {
      views = pair((p) => observe(g, p, [...reports[p]], views[p].lastSeen, scans[p], name))
      frames.push(structuredClone({ phase: name, game: g, views, events: ordered.map((x) => x.event) }))
    }
    fresh = []
  }
  snap('密封计划')
  for (const p of sides)
    for (const o of plans[p]) {
      const v = views[p],
        u = o.type === 'deploy' ? undefined : byId(g.units, o.unitId)
      const from = u?.at ?? target(o, v)!
      const signature = (a: Action | Order) => {
        const to = target(a, v)
        return verb[a.type] + (to ? ' → ' + zone(to) : '')
      }
      emit(
        p,
        zone(from) +
          '  ' +
          (o.type === 'conditional' ? branches(o).map(signature).sort().join(' / ') : signature(o)),
        'signal',
        { zone: zone(from) },
      )
      if (o.type === 'scan') scans[p].push(o.at)
      if (o.type !== 'conditional' && o.type !== 'deploy') jobs.push({ u: u!, a: o, late: false })
    }
  phase = '侦察'
  snap(phase)
  function move(late: boolean) {
    const moves = jobs.flatMap(({ u, a, late: l }) =>
      l === late && a.type === 'march' ? [{ unitId: u.id, path: a.path, u }] : [],
    )
    if (!moves.length) return
    const start = new Map(g.units.map((u) => [u.id, u.at]))
    for (const [i, step] of marchSteps(start, moves).steps.entries()) {
      phase = (late ? '条件行军' : '普通行军') + ' · ' + (i + 1)
      for (const {
        move: { u },
        to,
        blocked,
      } of step) {
        if (blocked) {
          emit(u.side, stats[u.class].name + ' 在 ' + loc(u.at) + ' 受阻', 'halt', { at: u.at }, u.side)
          continue
        }
        const dir: Hex = [to[0] - u.at[0], to[1] - u.at[1]],
          from = zone(u.at)
        emit(
          u.side,
          from +
            ' 足迹  ' +
            ['→', '↘', '↙', '←', '↖', '↗'][directions.findIndex((d) => eq(d, dir))] +
            ' ' +
            loc(dir),
          'trail',
          { zone: from, dir, step: i + 1 },
        )
        u.at = to
      }
      snap(phase)
    }
  }
  move(false)
  phase = '条件判定'
  const frozen = pair((p) => observe(g, p, [], [], scans[p], phase))
  for (const p of sides)
    for (const o of plans[p])
      if (o.type === 'conditional') {
        const hit = check(frozen[p], o.if)
        const a: Action = hit ? o.then : (o.else ?? { type: 'wait' }),
          u = byId(g.units, o.unitId)!
        jobs.push({ u, a, late: true })
        emit(
          p,
          stats[u.class].name +
            loc(u.at) +
            ' · ' +
            tests[o.if.type] +
            loc(o.if.at) +
            (hit ? ' 成立' : ' 不成立') +
            '，' +
            describe(a, frozen[p]),
          'branch',
          { at: o.if.at },
          p,
        )
      }
  snap(phase)
  move(true)
  phase = '同步齐射'
  const losses = new Map<Base | Force, number>()
  const bonuses = new Map<Base | Force, number>()
  // Freeze both views after the last march. A flash can never change this volley.
  const before = pair((p) => new Set(sight(g, p, scans[p]).map(index)))
  for (const { u, a } of jobs)
    if (a.type === 'attack') {
      emit(u.side, zone(u.at) + ' 射击 ' + loc(a.at), 'shot', { at: a.at, zone: zone(u.at) })
      const opponent = other(u.side)
      const hidden = !before[opponent].has(index(u.at))
      if (hidden) expose(opponent, u, 'fire')
      const victim = getAt(g.units, a.at) ?? getAt(g.bases, a.at)
      if (!victim || victim.side === u.side) continue
      const cover = Number('class' in victim && g.terrain[index(a.at)] === 'ruin')
      const n = Math.max(1, stats[u.class].atk - Number(!u.supplied) - cover)
      const bonus = hidden && 'kind' in victim && victim.kind === 'core' ? rules.ambushBonus : 0
      if (bonus) bonuses.set(victim, (bonuses.get(victim) ?? 0) + bonus)
      losses.set(victim, (losses.get(victim) ?? 0) + n + bonus)
    }
  function removeDead() {
    g.units = g.units.filter((t) => t.hp > 0)
    g.bases = g.bases.filter((t) => t.hp > 0)
    pruneMarks()
  }
  for (const [t, n] of losses) {
    t.hp -= n
    const bonus = bonuses.get(t)
    const name = 'class' in t ? stats[t.class].name : t.kind === 'core' ? '核心' : '前哨'
    const observers = sides.filter((p) => !('class' in t) || before[p].has(index(t.at)))
    emit(
      t.side,
      name +
        ' ' +
        loc(t.at) +
        ' −' +
        n +
        (bonus ? '（含偷袭 +' + bonus + '）' : '') +
        (t.hp <= 0 ? ' 已摧毁' : ''),
      'damage',
      { at: t.at, ...(bonus ? { bonus } : {}) },
      observers.length === 2 ? undefined : t.side,
    )
  }
  removeDead()
  const cores = g.bases.filter((b) => b.kind === 'core')
  if (cores.length < 2) g.result = { winner: cores[0]?.side ?? null, reason: 'core' }
  snap(phase)
  function finish() {
    const next = pair((p) => observe(g, p, reports[p], views[p].lastSeen, [], '轮末'))
    return { game: g, views: next, frames }
  }
  if (g.result) return finish()
  phase = '后勤'
  const alive = jobs.filter((j) => j.u.hp > 0)
  for (const { u, a } of alive)
    if (a.type === 'repair') {
      const t = [...g.units, ...g.bases].find((x) => x.id === a.target)
      if (t && dist(u.at, t.at) === 1) {
        const max = 'class' in t ? stats[t.class].hp : t.kind === 'core' ? rules.coreHp : rules.postHp
        if (t.hp < max) {
          t.hp = Math.min(t.hp + 2, max)
          g.players[u.side].energy--
          emit(u.side, '修复耗能 1', 'energy')
          emit(u.side, '修复 ' + loc(t.at), 'repair', { at: t.at }, u.side)
          continue
        }
      }
      emit(u.side, '未能修复，未扣能量', 'halt', {}, u.side)
    }
  const builds = alive.flatMap(({ u, a }) => (a.type === 'build' ? [{ u, at: a.at }] : []))
  for (const { u, at } of builds) {
    if (getAt(g.units, at) || builds.some((b) => b.u !== u && eq(at, b.at))) {
      emit(u.side, '建造受阻 ' + loc(at), 'halt', { at }, u.side)
      continue
    }
    g.bases.push(base('post-' + r + '-' + u.id, u.side, 'post', at, false))
    g.players[u.side].energy -= rules.postCost
    emit(u.side, '前哨建成 ' + loc(at) + '  ·  −' + rules.postCost + ' 能量', 'build', { at })
  }
  g.bases.sort((a, b) => (a.id < b.id ? -1 : 1))
  supply(g)
  const arriving: Force[] = []
  for (const p of sides)
    for (const o of plans[p])
      if (o.type === 'deploy') {
        const b = byId(g.bases, o.baseId)
        if (!b?.online || getAt(g.units, b.at)) {
          emit(p, '部署失败，未扣能量', 'halt', {}, p)
          continue
        }
        const k = stats[o.class]
        arriving.push(unit('reinforce-' + p + '-' + r, p, o.class, b.at))
        g.players[p].energy -= k.cost
        emit(p, '部署 ' + loc(b.at) + '  ·  −' + k.cost + ' 能量', 'deploy', { at: b.at })
      }
  g.units.push(...arriving)
  snap(phase)
  phase = '轮末结算'
  supply(g)
  for (const u of g.units) {
    u.cut = u.supplied ? 0 : u.cut + 1
    if (u.cut >= 2 && u.hp > rules.cutHpFloor) {
      u.hp--
      emit(u.side, stats[u.class].name + loc(u.at) + ' 断供 −1', 'isolation', { at: u.at }, u.side)
    }
  }
  for (const s of g.sites) {
    const u = getAt(g.units, s.at)
    const prior = s.owner
    s.owner = u?.supplied && !g.units.some((t) => t.side !== u.side && dist(t.at, s.at) === 1) ? u.side : null
    if (s.owner !== prior)
      emit(s.owner, s.name + (s.owner === null ? ' 恢复中立' : ' 已控制'), 'site', { at: s.at })
  }
  for (const p of sides) {
    const pl = g.players[p],
      control = g.sites.map((s) => s.owner === p)
    const regular = income(g, p)
    let bonus = 0
    const satisfied =
      pl.objective === 'wings'
        ? control[0] && control[2]
        : control[1] &&
          g.bases.filter((b) => b.side !== p && b.kind === 'post' && b.initial && b.online).length < 2
    if (!pl.done) {
      pl.streak = satisfied ? pl.streak + 1 : 0
      if (pl.streak === 1) {
        pl.known = true
        emit(p, '战略预警 · ' + missions[pl.objective], 'objective')
      }
      if (pl.streak === 2) {
        pl.done = true
        bonus = rules.objectiveBonus
        emit(p, missions[pl.objective] + ' 达成  +' + bonus + ' 能量', 'objective')
      }
    }
    const cut = g.units.filter((u) => u.side === p && !u.supplied).length
    const previousEnergy = pl.energy
    pl.energy = Math.min(rules.maxEnergy, previousEnergy + regular + bonus)
    const overflow = previousEnergy + regular + bonus - pl.energy
    emit(
      p,
      '基础 +' +
        rules.baseIncome +
        ' · 站点 +' +
        (regular - rules.baseIncome) +
        (bonus ? ' · 任务 +' + bonus : '') +
        (overflow ? ' · 溢出 ' + overflow : '') +
        ' · 库存 ' +
        pl.energy +
        ' · 断供 ' +
        cut +
        ' 支',
      'income',
    )
    for (const b of g.bases)
      if (b.side === p && !b.online) emit(p, '前哨离线 ' + loc(b.at), 'offline', { at: b.at })
  }
  if (r >= rules.rounds) g.result = { winner: null, reason: 'limit' }
  if (g.training) g.result = { winner: g.units.some((u) => u.side === 1) ? null : 0, reason: 'training' }
  snap(phase)
  if (!g.result) g.round++
  pruneMarks()
  return finish()
}
export type Round = { plans: [Order[], Order[]]; frames: Frame[] }
export function message(v: View) {
  return {
    rulesVersion: rules.version,
    rules,
    deploymentCosts: Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, s.cost])),
    type: 'plan',
    seed: v.seed,
    round: v.round,
    player: v.side,
    observation: v,
    costs: { basic: 1, deploy: 1, conditional: 2 },
    legalOrderTemplates: v.ownUnits.map((u) => ({ unitId: u.id, actions: templates(v, u) })),
  }
}
