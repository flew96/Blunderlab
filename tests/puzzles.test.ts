import { describe, expect, it } from 'vitest'
import type { GameStats } from '../src/chess/stats.ts'
import type { Weaknesses } from '../src/chess/weakness.ts'
import type { SavedGame } from '../src/store/library.ts'
import { DAILY, puzzlesOf, sessionOf } from '../src/store/puzzles.ts'

const none = { counts: {}, phases: {} }
const game = (id: string, date: string, own: Weaknesses, more: Partial<SavedGame> = {}): SavedGame => ({
  id, savedAt: 0, white: 'Me', black: `foe${id}`, result: '*', date, strength: 'normal', accuracy: { w: 90, b: 70 },
  stats: { w: { ...none, weaknesses: own }, b: { ...none, weaknesses: { hangs: [2] } } } as GameStats, ...more,
})

describe('задачи из своих ошибок', () => {
  it('берёт только свои ошибки, новые партии первыми и не подряд из одной', () => {
    const games = [game('old', '2026.12.01', { fork: [9], hangs: [21, 5] }), game('new', '2026.12.20', { mated: [31, 33] })]
    const puzzles = puzzlesOf(games, ['me'])
    expect(puzzles.map((p) => `${p.game} ${p.ply}`)).toEqual(['new 31', 'old 5', 'new 33', 'old 9', 'old 21'])
    expect(puzzles[0]).toMatchObject({ id: 'p new 31', reason: 'mated', side: 'w', opponent: 'foenew' })
  })
  it('без ника верит стороне, за которую партию открыли, а чужие партии пропускает', () => {
    expect(puzzlesOf([game('1', '2026.12.01', { hangs: [5] })], [])).toEqual([])
    expect(puzzlesOf([game('1', '2026.12.01', { hangs: [5] }, { side: 'b' })], []).map((p) => p.ply)).toEqual([2])
    // Старый разбор ещё не знает причин
    expect(puzzlesOf([game('1', '2026.12.01', {}, { stats: { w: none, b: none } })], ['me'])).toEqual([])
  })
  it('сначала пора повторить, потом новые, решённые не возвращаются раньше срока', () => {
    const puzzles = puzzlesOf([game('1', '2026.12.01', { hangs: Array.from({ length: 20 }, (_, i) => i * 2 + 1) })], ['me'])
    const marks = { 'p 1 1': { level: 2, due: 100 }, 'p 1 9': { level: 1, due: 5 }, 'p 1 7': { level: 0, due: 7 } }
    const session = sessionOf(puzzles, marks, 10)
    expect(session.map((p) => p.ply).slice(0, 4)).toEqual([9, 7, 3, 5])
    expect(session).toHaveLength(DAILY)
    expect(sessionOf(puzzles.slice(0, 1), marks, 10)).toEqual([])
  })
})
