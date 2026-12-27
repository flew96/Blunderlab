import { ERRORS } from './categories.ts'
import type { Category, Color, Game, Ply, Report } from './types.ts'

/** Позиция, по которой партию легко узнать в списке: худшая ошибка, иначе блестящий ход, иначе финал. */
export interface Moment {
  fen: string
  move?: Pick<Ply, 'moveNumber' | 'color' | 'san' | 'to'>
  category?: Category
}

export function keyMoment(game: Game, report: Report, side?: Color): Moment {
  const own = report.verdicts
    .map((verdict, i) => ({ verdict, ply: game.plies[i] }))
    .filter(({ ply }) => !side || ply.color === side)
  const found =
    own.filter(({ verdict }) => ERRORS.has(verdict.category)).sort((a, b) => b.verdict.loss - a.verdict.loss)[0] ??
    own.find(({ verdict }) => verdict.category === 'brilliant')
  if (!found) return { fen: game.plies.at(-1)?.after ?? game.startFen }
  const { moveNumber, color, san, to, after } = found.ply
  return { fen: after, move: { moveNumber, color, san, to }, category: found.verdict.category }
}
