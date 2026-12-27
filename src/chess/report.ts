import { Chess } from 'chess.js'
import { CATEGORY_ORDER } from './categories.ts'
import { cappedCp, gameAccuracy, moveAccuracy, winPercent, winPercentFor } from './score.ts'
import { exchangeGain, sacrifice } from './see.ts'
import type {
  Category,
  Color,
  Game,
  OpeningBook,
  Phase,
  Ply,
  PositionEval,
  Report,
  SideReport,
  Verdict,
} from './types.ts'

export const openingKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/** Оценка законченной позиции: движок в ней уже не нужен. */
export function terminalEval(fen: string): PositionEval | null {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) {
    return { depth: 0, lines: [{ score: { mate: 0, by: chess.turn() === 'w' ? 'b' : 'w' }, pv: [] }] }
  }
  if (chess.isStalemate() || chess.isInsufficientMaterial()) {
    return { depth: 0, lines: [{ score: { cp: 0 }, pv: [] }] }
  }
  return null
}

function phaseOf(fen: string): Phase {
  const [board] = fen.split(' ')
  const heavy = board.replace(/[^qrbnQRBN]/g, '').length
  if (heavy <= 6) return 'endgame'
  const rows = board.split('/')
  const sparse =
    rows[7].replace(/[^KQRBN]/g, '').length < 4 || rows[0].replace(/[^kqrbn]/g, '').length < 4
  return heavy <= 10 || sparse ? 'middlegame' : 'opening'
}

function wonForFree(ply: Ply): boolean {
  if (!ply.captured) return false
  return exchangeGain(new Chess(ply.before), ply.to as never) >= 2
}

export function classify(plies: Ply[], i: number, evals: PositionEval[], verdicts: Verdict[], bookPly: number): Verdict {
  const ply = plies[i]
  const [first, second] = evals[i].lines
  const best = first.pv[0]
  const before = winPercentFor(first.score, ply.color)
  const after = winPercentFor(evals[i + 1].lines[0].score, ply.color)
  const isBest = ply.uci === best
  const loss = isBest ? 0 : Math.max(0, before - after)
  const make = (category: Category, accuracy = moveAccuracy(loss)): Verdict => ({ category, loss, accuracy, best })

  if (i < bookPly && loss < 10) return make('book', 100)
  const position = new Chess(ply.before)
  if (position.moves().length === 1) return make('forced', 100)
  const score = evals[i + 1].lines[0].score
  if ('mate' in score && score.mate === 0) return make('best', 100)

  if (loss < 2) {
    const alternative = second ? winPercentFor(second.score, ply.color) : before
    if (after >= 40 && alternative < 97 && sacrifice(ply.after, ply.to, ply.captured, plies[i - 2]?.after)) return make('brilliant')
    const recapture = i > 0 && plies[i - 1].captured !== undefined && plies[i - 1].to === ply.to
    const only = isBest && second && before - alternative >= 12 && after >= 35
    if (only && !position.isCheck() && !recapture && !wonForFree(ply)) return make('great')
    return make(isBest ? 'best' : 'excellent')
  }
  if (loss < 5) return make('good')
  if (loss < 10) return make('inaccuracy')
  // Соперник ошибся, а ход вернул ему подарок, но позицию не проиграл.
  if ((verdicts[i - 1]?.loss ?? 0) >= 10 && after >= 35) return make('miss')
  return make(loss < 20 ? 'mistake' : 'blunder')
}

/** Сколько первых ходов есть в дебютной базе и как называется последняя найденная позиция. */
export function bookPlies(plies: Ply[], book: OpeningBook): { ply: number; opening: Report['opening'] } {
  let opening: Report['opening']
  plies.slice(0, 40).forEach((p, i) => {
    const hit = book[openingKey(p.after)]
    if (hit) opening = { eco: hit[0], name: hit[1], ply: i + 1 }
  })
  return { ply: opening?.ply ?? 0, opening }
}

export function buildReport(game: Game, evals: PositionEval[], book: OpeningBook): Report {
  const { plies } = game
  const { ply: bookPly, opening } = bookPlies(plies, book)

  const verdicts: Verdict[] = []
  plies.forEach((_, i) => verdicts.push(classify(plies, i, evals, verdicts, bookPly)))

  const order: Phase[] = ['opening', 'middlegame', 'endgame']
  let reached = 0
  const phases = plies.map((p) => {
    reached = Math.max(reached, order.indexOf(phaseOf(p.before)))
    return order[reached]
  })
  const from = (phase: Phase) => {
    const i = phases.indexOf(phase)
    return i < 0 ? undefined : i
  }

  const wins = evals.map((e) => winPercent(e.lines[0].score))
  const colors = plies.map((p) => p.color)
  const accuracies = verdicts.map((v) => v.accuracy)

  const side = (color: Color): SideReport => {
    const mine = plies.flatMap((p, i) => (p.color === color ? [i] : []))
    const counts = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, 0])) as Record<Category, number>
    let cpLoss = 0
    for (const i of mine) {
      counts[verdicts[i].category]++
      if (verdicts[i].loss > 0) {
        const diff = cappedCp(evals[i].lines[0].score) - cappedCp(evals[i + 1].lines[0].score)
        cpLoss += Math.max(0, color === 'w' ? diff : -diff)
      }
    }
    const byPhase: SideReport['phases'] = {}
    for (const phase of order) {
      const xs = mine.filter((i) => phases[i] === phase).map((i) => accuracies[i])
      if (xs.length) byPhase[phase] = xs.reduce((a, b) => a + b, 0) / xs.length
    }
    return {
      accuracy: gameAccuracy(wins, accuracies, colors, color),
      acpl: mine.length ? Math.round(cpLoss / mine.length) : 0,
      counts,
      phases: byPhase,
    }
  }

  return {
    verdicts,
    opening,
    middlegameFrom: from('middlegame'),
    endgameFrom: from('endgame'),
    white: side('w'),
    black: side('b'),
  }
}
