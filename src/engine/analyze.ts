import { terminalEval } from '../chess/report.ts'
import type { Game, PositionEval } from '../chess/types.ts'
import type { Engine, Limits } from './uci.ts'

export type Strength = 'fast' | 'normal' | 'deep'

// Повторный разбор должен давать те же оценки, поэтому работу ограничивают nodes.
// Время только страхует: на очень слабом устройстве партия иначе считалась бы слишком долго.
export const STRENGTHS: Record<Strength, Limits> = {
  fast: { depth: 14, lines: 2, nodes: 400_000, time: 5_000 },
  normal: { depth: 18, lines: 2, nodes: 1_500_000, time: 15_000 },
  deep: { depth: 22, lines: 2, nodes: 6_000_000, time: 45_000 },
}

const PV_LIMIT = 10

export interface AnalyzeOptions {
  createEngine: () => Engine
  workers: number
  limits: Limits
  signal?: AbortSignal
  /** Вызывается на каждую готовую позицию. Массив можно хранить: он каждый раз новый. */
  onProgress?: (evals: (PositionEval | undefined)[], done: number, total: number) => void
}

/** Оценивает все позиции партии, раздавая их пулу движков. */
export async function analyzeGame(game: Game, options: AnalyzeOptions): Promise<PositionEval[]> {
  const fens = [game.startFen, ...game.plies.map((p) => p.after)]
  const evals: (PositionEval | undefined)[] = fens.map((fen) => terminalEval(fen) ?? undefined)
  const todo = fens.flatMap((_, i) => (evals[i] ? [] : [i]))
  let done = fens.length - todo.length
  const engines: Engine[] = []
  const stop = () => engines.forEach((e) => e.close())
  options.signal?.addEventListener('abort', stop)

  try {
    options.signal?.throwIfAborted()
    const workers = Array.from({ length: Math.min(options.workers, todo.length) }, async () => {
      const engine = options.createEngine()
      engines.push(engine)
      for (let i = todo.shift(); i !== undefined; i = todo.shift()) {
        const result = await engine.search(fens[i], options.limits, { fresh: true })
        evals[i] = {
          depth: result.depth,
          lines: result.lines.map((l) => ({ score: l.score, pv: l.pv.slice(0, PV_LIMIT) })),
        }
        done++
        options.onProgress?.([...evals], done, fens.length)
      }
    })
    await Promise.all(workers)
  } catch (e) {
    options.signal?.throwIfAborted()
    throw e
  } finally {
    options.signal?.removeEventListener('abort', stop)
    stop()
  }
  return evals as PositionEval[]
}
