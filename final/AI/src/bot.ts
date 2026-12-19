import {
  all,
  cost,
  rules,
  income,
  clearLine,
  byId,
  stats,
  observe,
  near,
  getAt,
  dist,
  eq,
  index,
  supply,
  resolve,
  templates,
  random,
  other,
  validate,
  zone,
  unit,
  valid,
} from './engine.ts'
import type { View, Hex, Game, Action, Order, Force, Kind, Side, Mission } from './engine.ts'
import { planRoutes } from './routes.ts'
export type Level = 'standard' | 'expert'

// Reconstruct an imperfect position using only observed contacts and public footprints.
function estimate(v: View): Game {
  const foe = other(v.side)
  const units = structuredClone(v.ownUnits)
  for (const t of v.visibleEnemies) units.push({ ...unit(t.id, foe, t.class, t.at), hp: t.hp })
  const visible = new Set(v.visibleCells.map(index))
  for (const m of v.lastSeen)
    if (!byId(units, m.id) && v.round - m.round <= 3) {
      let at = m.at
      for (const e of v.events)
        if (e.kind === 'trail' && e.side === foe && e.round >= m.round && e.zone === zone(at) && e.dir) {
          const dest: Hex = [at[0] + e.dir[0], at[1] + e.dir[1]]
          if (
            valid(dest) &&
            !visible.has(index(dest)) &&
            !getAt(units, dest) &&
            !getAt(v.bases, dest) &&
            (v.terrain[index(dest)] !== 'water' || m.class === 'scout')
          )
            at = dest
        }
      if (!visible.has(index(at)) && !getAt(units, at))
        units.push({ ...unit(m.id, foe, m.class, at), hp: m.hp })
    }
  const g: Game = {
    marks: v.side === 0 ? [structuredClone(v.contacts), []] : [[], structuredClone(v.contacts)],
    round: v.round,
    seed: v.seed,
    units,
    bases: structuredClone(v.bases),
    sites: structuredClone(v.sites),
    terrain: v.terrain,
    players: [
      { objective: 'wings', ...v.players[0] },
      { objective: 'wings', ...v.players[1] },
    ],
    result: null,
    training: false,
  }
  supply(g)
  return g
}
type Pick = { order: Order; score: number; to?: Hex; hit?: Hex }
// When more troops compete for the six orders, favor progress along an open approach.
// Start at all usable firing or construction positions, then work back through known free ground.
function approach(v: View, u: Force, goals: Hex[]) {
  const closed = new Set(
    [
      ...v.ownUnits.filter((t) => t.id !== u.id),
      ...v.visibleEnemies,
      ...v.bases.filter((b) => b.side !== u.side),
    ].map((t) => index(t.at)),
  )
  const steps = new Map<number, number>()
  const open: Hex[] = []
  const visit = (a: Hex, d: number) => {
    const i = index(a)
    if (steps.has(i) || closed.has(i) || v.terrain[i] === 'water') return
    steps.set(i, d)
    open.push(a)
  }
  for (const a of goals) visit(a, 0)
  for (const a of open) for (const b of near(a)) visit(b, steps.get(index(a))! + 1)
  return steps.has(index(u.at)) ? steps : undefined
}

function options(v: View, u: Force, model: Game, watched: Set<number>): Pick[] {
  const s = stats[u.class],
    p = u.side,
    foe = other(p)
  const allies = v.ownUnits,
    enemies = model.units.filter((t) => t.side !== p)
  const structures = v.bases.filter((b) => b.side === foe)
  const friendly = v.bases.filter((b) => b.side === p && b.online)
  const connected = (a: Hex) => friendly.some((b) => dist(a, b.at) <= 3)
  const occupied = (a: Hex) => getAt(allies, a) || getAt(v.visibleEnemies, a)
  const menu = templates(v, u)
  const picks: Pick[] = []
  const add = (a: Action, score: number) =>
    picks.push({
      order: { unitId: u.id, ...a },
      score,
      to: a.type === 'march' ? a.path.at(-1) : undefined,
      hit: a.type === 'attack' ? a.at : undefined,
    })
  const goal = structures.find((b) => b.kind === 'core')!.at
  const core = friendly.find((b) => b.kind === 'core')!.at
  const builder = u.class === 'engineer'
  const scout = u.class === 'scout'
  const enemiesAtHome = enemies.filter((t) => dist(t.at, core) <= 3)
  const defending = enemiesAtHome.length > 0 && dist(u.at, core) <= 4
  // With no income, keep one fighter on a supplied site until a relief force can form.
  const rebuild =
    !builder &&
    !scout &&
    allies.filter((t) => stats[t.class].atk >= 2).length <= 1 &&
    !allies.some((t) => t.class === 'scout') &&
    dist(u.at, goal) > 3
  const garrison = enemiesAtHome.some((t) => dist(t.at, core) <= stats[t.class].range)
  const guarded = allies.some((t) => t.id !== u.id && eq(t.at, core))
  const frontline = Math.min(...friendly.map((b) => dist(b.at, goal)))
  const blocked = new Set([...structures, ...v.visibleEnemies].map((b) => index(b.at)))
  const link = (a: Hex) => friendly.some((b) => dist(a, b.at) <= 4 && clearLine(b.at, a, blocked))
  let route: Map<number, number> | undefined
  if (!scout && !defending && !rebuild && allies.length >= v.resources.slots + 2) {
    if (!builder)
      route = approach(
        v,
        u,
        all.filter((a) => dist(a, goal) <= s.range),
      )
    else if (frontline > 4 && friendly.length <= rules.maxPosts) {
      const sites = all.filter(
        (a) =>
          dist(a, goal) <= 5 &&
          dist(a, goal) < frontline &&
          link(a) &&
          v.terrain[index(a)] === 'plain' &&
          !getAt(v.bases, a) &&
          !getAt(v.sites, a) &&
          !occupied(a),
      )
      route = approach(v, u, sites.flatMap(near))
    }
  }
  const stations = v.sites.filter((b) => connected(b.at) && (!getAt(allies, b.at) || eq(b.at, u.at)))
  const value = (a: Hex) => {
    const site = getAt(v.sites, a)
    const danger = enemies
      .filter((e) => dist(e.at, a) <= stats[e.class].range)
      .reduce((t, e) => t + stats[e.class].atk, 0)
    const d = dist(goal, a)
    const support = connected(a)
    const station = Math.min(9, ...stations.map((b) => dist(a, b.at)))
    const contact = enemies.some((e) => dist(a, e.at) <= s.range)
    const defend = defending ? Math.min(...enemiesAtHome.map((e) => dist(a, e.at))) : 0
    const advance = defending
      ? -defend * 3 + (defend <= s.range ? 5 : 0) + (garrison && !guarded && eq(a, core) ? 13 : 0)
      : builder
        ? -Math.abs(d - 4) * 3.8
        : scout || rebuild
          ? -station * 3.2
          : -d * 3.5 + (d <= s.range ? 10 : 0)
    return (
      advance +
      (site && support ? (defending ? 1 : scout || rebuild ? 13 : builder ? 2 : 3) : 0) +
      (enemies.some((e) => dist(a, e.at) === 1 && getAt(v.sites, e.at)) ? 2 : 0) +
      (contact && !builder ? 3 : 0) +
      (v.terrain[index(a)] === 'ruin' ? 1.5 : 0) +
      (support ? 1.5 : -Math.min(2, u.cut)) +
      (d <= s.range && !watched.has(index(a)) ? rules.ambushBonus * 1.75 : 0) -
      Math.min(danger, 7) * (builder ? 1.2 : 0.52)
    )
  }
  const home = value(u.at)
  for (const a of menu) {
    if (a.type === 'attack') {
      const victim = getAt(enemies, a.at),
        b = getAt(structures, a.at),
        site = getAt(v.sites, a.at)
      let score = 0
      if (victim)
        score =
          7 +
          s.atk * 1.2 +
          (victim.hp <= s.atk ? 4 : 0) +
          (site ? 2 : 0) +
          (dist(victim.at, core) <= 2 ? 12 : 0) +
          (getAt(v.visibleEnemies, a.at) ? 0 : -4)
      else if (b) score = (b.kind === 'core' ? 36 : 6) + (b.hp <= s.atk ? 5 : 0)
      else if (site && enemies.some((e) => dist(e.at, a.at) <= stats[e.class].steps)) score = 5.2
      if (score) add(a, score)
    }
    if (a.type === 'march') {
      if (a.path.some(occupied)) continue
      const dest = a.path.at(-1)!
      if (dist(dest, u.at) !== a.path.length) continue
      let val = value(dest) - home + (scout || builder || rebuild ? 0 : 2.4)
      if (route) {
        const remaining = route.get(index(dest))!
        const progress = route.get(index(u.at))! - remaining
        val = val * 0.22 + progress * 7 + (progress > 0 ? (builder ? 5 : Math.max(0, 5 - remaining)) : -2)
      }
      const station = getAt(v.sites, dest)
      add(a, val)
      if (
        station &&
        dist(u.at, dest) <= s.range &&
        enemies.some((e) => dist(e.at, dest) <= stats[e.class].steps)
      ) {
        picks.push({
          order: {
            unitId: u.id,
            type: 'conditional',
            if: { type: 'enemyVisibleAt', at: dest },
            then: { type: 'attack', at: dest },
            else: a,
          },
          to: dest,
          score: val + (s.atk >= 2 ? 3 : 1.1),
        })
      }
    }
    if (a.type === 'repair') {
      const x = [...allies, ...friendly].find((t) => t.id === a.target)
      if (x) {
        const lost =
          ('class' in x ? stats[x.class].hp : x.kind === 'core' ? rules.coreHp : rules.postHp) - x.hp
        if (lost) add(a, ('kind' in x && x.kind === 'core' ? 21 : 6) + lost * 2)
      }
    }
    if (a.type === 'build' && !occupied(a.at) && link(a.at)) {
      const d = dist(goal, a.at)
      const rescued = allies.filter((e) => !e.supplied && dist(e.at, a.at) <= 3).length
      if ((d <= 5 && d < frontline) || (rescued && d <= frontline && !connected(a.at)))
        add(a, 9 + (frontline - d) * 2 + rescued * 3)
    }
  }
  return picks
}
function pool(v: View, model: Game, predictedEnemy: View): Pick[] {
  const watched = new Set(predictedEnemy.visibleCells.map(index))
  const opts = v.ownUnits.flatMap((u) => options(v, u, model, watched))
  if (v.ownUnits.length >= rules.maxUnits) return opts
  const goal = v.bases.find((b) => b.side !== v.side && b.kind === 'core')!.at
  const core = v.bases.find((b) => b.side === v.side && b.kind === 'core')!
  const attack = v.visibleEnemies.filter((e) => dist(e.at, core.at) <= 3)
  const has = (k: Kind) => v.ownUnits.some((u) => u.class === k)
  const forward = v.bases.some((b) => b.side === v.side && b.online && dist(goal, b.at) <= 5)
  for (const b of v.bases)
    if (b.side === v.side && b.online && !getAt(v.ownUnits, b.at)) {
      const d = dist(b.at, goal)
      const danger = attack.length && b.kind === 'core'
      const order: Kind[] = ['guard', 'rider', 'engineer', 'scout']
      for (const kind of order) {
        if (stats[kind].cost > v.resources.energy) continue
        if (
          kind === 'scout' &&
          (has('scout') || !has('guard') || income(v, v.side) >= 3 || attack.length) &&
          !(danger && core.hp <= 3 && v.resources.energy < stats.guard.cost)
        )
          continue
        if (kind === 'engineer' && (has('engineer') || forward || !has('guard') || attack.length)) continue
        const priority =
          kind === 'engineer'
            ? 13
            : kind === 'scout'
              ? 6
              : kind === 'guard'
                ? d <= 4 || danger
                  ? 15
                  : 10
                : d > 4
                  ? 12
                  : 9
        opts.push({
          order: { type: 'deploy', class: kind, baseId: b.id },
          score: priority + (danger ? 14 : 0) - d * 0.8 + Math.max(0, 5 - v.ownUnits.length),
        })
      }
    }
  return opts
}
function sample(v: View, opts: Pick[], rng: () => number, noise: number): Order[] {
  let out: Order[] = []
  const used = new Set<string>(),
    dest = new Set<number>(),
    hits = new Map<number, number>()
  const rank = opts.map((t) => ({ t, n: t.score + noise * (rng() - 0.5) })).sort((a, b) => b.n - a.n)
  for (const { t, n } of rank) {
    const o = t.order,
      id = o.type === 'deploy' ? 'd' : o.unitId
    if (n <= 0.35 || used.has(id) || (t.to && dest.has(index(t.to)))) continue
    if (
      t.hit &&
      (hits.get(index(t.hit)) ?? 0) >=
        (getAt(v.visibleEnemies, t.hit)?.hp ?? getAt(v.bases, t.hit)?.hp ?? rules.coreHp)
    )
      continue
    const next = [...out, o]
    if (validate(v, next)) continue
    if (t.to && dest.size) {
      const plan = planRoutes(
        v,
        next.map((order) => ({ order })),
      )
      if (plan.risks.length) continue
      out = plan.orders
    } else out = next
    used.add(id)
    if (t.to) dest.add(index(t.to))
    if (t.hit) {
      const attacker = byId(v.ownUnits, id)!
      const cover = v.terrain[index(t.hit)] === 'ruin' && !!getAt(v.visibleEnemies, t.hit)
      const damage = Math.max(1, stats[attacker.class].atk - Number(!attacker.supplied) - Number(cover))
      hits.set(index(t.hit), (hits.get(index(t.hit)) ?? 0) + damage)
    }
    if (out.length === 6) break
  }
  return out
}
const grade = (g: Game, p: Side) => {
  const pl = g.players[p]
  const goal = g.bases.find((b) => b.side !== p && b.kind === 'core')!.at
  const core = g.bases.find((b) => b.side === p && b.kind === 'core')!
  const underFire = g.units.some((e) => e.side !== p && dist(e.at, core.at) <= stats[e.class].range)
  let n = income(g, p) * 7 + pl.energy * 0.95 + (!pl.done ? pl.streak : 0)
  for (const t of g.units)
    if (t.side === p) {
      const d = dist(goal, t.at)
      const st = stats[t.class]
      const combat = st.atk >= 2
      const contact = g.units.some((e) => e.side !== p && dist(e.at, t.at) <= st.range)
      n += 3 + t.hp * 2.6 + (t.supplied ? 1 : -Math.min(t.cut, 2) * 1.5) + (contact ? st.atk * 1.5 : 0)
      if (underFire && eq(t.at, core.at)) n += 15
      if (combat) n += (8 - d) * 1.65 + (d <= st.range ? 10 : 0)
      if (t.class === 'engineer') n -= Math.abs(d - 4) * 1.4
    }
  for (const b of g.bases)
    if (b.side === p && b.kind === 'post')
      n += b.hp + (b.online ? 3 + Math.max(0, 7 - dist(goal, b.at)) * 2 : 0)
  n += core.hp * 8
  return n
}
// Spend a spare action on one exact contact or likely crossing. Never consult the
// other player's marks, and never drop a reinforcement or shot to reserve a scan.
function scoutOrder(v: View, orders: Order[]): Order | undefined {
  if (cost(orders).slots >= v.resources.slots) return
  const scouts = v.ownUnits.filter(
    (u) => u.class === 'scout' && !orders.some((o) => o.type !== 'deploy' && o.unitId === u.id),
  )
  if (!scouts.length) return
  const seen = new Set(v.visibleCells.map(index))
  const trails = v.events.filter((e) => e.side !== v.side && e.kind === 'trail' && e.dir)
  const lost = v.lastSeen.filter((m) => !byId(v.visibleEnemies, m.id) && v.round - m.round <= 2)
  const predicted = new Set<number>()
  for (const m of lost)
    for (const e of trails) {
      if (e.zone !== zone(m.at) || e.round < m.round) continue
      const to: Hex = [m.at[0] + e.dir![0], m.at[1] + e.dir![1]]
      if (valid(to)) predicted.add(index(to))
    }
  const home = v.bases.find((b) => b.side === v.side && b.kind === 'core')!.at
  let best: Order | undefined,
    top = 3
  for (const at of all) {
    const scout = scouts.find((u) => dist(u.at, at) <= rules.scanRange)
    if (!scout || getAt(v.ownUnits, at) || getAt(v.bases, at)?.side === v.side) continue
    const i = index(at)
    const enemy = getAt(v.visibleEnemies, at)
    if (enemy && v.contacts.some((m) => m.id === enemy.id && m.until > v.round)) continue
    const fog = !seen.has(i)
    const escape = enemy && near(at).some((a) => !seen.has(index(a)))
    const crossing = v.visibleEnemies.some((e) => dist(e.at, at) <= stats[e.class].steps)
    const clue = Math.max(
      escape ? 4 : 0,
      fog && predicted.has(i) ? 6 : 0,
      fog && getAt(lost, at) ? 4 : 0,
      fog && crossing ? 2 : 0,
      fog && trails.some((e) => e.zone === zone(at)) ? 1 : 0,
    )
    const support = fog && orders.some((o) => o.type === 'conditional' && eq(o.if.at, at))
    if (!clue && !support) continue
    const score =
      clue +
      (support ? 8 : 0) +
      (dist(home, at) <= 2 ? 3 : 0) +
      Number(v.terrain[i] === 'forest') +
      Number(v.sites.some((s) => dist(s.at, at) <= 1))
    if (score > top) {
      top = score
      best = { type: 'scan', at, unitId: scout.id }
    }
  }
  return best
}

export function choose(v: View, level: Level = 'standard'): Order[] {
  const p = v.side,
    foe = other(p),
    rng = random((v.seed + 1) * 931 + v.round * 409 + p * 105)
  const model = estimate(v),
    opposing = observe(model, foe)
  const own = pool(v, model, opposing),
    enemy = pool(opposing, model, v)
  const expert = level === 'expert'
  const replies = Array.from({ length: expert ? 5 : 2 }, (_, i) => sample(opposing, enemy, rng, i * 2.6))
  let best: Order[] = [],
    top = -Infinity
  const seen = new Set<string>()
  for (let i = 0; i < (expert ? 18 : 4); i++) {
    const plan = sample(v, own, rng, i === 0 ? 0 : 2 + (i % 9))
    const key = JSON.stringify(plan)
    if (seen.has(key)) continue
    seen.add(key)
    const results: number[] = []
    for (const reply of replies) {
      // Avoid making a guess about an unknown supply cut a reason to reject a real plan.
      const possible = plan.filter((o) => o.type !== 'deploy' || byId(model.bases, o.baseId)?.online)
      const g = resolve(model, p === 0 ? [possible, reply] : [reply, possible], undefined, false).game
      results.push(
        g.result
          ? g.result.winner === p
            ? 5000
            : g.result.winner === foe
              ? -5000
              : 0
          : grade(g, p) - grade(g, foe),
      )
    }
    const score = results.reduce((a, b) => a + b, 0) / results.length + Math.min(...results) * 0.3
    if (score > top) {
      best = plan
      top = score
    }
  }
  const scan = scoutOrder(v, best)
  if (scan) best.push(scan)
  return best
}
export const botMission = (seed: number, p: Side): Mission => ((seed + p) % 3 === 0 ? 'pressure' : 'wings')
