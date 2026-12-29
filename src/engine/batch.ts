import { ImportError, parseGame } from '../chess/pgn.ts'
import { buildReport } from '../chess/report.ts'
import type { Color, Game, OpeningBook } from '../chess/types.ts'
import { finished } from '../store/finish.ts'
import { gameId, getGame, saveGame } from '../store/library.ts'
import { listProfiles, subscribeProfiles } from '../store/profiles.ts'
import { sideOf } from '../store/stats.ts'
import { STRENGTHS, analyzeGame, type Strength } from './analyze.ts'
import type { Engine } from './uci.ts'

/** Партия с сайта, которую нужно разобрать */
export interface BatchGame {
  pgn: string
  white: string
  black: string
  side: Color
}

export interface Batch {
  status: 'idle' | 'running' | 'paused' | 'failed' | 'full' | 'done'
  total: number
  done: number
  /** Доля текущей партии, 0–1 */
  part: number
  now?: BatchGame
}

export interface BatchTools {
  createEngine: () => Engine
  workers: number
}

/*
  Очередь живёт вне экранов: можно ходить по сайту, пока партии разбираются.
  При перезагрузке она пропадает, но всё разобранное уже сохранено, а остальное легко выбрать снова.
*/
const IDLE: Batch = { status: 'idle', total: 0, done: 0, part: 0 }
let state = IDLE
let queue: BatchGame[] = []
let job: { strength: Strength; book: OpeningBook; tools: BatchTools; started: number } | null = null
let abort: AbortController | null = null
const listeners = new Set<() => void>()

function set(patch: Partial<Batch>) {
  state = { ...state, ...patch }
  listeners.forEach((f) => f())
}

export const batchState = () => state
export function subscribeBatch(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function startBatch(games: BatchGame[], strength: Strength, book: OpeningBook, tools: BatchTools) {
  if (state.status === 'running' || !games.length) return
  queue = [...games]
  job = { strength, book, tools, started: Date.now() }
  state = { ...IDLE, total: games.length }
  void run()
}

/** Текущая партия после паузы начнётся сначала, остальные не пострадают. */
export function pauseBatch() {
  if (state.status !== 'running') return
  abort?.abort()
  set({ status: 'paused', part: 0 })
}

export function resumeBatch() {
  if (state.status === 'paused' || state.status === 'failed') void run()
}

export function stopBatch() {
  abort?.abort()
  queue = []
  job = null
  state = IDLE
  set({})
}

/** false — в браузере кончилось место. */
async function review(item: BatchGame, signal: AbortSignal): Promise<boolean> {
  const { strength, book, tools, started } = job!
  let game: Game
  try {
    game = parseGame(item.pgn)
  } catch (e) {
    // Партия без ходов или с неизвестными правилами не должна останавливать остальные.
    if (e instanceof ImportError) return true
    throw e
  }
  const id = gameId(game.pgn)
  const ready = () => !!getGame(id)?.review.evals
  if (ready()) return true
  const evals = await analyzeGame(game, {
    ...tools, limits: STRENGTHS[strength], signal,
    onProgress: (_, done, total) => { if (!signal.aborted) set({ part: done / total }) },
  })
  signal.throwIfAborted()
  // Пока считали, эту партию могли открыть и разобрать отдельно.
  if (ready()) return true
  const { white, black, result, date } = game
  // Порядок в списке такой же, как на сайте: новые сверху.
  const entry = { id, savedAt: started - state.done, white, black, result, date, strength, side: item.side }
  return saveGame(finished(entry, game, evals, buildReport(game, evals, book)), { pgn: game.pgn, evals, lines: getGame(id)?.review.lines }, false)
}

async function run() {
  const own = (abort = new AbortController())
  set({ status: 'running', part: 0 })
  try {
    while (queue.length) {
      set({ now: queue[0], part: 0 })
      const saved = await review(queue[0], own.signal)
      if (own.signal.aborted) return
      if (!saved) {
        queue = []
        return set({ status: 'full', now: undefined })
      }
      queue.shift()
      set({ done: state.done + 1 })
    }
    set({ status: 'done', now: undefined, part: 0 })
  } catch (e) {
    if (own.signal.aborted) return
    console.error(e)
    set({ status: 'failed', part: 0 })
  }
}

// Ник отвязали или вышли из аккаунта: его партии больше не нужны.
subscribeProfiles(() => {
  const names = Object.values(listProfiles())
  if (state.now && !sideOf(state.now, names)) stopBatch()
})
