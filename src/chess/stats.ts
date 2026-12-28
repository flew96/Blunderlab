import type { Category, Phase, Report, SideReport } from './types.ts'

interface SideStats {
  /** Только те категории, которые встретились */
  counts: Partial<Record<Category, number>>
  phases: Partial<Record<Phase, number>>
}

/** Меняется вместе с правилами категорий: статистику, посчитанную по старым, пересчитываем. */
export const STATS_VERSION = 2

/** Что статистике нужно от партии. Хранится в строке списка, чтобы не открывать сами разборы. */
export interface GameStats {
  version?: number
  opening?: string
  w: SideStats
  b: SideStats
}

export function gameStats({ opening, white, black }: Pick<Report, 'opening' | 'white' | 'black'>): GameStats {
  const side = ({ counts, phases }: SideReport): SideStats => ({
    counts: Object.fromEntries(Object.entries(counts).filter(([, n]) => n > 0)),
    phases: Object.fromEntries(Object.entries(phases).map(([phase, accuracy]) => [phase, Math.round(accuracy * 10) / 10])),
  })
  return { version: STATS_VERSION, opening: opening?.name, w: side(white), b: side(black) }
}
