import { keyMoment } from '../chess/moment.ts'
import { gameStats } from '../chess/stats.ts'
import type { Game, PositionEval, Report } from '../chess/types.ts'
import type { SavedGame } from './library.ts'

/** Строка списка для партии, анализ которой закончен. */
export const finished = (entry: SavedGame, game: Game, evals: PositionEval[], report: Report): SavedGame => ({
  ...entry,
  accuracy: { w: report.white.accuracy, b: report.black.accuracy },
  moment: keyMoment(game, report, entry.side),
  stats: gameStats(game, evals, report),
})
