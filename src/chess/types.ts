export type Color = 'w' | 'b'

/** Оценка всегда с точки зрения белых. Для мата `by` — сторона, которая матует. */
export type Score = { cp: number } | { mate: number; by: Color }

export interface Line {
  score: Score
  /** Ходы в UCI: e2e4, e7e8q */
  pv: string[]
}

export interface PositionEval {
  depth: number
  lines: Line[]
}

export interface Ply {
  color: Color
  /** Номер хода, как в записи партии */
  moveNumber: number
  san: string
  uci: string
  from: string
  to: string
  before: string
  after: string
  captured?: string
  /** Остаток времени после хода, в секундах */
  clock?: number
  /** Потрачено на ход, в секундах */
  spent?: number
}

export interface Game {
  /** Пустая строка, если имя не указано */
  white: string
  black: string
  whiteElo?: string
  blackElo?: string
  result: string
  date?: string
  event?: string
  timeControl?: string
  startFen: string
  plies: Ply[]
  pgn: string
}

export type Category =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'tricky'
  | 'book'
  | 'forced'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'

export interface Verdict {
  category: Category
  /** Потеря шансов на выигрыш в процентных пунктах, 0–100 */
  loss: number
  accuracy: number
  best?: string
}

export type Phase = 'opening' | 'middlegame' | 'endgame'

export interface SideReport {
  accuracy: number
  /** Средняя потеря в сотых долях пешки */
  acpl: number
  counts: Record<Category, number>
  phases: Partial<Record<Phase, number>>
}

export interface Report {
  verdicts: Verdict[]
  opening?: { eco: string; name: string; ply: number }
  middlegameFrom?: number
  endgameFrom?: number
  white: SideReport
  black: SideReport
}

export interface Opening {
  eco: string
  name: string
}

/** Ключ — первые четыре поля FEN */
export type OpeningBook = Record<string, [eco: string, name: string]>

/** Дебют для тренировки: позиция, с которой он начинается, и варианты за каждую сторону. Ходы через пробел: «e4 c5 Nf3». */
export interface OpeningTree extends Record<Color, [name: string, moves: string][]> {
  fen: string
}
