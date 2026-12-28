import type { Category, Color, Game, Phase, PositionEval, Report } from './types.ts'
import { weaknessesOf, type Weaknesses } from './weakness.ts'

interface SideStats {
  /** Только те категории, которые встретились */
  counts: Partial<Record<Category, number>>
  phases: Partial<Record<Phase, number>>
  /** Нет у партий, посчитанных до того, как появились причины */
  weaknesses?: Weaknesses
}

/** Меняется вместе с правилами категорий и причин: статистику, посчитанную по старым, пересчитываем. */
export const STATS_VERSION = 3

/** Что статистике нужно от партии. Хранится в строке списка, чтобы не открывать сами разборы. */
export interface GameStats {
  version?: number
  opening?: string
  w: SideStats
  b: SideStats
}

export function gameStats(game: Game, evals: PositionEval[], report: Report): GameStats {
  const side = (color: Color): SideStats => {
    const { counts, phases } = color === 'w' ? report.white : report.black
    return {
      counts: Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)),
      phases: Object.fromEntries(Object.entries(phases).map(([phase, accuracy]) => [phase, Math.round(accuracy * 10) / 10])),
      weaknesses: weaknessesOf(game, evals, report, color),
    }
  }
  return { version: STATS_VERSION, opening: report.opening?.name, w: side('w'), b: side('b') }
}
