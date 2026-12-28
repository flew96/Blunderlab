import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { GameStats } from '../src/chess/stats.ts'
import { STATS_VERSION, gameStats } from '../src/chess/stats.ts'
import type { SavedGame } from '../src/store/library.ts'
import type { SiteGame } from '../src/store/siteGames.ts'
import { openingOf } from '../src/chess/opening.ts'
import { openingKey } from '../src/chess/report.ts'
import type { OpeningBook } from '../src/chess/types.ts'
import { outcomeOf, qualityOf, ratingPools, resultsOf, searchGames, searchOpponents, sideOf, type Played } from '../src/store/stats.ts'

const none = { counts: {}, phases: {} }
const stats = (more: Partial<GameStats> = {}): GameStats => ({ w: none, b: none, ...more })
const game = (id: string, white: string, black: string, result: string, more: Partial<SavedGame> = {}): SavedGame =>
  ({ id, savedAt: 0, white, black, result, strength: 'normal', accuracy: { w: 90, b: 70 }, ...more })

describe('поиск по нику', () => {
  const games = [game('1', 'Me', 'DrNykterstein', '*'), game('2', 'Penguin', 'Me', '*'), game('3', '', '', '*')]
  it('находит любого из игроков по части ника без учёта регистра', () => {
    expect(searchGames(games, ' nykter ').map((g) => g.id)).toEqual(['1'])
    expect(searchGames(games, 'ME').map((g) => g.id)).toEqual(['1', '2'])
    expect(searchGames(games, 'nobody')).toEqual([])
  })
  it('пустой запрос показывает всё', () => {
    expect(searchGames(games, '  ')).toHaveLength(3)
  })
  it('среди своих партий с сайта ищет только соперника', () => {
    const mine = [{ white: 'Me', black: 'Mercury', side: 'w' as const }, { white: 'Penguin', black: 'Me', side: 'b' as const }]
    expect(searchOpponents(mine, 'me').map((g) => g.black)).toEqual(['Mercury'])
    expect(searchOpponents(mine, 'PENG')).toHaveLength(1)
    expect(searchOpponents(mine, ' ')).toEqual([])
  })
})

describe('статистика', () => {
  it('узнаёт сторону по точному нику', () => {
    expect(sideOf({ white: 'Me', black: 'You' }, ['me'])).toBe('w')
    expect(sideOf({ white: 'You', black: 'ME' }, ['other', 'me'])).toBe('b')
    expect(sideOf({ white: 'Me2', black: 'You' }, ['me'])).toBeUndefined()
  })
  it('считает только законченные разборы своих партий', () => {
    const s = qualityOf([
      game('white', 'me', 'a', '1-0'),
      game('black', 'b', 'me', '1-0'),
      game('draw', 'me', 'c', '1/2-1/2'),
      game('unknown', 'me', 'd', '*'),
      game('strangers', 'x', 'y', '1-0'),
      game('unfinished', 'me', 'e', '1-0', { accuracy: undefined }),
    ], ['Me'])!
    expect(s).toMatchObject({ accuracy: 85, bySide: { w: 90, b: 70 }, detailed: 0 })
    expect(s.games.map((g) => g.outcome)).toEqual(['win', 'loss', 'draw', undefined])
  })
  it('без своих партий статистики нет', () => {
    expect(qualityOf([game('1', 'x', 'y', '1-0')], ['me'])).toBeNull()
    expect(qualityOf([game('1', '', '', '1-0')], [])).toBeNull()
  })
  it('ставит партии по дате игры, а не разбора', () => {
    const s = qualityOf([
      game('new', 'me', 'a', '*', { date: '2026.12.02', savedAt: 1 }),
      game('old', 'me', 'a', '*', { date: '2026.11.30', savedAt: 2 }),
    ], ['me'])!
    expect(s.games.map((g) => g.id)).toEqual(['old', 'new'])
  })
  it('складывает ходы своей стороны', () => {
    const mine = { counts: { blunder: 2, best: 10 }, phases: { opening: 90 } }
    const s = qualityOf([
      game('1', 'me', 'a', '1-0', { stats: stats({ opening: 'Sicilian Defense: Najdorf Variation', w: mine, b: { counts: { blunder: 9 }, phases: {} } }) }),
      game('2', 'a', 'me', '1-0', { stats: stats({ opening: 'Sicilian Defense, Alapin', b: { counts: { blunder: 1 }, phases: { opening: 80, endgame: 60 } } }) }),
      game('3', 'me', 'a', '1-0', { stats: stats({ opening: 'French Defense' }) }),
      game('4', 'me', 'a', '1-0'),
    ], ['me'])!
    expect(s.detailed).toBe(3)
    expect(s.counts).toEqual({ blunder: 3, best: 10 })
    expect(s.phases).toEqual({ opening: 85, endgame: 60 })
  })
  it('считает результаты по сторонам и объединяет варианты одного дебюта', () => {
    const played = (side: 'w' | 'b', result: string, opening?: string): Played => ({ id: '', at: 0, opponent: '', side, outcome: outcomeOf(result, side), opening })
    const r = resultsOf([
      played('w', '1-0', 'Sicilian Defense: Najdorf Variation'),
      played('b', '1-0', 'Sicilian Defense, Alapin'),
      played('b', '1/2-1/2', 'French Defense'),
      played('w', '*'),
    ])
    expect(r.all).toEqual({ games: 4, win: 1, draw: 1, loss: 1, score: 50 })
    expect(r.w).toMatchObject({ games: 2, score: 100 })
    expect(r.b).toMatchObject({ games: 2, score: 25 })
    expect(r.openings.map(({ name, games, score }) => ({ name, games, score }))).toEqual([
      { name: 'Sicilian Defense', games: 2, score: 50 },
      { name: 'French Defense', games: 1, score: 50 },
    ])
  })
  it('без результатов очков нет', () => {
    expect(resultsOf([]).all).toEqual({ games: 0, win: 0, draw: 0, loss: 0, score: undefined })
  })
  it('в строку списка попадают только встретившиеся категории', () => {
    const side = { accuracy: 0, acpl: 0, counts: { best: 3, blunder: 0 } as never, phases: { opening: 91.234 } }
    const own = { counts: { best: 3 }, phases: { opening: 91.2 }, weaknesses: {} }
    expect(gameStats({ plies: [] } as never, [], { verdicts: [], white: side, black: side })).toEqual({ version: STATS_VERSION, opening: undefined, w: own, b: own })
  })
  it('складывает причины ошибок: частые первыми, примеры от новых к старым', () => {
    const with_ = (weaknesses: object) => ({ counts: {}, phases: {}, weaknesses })
    const { weak } = qualityOf([
      game('new', 'a', 'me', '1-0', { date: '2026.12.02', stats: stats({ w: with_({ fork: [1, 3, 5, 7] }), b: with_({ hangs: [8, 20], mated: [40] }) }) }),
      game('old', 'me', 'b', '1-0', { date: '2026.12.01', stats: stats({ w: with_({ hangs: [11] }) }) }),
      game('before', 'me', 'c', '1-0', { stats: stats() }),
    ], ['me'])!
    expect(weak).toMatchObject({ games: 2, errors: 4 })
    expect(weak.reasons.map((r) => [r.reason, r.examples.map((e) => `${e.id} ${e.opponent} ${e.ply}`)])).toEqual([
      ['hangs', ['new a 20', 'new a 8', 'old b 11']],
      ['mated', ['new a 40']],
    ])
  })
})

/** Дебютная книга из ходов: ключом служит позиция после них. */
const book = (names: Record<string, string>): OpeningBook => Object.fromEntries(Object.entries(names).map(([moves, name]) => {
  const chess = new Chess()
  moves.split(' ').forEach((san) => chess.move(san))
  return [openingKey(chess.fen()), ['', name]]
})) as unknown as OpeningBook
const openings = book({ 'e4': 'King’s Pawn', 'e4 c5': 'Sicilian Defense' })

describe('дебют по записи', () => {
  it('берёт самое позднее название и не спотыкается о часы, номера и результат', () => {
    expect(openingOf('[Event "x"]\n[White "me"]\n\n1. e4 {[%clk 0:03:00]} 1... c5 {[%clk 0:02:59]} 2. Nf3 {[%clk 0:02:58]} 1-0', openings)).toBe('Sicilian Defense')
    expect(openingOf('[Event "x"]\n\n1. e4 e5 *', openings)).toBe('King’s Pawn')
  })
  it('у партии без ходов или с другой начальной позиции дебюта нет', () => {
    expect(openingOf('[Event "x"]\n\n0-1', openings)).toBeUndefined()
    expect(openingOf('[FEN "8/8/8/8/8/8/8/K1k5 w - - 0 1"]\n\n1. e4 c5', openings)).toBeUndefined()
  })
})

describe('рейтинг', () => {
  const rated = (id: string, site: string, speed: string, playedAt: number, rating?: number) => ({ id, site, speed, playedAt, rating }) as SiteGame
  it('не смешивает сайты и контроли, пропускает партии без рейтинга', () => {
    const pools = ratingPools([
      rated('3', 'lichess', 'blitz', 3, 1510), rated('x', 'lichess', 'blitz', 2), rated('1', 'lichess', 'blitz', 1, 1500), rated('0', 'lichess', 'blitz', 0, 1490),
      rated('c2', 'chesscom', 'blitz', 5, 900), rated('c1', 'chesscom', 'blitz', 4, 890),
      rated('r', 'lichess', 'rapid', 1, 1700),
    ])
    expect(pools.map((p) => [p.site, p.speed, p.games.map((g) => g.rating)])).toEqual([
      ['lichess', 'blitz', [1490, 1500, 1510]],
      ['chesscom', 'blitz', [890, 900]],
    ])
  })
})
