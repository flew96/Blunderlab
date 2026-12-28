import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FullGame, SavedGame, StoredReview } from '../src/store/library.ts'
import type { Profiles, RemoteProfiles } from '../src/store/profiles.ts'
import type { Remote, RemoteGame } from '../src/store/sync.ts'

/** Аккаунт в памяти: то же поведение, что у таблицы в Supabase. */
class Cloud implements Remote {
  rows = new Map<string, RemoteGame>()
  clock = 0
  saves = 0
  offline = false
  refuse = new Set<string>()
  private check() { if (this.offline) throw new Error('network') }
  async list() {
    this.check()
    return [...this.rows].map(([id, { entry, rev }]) => ({ id, entry, rev }))
  }
  async load(id: string) {
    this.check()
    return structuredClone(this.rows.get(id) ?? null)
  }
  async save(games: FullGame[]) {
    this.check()
    const revs: Record<string, string> = {}
    for (const g of games) {
      if (this.refuse.has(g.entry.id)) continue
      const rev = (revs[g.entry.id] = `v${++this.clock}`)
      this.rows.set(g.entry.id, structuredClone({ ...g, rev }))
      this.saves++
    }
    return revs
  }
  async remove(id: string) {
    this.check()
    this.rows.delete(id)
  }
}

/** Метаданные пользователя: сервер меняет только переданные ключи, null удаляет ключ. */
class CloudProfiles implements RemoteProfiles {
  names: Profiles = {}
  saves = 0
  /** Что случится, пока запрос в пути */
  meanwhile = () => {}
  async load() {
    this.meanwhile()
    return { ...this.names }
  }
  async save(edits: Profiles) {
    this.saves++
    this.meanwhile()
    this.names = Object.fromEntries(Object.entries({ ...this.names, ...edits }).filter(([, name]) => name))
    return { ...this.names }
  }
}

/** Отдельный браузер: своё хранилище и свои копии модулей. */
async function device(quota = Infinity) {
  const data = new Map<string, string>()
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      let size = v.length
      for (const [key, value] of data) if (key !== k) size += value.length
      if (size > quota) throw new Error('QuotaExceededError')
      data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
  }
  vi.resetModules()
  const library = await import('../src/store/library.ts')
  const sync = await import('../src/store/sync.ts')
  const profiles = await import('../src/store/profiles.ts')
  const use = () => vi.stubGlobal('localStorage', storage)
  const wrap = <T extends object>(module: T): T => new Proxy(module, {
    get: (m, k) => {
      const value = Reflect.get(m, k)
      return typeof value === 'function' ? (...args: unknown[]) => { use(); return value(...args) } : value
    },
  })
  return { data, ...wrap(library), ...Object.fromEntries(Object.keys(library).map((k) => [k, Reflect.get(wrap(library), k)])) as typeof library, ...Object.fromEntries(Object.keys(sync).map((k) => [k, Reflect.get(wrap(sync), k)])) as typeof sync, ...Object.fromEntries(Object.keys(profiles).map((k) => [k, Reflect.get(wrap(profiles), k)])) as typeof profiles }
}

let time = 0
const entry = (id: string, more: Partial<SavedGame> = {}): SavedGame => ({ id, savedAt: ++time, white: id, black: '', result: '*', strength: 'normal', ...more })
const review = (more: Partial<StoredReview> = {}): StoredReview => ({ pgn: '1. e4', evals: [{ depth: 18, lines: [] }], ...more })
const line = (...moves: string[]) => ({ anchor: 0, fen: 'start', moves })

let cloud: Cloud
beforeEach(() => { cloud = new Cloud() })

async function pair() {
  const [a, b] = [await device(), await device()]
  a.claim('me')
  a.saveGame(entry('x'), review())
  await a.syncGames(cloud)
  b.claim('me')
  await b.syncGames(cloud)
  return [a, b]
}

describe('синхронизация с аккаунтом', () => {
  it('партии, разобранные до входа, попадают в аккаунт и на другое устройство', async () => {
    const a = await device()
    a.saveGame(entry('before'), review())
    a.claim('me')
    await a.syncGames(cloud)
    const b = await device()
    b.claim('me')
    await b.syncGames(cloud)
    expect(b.listGames().map((g) => g.id)).toEqual(['before'])
    // разбор скачивается, только когда партию открывают
    expect(b.getGame('before')).toBeNull()
    expect(b.isStale('before')).toBe(true)
    expect((await b.openRemote(cloud, 'before'))?.review.evals).toHaveLength(1)
    expect(b.isStale('before')).toBe(false)
  })
  it('повторная синхронизация ничего не отправляет', async () => {
    const [a, b] = await pair()
    const { saves } = cloud
    await a.syncGames(cloud)
    await b.syncGames(cloud)
    expect(cloud.saves).toBe(saves)
    expect(a.pending()).toBe(0)
  })
  it('новый вариант виден на другом устройстве', async () => {
    const [a, b] = await pair()
    await b.openRemote(cloud, 'x')
    a.setLines('x', [line('d2d4')])
    expect(a.pending()).toBe(1)
    await a.syncGames(cloud)
    await b.syncGames(cloud)
    expect(b.isStale('x')).toBe(true)
    expect((await b.openRemote(cloud, 'x'))?.review.lines).toEqual([line('d2d4')])
  })
  it('варианты, добавленные на двух устройствах сразу, складываются', async () => {
    const [a, b] = await pair()
    await b.openRemote(cloud, 'x')
    a.setLines('x', [line('d2d4')])
    b.setLines('x', [line('c2c4')])
    await a.syncGames(cloud)
    await b.syncGames(cloud)
    expect(cloud.rows.get('x')?.review.lines).toEqual([line('d2d4'), line('c2c4')])
  })
  it('правка устаревшей копии не затирает чужие варианты', async () => {
    const [a, b] = await pair()
    await b.openRemote(cloud, 'x')
    a.setLines('x', [line('d2d4')])
    await a.syncGames(cloud)
    await b.syncGames(cloud) // b знает о новой версии, но разбор ещё старый
    b.setLines('x', [line('c2c4')])
    await b.syncGames(cloud)
    expect(cloud.rows.get('x')?.review.lines).toEqual([line('d2d4'), line('c2c4')])
  })
  it('удаление доходит до другого устройства, даже если было без интернета', async () => {
    const [a, b] = await pair()
    cloud.offline = true
    a.deleteGame('x')
    await expect(a.syncGames(cloud)).rejects.toThrow()
    cloud.offline = false
    expect(a.pending()).toBe(1)
    await a.syncGames(cloud)
    await b.syncGames(cloud)
    expect([cloud.rows.size, a.listGames(), b.listGames()]).toEqual([0, [], []])
  })
  it('сбой сети не удаляет партии из браузера', async () => {
    const [a] = await pair()
    cloud.offline = true
    await expect(a.syncGames(cloud)).rejects.toThrow()
    expect(a.listGames()).toHaveLength(1)
  })
  it('удалённая на одном устройстве, но изменённая на другом остаётся', async () => {
    const [a, b] = await pair()
    await b.openRemote(cloud, 'x')
    b.setLines('x', [line('c2c4')])
    a.deleteGame('x')
    await a.syncGames(cloud)
    await b.syncGames(cloud)
    expect(cloud.rows.has('x')).toBe(true)
  })
  it('незаконченный разбор не отправляется и не портит готовый', async () => {
    const [a] = await pair()
    a.saveGame(entry('x', { strength: 'deep' }), review({ evals: undefined }))
    a.saveGame(entry('new'), review({ evals: undefined }))
    await a.syncGames(cloud)
    expect([...cloud.rows.keys()]).toEqual(['x'])
    expect(cloud.rows.get('x')?.entry.strength).toBe('normal')
  })
  it('глубокий анализ важнее обычного', async () => {
    const { merge } = await device()
    const normal = { entry: entry('x'), review: review() }
    const deep = { entry: entry('x', { strength: 'deep' }), review: review() }
    expect(merge(deep, normal)).toMatchObject({ entry: { strength: 'deep' }, changed: true })
    expect(merge(normal, deep)).toMatchObject({ entry: { strength: 'deep' }, changed: false })
  })
  it('чужие партии не попадают в другой аккаунт', async () => {
    const [a] = await pair()
    a.claim('other')
    expect(a.listGames()).toEqual([])
    const theirs = new Cloud()
    await a.syncGames(theirs)
    expect(theirs.rows.size).toBe(0)
  })
  it('непринятая партия остаётся в браузере и не мешает остальным', async () => {
    const [a] = await pair()
    cloud.refuse.add('huge')
    a.saveGame(entry('huge'), review())
    a.saveGame(entry('ok'), review())
    await a.syncGames(cloud)
    expect([...cloud.rows.keys()].sort()).toEqual(['ok', 'x'])
    expect(a.getGame('huge')).not.toBeNull()
  })
  it('когда место в браузере кончилось, уходят только сохранённые в аккаунте разборы', async () => {
    const a = await device(6000)
    a.claim('me')
    const big = () => review({ pgn: 'x'.repeat(1500) })
    for (const id of ['1', '2', '3']) a.saveGame(entry(id), big())
    await a.syncGames(cloud)
    for (const id of ['4', '5']) a.saveGame(entry(id), big())
    expect(a.listGames()).toHaveLength(5)
    expect([a.isStale('1'), a.isStale('2')]).toEqual([true, true])
    expect(a.getGame('5')).not.toBeNull()
    await a.syncGames(cloud)
    expect(cloud.rows.size).toBe(5)
  })
  it('рисунки остаются, когда разбор уходит за место или обновляется, и пропадают вместе с партией', async () => {
    const drawings = { fen: [{ from: 'e2', to: 'e4', paint: 'orange' as const }] }
    const a = await device(6000)
    a.claim('me')
    a.saveGame(entry('1'), review({ pgn: 'x'.repeat(1500) }))
    a.setDrawings('1', drawings)
    await a.syncGames(cloud)
    for (const id of ['2', '3', '4', '5']) a.saveGame(entry(id), review({ pgn: 'x'.repeat(1500) }))
    expect(a.isStale('1')).toBe(true)
    await a.openRemote(cloud, '1')
    expect(a.getDrawings('1')).toEqual(drawings)
    a.deleteGame('1')
    expect(a.getDrawings('1')).toBeUndefined()

    a.setDrawings('5', drawings)
    a.clearGames()
    expect([...a.data.keys()].filter((k) => k.includes('drawings'))).toEqual([])
  })
})

describe('привязанные ники', () => {
  let names: CloudProfiles
  beforeEach(() => { names = new CloudProfiles() })

  it('ник, привязанный до входа, попадает в аккаунт и на другое устройство', async () => {
    const [a, b] = [await device(), await device()]
    a.setProfile('lichess', 'me')
    a.claim('me')
    await a.syncProfiles(names)
    b.claim('me')
    await b.syncProfiles(names)
    expect(b.listProfiles()).toEqual({ lichess: 'me' })
    await a.syncProfiles(names)
    expect(names.saves).toBe(1)
  })
  it('отвязка доходит до другого устройства и не возвращается', async () => {
    const [a, b] = [await device(), await device()]
    a.claim('me')
    a.setProfile('lichess', 'me')
    a.setProfile('chesscom', 'me2')
    await a.syncProfiles(names)
    b.claim('me')
    await b.syncProfiles(names)
    b.setProfile('lichess', null)
    await b.syncProfiles(names)
    await a.syncProfiles(names)
    expect([a.listProfiles(), b.listProfiles()]).toEqual([{ chesscom: 'me2' }, { chesscom: 'me2' }])
  })
  it('передумать до входа — не повод отвязывать ник в аккаунте', async () => {
    names.names = { lichess: 'me' }
    const a = await device()
    a.setProfile('lichess', 'typo')
    a.setProfile('lichess', null)
    a.claim('me')
    await a.syncProfiles(names)
    expect(a.listProfiles()).toEqual({ lichess: 'me' })
  })
  it('правка во время отправки не теряется', async () => {
    const a = await device()
    a.claim('me')
    a.setProfile('lichess', 'first')
    names.meanwhile = () => {
      names.meanwhile = () => {}
      a.setProfile('lichess', 'second')
    }
    await a.syncProfiles(names)
    expect(a.listProfiles()).toEqual({ lichess: 'second' })
    await a.syncProfiles(names)
    expect(names.names).toEqual({ lichess: 'second' })
  })
  it('чужие ники не остаются после смены аккаунта', async () => {
    const a = await device()
    a.claim('me')
    a.setProfile('lichess', 'me')
    a.claim('other')
    expect(a.listProfiles()).toEqual({})
    await a.syncProfiles(names)
    expect(names.names).toEqual({})
  })
})
