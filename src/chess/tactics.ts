import { Chess } from 'chess.js'
import { parseUci } from './notation.ts'
import { VALUE, exchangeGain, sacrifice, worstHanging } from './see.ts'
import type { Ply } from './types.ts'

/** Фигуры, на которые нападает сходившая фигура и которые соперник не отдаст даром. */
export function forkTargets(fen: string, uci: string): string[] {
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

/** Та же позиция, будто соперник пропустил ход: видно, чем ему грозят. Под шахом пропустить нельзя. */
function passed(after: string): Chess | null {
  if (new Chess(after).isCheck()) return null
  const parts = after.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return new Chess(parts.join(' '))
}

/** Чем ход усложняет сопернику жизнь. */
export type Trick =
  | { k: 'sacrifice'; piece: string; square: string }
  | { k: 'mateThreat'; san: string }
  | { k: 'fork'; a: string; b: string }
  | { k: 'attack'; piece: string; square: string }

type Move = Pick<Ply, 'uci' | 'to' | 'before' | 'after' | 'captured'>

export function trickOf(move: Move, previousAfter?: string): Trick | null {
  const given = sacrifice(move.after, move.to, move.captured, previousAfter, true)
  if (given) return { k: 'sacrifice', piece: given.piece, square: given.square }
  // Сходившую фигуру побьют, и угрозы не станет: это обычный размен.
  if (exchangeGain(new Chess(move.after), move.to as never) > 0) return null
  const next = passed(move.after)
  const san = next?.moves().find((m) => m.endsWith('#'))
  if (san) return { k: 'mateThreat', san }
  const [a, b] = forkTargets(move.before, move.uci)
  if (b) return { k: 'fork', a, b }
  const target = next && worstHanging(next)
  if (!target || target.gain < 2) return null
  // Фигура висела и до хода: новой угрозы нет.
  if (exchangeGain(new Chess(move.before), target.square) >= target.gain) return null
  return { k: 'attack', piece: target.piece, square: target.square }
}

/** То же для хода, который не сделали. */
export function trickOfUci(before: string, uci: string, previousAfter?: string): Trick | null {
  const { to, captured, after } = new Chess(before).move(parseUci(uci))
  return trickOf({ uci, to, before, after, captured }, previousAfter)
}
