import { ImportError } from '../chess/pgn.ts'
import type { Color } from '../chess/types.ts'

export type Site = 'chesscom' | 'lichess'
export const SITES: Site[] = ['chesscom', 'lichess']
export const SITE_NAMES: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' }

export interface GameSummary {
  id: string
  white: string
  black: string
  whiteElo?: number
  blackElo?: number
  result: '1-0' | '0-1' | '1/2-1/2' | '*'
  /** Сторона игрока, чей список открыт */
  side: Color
  speed: string
  /** Рейтинг этого игрока после партии */
  rating?: number
  playedAt: number
  pgn: string
}

/** Какую часть партий загружать. Без границ — последние. */
export interface Range {
  /** Не раньше этого времени, от старых к новым */
  since?: number
  /** Не позже этого времени, от новых к старым */
  until?: number
  /** Только партии по переписке. Понимает лишь Lichess */
  daily?: boolean
}

export interface Page {
  games: GameSummary[]
  /** Есть, если можно загрузить ещё */
  next?: () => Promise<Page>
}

async function request(url: string, site: Site, user: string, accept: string): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, { headers: { Accept: accept } })
  } catch {
    throw new ImportError('network', SITE_NAMES[site])
  }
  if (res.status === 404 || res.status === 410) throw new ImportError('notFound', user)
  if (res.status === 429) throw new ImportError('tooMany')
  if (!res.ok) throw new ImportError('network', SITE_NAMES[site])
  return res
}

const PAGE = 25
/** Чаще сами новые партии не ищем: у сайтов ограничено число запросов. */
export const PAUSE = 60_000

interface ChesscomGame {
  url: string
  pgn?: string
  rules: string
  time_class: string
  end_time: number
  white: { username: string; rating?: number; result: string }
  black: { username: string; rating?: number; result: string }
}

function fromChesscom(g: ChesscomGame, user: string): GameSummary {
  const result = g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2'
  const side = g.white.username.toLowerCase() === user.toLowerCase() ? 'w' : 'b'
  return {
    id: g.url,
    white: g.white.username,
    black: g.black.username,
    whiteElo: g.white.rating,
    blackElo: g.black.rating,
    result,
    side,
    speed: g.time_class,
    rating: (side === 'w' ? g.white : g.black).rating,
    playedAt: g.end_time * 1000,
    pgn: g.pgn!,
  }
}

/** «…/games/2026/12» → 202612 */
const monthOf = (archive: string) => Number(archive.split('/').slice(-2).join(''))
/** Месяц в том же виде. По какому поясу Chess.com делит месяцы, неизвестно, поэтому shift даёт сутки запаса. */
function monthAt(time: number, shift: number): number {
  const date = new Date(time + shift * 86_400_000)
  return date.getUTCFullYear() * 100 + date.getUTCMonth() + 1
}

async function chesscom(user: string, size: number, { since, until }: Range): Promise<Page> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`
  const { archives } = (await (await request(base, 'chesscom', user, 'application/json')).json()) as { archives: string[] }
  // Следующий по очереди месяц — последний в списке.
  const months = archives.filter((a) => (since === undefined || monthOf(a) >= monthAt(since, -1)) && (until === undefined || monthOf(a) <= monthAt(until, 1)))
  if (since !== undefined) months.reverse()
  let buffer: GameSummary[] = []
  const page = async (): Promise<Page> => {
    while (buffer.length < size && months.length) {
      const res = await request(months.at(-1)!, 'chesscom', user, 'application/json')
      const { games } = (await res.json()) as { games: ChesscomGame[] }
      // Вычёркиваем месяц, только когда он загрузился: после ошибки можно продолжить с него же.
      months.pop()
      const usable = games.filter((g) => g.rules === 'chess' && g.pgn).map((g) => fromChesscom(g, user))
        .filter((g) => (since === undefined || g.playedAt >= since) && (until === undefined || g.playedAt <= until))
      buffer = buffer.concat(since === undefined ? usable.reverse() : usable)
    }
    const games = buffer.splice(0, size)
    return { games, next: buffer.length || months.length ? page : undefined }
  }
  return page()
}

interface LichessPlayer {
  user?: { name: string }
  aiLevel?: number
  /** До партии */
  rating?: number
  /** Нет, если партия без рейтинга */
  ratingDiff?: number
}

interface LichessGame {
  id: string
  speed: string
  status: string
  createdAt: number
  winner?: 'white' | 'black'
  players: { white: LichessPlayer; black: LichessPlayer }
  pgn: string
}

async function lichess(user: string, size: number, range: Range): Promise<Page> {
  const page = async ({ since, until, daily }: Range): Promise<Page> => {
    const params = new URLSearchParams({
      max: String(size),
      pgnInJson: 'true',
      clocks: 'true',
      perfType: daily ? 'correspondence' : 'ultraBullet,bullet,blitz,rapid,classical,correspondence',
    })
    if (until !== undefined) params.set('until', String(until))
    if (since !== undefined) {
      params.set('since', String(since))
      params.set('sort', 'dateAsc')
    }
    const url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?${params}`
    const text = await (await request(url, 'lichess', user, 'application/x-ndjson')).text()
    const rows = text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as LichessGame)
    const name = (p: LichessPlayer) => p.user?.name ?? (p.aiLevel ? `Stockfish ${p.aiLevel}` : '?')
    const speeds: Record<string, string> = { ultraBullet: 'bullet', correspondence: 'daily' }
    // Прерванную в самом начале партию никто не выиграл, но это и не ничья.
    const games = rows.filter((g) => g.status !== 'aborted' && g.status !== 'noStart').map((g): GameSummary => {
      const side = g.players.white.user?.name.toLowerCase() === user.toLowerCase() ? 'w' : 'b'
      const { rating, ratingDiff = 0 } = side === 'w' ? g.players.white : g.players.black
      return {
        id: g.id,
        white: name(g.players.white),
        black: name(g.players.black),
        whiteElo: g.players.white.rating,
        blackElo: g.players.black.rating,
        result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2',
        side,
        speed: speeds[g.speed] ?? g.speed,
        // У ультрапули свой рейтинг, с пулей его смешивать нельзя.
        rating: rating && g.speed !== 'ultraBullet' ? rating + ratingDiff : undefined,
        playedAt: g.createdAt,
        pgn: g.pgn,
      }
    })
    const last = rows.at(-1)
    return { games, next: rows.length === size && last ? () => page(since === undefined ? { until: last.createdAt - 1, daily } : { since: last.createdAt + 1, daily }) : undefined }
  }
  return page(range)
}

export const fetchGames = (site: Site, user: string, size: number, range: Range): Promise<Page> =>
  site === 'chesscom' ? chesscom(user, size, range) : lichess(user, size, range)

/** Последние партии для списка. */
export async function fetchLatest(site: Site, user: string): Promise<Page> {
  const first = await fetchGames(site, user, PAGE, {})
  if (!first.games.length) throw new ImportError('noGames')
  return first
}

export interface Player {
  /** Как ник пишется на сайте */
  name: string
  ratings: { speed: string; rating: number }[]
  /** Сколько партий в классические шахматы сыграно всего */
  games: number
}

export const SPEEDS = ['bullet', 'blitz', 'rapid', 'classical', 'daily']

async function chesscomPlayer(user: string): Promise<Player> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}`
  const get = async <T>(url: string) => (await request(url, 'chesscom', user, 'application/json')).json() as Promise<T>
  const [{ url }, stats] = await Promise.all([
    get<{ url: string }>(base),
    get<Record<string, { last?: { rating: number }; record?: { win: number; loss: number; draw: number } } | undefined>>(`${base}/stats`),
  ])
  return {
    // Ник с заглавными буквами есть только в адресе страницы.
    name: url.split('/').at(-1) || user,
    ratings: SPEEDS.flatMap((speed) => {
      const rating = stats[`chess_${speed}`]?.last?.rating
      return rating ? [{ speed, rating }] : []
    }),
    games: SPEEDS.reduce((sum, speed) => {
      const { win = 0, loss = 0, draw = 0 } = stats[`chess_${speed}`]?.record ?? {}
      return sum + win + loss + draw
    }, 0),
  }
}

async function lichessPlayer(user: string): Promise<Player> {
  const res = await request(`https://lichess.org/api/user/${encodeURIComponent(user)}`, 'lichess', user, 'application/json')
  const { username, disabled, perfs = {} } = (await res.json()) as {
    username: string
    disabled?: boolean
    perfs?: Record<string, { games: number; rating: number } | undefined>
  }
  if (disabled) throw new ImportError('notFound', user)
  return {
    name: username,
    ratings: SPEEDS.flatMap((speed) => {
      const perf = perfs[speed === 'daily' ? 'correspondence' : speed]
      return perf?.games ? [{ speed, rating: perf.rating }] : []
    }),
    games: ['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence'].reduce((sum, perf) => sum + (perfs[perf]?.games ?? 0), 0),
  }
}

/** Сайты ограничивают число запросов, и этот лимит общий с загрузкой партий: до перезагрузки страницы не спрашиваем дважды. */
const players = new Map<string, Promise<Player>>()

/** Принимает ник или ссылку на профиль. again — спросить сайт заново, даже если уже знаем. */
export function fetchPlayer(site: Site, text: string, again = false): Promise<Player> {
  const user = text.trim().replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').at(-1)!.replace(/^@/, '')
  const key = `${site} ${user.toLowerCase()}`
  const known = players.get(key)
  if (known && !again) return known
  const player = site === 'chesscom' ? chesscomPlayer(user) : lichessPlayer(user)
  players.set(key, player)
  player.catch(() => {
    // Прошлый ответ лучше, чем никакого.
    if (known) players.set(key, known)
    else players.delete(key)
  })
  return player
}

export async function fetchByLink(text: string): Promise<string | null> {
  const url = text.trim()
  if (/^(https?:\/\/)?(www\.)?chess\.com\//i.test(url)) throw new ImportError('chesscomLink')
  const m = url.match(/^(?:https?:\/\/)?(?:www\.)?lichess\.org\/(?:game\/|embed\/(?:game\/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:[/?#].*)?$/)
  if (!m) return null
  const res = await request(`https://lichess.org/game/export/${m[1]}?clocks=true&evals=false`, 'lichess', m[1], 'application/x-chess-pgn')
  return res.text()
}
