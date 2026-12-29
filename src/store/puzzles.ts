import { isDue, type Marks } from '../chess/training.ts'
import type { Color } from '../chess/types.ts'
import { WEAKNESSES, type Weakness } from '../chess/weakness.ts'
import type { SavedGame } from './library.ts'
import { opponentOf, playedAt, sideOf } from './stats.ts'

/** Своя ошибка из разобранной партии: позицию дают решить заново. */
export interface Puzzle {
  /** По нему помним, решена ли: «p 1abc 24». Дебютные варианты начинаются с «w» и «b», поэтому не путаются */
  id: string
  game: string
  /** Номер полухода с единицы, как в адресе партии */
  ply: number
  side: Color
  opponent: string
  at: number
  reason: Weakness
}

export const DAILY = 10

/** Сторона человека: по нику, а без него та, за которую партию открыли. */
export const ownSide = (game: SavedGame, names: string[]) => sideOf(game, names) ?? game.side

/** Все свои ошибки. Сначала новые партии, но подряд из одной партии задачи не идут. */
export function puzzlesOf(games: SavedGame[], names: string[]): Puzzle[] {
  const found = games.flatMap((game) => {
    const side = ownSide(game, names)
    const own = side && game.stats?.[side].weaknesses
    if (!own) return []
    const { id, white, black } = game
    return WEAKNESSES.flatMap((reason) => (own[reason] ?? []).map((ply): Puzzle => (
      { id: `p ${id} ${ply}`, game: id, ply, side, opponent: opponentOf({ white, black, side }), at: playedAt(game), reason })))
      .sort((a, b) => a.ply - b.ply)
      .map((puzzle, turn) => ({ puzzle, turn }))
  })
  return found.sort((a, b) => a.turn - b.turn || b.puzzle.at - a.puzzle.at).map(({ puzzle }) => puzzle)
}

/** Что решать сейчас: сначала пора повторить, потом новые. Решённые раньше срока не возвращаются. */
export function sessionOf(puzzles: Puzzle[], marks: Marks, now: number): Puzzle[] {
  const due = puzzles.filter((p) => isDue(marks[p.id], now)).sort((a, b) => marks[a.id].due - marks[b.id].due)
  return [...due, ...puzzles.filter((p) => !marks[p.id])].slice(0, DAILY)
}
