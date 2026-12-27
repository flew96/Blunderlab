import { Chess } from 'chess.js'
import type { Game, Ply } from './types.ts'

export type ImportProblem =
  | 'badMove'
  | 'badPgn'
  | 'variant'
  | 'noMoves'
  | 'notFound'
  | 'noGames'
  | 'tooMany'
  | 'network'
  | 'chesscomLink'
  | 'badImage'

/** Ошибка, которую нужно показать человеку. Текст подбирает словарь по коду. */
export class ImportError extends Error {
  code: ImportProblem
  detail: string
  constructor(code: ImportProblem, detail = '') {
    super(detail ? `${code}: ${detail}` : code)
    this.code = code
    this.detail = detail
  }
}

const CLOCK = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/

/** Делит файл с несколькими партиями на отдельные PGN. */
export function splitPgn(text: string): string[] {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (!clean) return []
  // Новая партия начинается с блока тегов после пустой строки и текста ходов.
  const parts: string[] = []
  let current: string[] = []
  let sawMoves = false
  let depth = 0
  for (const line of clean.split('\n')) {
    const isTag = depth === 0 && /^\s*\[\w+\s+"/.test(line)
    if (isTag && sawMoves) {
      parts.push(current.join('\n').trim())
      current = []
      sawMoves = false
    }
    if (!isTag && line.trim()) {
      sawMoves = true
      for (const c of line) {
        if (c === '{') depth = 1
        else if (c === '}') depth = 0
      }
    }
    current.push(line)
  }
  if (current.join('').trim()) parts.push(current.join('\n').trim())
  return parts
}

function parseClock(comment: string | undefined): number | undefined {
  const m = comment?.match(CLOCK)
  return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : undefined
}

/** «600+5» → { base: 600, inc: 5 }. Для партий по переписке возвращает null. */
export function parseTimeControl(tc: string | undefined): { base: number; inc: number } | null {
  const m = tc?.match(/^(\d+)(?:\+(\d+(?:\.\d+)?))?$/)
  return m ? { base: +m[1], inc: +(m[2] ?? 0) } : null
}

const known = (v: string | null | undefined) => (v && !/^[?.\-\s]*$/.test(v) ? v : undefined)

export function parseGame(pgn: string): Game {
  const chess = new Chess()
  try {
    chess.loadPgn(pgn.trim())
  } catch (e) {
    const detail = e instanceof Error ? e.message : ''
    const bad = detail.match(/Invalid move in PGN:\s*(\S+)/)
    throw bad ? new ImportError('badMove', bad[1]) : new ImportError('badPgn')
  }
  const headers = chess.getHeaders()
  if (headers.Variant && !/^(standard|chess|from position)$/i.test(headers.Variant)) {
    throw new ImportError('variant', headers.Variant)
  }
  const history = chess.history({ verbose: true })
  if (!history.length) throw new ImportError('noMoves')

  const comments = new Map(chess.getComments().map((c) => [c.fen, c.comment]))
  const tc = parseTimeControl(headers.TimeControl)
  const last: Record<string, number | undefined> = { w: tc?.base, b: tc?.base }

  const plies: Ply[] = history.map((m) => {
    const clock = parseClock(comments.get(m.after))
    const prev = last[m.color]
    // В партиях по переписке часы сбрасываются каждый ход, там расход времени не посчитать.
    const spent = tc && clock !== undefined && prev !== undefined ? Math.max(0, prev - clock + tc.inc) : undefined
    if (clock !== undefined) last[m.color] = clock
    return {
      color: m.color,
      moveNumber: +m.before.split(' ')[5],
      san: m.san,
      uci: m.from + m.to + (m.promotion ?? ''),
      from: m.from,
      to: m.to,
      before: m.before,
      after: m.after,
      captured: m.captured,
      clock,
      spent,
    }
  })

  return {
    white: known(headers.White) ?? '',
    black: known(headers.Black) ?? '',
    whiteElo: known(headers.WhiteElo),
    blackElo: known(headers.BlackElo),
    result: headers.Result ?? '*',
    date: known(headers.UTCDate ?? headers.Date),
    event: known(headers.Event),
    timeControl: known(headers.TimeControl),
    startFen: history[0].before,
    plies,
    pgn: pgn.trim(),
  }
}
