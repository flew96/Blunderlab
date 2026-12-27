import { Chess, type Square } from 'chess.js'
import { figurine, parseUci, sanOf } from './notation.ts'
import { winPercentFor } from './score.ts'
import { VALUE, exchangeGain, material, worstHanging } from './see.ts'
import type { Game, Ply, PositionEval, Report, Score } from './types.ts'

/** Что можно сказать о ходе. Слова подбирает словарь языка, здесь только шахматы. */
export type Fact =
  | { k: 'checkmate' }
  | { k: 'sacrifice'; piece: string; square: string; mate: number | null; winning: boolean }
  | { k: 'only'; score: Score; second?: { san: string; score: Score } }
  | { k: 'top' }
  | { k: 'near'; san: string }
  | { k: 'fine'; san: string }
  | { k: 'theory' }
  | { k: 'forced' }
  | { k: 'swing'; from: Score; to: Score }
  | { k: 'getsMated'; san: string; n: number }
  | { k: 'hangs'; piece: string; square: string; san: string }
  | { k: 'losesAt'; square: string; san: string }
  | { k: 'fork'; san: string; a: string; b: string }
  | { k: 'losesMaterial'; san: string; gain: number }
  | { k: 'missedMate'; san: string; n: number }
  | { k: 'missedCapture'; san: string; piece: string }
  | { k: 'missedFork'; san: string; a: string; b: string }
  | { k: 'missedMaterial'; san: string; gain: number }
  | { k: 'stronger'; san: string }

/** Фигуры, на которые нападает сходившая фигура и которые соперник не отдаст даром. */
function forkTargets(fen: string, uci: string): string[] {
  const chess = new Chess(fen)
  const { to } = chess.move(parseUci(uci))
  const attacker = chess.get(to)
  // Если вилочную фигуру просто забирают, вилки нет.
  if (!attacker || exchangeGain(chess, to) > 0) return []
  const targets: string[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color === attacker.color || cell.type === 'p') continue
      if (!chess.attackers(cell.square, attacker.color).includes(to)) continue
      const defended = chess.attackers(cell.square, cell.color).length > 0
      if (cell.type === 'k' || VALUE[cell.type] > VALUE[attacker.type] || !defended) targets.push(cell.type)
    }
  }
  return targets.length < 2 ? [] : targets.sort((a, b) => VALUE[b] - VALUE[a])
}

/** Сколько материала сторона, чей ход, набирает в линии. Считаем там, где размены закончились. */
function lineGain(fen: string, pv: string[]): number {
  const chess = new Chess(fen)
  const sign = chess.turn() === 'w' ? 1 : -1
  const start = material(chess)
  let settled = 0
  for (const uci of pv.slice(0, 8)) {
    try {
      chess.move(parseUci(uci))
    } catch {
      break
    }
    if (!worstHanging(chess)) settled = (material(chess) - start) * sign
  }
  return settled
}

const mateFor = (score: Score, color: string) => ('mate' in score && score.by === color ? score.mate : null)

/** Чем плох ход: что теперь может сделать соперник. */
function refutation(ply: Ply, after: PositionEval): Fact | null {
  const [line] = after.lines
  const reply = line.pv[0]
  if (!reply) return null
  const san = figurine(sanOf(ply.after, reply))
  const mate = mateFor(line.score, ply.color === 'w' ? 'b' : 'w')
  if (mate) return { k: 'getsMated', san, n: mate }

  const chess = new Chess(ply.after)
  const to = parseUci(reply).to as Square
  const target = chess.get(to)
  const total = lineGain(ply.after, line.pv)
  if (target) {
    const gain = exchangeGain(chess, to)
    // Взятая пешка редко объясняет потерю фигуры, поэтому смотрим, чем кончается линия.
    if (gain >= VALUE[target.type] && total <= gain + 1) return { k: 'hangs', piece: target.type, square: to, san }
    if (gain > 0 && total <= gain + 1) return { k: 'losesAt', square: to, san }
  }
  const [a, b] = forkTargets(ply.after, reply)
  if (b && total > 0) return { k: 'fork', san, a, b }
  if (total > 0) return { k: 'losesMaterial', san, gain: total }
  return null
}

/** Чем хорош ход, который не сделали. */
function missedIdea(ply: Ply, before: PositionEval): Fact | null {
  const [line] = before.lines
  const best = line.pv[0]
  if (!best) return null
  const san = figurine(sanOf(ply.before, best))
  const mate = mateFor(line.score, ply.color)
  if (mate) return { k: 'missedMate', san, n: mate }
  const chess = new Chess(ply.before)
  const to = parseUci(best).to as Square
  const target = chess.get(to)
  if (target && exchangeGain(chess, to) >= 2) return { k: 'missedCapture', san, piece: target.type }
  const gain = lineGain(ply.before, line.pv)
  const [a, b] = forkTargets(ply.before, best)
  if (b && gain > 0) return { k: 'missedFork', san, a, b }
  if (gain >= 2) return { k: 'missedMaterial', san, gain }
  return { k: 'stronger', san }
}

export function explain(game: Pick<Game, 'plies'>, evals: PositionEval[], report: Pick<Report, 'verdicts'>, i: number): Fact[] {
  const ply = game.plies[i]
  const verdict = report.verdicts[i]
  const from = evals[i].lines[0].score
  const to = evals[i + 1].lines[0].score
  const san = verdict.best ? figurine(sanOf(ply.before, verdict.best)) : ''
  const swing: Fact = { k: 'swing', from, to }
  if ('mate' in to && to.mate === 0) return [{ k: 'checkmate' }]

  switch (verdict.category) {
    case 'brilliant': {
      const hanging = worstHanging(new Chess(ply.after))
      if (!hanging) return [{ k: 'top' }]
      const mate = mateFor(to, ply.color)
      const winning = winPercentFor(to, ply.color) >= 65
      const fact: Fact = { k: 'sacrifice', piece: hanging.piece, square: hanging.square, mate, winning }
      return mate ? [fact] : [fact, swing]
    }
    case 'great': {
      const second = evals[i].lines[1]
      const alt = second?.pv[0] ? { san: figurine(sanOf(ply.before, second.pv[0])), score: second.score } : undefined
      return [{ k: 'only', score: from, second: alt }]
    }
    case 'best':
      return [{ k: 'top' }]
    case 'excellent':
      return san ? [{ k: 'near', san }] : [{ k: 'top' }]
    case 'good':
      return [{ k: 'fine', san }, swing]
    case 'book':
      return [{ k: 'theory' }]
    case 'forced':
      return [{ k: 'forced' }]
    default:
      return [refutation(ply, evals[i + 1]) ?? swing, missedIdea(ply, evals[i])].filter((f) => f !== null)
  }
}
