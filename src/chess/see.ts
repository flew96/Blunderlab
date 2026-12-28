import { Chess, type Move, type Square } from 'chess.js'

export const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/** Что сторона, чей сейчас ход, выигрывает разменом на поле, если обе стороны бьют оптимально. */
export function exchangeGain(chess: Chess, square: Square): number {
  const target = chess.get(square)
  if (!target || target.color === chess.turn()) return 0
  const attackers = chess.attackers(square, chess.turn())
  if (!attackers.length) return 0
  attackers.sort((a, b) => VALUE[chess.get(a)!.type] - VALUE[chess.get(b)!.type])
  for (const from of attackers) {
    let move: Move
    try {
      move = chess.move({ from, to: square, promotion: 'q' })
    } catch {
      continue // фигура связана
    }
    const promoted = move.promotion ? VALUE.q - VALUE.p : 0
    const gain = VALUE[target.type] + promoted - exchangeGain(chess, square)
    chess.undo()
    return Math.max(0, gain)
  }
  return 0
}

export interface Hanging {
  square: Square
  piece: string
  gain: number
}

/** Самая дорогая фигура (не пешка), которую сторона, чей ход, может выиграть прямо сейчас. */
export function worstHanging(chess: Chess): Hanging | null {
  const enemy = chess.turn() === 'w' ? 'b' : 'w'
  let worst: Hanging | null = null
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== enemy || cell.type === 'k' || cell.type === 'p') continue
      const gain = exchangeGain(chess, cell.square)
      if (gain > 0 && (!worst || gain > worst.gain)) worst = { square: cell.square, piece: cell.type, gain }
    }
  }
  return worst
}

/**
 * Фигура, которую ход жертвует: соперник может её забрать и остаться в плюсе.
 * Не жертва, если взамен уже висит что-то не дешевле или фигура стояла под боем и ход назад.
 * taken — не считать угроз самой жертвы: когда её заберут, они исчезнут.
 */
export function sacrifice(after: string, movedTo: string, captured: string | undefined, previousAfter?: string, taken = false): Hanging | null {
  const chess = new Chess(after)
  const hanging = worstHanging(chess)
  if (!hanging) return null
  let counter = 0
  if (!chess.isCheck()) {
    const parts = after.split(' ')
    parts[1] = parts[1] === 'w' ? 'b' : 'w'
    parts[3] = '-'
    const reply = new Chess(parts.join(' '))
    if (taken) reply.remove(hanging.square)
    counter = worstHanging(reply)?.gain ?? 0
  }
  // Подставить саму сходившую фигуру — жертва. Бросить другую ради пешки ещё не жертва.
  const enough = hanging.square === movedTo ? 2 : 3
  if (hanging.gain - (captured ? VALUE[captured] : 0) - counter < enough) return null
  if (previousAfter) {
    const before = new Chess(previousAfter)
    const same = before.get(hanging.square)
    if (same?.type === hanging.piece && same.color !== chess.turn() && exchangeGain(before, hanging.square) >= hanging.gain) {
      return null
    }
  }
  return hanging
}

/** Материал белых минус материал чёрных. */
export function material(chess: Chess): number {
  let sum = 0
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type !== 'k') sum += (cell.color === 'w' ? 1 : -1) * VALUE[cell.type]
    }
  }
  return sum
}
