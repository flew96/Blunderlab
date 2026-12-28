import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OpeningBook } from '../src/chess/types.ts'
import type { SiteGame } from '../src/store/siteGames.ts'

/** Вместо IndexedDB: то, что осталось в браузере с прошлого раза. */
const disk = new Map<string, { games: Map<string, SiteGame>; done: boolean; total?: number }>()
let full = false
vi.mock('../src/store/siteGames.ts', () => ({
  loadSiteGames: async (player: string) => ({ games: [...(disk.get(player)?.games.values() ?? [])], done: disk.get(player)?.done ?? false, total: disk.get(player)?.total }),
  saveSiteGames: async (player: string, games: SiteGame[], { done, total }: { done: boolean; total?: number }) => {
    if (full) return false
    const own = disk.get(player)?.games ?? new Map<string, SiteGame>()
    for (const game of games) own.set(game.id, game)
    disk.set(player, { games: own, done, total })
    return true
  },
  keepSiteGames: async (players: string[]) => {
    for (const player of disk.keys()) if (!players.includes(player)) disk.delete(player)
    return true
  },
}))

const book = {} as OpeningBook
/** Новый импорт — всё равно что перезагрузка страницы. */
async function reload() {
  vi.resetModules()
  return { ...(await import('../src/sources/history.ts')), ...(await import('../src/store/profiles.ts')) }
}

const START = 1_700_000_000_000
const MINUTE = 60_000
const ids = (games: { id: string }[]) => games.map((g) => g.id)

beforeEach(() => {
  disk.clear()
  full = false
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('партии с Lichess', () => {
  interface Row { n: number; speed?: string; status?: string; diff?: number }
  const json = ({ n, speed = 'blitz', status = 'mate', diff }: Row) => JSON.stringify({
    id: `g${n}`, speed, status, createdAt: START + n * MINUTE, winner: 'white', pgn: `[Event "${n}"]\n\n1. e4 c5 1-0`,
    players: { white: { user: { name: n % 2 ? 'Me' : 'Foe' }, rating: 1500, ratingDiff: diff }, black: { user: { name: n % 2 ? 'Foe' : 'Me' }, rating: 1500, ratingDiff: diff } },
  })
  const count = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ n: i }))
  /** Отвечает как настоящий сайт: понимает границы, порядок и отбор по переписке. */
  function serve(rows: Row[], { player = true, daily = false, failAfter = Infinity } = {}) {
    const calls: URLSearchParams[] = []
    vi.stubGlobal('fetch', async (address: string) => {
      const url = new URL(address)
      if (url.pathname.startsWith('/api/user/')) {
        return player ? Response.json({ username: 'Me', perfs: { blitz: { games: rows.length, rating: 1500 }, ...(daily && { correspondence: { games: 1, rating: 1500 } }) } }) : new Response('', { status: 429 })
      }
      const p = url.searchParams
      if (calls.length >= failAfter) return new Response('', { status: 429 })
      calls.push(p)
      const at = (r: Row) => START + r.n * MINUTE
      const found = rows.filter((r) => (!p.has('since') || at(r) >= +p.get('since')!) && (!p.has('until') || at(r) <= +p.get('until')!) && (p.get('perfType') !== 'correspondence' || r.speed === 'correspondence'))
        .sort((a, b) => (p.get('sort') === 'dateAsc' ? a.n - b.n : b.n - a.n))
      return new Response(found.slice(0, +p.get('max')!).map(json).join('\n'))
    })
    return calls
  }

  it('загружает столько, сколько попросили, а потом догружает до конца', async () => {
    const { loadHistory, getHistory } = await reload()
    serve(count(250))
    await loadHistory('lichess', 'me', 200, book)
    expect(getHistory('lichess', 'me')).toMatchObject({ total: 250, done: false, busy: false })
    expect(getHistory('lichess', 'me').games).toHaveLength(200)
    await loadHistory('lichess', 'me', 700, book)
    const { games, done } = getHistory('lichess', 'me')
    expect(done).toBe(true)
    expect(ids(games)).toEqual(count(250).map((r) => `g${r.n}`).reverse())
  })
  it('после перезагрузки скачивает только новые партии', async () => {
    let site = await reload()
    serve(count(300))
    await site.loadHistory('lichess', 'me', 200, book)
    site = await reload()
    const calls = serve(count(420))
    await site.loadHistory('lichess', 'me', 200, book)
    expect(ids(site.getHistory('lichess', 'me').games)).toEqual(count(420).map((r) => `g${r.n}`).reverse().slice(0, 320))
    expect(calls).toHaveLength(2)
    expect(calls.every((p) => p.get('sort') === 'dateAsc')).toBe(true)
    // Старые продолжаются с того места, где остановились в прошлый раз.
    await site.loadHistory('lichess', 'me', 1000, book)
    expect(ids(site.getHistory('lichess', 'me').games)).toEqual(count(420).map((r) => `g${r.n}`).reverse())
    expect(disk.get('lichess me')).toMatchObject({ done: true })
  })
  it('обрыв посреди новых партий не оставляет пропуска', async () => {
    let site = await reload()
    serve(count(50))
    await site.loadHistory('lichess', 'me', 200, book)
    site = await reload()
    serve(count(400), { failAfter: 2 })
    await site.loadHistory('lichess', 'me', 200, book)
    expect(site.getHistory('lichess', 'me')).toMatchObject({ busy: false, error: { code: 'tooMany' } })
    site = await reload()
    serve(count(400))
    await site.loadHistory('lichess', 'me', 200, book)
    expect(ids(site.getHistory('lichess', 'me').games)).toEqual(count(400).map((r) => `g${r.n}`).reverse())
  })
  it('повтор после ошибки продолжает с того же места', async () => {
    const { loadHistory, refreshHistory, getHistory } = await reload()
    serve(count(250), { failAfter: 1 })
    await loadHistory('lichess', 'me', 200, book)
    expect(getHistory('lichess', 'me')).toMatchObject({ busy: false, error: { code: 'tooMany' } })
    expect(getHistory('lichess', 'me').games).toHaveLength(100)
    serve(count(250))
    await refreshHistory('lichess', 'me', book)
    expect(getHistory('lichess', 'me').error).toBeUndefined()
    expect(getHistory('lichess', 'me').games).toHaveLength(200)
  })
  it('находит давно начатую партию по переписке, которая закончилась только что', async () => {
    let site = await reload()
    serve(count(30).filter((r) => r.n !== 5))
    await site.loadHistory('lichess', 'me', 200, book)
    site = await reload()
    serve(count(30).map((r) => (r.n === 5 ? { n: 5, speed: 'correspondence' } : r)), { daily: true })
    await site.loadHistory('lichess', 'me', 200, book)
    expect(ids(site.getHistory('lichess', 'me').games)).toContain('g5')
  })
  it('если место в браузере кончилось, партии остаются до перезагрузки', async () => {
    full = true
    const { loadHistory, getHistory } = await reload()
    serve(count(150))
    await loadHistory('lichess', 'me', 200, book)
    expect(getHistory('lichess', 'me').games).toHaveLength(150)
    expect(disk.size).toBe(0)
  })
  it('без общего числа партий всё равно загружает сами партии', async () => {
    const { loadHistory, getHistory } = await reload()
    serve(count(30), { player: false })
    await loadHistory('lichess', 'me', 200, book)
    expect(getHistory('lichess', 'me')).toMatchObject({ total: undefined, done: true, error: undefined })
    expect(getHistory('lichess', 'me').games).toHaveLength(30)
  })
  it('общее число партий помнит с прошлого раза', async () => {
    let site = await reload()
    serve(count(300))
    await site.loadHistory('lichess', 'me', 200, book)
    site = await reload()
    serve(count(300), { player: false })
    await site.loadHistory('lichess', 'me', 200, book)
    expect(site.getHistory('lichess', 'me')).toMatchObject({ total: 300, done: false })
  })
  it('прерванные партии не считает, а у нового игрока показывает ноль', async () => {
    const { loadHistory, getHistory } = await reload()
    serve([{ n: 1 }, { n: 2, status: 'aborted' }])
    await loadHistory('lichess', 'me', 200, book)
    expect(ids(getHistory('lichess', 'me').games)).toEqual(['g1'])
    serve([])
    await loadHistory('lichess', 'fresh', 200, book)
    expect(getHistory('lichess', 'fresh')).toMatchObject({ games: [], done: true, error: undefined })
  })
  it('находит новую партию без перезагрузки и скачивает только её', async () => {
    const { loadHistory, refreshHistory, getHistory } = await reload()
    serve(count(300))
    await loadHistory('lichess', 'me', 200, book)
    const calls = serve(count(301))
    // Сама загрузка второй раз новые не ищет.
    await loadHistory('lichess', 'me', 200, book)
    expect(calls).toHaveLength(0)
    await refreshHistory('lichess', 'me', book)
    expect(getHistory('lichess', 'me')).toMatchObject({ total: 301, busy: false, error: undefined })
    expect(getHistory('lichess', 'me').games).toHaveLength(201)
    expect(getHistory('lichess', 'me').games[0].id).toBe('g300')
    expect(calls.map((p) => p.get('sort'))).toEqual(['dateAsc'])
    expect(disk.get('lichess me')?.games.has('g300')).toBe(true)
  })
  it('неудачное обновление можно повторить', async () => {
    const { loadHistory, refreshHistory, getHistory } = await reload()
    serve(count(300))
    await loadHistory('lichess', 'me', 200, book)
    serve(count(301), { failAfter: 0 })
    await refreshHistory('lichess', 'me', book)
    expect(getHistory('lichess', 'me')).toMatchObject({ busy: false, error: { code: 'tooMany' } })
    expect(getHistory('lichess', 'me').games).toHaveLength(200)
    serve(count(301))
    await refreshHistory('lichess', 'me', book)
    expect(getHistory('lichess', 'me').error).toBeUndefined()
    expect(getHistory('lichess', 'me').games[0].id).toBe('g300')
  })
  it('сама ищет новые не чаще раза в минуту и об ошибке молчит', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const { loadHistory, checkHistory, getHistory } = await reload()
    serve(count(30))
    await loadHistory('lichess', 'me', 200, book)
    vi.setSystemTime(Date.now() + MINUTE - 1)
    let calls = serve(count(31))
    await checkHistory('lichess', 'me', book)
    expect(calls).toHaveLength(0)
    vi.setSystemTime(Date.now() + 1)
    serve(count(31), { failAfter: 0 })
    await checkHistory('lichess', 'me', book)
    expect(getHistory('lichess', 'me')).toMatchObject({ busy: false, fresh: true, error: undefined })
    vi.setSystemTime(Date.now() + MINUTE)
    calls = serve(count(31))
    await checkHistory('lichess', 'me', book)
    expect(calls).toHaveLength(1)
    expect(getHistory('lichess', 'me').games[0].id).toBe('g30')
  })
  it('у игрока без партий находит первую', async () => {
    let site = await reload()
    serve([])
    await site.loadHistory('lichess', 'me', 200, book)
    serve(count(1))
    await site.refreshHistory('lichess', 'me', book)
    expect(ids(site.getHistory('lichess', 'me').games)).toEqual(['g0'])
    // То же после перезагрузки: в браузере записано, что загружены все партии, хотя их ноль.
    disk.clear()
    site = await reload()
    serve([])
    await site.loadHistory('lichess', 'me', 200, book)
    site = await reload()
    serve(count(1))
    await site.loadHistory('lichess', 'me', 200, book)
    expect(ids(site.getHistory('lichess', 'me').games)).toEqual(['g0'])
  })
  it('рейтинг берёт после партии, а у ультрапули его нет', async () => {
    const { loadHistory, getHistory } = await reload()
    serve([{ n: 1, diff: 8 }, { n: 2 }, { n: 3, speed: 'ultraBullet', diff: 5 }])
    await loadHistory('lichess', 'me', 200, book)
    expect(getHistory('lichess', 'me').games.map((g) => [g.speed, g.rating])).toEqual([['bullet', undefined], ['blitz', 1500], ['blitz', 1508]])
  })
  it('отвязанный посреди загрузки ник не оставляет партий в браузере', async () => {
    const { loadHistory, getHistory, setProfile } = await reload()
    setProfile('lichess', 'me')
    const calls = serve(count(300))
    // Вторая страница ждёт, пока ник не отвяжут, иначе на быстрой машине загрузка успевает закончиться.
    const answer = fetch
    let unlinked = () => {}
    const pause = new Promise<void>((resolve) => { unlinked = resolve })
    vi.stubGlobal('fetch', async (url: string) => {
      if (calls.length === 1) await pause
      return answer(url)
    })
    const loading = loadHistory('lichess', 'me', 200, book)
    await vi.waitFor(() => expect(disk.get('lichess me')?.games.size).toBe(100))
    setProfile('lichess', null)
    unlinked()
    await loading
    expect(disk.size).toBe(0)
    expect(getHistory('lichess', 'me').games).toEqual([])
  })
})

describe('партии с Chess.com', () => {
  const DAY = 86_400_000
  // Сайт смотрит, какой сейчас месяц.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 28, 19) }) })
  /** По партии в день начиная с 1 октября 2026 года. */
  const at = (n: number) => Date.UTC(2026, 9, 1, 12) + n * DAY
  function serve(total: number, broken?: string) {
    const months: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      const all = Array.from({ length: total }, (_, n) => ({
        url: `c${n}`, pgn: `[Event "${n}"]\n\n1. d4 *`, rules: 'chess', time_class: 'rapid', end_time: at(n) / 1000,
        white: { username: 'Me', rating: 1000 + n, result: 'win' }, black: { username: 'Foe', rating: 1200, result: 'resigned' },
      }))
      const month = (g: { end_time: number }) => new Date(g.end_time * 1000).toISOString().slice(0, 7).replace('-', '/')
      if (url.endsWith('/archives')) return Response.json({ archives: [...new Set(all.map(month))].map((m) => `https://api.chess.com/pub/player/me/games/${m}`) })
      if (url.includes('/games/')) {
        months.push(url.slice(-7))
        return url.endsWith(broken ?? '!') ? new Response('', { status: 429 }) : Response.json({ games: all.filter((g) => url.endsWith(month(g))) })
      }
      return Response.json(url.endsWith('/stats') ? { chess_rapid: { record: { win: total, loss: 0, draw: 0 } } } : { url: 'https://www.chess.com/member/Me' })
    })
    return months
  }
  const newest = (total: number, n = total) => Array.from({ length: n }, (_, i) => `c${total - 1 - i}`)

  it('после перезагрузки берёт только месяцы с новыми партиями', async () => {
    let site = await reload()
    serve(70)
    await site.loadHistory('chesscom', 'me', 200, book)
    expect(ids(site.getHistory('chesscom', 'me').games)).toEqual(newest(70))
    expect(site.getHistory('chesscom', 'me').games[0].rating).toBe(1069)
    site = await reload()
    const months = serve(80)
    await site.loadHistory('chesscom', 'me', 200, book)
    expect(ids(site.getHistory('chesscom', 'me').games)).toEqual(newest(80))
    expect(months).toEqual(['2026/12'])
  })
  it('месяц, который не загрузился, не пропадает', async () => {
    const { loadHistory, refreshHistory, getHistory } = await reload()
    serve(80, '2026/11')
    await loadHistory('chesscom', 'me', 200, book)
    expect(getHistory('chesscom', 'me').error).toMatchObject({ code: 'tooMany' })
    serve(80)
    await refreshHistory('chesscom', 'me', book)
    expect(ids(getHistory('chesscom', 'me').games)).toEqual(newest(80))
  })

  describe('список партий отстаёт', () => {
    const NOW = Date.UTC(2026, 11, 28, 19)
    const END = (minutes: number) => NOW - minutes * MINUTE
    interface Copy { made: number; ends: number[] }
    const two = (n: number) => String(n).padStart(2, '0')
    /** Настоящий ответ: в списке у партии один адрес, а в её PGN другой. */
    const game = (end: number, more = '') => {
      const d = new Date(end)
      const date = `${d.getUTCFullYear()}.${two(d.getUTCMonth() + 1)}.${two(d.getUTCDate())}`
      return {
        url: `https://www.chess.com/game/live/${end}`, rules: 'chess', time_class: 'blitz', end_time: end / 1000,
        white: { username: 'Me', rating: 718, result: 'win' }, black: { username: 'Foe', rating: 700, result: 'resigned' },
        pgn: `[Event "Live Chess"]\n[White "Me"]\n[Black "Foe"]\n[Result "1-0"]\n[WhiteElo "718"]\n[BlackElo "700"]\n[TimeControl "300"]\n[EndDate "${date}"]\n[EndTime "${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}"]\n${more}[Link "https://www.chess.com/game/live/uuid-${end}"]\n\n1. e4 {[%clk 0:05:00]} 1... e5 {[%clk 0:05:00]} 1-0\n`,
      }
    }
    const header = (time: number) => {
      const [, day, month, year, clock] = new Date(time).toUTCString().match(/, (\d+) (\w+) (\d+) (\S+)/)!
      return { 'last-modified': `Monday, ${day}-${month}-${year} ${clock} GMT+0000` }
    }
    /** Каждый ответ сайт собрал в своё время, поэтому знают они разное. */
    function answer({ list, pgn, last, months = ['2026/12'], extra = '' }: { list: Record<string, Copy>; pgn?: Copy | 'broken'; last: number; months?: string[]; extra?: string }) {
      const asked: string[] = []
      vi.stubGlobal('fetch', async (url: string) => {
        const path = url.split('/player/me')[1]
        asked.push(path)
        if (path === '/games/archives') return Response.json({ archives: months.map((m) => `https://api.chess.com/pub/player/me/games/${m}`) })
        if (path === '/stats') return Response.json({ chess_blitz: { last: { date: last / 1000, rating: 718 }, record: { win: 1, loss: 0, draw: 0 } } })
        if (path === '') return Response.json({ url: 'https://www.chess.com/member/Me' })
        if (path.endsWith('/pgn')) return !pgn || pgn === 'broken' ? new Response('', { status: 429 }) : new Response(pgn.ends.map((e) => game(e, extra).pgn).join('\n\n'), { headers: header(pgn.made) })
        const copy = list[path.slice(-7)]
        return Response.json({ games: (copy?.ends ?? []).map((e) => game(e)) }, { headers: header(copy?.made ?? NOW) })
      })
      return asked
    }
    const stale = { '2026/12': { made: END(21), ends: [END(200), END(130)] } }

    it('берёт недостающую партию из PGN за тот же месяц', async () => {
      const { fetchLatest } = await import('../src/sources/sites.ts')
      answer({ list: stale, pgn: { made: NOW, ends: [END(7), END(130), END(200)] }, last: END(7) })
      const { games, late } = await fetchLatest('chesscom', 'me')
      expect(games.map((g) => g.playedAt)).toEqual([END(7), END(130), END(200)])
      expect(games[0]).toMatchObject({ white: 'Me', side: 'w', result: '1-0', speed: 'blitz', rating: 718, blackElo: 700 })
      expect(late).toBeUndefined()
    })
    it('та же партия из списка потом не повторяется', async () => {
      const { loadHistory, refreshHistory, getHistory } = await reload()
      answer({ list: stale, pgn: { made: NOW, ends: [END(7), END(130), END(200)] }, last: END(7) })
      await loadHistory('chesscom', 'me', 200, book)
      expect(getHistory('chesscom', 'me').games).toHaveLength(3)
      answer({ list: { '2026/12': { made: NOW, ends: [END(200), END(130), END(7)] } }, last: END(7) })
      await refreshHistory('chesscom', 'me', book)
      expect(getHistory('chesscom', 'me').games.map((g) => g.playedAt)).toEqual([END(7), END(130), END(200)])
    })
    it('если партии нет нигде, говорит, какой не хватает, а когда пришла, замолкает', async () => {
      const { loadHistory, refreshHistory, getHistory } = await reload()
      answer({ list: stale, pgn: 'broken', last: END(7) })
      await loadHistory('chesscom', 'me', 200, book)
      expect(getHistory('chesscom', 'me')).toMatchObject({ late: END(7), error: undefined, busy: false })
      expect(getHistory('chesscom', 'me').games).toHaveLength(2)
      answer({ list: { '2026/12': { made: NOW, ends: [END(200), END(130), END(7)] } }, last: END(7) })
      await refreshHistory('chesscom', 'me', book)
      expect(getHistory('chesscom', 'me').late).toBeUndefined()
      expect(getHistory('chesscom', 'me').games).toHaveLength(3)
    })
    it('свежий список лишних запросов не вызывает', async () => {
      const { fetchLatest } = await import('../src/sources/sites.ts')
      const asked = answer({ list: { '2026/12': { made: NOW, ends: [END(7)] } }, last: END(7) })
      await fetchLatest('chesscom', 'me')
      expect(asked).toEqual(['/games/archives', '/games/2026/12'])
    })
    it('старый список проверяет по PGN, даже если статистика молчит', async () => {
      const { fetchLatest } = await import('../src/sources/sites.ts')
      const pgn = { made: NOW, ends: [END(7), END(130), END(200)] }
      answer({ list: stale, pgn, last: END(130) })
      expect(await fetchLatest('chesscom', 'me')).toMatchObject({ games: [{ playedAt: END(7) }, {}, {}], late: undefined })
      const asked = answer({ list: { '2026/12': { ...stale['2026/12'], made: END(10) } }, pgn, last: END(130) })
      expect((await fetchLatest('chesscom', 'me')).games).toHaveLength(2)
      expect(asked).not.toContain('/games/2026/12/pgn')
    })
    it('другие варианты шахмат из PGN не берёт', async () => {
      const { fetchLatest } = await import('../src/sources/sites.ts')
      answer({ list: stale, pgn: { made: NOW, ends: [END(7)] }, last: END(7), extra: '[Variant "Chess960"]\n' })
      expect((await fetchLatest('chesscom', 'me')).games).toHaveLength(2)
    })
    it('в начале месяца находит партии, хотя в списке месяцев его ещё нет', async () => {
      const now = Date.UTC(2027, 0, 3, 12)
      vi.setSystemTime(now)
      const { fetchLatest } = await import('../src/sources/sites.ts')
      answer({ list: { '2026/12': { made: now, ends: [END(7)] }, '2027/01': { made: now, ends: [now - MINUTE] } }, last: now - MINUTE })
      expect((await fetchLatest('chesscom', 'me')).games.map((g) => g.playedAt)).toEqual([now - MINUTE, END(7)])
    })
    it('пока в новом месяце не играли, о пропаже не говорит', async () => {
      const now = Date.UTC(2027, 0, 3, 12)
      vi.setSystemTime(now)
      const { fetchLatest } = await import('../src/sources/sites.ts')
      answer({ list: { '2026/12': { made: now, ends: [END(7)] }, '2027/01': { made: now - 20 * MINUTE, ends: [] } }, last: END(7) })
      expect(await fetchLatest('chesscom', 'me')).toMatchObject({ games: [{ playedAt: END(7) }], late: undefined })
    })
  })
})
