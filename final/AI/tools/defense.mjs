import { create, advance } from '../src/match.ts'
import { choose } from '../src/bot.ts'
import { stats, dist, eq, validate, templates, coreHp } from '../src/engine.ts'
// Deliberately passive baseline. Hold the near energy site and repair or replace
// the core garrison. Fire only at enemies already visible and in range.
function hold(v) {
  const core = v.bases.find((x) => x.side === v.side && x.kind === 'core'),
    post = v.sites[v.side === 0 ? 3 : 4]
  const menu = [],
    used = new Set()
  function add(o) {
    if (validate(v, [...menu, o])) return false
    menu.push(o)
    if (o.type === 'march') used.add(String(o.path.at(-1)))
    return true
  }
  const occupied = (a) => [...v.ownUnits, ...v.visibleEnemies].some((t) => eq(a, t.at))
  const enemy = [...v.visibleEnemies].sort((a, b) => dist(a.at, core.at) - dist(b.at, core.at) || a.hp - b.hp)
  if (!occupied(core.at)) add({ type: 'deploy', class: 'guard', baseId: core.id })
  for (const u of v.ownUnits) {
    const heal = [core, ...v.ownUnits].filter(
      (x) => dist(x.at, u.at) === 1 && x.hp < (x.class ? stats[x.class].hp : 10),
    )
    if (u.class === 'engineer' && heal.length && add({ type: 'repair', target: heal[0].id, unitId: u.id }))
      continue
    const victim = enemy.find((e) => dist(u.at, e.at) <= stats[u.class].range)
    if (victim && add({ unitId: u.id, type: 'attack', at: victim.at })) continue
    if (eq(u.at, core.at) || u.class === 'engineer' || eq(u.at, post.at)) continue
    const goal = u.class === 'scout' ? post.at : core.at
    const choices = templates(v, u)
      .filter(
        (o) =>
          o.type === 'march' && !o.path.some((c) => occupied(c) || used.has(String(c)) || eq(c, core.at)),
      )
      .sort((a, b) => dist(a.path.at(-1), goal) - dist(b.path.at(-1), goal))
    const opt = choices[0]
    if (opt && dist(opt.path.at(-1), goal) < dist(u.at, goal)) add({ unitId: u.id, ...opt })
  }
  return menu
}
const rows = []
for (let i = 0; i < 8; i++)
  for (const p of [0, 1]) {
    let m = create(319333 + 7919 * i, 'hotseat')
    while (!m.game.result)
      m = advance(
        m,
        m.views.map((v, s) => (s === p ? hold(v) : choose(v, 'expert'))),
      )
    rows.push({
      seed: m.game.seed,
      defender: p,
      rounds: m.history.length,
      coreHp: coreHp(m.game, p),
      winner: m.game.result.winner,
    })
  }
console.table(rows)
console.log(
  'Cores destroyed:',
  rows.filter((x) => x.coreHp === 0).length,
  'Draws:',
  rows.filter((x) => x.winner === null).length,
)
