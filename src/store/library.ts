import type { Moment } from '../chess/moment.ts'
import type { GameStats } from '../chess/stats.ts'
import type { Color, PositionEval } from '../chess/types.ts'
import type { Strength } from '../engine/analyze.ts'
import type { Drawings } from '../ui/drawing.ts'
import type { Variation } from '../ui/variation.ts'
import { PREFIX, read, remove, write } from './storage.ts'
import { changeSync, clearSync, markGone, syncState, touch } from './syncState.ts'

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
  stats?: GameStats
}

export interface StoredReview {
  pgn: string
  /** Нет, пока анализ не закончен */
  evals?: PositionEval[]
  /** Варианты, которые человек проверял на доске */
  lines?: Variation[]
}

export interface FullGame {
  entry: SavedGame
  review: StoredReview
}

const INDEX = 'games'
/** В аккаунте помещается больше: старые разборы уходят из браузера, но остаются в списке. */
const LIMIT = { local: 200, account: 500 }
const reviewKey = (id: string) => `game.${id}`
const drawingsKey = (id: string) => `drawings.${id}`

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

const listeners = new Set<() => void>()
let index: SavedGame[] | null = null

/** Копия на время сеанса: разбор откроется, даже если браузер запретил хранилище. */
const session = new Map<string, FullGame>()

export const listGames = () => (index ??= read<SavedGame[]>(INDEX) ?? [])

export function subscribeGames(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function setIndex(games: SavedGame[]) {
  index = games
  write(INDEX, games)
  listeners.forEach((f) => f())
}

// Партию могли изменить в соседней вкладке.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key?.startsWith(PREFIX + 'game.')) session.delete(e.key.slice(PREFIX.length + 5))
    if (e.key !== null && e.key !== PREFIX + INDEX) return
    index = null
    listeners.forEach((f) => f())
  })
}

export function getGame(id: string): FullGame | null {
  const cached = session.get(id)
  if (cached) return cached
  const entry = listGames().find((g) => g.id === id)
  const review = read<StoredReview>(reviewKey(id))
  return entry && review ? { entry, review } : null
}

/** Освобождает место: разбор можно будет снова взять из аккаунта. Рисунков там нет, поэтому они остаются. */
function unload(id: string) {
  session.delete(id)
  remove(reviewKey(id))
}

/** Убирает разбор из браузера. Строка в списке остаётся. */
export function dropReview(id: string) {
  unload(id)
  remove(drawingsKey(id))
}

/** Сколько ещё партий поместится в список, не вытесняя старые. */
export const roomLeft = (count = listGames().length) => Math.max(0, (syncState().owner ? LIMIT.account : LIMIT.local) - count)

/**
 * Кладёт партию в браузер, ничего не помечая для отправки.
 * evict — если места нет, удалить самые старые разборы. Без этого возвращает false и ничего не меняет.
 */
export function keepGame({ entry, review }: FullGame, evict = true): boolean {
  const { owner, revs, have, dirty } = syncState()
  // Из аккаунта вытесненный разбор можно вернуть, а здесь он пропал бы совсем.
  if (!evict && !listGames().some((g) => g.id === entry.id) && !roomLeft()) return false
  if (!evict && !owner && !write(reviewKey(entry.id), review)) return false
  session.set(entry.id, { entry, review })
  const games = [entry, ...listGames().filter((g) => g.id !== entry.id)].sort((a, b) => b.savedAt - a.savedAt)
  const kept = games.slice(0, owner ? LIMIT.account : LIMIT.local)
  for (const old of games.slice(kept.length)) dropReview(old.id)
  // Место кончилось: освобождаем его за счёт самых старых разборов.
  const older = kept.filter((g) => g.id !== entry.id && (!owner || (have[g.id] && have[g.id] === revs[g.id] && !dirty[g.id])))
  const freed: string[] = []
  while (!write(reviewKey(entry.id), review) && older.length) {
    const { id } = older.pop()!
    if (read(reviewKey(id)) === null) continue
    if (owner) unload(id)
    else dropReview(id)
    freed.push(id)
  }
  if (owner && freed.length) changeSync((s) => freed.forEach((id) => delete s.have[id]))
  setIndex(owner ? kept : kept.filter((g) => !freed.includes(g.id)))
  return true
}

export function saveGame(entry: SavedGame, review: StoredReview, evict = true): boolean {
  const kept = keepGame({ entry, review }, evict)
  if (kept) touch(entry.id)
  return kept
}

/** Мини-доска и цифры для статистики вычисляются из разбора, поэтому отправлять их отдельно незачем. */
export function setDetails(id: string, details: Pick<SavedGame, 'moment' | 'stats'>) {
  const cached = session.get(id)
  if (cached) session.set(id, { ...cached, entry: { ...cached.entry, ...details } })
  setIndex(listGames().map((g) => (g.id === id ? { ...g, ...details } : g)))
}

export function setLines(id: string, lines: Variation[]) {
  const known = getGame(id)
  if (!known) return
  const review = { ...known.review, lines }
  session.set(id, { ...known, review })
  write(reviewKey(id), review)
  touch(id)
}

export const getDrawings = (id: string) => read<Drawings>(drawingsKey(id)) ?? undefined

/** Стрелки и отмеченные поля живут только в этом браузере, в аккаунт не отправляются. */
export function setDrawings(id: string, drawings: Drawings) {
  if (Object.keys(drawings).length) write(drawingsKey(id), drawings)
  else remove(drawingsKey(id))
}

export function deleteGame(id: string) {
  dropReview(id)
  setIndex(listGames().filter((g) => g.id !== id))
  markGone(id)
}

/** Выход из аккаунта: в браузере не остаётся ничего из его партий. */
export function clearGames(keep: (id: string) => boolean = () => false) {
  const games = listGames()
  for (const { id } of games) if (!keep(id)) dropReview(id)
  clearSync()
  setIndex(games.filter((g) => keep(g.id)))
}
