// Local NDJSON referee for trusted programs. One long-lived process per seat.
import { spawn } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { create, setGoal, advance, replay, restore } from '../src/match.ts'
import { message, validate, stats, rules, coreHp, sides } from '../src/engine.ts'
import { choose, botMission } from '../src/bot.ts'

const argv = process.argv.slice(2)
const value = (name, fallback) =>
  argv.includes('--' + name) ? argv[argv.indexOf('--' + name) + 1] : fallback
const config = async (s) => {
  if (s === 'expert' || s === 'standard') return s
  const command = JSON.parse(await readFile(s, 'utf8'))
  if (!Array.isArray(command) || !command.length || !command.every((a) => typeof a === 'string'))
    throw Error('Bot config must be a JSON array of program and arguments')
  return command
}
const timeout = Number(value('timeout', '5000'))
const memory = Number(value('memory', '0'))
const seed = Number(value('seed', '1729'))
function external(command, p) {
  if (memory)
    command = [
      process.platform === 'win32' ? 'python' : 'python3',
      fileURLToPath(new URL('./limit.py', import.meta.url)),
      String(memory),
      ...command,
    ]
  const child = spawn(command[0], command.slice(1), {
    shell: false,
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  let pending,
    failure,
    buffer = ''
  function fail(e) {
    failure = e
    if (pending) {
      clearTimeout(pending.timer)
      pending.reject(e)
      pending = null
    }
  }
  child.on('error', fail)
  child.stdin.on('error', fail)
  child.on('exit', (code) => fail(Error('Bot ' + p + ' exited: ' + code)))
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (part) => {
    buffer += part
    if (buffer.length > 65536) return fail(Error('Bot ' + p + ' output too long'))
    while (buffer.includes('\n')) {
      const pos = buffer.indexOf('\n')
      const line = buffer.slice(0, pos).trim()
      buffer = buffer.slice(pos + 1)
      if (!pending) return fail(Error('Unsolicited output from bot ' + p))
      try {
        const data = JSON.parse(line)
        clearTimeout(pending.timer)
        pending.resolve(data)
        pending = null
      } catch {
        return fail(Error('Malformed JSON from bot ' + p))
      }
    }
  })
  return {
    send(data) {
      return new Promise((resolve, reject) => {
        if (failure) return reject(failure)
        const timer = setTimeout(() => fail(Error('TIMEOUT bot ' + p)), timeout)
        pending = { resolve, reject, timer }
        child.stdin.write(JSON.stringify(data) + '\n')
      })
    },
    stop() {
      child.stdin.end()
      child.kill()
    },
  }
}
function seat(config, p) {
  if (typeof config !== 'string') return external(config, p)
  return {
    send: async (req) =>
      req.type === 'objective'
        ? { objective: botMission(seed, p) }
        : { plan: choose(req.observation, config) },
    stop() {},
  }
}
async function run() {
  if (value('verify')) {
    const data = JSON.parse(await readFile(value('verify'), 'utf8'))
    const m = restore(data)
    if (!m.game.result) throw Error('Incomplete replay')
    console.log('Replay verified:', m.history.length, 'rounds', m.game.result)
    return
  }
  if (
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed > 999999999 ||
    !Number.isSafeInteger(timeout) ||
    timeout < 1 ||
    !Number.isSafeInteger(memory) ||
    memory < 0
  )
    throw Error('Invalid seed, timeout or memory limit')
  const seats = (await Promise.all([config(value('a', 'standard')), config(value('b', 'expert'))])).map(seat)
  try {
    let m = create(seed, 'hotseat')
    const goals = await Promise.all(
      seats.map((s, p) =>
        s.send({
          rulesVersion: rules.version,
          rules,
          type: 'objective',
          player: p,
          seed,
          candidates: ['wings', 'pressure'],
          terrain: m.game.terrain,
          sites: m.game.sites,
          units: m.game.units,
          bases: m.game.bases,
          stats,
        }),
      ),
    )
    for (const p of [0, 1]) {
      if (!['wings', 'pressure'].includes(goals[p]?.objective)) throw Error('INVALID_OBJECTIVE bot ' + p)
      m = setGoal(m, p, goals[p].objective)
    }
    while (!m.game.result) {
      const plans = await Promise.all(
        seats.map(async (s, p) => {
          const obs = message(m.views[p])
          let error = null
          for (let attempt = 0; attempt < 3; attempt++) {
            const data = await s.send({ ...obs, error, attempt })
            error = validate(m.views[p], data?.plan)
            if (!error) return data.plan
          }
          throw Error('Illegal plan from bot ' + p + ': ' + error)
        }),
      )
      m = advance(m, plans)
      if (!argv.includes('--quiet'))
        console.log(
          'Round',
          m.history.length,
          'core HP',
          sides.map((p) => coreHp(m.game, p)).join(' - '),
          'energy',
          m.game.players.map((p) => p.energy).join(' - '),
        )
    }
    const data = replay(m)
    restore(data)
    if (value('out')) await writeFile(value('out'), JSON.stringify(data, null, 2), { flag: 'wx' })
    console.log(
      JSON.stringify({
        seed,
        rounds: m.history.length,
        coreHp: sides.map((p) => coreHp(m.game, p)),
        energy: m.game.players.map((p) => p.energy),
        ...m.game.result,
      }),
    )
  } finally {
    for (const s of seats) s.stop()
  }
}
run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
