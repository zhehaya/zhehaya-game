import { create, setGoal, advance } from '../src/match.ts'
import { choose } from '../src/bot.ts'
import { coreHp, cost, rules, sides, validate } from '../src/engine.ts'

const count = Number(process.argv[2] ?? 10)
const pairing = process.argv[3] ?? 'paired'
if (!Number.isSafeInteger(count) || count < 1 || !['paired', 'expert', 'standard'].includes(pairing))
  throw Error('Usage: node tools/benchmark.mjs <number of maps> [paired|expert|standard]')

const rows = []
const moves = { standard: { conditional: 0, slots: 0 }, expert: { conditional: 0, slots: 0 } }
for (let n = 0; n < count; n++) {
  for (const expert of pairing === 'paired' ? sides : [null]) {
    let m = create(1729 + 7919 * n, 'standard')
    for (const p of sides) m = setGoal(m, p, n % 2 ? 'pressure' : 'wings')
    const levels = sides.map((p) => (expert === null ? pairing : p === expert ? 'expert' : 'standard'))
    let scans = 0,
      tracked = 0,
      ambush = 0,
      builds = 0,
      deployments = 0,
      fromNewPosts = 0,
      firstHit = null,
      gap = 0,
      longestGap = 0
    const behind = [false, false]
    let thin = false,
      lateThin = false,
      rebuilt = false
    const eliminated = [false, false]
    while (!m.game.result) {
      const plans = m.views.map((v, p) => {
        const plan = choose(v, levels[p])
        const error = validate(v, plan)
        if (error) throw Error(error + ' seed ' + v.seed + ' seat ' + p)
        moves[levels[p]].conditional += plan.filter((o) => o.type === 'conditional').length
        moves[levels[p]].slots += cost(plan).slots
        return plan
      })
      m = advance(m, plans)
      const g = m.game
      const events = m.history.at(-1).frames.flatMap((f) => f.events)
      scans += plans.flat().filter((o) => o.type === 'scan').length
      tracked += events.filter((e) => e.kind === 'tracked').length
      ambush += events.reduce((n, e) => n + (e.bonus ?? 0), 0)
      builds += events.filter((e) => e.kind === 'build').length
      const arrived = events.filter((e) => e.kind === 'deploy')
      deployments += arrived.length
      fromNewPosts += arrived.filter((e) =>
        g.bases.some((b) => !b.initial && String(b.at) === String(e.at)),
      ).length
      if (!firstHit && events.some((e) => e.kind === 'damage' && e.text.startsWith('核心')))
        firstHit = m.history.length
      gap = events.some((e) => e.kind === 'damage') ? 0 : gap + 1
      longestGap = Math.max(gap, longestGap)
      if (!g.result) {
        if (g.units.length <= 4 && sides.every((p) => g.units.some((u) => u.side === p))) {
          thin = true
          if (m.history.length >= 20) lateThin = true
        }
        for (const p of sides) {
          if (!g.units.some((u) => u.side === p)) eliminated[p] = true
          else if (eliminated[p]) rebuilt = true
        }
        for (const p of sides) if (coreHp(g, p) < coreHp(g, 1 - p)) behind[p] = true
      }
    }
    const { winner, reason } = m.game.result
    rows.push({
      seed: m.game.seed,
      levels,
      winner,
      reason,
      rounds: m.history.length,
      core: sides.map((p) => coreHp(m.game, p)),
      firstHit,
      scans,
      tracked,
      ambush,
      builds,
      deployments,
      fromNewPosts,
      thin,
      lateThin,
      rebuilt,
      comeback: winner !== null && behind[winner],
      longestGap,
      left: m.game.units.length,
    })
  }
}
const total = (key) => rows.reduce((n, x) => n + x[key], 0)
const number = (predicate) => rows.filter(predicate).length
const lengths = rows.map((x) => x.rounds).sort((a, b) => a - b)
console.log(
  JSON.stringify(
    {
      version: rules.version,
      pairing,
      maps: count,
      games: rows.length,
      expert: number((x) => x.levels[x.winner] === 'expert'),
      standard: number((x) => x.levels[x.winner] === 'standard'),
      draws: number((x) => x.winner === null),
      limit: number((x) => x.reason === 'limit'),
      rounds: total('rounds'),
      min: lengths[0],
      max: lengths.at(-1),
      median: (lengths[Math.floor((lengths.length - 1) / 2)] + lengths[Math.floor(lengths.length / 2)]) / 2,
      atLeast20: number((x) => x.rounds >= 20),
      atLeast30: number((x) => x.rounds >= 30),
      atLeast40: number((x) => x.rounds >= 40),
      thin: number((x) => x.thin),
      lateThin: number((x) => x.lateThin),
      rebuilt: number((x) => x.rebuilt),
      comeback: number((x) => x.comeback),
      longestGap: Math.max(...rows.map((x) => x.longestGap)),
      scans: total('scans'),
      tracked: total('tracked'),
      ambush: total('ambush'),
      builds: total('builds'),
      deployments: total('deployments'),
      fromNewPosts: total('fromNewPosts'),
      moves,
      ...(process.argv.includes('--detail') ? { rows } : {}),
    },
    null,
    2,
  ),
)
