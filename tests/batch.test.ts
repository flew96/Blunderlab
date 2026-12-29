import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BatchGame } from '../src/engine/batch.ts'
import type { Engine } from '../src/engine/uci.ts'
import type { OpeningBook } from '../src/chess/types.ts'

const pgn = (n: number, moves = '1. e4 e5 2. Nf3') => `[White "me"]\n[Black "foe${n}"]\n[Result "1-0"]\n\n${moves} 1-0`
const item = (n: number, moves?: string): BatchGame => ({ pgn: pgn(n, moves), white: 'me', black: `foe${n}`, side: 'w' })

/** Чистый браузер. quota — сколько символов помещается в хранилище. */
async function setup(quota = Infinity) {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      let size = v.length
      for (const [key, value] of data) if (key !== k) size += value.length
      if (size > quota) throw new Error('QuotaExceededError')
      data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
  })
  vi.resetModules()
  const batch = await import('../src/engine/batch.ts')
  const library = await import('../src/store/library.ts')
  const profiles = await import('../src/store/profiles.ts')
  /** Движок отвечает, когда разрешат */
  const gate = { open: true, broken: false, searches: 0, waiting: [] as (() => void)[] }
  const createEngine = () => ({
    search: async () => {
      gate.searches++
      if (gate.broken) throw new Error('движок упал')
      if (!gate.open) await new Promise<void>((resolve) => gate.waiting.push(resolve))
      return { depth: 14, lines: [{ score: { cp: 0 }, pv: ['e2e4'] }] }
    },
    close: () => {},
  }) as unknown as Engine
  const start = (games: BatchGame[]) => batch.startBatch(games, 'fast', {} as OpeningBook, { createEngine, workers: 1 })
  const until = (status: string) => vi.waitFor(() => expect(batch.batchState().status).toBe(status))
  return { ...batch, ...library, ...profiles, gate, start, until }
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('разбор нескольких партий подряд', () => {
  it('разбирает всё, пропускает непонятное, порядок в списке как на сайте', async () => {
    const b = await setup()
    b.start([item(1), item(2, ''), item(3)])
    await b.until('done')
    expect(b.batchState()).toMatchObject({ done: 3, total: 3 })
    expect(b.listGames().map((g) => g.black)).toEqual(['foe1', 'foe3'])
    expect(b.listGames()[0]).toMatchObject({ strength: 'fast', side: 'w', stats: { version: expect.any(Number) } })
    // Готовые второй раз не считаются
    const { searches } = b.gate
    b.start([item(1), item(3)])
    await b.until('done')
    expect(b.gate.searches).toBe(searches)
  })
  it('пауза ничего не сохраняет, продолжение доводит до конца', async () => {
    const b = await setup()
    b.gate.open = false
    b.start([item(1), item(2)])
    await vi.waitFor(() => expect(b.gate.waiting).toHaveLength(1))
    b.pauseBatch()
    b.gate.waiting.forEach((go) => go())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(b.batchState().status).toBe('paused')
    expect(b.listGames()).toEqual([])
    b.gate.open = true
    b.resumeBatch()
    await b.until('done')
    expect(b.listGames()).toHaveLength(2)
  })
  it('после сбоя движка можно продолжить', async () => {
    const b = await setup()
    b.gate.broken = true
    b.start([item(1)])
    await b.until('failed')
    b.gate.broken = false
    b.resumeBatch()
    await b.until('done')
    expect(b.listGames()).toHaveLength(1)
  })
  it('старые разборы не вытесняет: останавливается, когда место кончилось', async () => {
    const b = await setup(3000)
    b.start(Array.from({ length: 30 }, (_, i) => item(i)))
    await b.until('full')
    const kept = b.listGames()
    expect(kept.length).toBeGreaterThan(0)
    expect(kept.at(0)!.black).toBe('foe0')
    expect(kept.every((g) => b.getGame(g.id)?.review.evals)).toBe(true)
  })
  it('отвязали ник: очередь пропадает', async () => {
    const b = await setup()
    b.setProfile('lichess', 'me')
    b.gate.open = false
    b.start([item(1)])
    await vi.waitFor(() => expect(b.gate.waiting).toHaveLength(1))
    b.setProfile('lichess', null)
    b.gate.waiting.forEach((go) => go())
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(b.batchState().status).toBe('idle')
    expect(b.listGames()).toEqual([])
  })
})
