import type { Category, Color, Phase } from '../chess/types.ts'
import { WEAKNESSES, type Weakness } from '../chess/weakness.ts'
import type { SavedGame } from './library.ts'
import type { SiteGame } from './siteGames.ts'

type Names = Pick<SavedGame, 'white' | 'black'>
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/** Каким цветом играл человек с одним из этих ников. */
export function sideOf({ white, black }: Names, names: string[]): Color | undefined {
  if (names.some((name) => same(name, white))) return 'w'
  if (names.some((name) => same(name, black))) return 'b'
  return undefined
}

/** Поиск по части ника любого из игроков. */
export function searchGames<T extends Names>(games: T[], query: string): T[] {
  const part = query.trim().toLowerCase()
  return part ? games.filter((g) => g.white.toLowerCase().includes(part) || g.black.toLowerCase().includes(part)) : games
}

export const opponentOf = ({ white, black, side }: Names & { side: Color }) => (side === 'w' ? black : white)

/** В своих партиях с сайта ищем только соперника: ник самого человека есть в каждой. */
export function searchOpponents<T extends Names & { side: Color }>(games: T[], query: string): T[] {
  const part = query.trim().toLowerCase()
  return part ? games.filter((g) => opponentOf(g).toLowerCase().includes(part)) : []
}

export type Outcome = 'win' | 'draw' | 'loss'

export function outcomeOf(result: string, side: Color): Outcome | undefined {
  if (result === '1/2-1/2') return 'draw'
  if (result !== '1-0' && result !== '0-1') return undefined
  return (result === '1-0') === (side === 'w') ? 'win' : 'loss'
}

/** Партия глазами того, чью статистику считаем. */
export interface Played {
  id: string
  side: Color
  opponent: string
  /** Дата партии, а если её нет, то дата разбора */
  at: number
  outcome?: Outcome
  opening?: string
}

export interface Tally extends Record<Outcome, number> {
  games: number
  /** Набранные очки в процентах. Нет, если у партий не записан результат */
  score?: number
}

type Scored = Pick<Played, 'side' | 'outcome' | 'opening'>

function tally(games: Scored[]): Tally {
  const count = (outcome: Outcome) => games.filter((g) => g.outcome === outcome).length
  const [win, draw, loss] = [count('win'), count('draw'), count('loss')]
  const finished = win + draw + loss
  return { games: games.length, win, draw, loss, score: finished ? ((win + draw / 2) / finished) * 100 : undefined }
}

/** «Sicilian Defense: Najdorf Variation» и «Sicilian Defense: Alapin Variation» — один дебют. */
export const family = (opening: string) => opening.split(/[:,]/)[0]

export interface Results {
  all: Tally
  w: Tally
  b: Tally
  /** Чаще всего игранные первыми */
  openings: ({ name: string } & Tally)[]
}

/** Чем закончились партии. Анализ для этого не нужен. */
export function resultsOf(games: Scored[]): Results {
  const openings = new Map<string, Scored[]>()
  for (const game of games) {
    if (!game.opening) continue
    const name = family(game.opening)
    const own = openings.get(name)
    if (own) own.push(game)
    else openings.set(name, [game])
  }
  return {
    all: tally(games),
    w: tally(games.filter((g) => g.side === 'w')),
    b: tally(games.filter((g) => g.side === 'b')),
    openings: [...openings].map(([name, own]) => ({ name, ...tally(own) })).sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)),
  }
}

/** Какие партии попадают в статистику. */
export interface Filter {
  /** Пусто — любой контроль */
  speed: string
  period: keyof typeof DAYS
}

export const DAYS = { all: Infinity, week: 7, month: 30, year: 365 }
export const ALL_GAMES: Filter = { speed: '', period: 'all' }

export type Rated = SiteGame & { rating: number }

/** Рейтинг в одном контроле на одном сайте. Сравнивать его с другими нельзя: шкалы разные. */
export interface Pool {
  site: SiteGame['site']
  speed: string
  /** От старых к новым */
  games: Rated[]
}

/** Чаще всего игранные первыми. Из одной партии графика не выйдет, такие пропускаем. */
export function ratingPools(games: SiteGame[]): Pool[] {
  const pools = new Map<string, Pool>()
  for (const game of games) {
    if (game.rating === undefined) continue
    const { site, speed } = game
    const key = `${site} ${speed}`
    if (!pools.has(key)) pools.set(key, { site, speed, games: [] })
    pools.get(key)!.games.push(game as Rated)
  }
  return [...pools.values()].filter((p) => p.games.length > 1)
    .map((p) => ({ ...p, games: p.games.sort((a, b) => a.playedAt - b.playedAt) }))
    .sort((a, b) => b.games.length - a.games.length)
}

export interface Reviewed extends Played {
  accuracy: number
}

export interface Quality {
  /** От старых к новым */
  games: Reviewed[]
  accuracy: number
  bySide: Partial<Record<Color, number>>
  /** У скольких партий известны ходы и стадии */
  detailed: number
  counts: Partial<Record<Category, number>>
  phases: Partial<Record<Phase, number>>
  weak: Weak
}

/** Где именно ошиблись */
export interface Example extends Pick<Reviewed, 'id' | 'opponent' | 'at'> {
  ply: number
}

export interface Weak {
  /** По скольким партиям известны причины ошибок */
  games: number
  errors: number
  /** Самые частые первыми, примеры от новых к старым */
  reasons: { reason: Weakness; examples: Example[] }[]
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Дата партии, а если её нет, то дата разбора. */
export function playedAt({ date, savedAt }: SavedGame): number {
  const m = date?.match(/^(\d{4})\.(\d\d)\.(\d\d)/)
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : savedAt
}

/** Партии этого игрока, анализ которых закончен. */
export const gamesOf = (games: SavedGame[], names: string[]) => games.filter((g) => g.accuracy && sideOf(g, names))

/** Как человек играл. Это знает только движок, поэтому считаем по разобранным партиям. */
export function qualityOf(saved: SavedGame[], names: string[]): Quality | null {
  const mine = gamesOf(saved, names)
    .map((entry) => ({ entry, side: sideOf(entry, names)!, at: playedAt(entry) }))
    .sort((a, b) => a.at - b.at || a.entry.savedAt - b.entry.savedAt)
  if (!mine.length) return null

  const counts: Quality['counts'] = {}
  const phases: Partial<Record<Phase, number[]>> = {}
  let detailed = 0
  for (const { entry, side } of mine) {
    if (!entry.stats) continue
    detailed++
    const own = entry.stats[side]
    for (const [category, n] of Object.entries(own.counts) as [Category, number][]) counts[category] = (counts[category] ?? 0) + n
    for (const [phase, accuracy] of Object.entries(own.phases) as [Phase, number][]) (phases[phase] ??= []).push(accuracy)
  }

  const games = mine.map(({ entry, side, at }): Reviewed => ({
    id: entry.id, side, at, accuracy: entry.accuracy![side], outcome: outcomeOf(entry.result, side),
    opponent: side === 'w' ? entry.black : entry.white, opening: entry.stats?.opening,
  }))
  const examples = new Map<Weakness, Example[]>(WEAKNESSES.map((reason) => [reason, []]))
  let explained = 0
  mine.forEach(({ entry, side }, i) => {
    const own = entry.stats?.[side].weaknesses
    if (!own) return
    explained++
    const { id, opponent, at } = games[i]
    for (const reason of WEAKNESSES) examples.get(reason)!.push(...(own[reason] ?? []).map((ply) => ({ id, opponent, at, ply })))
  })
  const reasons = [...examples].filter(([, all]) => all.length).map(([reason, all]) => ({ reason, examples: all.reverse() }))
    .sort((a, b) => b.examples.length - a.examples.length)
  const bySide = (side: Color) => {
    const own = games.filter((g) => g.side === side)
    return own.length ? mean(own.map((g) => g.accuracy)) : undefined
  }
  return {
    games, detailed, counts,
    weak: { games: explained, errors: reasons.reduce((sum, r) => sum + r.examples.length, 0), reasons },
    accuracy: mean(games.map((g) => g.accuracy)),
    bySide: { w: bySide('w'), b: bySide('b') },
    phases: Object.fromEntries(Object.entries(phases).map(([phase, xs]) => [phase, mean(xs)])),
  }
}
