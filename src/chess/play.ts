import { Chess } from 'chess.js'
import { parseUci } from './notation.ts'
import type { Color, Ply } from './types.ts'

export type End = 'checkmate' | 'stalemate' | 'draw'

export interface Played {
  plies: Ply[]
  fen: string
  turn: Color
  end?: End
}

function replay(start: string, moves: string[]) {
  const chess = new Chess(start)
  const plies = moves.map((uci): Ply => {
    const moveNumber = chess.moveNumber()
    const m = chess.move(parseUci(uci))
    return { color: m.color, moveNumber, san: m.san, uci, from: m.from, to: m.to, before: m.before, after: m.after, captured: m.captured }
  })
  return { chess, plies }
}

/** Партия от заданной позиции. Проигрывается целиком: повторение позиций по одной доске не увидеть. */
export function playedFrom(start: string, moves: string[]): Played {
  const { chess, plies } = replay(start, moves)
  const end = chess.isCheckmate() ? 'checkmate' : chess.isStalemate() ? 'stalemate' : chess.isDraw() ? 'draw' : undefined
  return { plies, fen: chess.fen(), turn: chess.turn(), end }
}

/** Отменяет ходы до прошлого своего. */
export function takeBack(moves: string[], start: string, side: Color): string[] {
  const first = start.split(' ')[1] as Color
  let length = moves.length - 1
  while (length > 0 && (length % 2 === 0 ? first : first === 'w' ? 'b' : 'w') !== side) length--
  return moves.slice(0, Math.max(0, length))
}

/** Запись для разбора. */
export function playedPgn(start: string, moves: string[], names: Record<Color, string>): string {
  const { chess } = replay(start, moves)
  const result = chess.isCheckmate() ? (chess.turn() === 'w' ? '0-1' : '1-0') : chess.isDraw() || chess.isStalemate() ? '1/2-1/2' : '*'
  const now = new Date()
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('.')
  for (const [tag, value] of Object.entries({ Event: 'Blunderlab', Date: date, White: names.w, Black: names.b, Result: result })) chess.setHeader(tag, value)
  return chess.pgn()
}
