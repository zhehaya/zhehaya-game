import { start, observe, resolve, sides, rules } from './engine.ts'
import type { View, Game, Round, Order, Side, Mission } from './engine.ts'
import { botMission } from './bot.ts'
export type ModeName = 'standard' | 'expert' | 'hotseat' | 'training'
export const modes = { standard: '标准对局', expert: '竞赛对局', hotseat: '双人热座', training: '新手演练' }
export type Match = { mode: ModeName; game: Game; views: [View, View]; history: Round[] }
export const create = (seed: number, mode: ModeName): Match => {
  const game = start(seed, ['wings', mode === 'hotseat' ? 'wings' : botMission(seed, 1)], mode === 'training')
  return { mode, game, views: [observe(game, 0), observe(game, 1)], history: [] }
}
export function setGoal(m: Match, p: Side, key: Mission): Match {
  if (m.history.length) return m
  const game = structuredClone(m.game)
  game.players[p].objective = key
  return { ...m, game, views: [observe(game, 0), observe(game, 1)] }
}
export function advance(m: Match, plans: [Order[], Order[]]): Match {
  if (m.game.result) throw Error('MATCH_OVER')
  const { game, views, frames } = resolve(m.game, plans, m.views)
  return { ...m, game, views, history: [...m.history, { plans, frames }] }
}
export function digest(game: Game) {
  // Compact deterministic replay checksum, not an authentication mechanism.
  let hash = 2166136261
  for (const c of JSON.stringify(game)) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}
export const replay = (m: Match) => ({
  rulesVersion: rules.version,
  mode: m.mode,
  seed: m.game.seed,
  goals: m.game.players.map((p) => p.objective),
  rounds: m.history.map((r) => ({ plans: r.plans, checks: r.frames.map((f) => digest(f.game)) })),
  result: m.game.result,
})
export function restore(data: ReturnType<typeof replay>) {
  if (
    data.rulesVersion !== rules.version ||
    !Object.hasOwn(modes, data.mode) ||
    !Number.isSafeInteger(data.seed) ||
    data.rounds.length > rules.rounds
  )
    throw Error('INVALID_FILE')
  let m = create(data.seed, data.mode)
  for (const p of sides) {
    if (!['wings', 'pressure'].includes(data.goals[p])) throw Error('INVALID_OBJECTIVE')
    m = setGoal(m, p, data.goals[p])
  }
  for (const r of data.rounds) {
    m = advance(m, r.plans)
    const hashes = m.history.at(-1)!.frames.map((f) => digest(f.game))
    if (JSON.stringify(hashes) !== JSON.stringify(r.checks)) throw Error('CHECKSUM')
  }
  if (JSON.stringify(data.result) !== JSON.stringify(m.game.result)) throw Error('RESULT_MISMATCH')
  return m
}
