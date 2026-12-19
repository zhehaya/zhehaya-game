import { byId, dist, eq, index, loc, marchSteps, near, walkable } from './engine.ts'
import type { Action, Hex, MarchStep, Order, View } from './engine.ts'

// Editor-only information. The referee, saved plans and replays always get plain Orders.
export type Queued = { order: Order; manual?: boolean; manualElse?: boolean }
type Move = { unitId: string; path: Hex[]; command: number }
type LateMove = { order: Extract<Order, { type: 'conditional' }>; command: number; bit: number }
export type RouteRisk = {
  late: boolean
  step: number
  at: Hex
  commands: number[]
  cause: 'ally' | 'enemy' | 'collision'
}

export function replaceOrder(queue: Queued[], item: Queued) {
  const o = item.order
  const rest = queue.filter(({ order: a }) =>
    o.type === 'deploy' ? a.type !== 'deploy' : a.type === 'deploy' || a.unitId !== o.unitId,
  )
  return [...rest, item]
}

// A two-step shortest path on a hex grid has at most two possible intermediate cells.
// Keep the original choice first, so equally good routes do not flicker when editing.
function variants(v: View, { order, manual, manualElse }: Queued): Order[] {
  if (order.type !== 'march' && order.type !== 'conditional') return [order]
  const u = byId(v.ownUnits, order.unitId)!
  function paths<T extends Action>(a: T, fixed?: boolean): T[] {
    if (fixed || a.type !== 'march' || a.path.length !== 2 || dist(u.at, a.path[1]) !== 2) return [a]
    const [via, end] = a.path
    const alt = near(u.at).find((t) => !eq(t, via) && dist(t, end) === 1 && walkable(v, u, t))
    return alt ? [a, { ...a, path: [alt, end] }] : [a]
  }
  if (order.type === 'march') return paths(order, manual)
  const yes = paths(order.then, manual)
  if (!order.else) return yes.map((then) => ({ ...order, then }))
  const no = paths(order.else, manualElse)
  return yes.flatMap((then) => no.map((otherwise) => ({ ...order, then, else: otherwise })))
}

// A branch can itself establish that a tile will be occupied or empty before the first late step.
// Infer only what follows from the predicates, without predicting which branch will fire.
function branchPositions(start: Map<string, Hex>, allies: Set<string>, late: LateMove[], mask: number) {
  const empty: Hex[] = []
  const enemy: Hex[] = []
  const unseen: Hex[] = []
  const noNearby: Hex[] = []
  for (const { order, bit } of late) {
    const { at, type } = order.if
    if (type === 'confirmedEmptyAt' && mask & bit) empty.push(at)
    if (type === 'enemyVisibleAt') (mask & bit ? enemy : unseen).push(at)
    if (type === 'enemyVisibleNear' && !(mask & bit)) noNearby.push(at)
  }
  const excluded = (at: Hex) =>
    empty.some((p) => eq(p, at)) || unseen.some((p) => eq(p, at)) || noNearby.some((p) => dist(p, at) <= 1)
  if (enemy.some(excluded)) return
  const positions = new Map(start)
  for (const [id, at] of start) {
    if (allies.has(id)) {
      if (empty.some((p) => eq(p, at)) || enemy.some((p) => eq(p, at))) return
    } else if (excluded(at)) positions.delete(id)
  }
  for (const at of enemy) positions.set('if-' + index(at), at)
  return positions
}

function project(start: Map<string, Hex>, allies: Set<string>, orders: Order[]) {
  const early: Move[] = []
  const late: LateMove[] = []
  const tests = new Map<string, number>()
  orders.forEach((order, i) => {
    const command = i + 1
    if (order.type === 'march') early.push({ unitId: order.unitId, path: order.path, command })
    if (order.type !== 'conditional' || (order.then.type !== 'march' && order.else?.type !== 'march')) return
    // Identical predicates share a single outcome on the same frozen observation.
    const key = order.if.type + index(order.if.at)
    if (!tests.has(key)) tests.set(key, 1 << tests.size)
    late.push({ order, command, bit: tests.get(key)! })
  })
  const risks = new Map<string, RouteRisk>()
  function losses(steps: MarchStep<Move>[], conditional: boolean) {
    let lost = 0
    for (const [i, step] of steps.entries()) {
      for (const { move, to, occupiedBy, blocked } of step) {
        if (!blocked) continue
        lost += move.path.length - i
        const cause = occupiedBy === undefined ? 'collision' : allies.has(occupiedBy) ? 'ally' : 'enemy'
        const key = [conditional, i, index(to), cause].join('/')
        const risk = risks.get(key) ?? { late: conditional, step: i + 1, at: to, commands: [], cause }
        if (!risk.commands.includes(move.command)) risk.commands.push(move.command)
        risks.set(key, risk)
      }
    }
    return lost
  }
  const normal = marchSteps(start, early)
  const ordinaryLoss = losses(normal.steps, false)
  let branchLoss = 0
  // Evaluate alternative branches separately, never as simultaneous moves by one unit.
  const scenarios = late.length ? 1 << tests.size : 0
  for (let mask = 0; mask < scenarios; mask++) {
    const positions = branchPositions(normal.positions, allies, late, mask)
    if (!positions) continue
    const moves = late.flatMap(({ order, command, bit }) => {
      const a = mask & bit ? order.then : order.else
      return a?.type === 'march' ? [{ unitId: order.unitId, path: a.path, command }] : []
    })
    branchLoss += losses(marchSteps(positions, moves).steps, true)
  }
  return { orders, risks: [...risks.values()], ordinaryLoss, branchLoss }
}

// Search only equal-length alternatives, never change a destination, a pinned waypoint or a cost.
// Six slots bound the search to 64 plans, each with at most eight conditional outcomes.
export function planRoutes(v: View, queue: Queued[]) {
  const start = new Map([...v.ownUnits, ...v.visibleEnemies].map((u) => [u.id, u.at]))
  const allies = new Set(v.ownUnits.map((u) => u.id))
  const choices = queue.map((item) => variants(v, item))
  let best = project(
    start,
    allies,
    choices.map((list) => list[0]),
  )
  if (!best.risks.length || choices.every((list) => list.length === 1)) return best
  const candidate = [...best.orders]
  function search(i: number) {
    if (i === choices.length) {
      const plan = project(start, allies, [...candidate])
      if (
        plan.ordinaryLoss < best.ordinaryLoss ||
        (plan.ordinaryLoss === best.ordinaryLoss && plan.branchLoss < best.branchLoss)
      )
        best = plan
      return
    }
    for (const o of choices[i]) {
      candidate[i] = o
      search(i + 1)
      if (!best.risks.length) break
    }
  }
  search(0)
  return best
}

export function routeWarning(risk: RouteRisk) {
  const step = (risk.late ? '条件行军' : '普通行军') + '第 ' + risk.step + ' 步'
  const why = risk.cause === 'collision' ? '友军争抢' : risk.cause === 'ally' ? '友军占位' : '敌军占位'
  return '命令 ' + risk.commands.join('、') + ' · ' + step + '可能受阻，' + loc(risk.at) + ' ' + why
}
