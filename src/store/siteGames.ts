import type { GameSummary, Site } from '../sources/sites.ts'
import type { Outcome } from './stats.ts'

/** Партия с сайта вместе с тем, что мы о ней посчитали. */
export interface SiteGame extends GameSummary {
  site: Site
  outcome?: Outcome
  opening?: string
  /** Под каким адресом лежит разбор, если партию уже разбирали */
  review: string
}

/*
  Партии лежат в IndexedDB: localStorage мал и нужен разборам.
  Если браузер запретил базу или место кончилось, всё работает как раньше, просто партии скачиваются заново.
*/
const GAMES = 'games'
const PLAYERS = 'players'

let opened: Promise<IDBDatabase | null> | undefined

const open = () => (opened ??= new Promise((resolve) => {
  try {
    const request = indexedDB.open('blunderlab', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(GAMES, { keyPath: ['player', 'id'] })
      request.result.createObjectStore(PLAYERS, { keyPath: 'player' })
    }
    request.onsuccess = () => {
      const db = request.result
      // Другая вкладка обновляет базу: не держим её.
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => resolve(null)
  } catch {
    resolve(null)
  }
}))

/** false, если браузер не дал записать или прочитать. */
async function transact(mode: IDBTransactionMode, work: (games: IDBObjectStore, players: IDBObjectStore) => void): Promise<boolean> {
  const db = await open()
  if (!db) return false
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([GAMES, PLAYERS], mode)
      tx.oncomplete = () => resolve(true)
      tx.onabort = () => resolve(false)
      work(tx.objectStore(GAMES), tx.objectStore(PLAYERS))
    } catch {
      resolve(false)
    }
  })
}

/** Все партии игрока: массив в ключе больше любой строки. */
const own = (player: string) => IDBKeyRange.bound([player], [player, []])

/** Что известно об игроке, кроме самих партий. */
interface About {
  /** Самые старые партии тоже загружены */
  done: boolean
  /** Сколько партий у него было на сайте в последний раз */
  total?: number
}

export async function loadSiteGames(player: string): Promise<About & { games: SiteGame[] }> {
  let games: SiteGame[] = []
  let about: About = { done: false }
  const ok = await transact('readonly', (g, p) => {
    const all = g.getAll(own(player))
    all.onsuccess = () => { games = all.result as SiteGame[] }
    const record = p.get(player)
    record.onsuccess = () => { about = (record.result as About | undefined) ?? about }
  })
  return ok ? { games, done: about.done, total: about.total } : { games: [], done: false }
}

export const saveSiteGames = (player: string, games: SiteGame[], { done, total }: About) =>
  transact('readwrite', (g, p) => {
    for (const game of games) g.put({ ...game, player })
    p.put({ player, done, total })
  })

/** Удаляет партии всех, кроме перечисленных игроков. */
export const keepSiteGames = (players: string[]) =>
  transact('readwrite', (g, p) => {
    const all = p.getAllKeys()
    all.onsuccess = () => {
      for (const player of all.result as string[]) {
        if (players.includes(player)) continue
        g.delete(own(player))
        p.delete(player)
      }
    }
  })
