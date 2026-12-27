import { Chess } from 'chess.js'
import { parseUci } from '../chess/notation.ts'
import type { Ply } from '../chess/types.ts'

/** Ветка, которую человек проверяет на доске. */
export interface Variation {
  /** После какого полухода партии началась */
  anchor: number
  fen: string
  moves: string[]
}

export interface Lines {
  all: Variation[]
  /** Номер открытой ветки, −1 — на доске сама партия */
  active: number
  /** Сколько ходов открытой ветки сейчас на доске */
  index: number
}

/**
 * Ход человека. Продолжает открытую ветку, находит уже проверенную с таким же началом
 * или заводит новую: прошлые варианты не пропадают.
 */
export function playMove(lines: Lines, base: Omit<Variation, 'moves'>, uci: string): Lines {
  const { all, active, index } = lines
  const current = all[active] as Variation | undefined
  const { anchor, fen } = current ?? base
  const moves = [...(current?.moves.slice(0, index) ?? []), uci]
  const starts = (v: Variation) => v.anchor === anchor && moves.every((m, i) => v.moves[i] === m)
  const same = current && starts(current) ? active : all.findIndex(starts)
  if (same >= 0) return { all, active: same, index: moves.length }
  if (current && index === current.moves.length) return { all: all.map((v) => (v === current ? { ...v, moves } : v)), active, index: moves.length }
  return { all: [...all, { anchor, fen, moves }], active: all.length, index: moves.length }
}

export function removeLine(lines: Lines, i: number): Lines {
  const all = lines.all.filter((_, k) => k !== i)
  if (lines.active === i) return { all, active: -1, index: 0 }
  return { ...lines, all, active: lines.active > i ? lines.active - 1 : lines.active }
}

/** Ходы ветки в том же виде, что и ходы партии. */
export function linePlies(v: Variation): Ply[] {
  const chess = new Chess(v.fen)
  const out: Ply[] = []
  for (const uci of v.moves) {
    const moveNumber = chess.moveNumber()
    try {
      const m = chess.move(parseUci(uci))
      out.push({ color: m.color, moveNumber, san: m.san, uci, from: m.from, to: m.to, before: m.before, after: m.after, captured: m.captured })
    } catch {
      break
    }
  }
  return out
}
