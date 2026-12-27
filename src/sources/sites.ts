import { ImportError } from '../chess/pgn.ts'
import type { Color } from '../chess/types.ts'

export type Site = 'chesscom' | 'lichess'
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
  playedAt: number
  pgn: string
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
  return {
    id: g.url,
    white: g.white.username,
    black: g.black.username,
    whiteElo: g.white.rating,
    blackElo: g.black.rating,
    result,
    side: g.white.username.toLowerCase() === user.toLowerCase() ? 'w' : 'b',
    speed: g.time_class,
    playedAt: g.end_time * 1000,
    pgn: g.pgn!,
  }
}

async function chesscom(user: string): Promise<Page> {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games/archives`
  const { archives } = (await (await request(base, 'chesscom', user, 'application/json')).json()) as { archives: string[] }
  const months = [...archives]
  let buffer: GameSummary[] = []
  const page = async (): Promise<Page> => {
    while (buffer.length < PAGE && months.length) {
      const res = await request(months.pop()!, 'chesscom', user, 'application/json')
      const { games } = (await res.json()) as { games: ChesscomGame[] }
      const usable = games.filter((g) => g.rules === 'chess' && g.pgn)
      buffer = buffer.concat(usable.reverse().map((g) => fromChesscom(g, user)))
    }
    const games = buffer.splice(0, PAGE)
    return { games, next: buffer.length || months.length ? page : undefined }
  }
  return page()
}

interface LichessPlayer {
  user?: { name: string }
  aiLevel?: number
  rating?: number
}

interface LichessGame {
  id: string
  speed: string
  createdAt: number
  winner?: 'white' | 'black'
  players: { white: LichessPlayer; black: LichessPlayer }
  pgn: string
}

async function lichess(user: string): Promise<Page> {
  const page = async (until?: number): Promise<Page> => {
    const params = new URLSearchParams({
      max: String(PAGE),
      pgnInJson: 'true',
      clocks: 'true',
      perfType: 'ultraBullet,bullet,blitz,rapid,classical,correspondence',
    })
    if (until) params.set('until', String(until))
    const url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?${params}`
    const text = await (await request(url, 'lichess', user, 'application/x-ndjson')).text()
    const rows = text.split('\n').filter(Boolean).map((line) => JSON.parse(line) as LichessGame)
    const name = (p: LichessPlayer) => p.user?.name ?? (p.aiLevel ? `Stockfish ${p.aiLevel}` : '?')
    const speeds: Record<string, string> = { ultraBullet: 'bullet', correspondence: 'daily' }
    const games = rows.map((g): GameSummary => ({
      id: g.id,
      white: name(g.players.white),
      black: name(g.players.black),
      whiteElo: g.players.white.rating,
      blackElo: g.players.black.rating,
      result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2',
      side: g.players.white.user?.name.toLowerCase() === user.toLowerCase() ? 'w' : 'b',
      speed: speeds[g.speed] ?? g.speed,
      playedAt: g.createdAt,
      pgn: g.pgn,
    }))
    const last = rows.at(-1)
    return { games, next: rows.length === PAGE && last ? () => page(last.createdAt - 1) : undefined }
  }
  return page()
}

export async function fetchGames(site: Site, user: string): Promise<Page> {
  const first = await (site === 'chesscom' ? chesscom(user) : lichess(user))
  if (!first.games.length) throw new ImportError('noGames')
  return first
}

export async function fetchByLink(text: string): Promise<string | null> {
  const url = text.trim()
  if (/^(https?:\/\/)?(www\.)?chess\.com\//i.test(url)) throw new ImportError('chesscomLink')
  const m = url.match(/^(?:https?:\/\/)?(?:www\.)?lichess\.org\/(?:game\/|embed\/(?:game\/)?)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:[/?#].*)?$/)
  if (!m) return null
  const res = await request(`https://lichess.org/game/export/${m[1]}?clocks=true&evals=false`, 'lichess', m[1], 'application/x-chess-pgn')
  return res.text()
}
