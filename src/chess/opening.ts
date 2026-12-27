import { Chess } from 'chess.js'
import { openingKey } from './report.ts'
import type { OpeningBook } from './types.ts'

/** Дальше название дебюта почти не меняется, а считать партий приходится сотни. */
const PLIES = 24

/** Дебют по началу записи, без разбора всей партии. */
export function openingOf(pgn: string, book: OpeningBook): string | undefined {
  if (/^\[FEN "/m.test(pgn)) return undefined
  const moves = pgn.replace(/^\[.*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\d+\.+/g, ' ').trim().split(/\s+/)
  const chess = new Chess()
  let name: string | undefined
  for (const san of moves.slice(0, PLIES)) {
    try {
      chess.move(san)
    } catch {
      break // результат партии или запись, которую мы не понимаем
    }
    name = book[openingKey(chess.fen())]?.[1] ?? name
  }
  return name
}
