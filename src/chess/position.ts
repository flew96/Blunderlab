// Расстановка фигур ↔ FEN. Логика перенесена из img2fen (docs/fen.js).
import type { Color } from './types.ts'

/** 8×8 букв FEN, пустая клетка — ''. */
export type Grid = string[][]

export const CLASSES = ['', 'K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p']
const WEIGHTS: Record<string, number> = { p: 3, k: 2 }

const isWhite = (ch: string) => ch === ch.toUpperCase()

export const emptyGrid = (): Grid => Array.from({ length: 8 }, () => Array<string>(8).fill(''))

/** Похоже ли, что доска показана со стороны чёрных. Строка 0 — верх картинки. */
export function guessFlipped(grid: Grid): boolean {
  const meanRow = (white: boolean) => {
    let total = 0
    let sum = 0
    grid.forEach((row, r) =>
      row.forEach((ch) => {
        if (ch && isWhite(ch) === white) {
          const w = WEIGHTS[ch.toLowerCase()] ?? 1
          total += w
          sum += r * w
        }
      }),
    )
    return total ? sum / total : null
  }
  const w = meanRow(true)
  const b = meanRow(false)
  return w !== null && b !== null && w < b
}

/** Поворачивает картинку так, чтобы строка 0 была восьмой горизонталью, а столбец 0 — вертикалью a. */
export function orient(grid: Grid, flipped: boolean): Grid {
  return flipped ? grid.map((row) => [...row].reverse()).reverse() : grid.map((row) => [...row])
}

export function gridFromFen(fen: string): Grid {
  return fen
    .split(' ')[0]
    .split('/')
    .map((row) => [...row].flatMap((c) => (/\d/.test(c) ? Array<string>(+c).fill('') : [c])))
}

/** Рокировка считается возможной, если король и ладья стоят на исходных полях. */
export function possibleCastling(board: Grid): string {
  const r1 = board[7]
  const r8 = board[0]
  let rights = ''
  if (r1[4] === 'K') rights += (r1[7] === 'R' ? 'K' : '') + (r1[0] === 'R' ? 'Q' : '')
  if (r8[4] === 'k') rights += (r8[7] === 'r' ? 'k' : '') + (r8[0] === 'r' ? 'q' : '')
  return rights
}

/** Поля, где возможно взятие на проходе: пешка соперника могла только что перепрыгнуть через них. */
export function enPassantSquares(board: Grid, turn: Color): string[] {
  const [own, other] = turn === 'w' ? ['P', 'p'] : ['p', 'P']
  const row = turn === 'w' ? 3 : 4
  const back = turn === 'w' ? -1 : 1
  return board[row].flatMap((ch, c) =>
    ch === other && (board[row][c - 1] === own || board[row][c + 1] === own) && !board[row + back][c] && !board[row + 2 * back][c]
      ? ['abcdefgh'[c] + (turn === 'w' ? 6 : 3)]
      : [],
  )
}

export interface Position {
  board: Grid
  turn: Color
  /** Только те права, которые возможны при такой расстановке */
  castling: string
  enPassant: string
}

/** Разбирает FEN. Всё после расстановки может отсутствовать. null, если это не FEN. */
export function parseFen(text: string): Position | null {
  const [placement, turn = 'w', castling, enPassant = '-'] = text.trim().split(/\s+/)
  const board = gridFromFen(placement)
  if (!/^[pnbrqk1-8/]+$/i.test(placement) || board.length !== 8 || board.some((row) => row.length !== 8)) return null
  if (turn !== 'w' && turn !== 'b') return null
  const possible = possibleCastling(board)
  return {
    board,
    turn,
    castling: castling === undefined ? possible : [...possible].filter((right) => castling.includes(right)).join(''),
    enPassant: enPassantSquares(board, turn).includes(enPassant) ? enPassant : '',
  }
}

export function toFen(board: Grid, turn: Color, castling = possibleCastling(board), enPassant = ''): string {
  const placement = board
    .map((row) => row.map((ch) => ch || '1').join('').replace(/1+/g, (ones) => String(ones.length)))
    .join('/')
  return `${placement} ${turn} ${castling || '-'} ${enPassant || '-'} 0 1`
}

function attacked(board: Grid, row: number, col: number, byWhite: boolean): boolean {
  const at = (r: number, c: number) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? board[r][c] : null)
  const own = (ch: string | null, letter: string) => ch === (byWhite ? letter.toUpperCase() : letter)
  const pawnRow = byWhite ? row + 1 : row - 1
  if (own(at(pawnRow, col - 1), 'p') || own(at(pawnRow, col + 1), 'p')) return true
  for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
    if (own(at(row + dr, col + dc), 'n')) return true
  }
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue
      if (own(at(row + dr, col + dc), 'k')) return true
      const slider = dr && dc ? 'b' : 'r'
      let r = row + dr
      let c = col + dc
      while (at(r, c) === '') {
        r += dr
        c += dc
      }
      if (own(at(r, c), slider) || own(at(r, c), 'q')) return true
    }
  }
  return false
}

export type Problem =
  | 'noWhiteKing'
  | 'noBlackKing'
  | 'extraKing'
  | 'whitePawns'
  | 'blackPawns'
  | 'pawnRank'
  | 'whitePieces'
  | 'blackPieces'
  | 'waitingInCheck'

/** Почему позиция невозможна. Пустой список — всё в порядке. */
export function problems(board: Grid, turn: Color): Problem[] {
  const all = board.flat()
  const count = (ch: string) => all.filter((x) => x === ch).length
  const side = (white: boolean) => all.filter((x) => x && isWhite(x) === white).length
  const out: Problem[] = []
  if (!count('K')) out.push('noWhiteKing')
  if (!count('k')) out.push('noBlackKing')
  if (count('K') > 1 || count('k') > 1) out.push('extraKing')
  if (count('P') > 8) out.push('whitePawns')
  if (count('p') > 8) out.push('blackPawns')
  if ([...board[0], ...board[7]].some((x) => x.toLowerCase() === 'p')) out.push('pawnRank')
  if (side(true) > 16) out.push('whitePieces')
  if (side(false) > 16) out.push('blackPieces')
  if (count('K') === 1 && count('k') === 1) {
    const waiting = turn === 'w' ? 'k' : 'K'
    board.forEach((row, r) =>
      row.forEach((ch, c) => {
        if (ch === waiting && attacked(board, r, c, turn === 'w')) out.push('waitingInCheck')
      }),
    )
  }
  return out
}
