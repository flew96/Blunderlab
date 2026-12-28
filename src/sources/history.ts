import { openingOf } from '../chess/opening.ts'
import type { OpeningBook } from '../chess/types.ts'
import { gameId } from '../store/library.ts'
import { listProfiles, subscribeProfiles } from '../store/profiles.ts'
import { outcomeOf } from '../store/stats.ts'
import { keepSiteGames, loadSiteGames, saveSiteGames, type SiteGame } from '../store/siteGames.ts'
import { PAUSE, fetchGames, fetchPlayer, unknownTo, type GameSummary, type Page, type Player, type Site } from './sites.ts'

/** Партии игрока с сайта. Между посещениями хранятся в браузере, поэтому скачиваем только недостающие. */
export interface History {
  /** От новых к старым, без пропусков: всё, что новее последней в списке, загружено */
  games: SiteGame[]
  /** Сколько партий у игрока всего */
  total?: number
  /** Рейтинги игрока на момент последней проверки */
  ratings?: Player['ratings']
  busy: boolean
  /** Загружены и самые старые */
  done: boolean
  /** Сколько партий просили в последний раз */
  wanted: number
  error?: unknown
  /** Сохранённые в браузере партии прочитаны */
  restored?: boolean
  /** С открытия страницы проверили, нет ли новых */
  fresh?: boolean
  /** Когда в последний раз начали искать новые */
  checked?: number
  /** Когда закончилась партия, которую сайт ещё не отдал */
  late?: number
  older?: Page['next']
}

const EMPTY: History = { games: [], busy: false, done: false, wanted: 0 }
const BATCH = 100
/** Название дебюта считается по ходам. Отдаём управление странице, чтобы она не замирала. */
const CHUNK = 10

const histories = new Map<string, History>()
const listeners = new Set<() => void>()
let version = 0

export const historyVersion = () => version
export function subscribeHistory(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

function changed() {
  version++
  listeners.forEach((f) => f())
}

const keyOf = (site: Site, name: string) => `${site} ${name.toLowerCase()}`
/** Партии, которые уже лежат в браузере. В сеть за новыми не ходит. */
export async function storedGames(profiles: ReturnType<typeof listProfiles>): Promise<SiteGame[]> {
  const all = await Promise.all(Object.entries(profiles).map(([site, name]) => loadSiteGames(keyOf(site as Site, name))))
  return all.flatMap((player) => player.games)
}

export const getHistory = (site: Site, name: string) => histories.get(keyOf(site, name)) ?? EMPTY

/** Ник отвязали или вышли из аккаунта: его партии в браузере больше не нужны. */
function forgetUnlinked() {
  const linked = Object.entries(listProfiles()).map(([site, name]) => keyOf(site as Site, name))
  for (const key of histories.keys()) if (!linked.includes(key)) histories.delete(key)
  void keepSiteGames(linked)
  changed()
}
subscribeProfiles(forgetUnlinked)
// Прошлый раз страницу могли закрыть раньше, чем партии удалились.
if (typeof window !== 'undefined') forgetUnlinked()

interface Options {
  /** Поискать новые, даже если с открытия страницы уже искали */
  again?: boolean
  /** Об ошибке не говорить: человек ничего не просил */
  quiet?: boolean
}

/** Загружает партии игрока: сначала из браузера, потом новые, потом старые, пока не наберётся count. */
export async function loadHistory(site: Site, name: string, count: number, book: OpeningBook, { again = false, quiet = false }: Options = {}): Promise<void> {
  const key = keyOf(site, name)
  const before = getHistory(site, name)
  if (before.busy || (before.fresh && !again && (before.done || before.games.length >= count))) return

  const checking = again || !before.fresh
  let state = before
  /** Ник могли отвязать, пока ждали ответа. */
  const dropped = () => state !== before && histories.get(key) !== state
  const set = (patch: Partial<History>) => {
    state = { ...state, ...patch }
    histories.set(key, state)
    changed()
  }
  let saving = true
  /** false, если продолжать незачем. */
  const add = async (games: GameSummary[], patch: Partial<History> = {}) => {
    const isNew = unknownTo(state.games)
    const added: SiteGame[] = []
    for (const game of games) {
      if (!isNew(game)) continue
      added.push({ ...game, site, outcome: outcomeOf(game.result, game.side), opening: openingOf(game.pgn, book), review: gameId(game.pgn.trim()) })
      if (added.length % CHUNK === 0) await new Promise((resolve) => setTimeout(resolve))
    }
    if (dropped()) return false
    set({ games: [...state.games, ...added].sort((a, b) => b.playedAt - a.playedAt), ...patch })
    // Не записалась одна порция — следующие не пишем, иначе в сохранённом останется дыра.
    saving &&= await saveSiteGames(key, added, state)
    return !dropped()
  }

  set({ busy: true, error: undefined, wanted: count, ...(checking && { checked: Date.now() }) })
  try {
    if (!state.restored) {
      const { games, ...about } = await loadSiteGames(key)
      if (dropped()) return
      set({ games: games.sort((a, b) => b.playedAt - a.playedAt), ...about, restored: true })
    }
    // Общее число только для подписи. Не ответили — сойдёт и прошлое.
    const player = await fetchPlayer(site, name, again).catch(() => undefined)
    if (dropped()) return
    set({ total: player?.games ?? state.total, ratings: player?.ratings ?? state.ratings })

    // Раньше партий не было совсем, а теперь могли появиться: ищем как в первый раз.
    if (checking && !state.games.length) set({ done: false, older: undefined })
    if (checking && state.games.length) {
      // От старых к новым: если загрузка оборвётся, пропуска не будет.
      let next: Page['next'] = () => fetchGames(site, name, BATCH, { since: state.games[0].playedAt })
      while (next) {
        const page: Page = await next()
        if (!(await add(page.games, { late: page.late }))) return
        next = page.next
      }
      // Lichess ставит партии по дате начала, а игра по переписке могла закончиться только что.
      if (site === 'lichess' && player?.ratings.some((r) => r.speed === 'daily')) {
        const { games } = await fetchGames(site, name, BATCH, { daily: true })
        const oldest = state.games.at(-1)!.playedAt
        if (!(await add(games.filter((g) => state.done || g.playedAt >= oldest)))) return
      }
    }
    set({ fresh: true })

    while (!state.done && state.games.length < count) {
      const page = await (state.older ? state.older() : fetchGames(site, name, BATCH, { until: state.games.at(-1)?.playedAt }))
      if (!(await add(page.games, { older: page.next, done: !page.next, ...(page.late && { late: page.late }) }))) return
    }
  } catch (error) {
    if (!dropped()) set({ error: quiet ? before.error : error })
  } finally {
    if (!dropped()) set({ busy: false })
  }
}

/** Ищет новые партии и продолжает то, на чём загрузка оборвалась. */
export const refreshHistory = (site: Site, name: string, book: OpeningBook) => loadHistory(site, name, getHistory(site, name).wanted, book, { again: true })

/** Ищет новые партии сама, но не чаще раза в минуту. */
export async function checkHistory(site: Site, name: string, book: OpeningBook): Promise<void> {
  const { checked = 0, wanted } = getHistory(site, name)
  if (Date.now() - checked >= PAUSE) await loadHistory(site, name, wanted, book, { again: true, quiet: true })
}
