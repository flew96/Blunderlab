import type { Moment } from '../chess/moment.ts'
import type { Color, PositionEval } from '../chess/types.ts'
import type { Strength } from '../engine/analyze.ts'
import type { Variation } from '../ui/variation.ts'
import { read, remove, write } from './storage.ts'

/** Строка в списке «Мои партии». Сами оценки лежат отдельно, чтобы список открывался быстро. */
export interface SavedGame {
  id: string
  savedAt: number
  white: string
  black: string
  result: string
  date?: string
  strength: Strength
  /** Чья это партия, если известно: доску разворачиваем к этой стороне */
  side?: Color
  accuracy?: { w: number; b: number }
  /** Позиция для мини-доски в списке */
  moment?: Moment
}

export interface StoredReview {
  pgn: string
  /** Нет, пока анализ не закончен */
  evals?: PositionEval[]
  /** Варианты, которые человек проверял на доске */
  lines?: Variation[]
}

const INDEX = 'games'
const LIMIT = 200
const reviewKey = (id: string) => `game.${id}`

/** cyrb53: одна и та же партия всегда получает один и тот же адрес. */
export function gameId(pgn: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < pgn.length; i++) {
    const c = pgn.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

export const listGames = () => read<SavedGame[]>(INDEX) ?? []

/** Копия на время сеанса: разбор откроется, даже если браузер запретил хранилище. */
const session = new Map<string, { entry: SavedGame; review: StoredReview }>()

export function getGame(id: string): { entry: SavedGame; review: StoredReview } | null {
  const cached = session.get(id)
  if (cached) return cached
  const entry = listGames().find((g) => g.id === id)
  const review = read<StoredReview>(reviewKey(id))
  return entry && review ? { entry, review } : null
}

export function saveGame(entry: SavedGame, review: StoredReview) {
  session.set(entry.id, { entry, review })
  let games = [entry, ...listGames().filter((g) => g.id !== entry.id)]
  for (const old of games.slice(LIMIT)) remove(reviewKey(old.id))
  games = games.slice(0, LIMIT)
  // Место кончилось: освобождаем его за счёт самых старых разборов.
  while (!write(reviewKey(entry.id), review) && games.length > 1) remove(reviewKey(games.pop()!.id))
  write(INDEX, games)
}

export function setMoment(id: string, moment: Moment) {
  write(INDEX, listGames().map((g) => (g.id === id ? { ...g, moment } : g)))
}

export function setLines(id: string, lines: Variation[]) {
  const known = getGame(id)
  if (!known) return
  const review = { ...known.review, lines }
  session.set(id, { ...known, review })
  write(reviewKey(id), review)
}

export function deleteGame(id: string) {
  session.delete(id)
  remove(reviewKey(id))
  write(INDEX, listGames().filter((g) => g.id !== id))
}
