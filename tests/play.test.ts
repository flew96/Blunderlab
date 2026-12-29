import { DEFAULT_POSITION } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { createNodeEngine } from '../scripts/nodeEngine.ts'
import { parseGame } from '../src/chess/pgn.ts'
import { playedFrom, playedPgn, takeBack } from '../src/chess/play.ts'
import { LEVELS } from '../src/engine/levels.ts'

const MATE_IN_ONE = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'

describe('партия с движком', () => {
  it('замечает мат, пат и троекратное повторение', () => {
    expect(playedFrom(MATE_IN_ONE, ['a1a8'])).toMatchObject({ end: 'checkmate', turn: 'b' })
    expect(playedFrom('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', ['f1f7']).end).toBe('stalemate')
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
    expect(playedFrom(DEFAULT_POSITION, shuffle).end).toBeUndefined()
    expect(playedFrom(DEFAULT_POSITION, [...shuffle, ...shuffle]).end).toBe('draw')
  })
  it('возвращает к своему прошлому ходу', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6']
    expect(takeBack(moves, DEFAULT_POSITION, 'w')).toEqual(['e2e4', 'e7e5'])
    expect(takeBack(moves.slice(0, 3), DEFAULT_POSITION, 'w')).toEqual(['e2e4', 'e7e5'])
    expect(takeBack(moves, DEFAULT_POSITION, 'b')).toEqual(['e2e4', 'e7e5', 'g1f3'])
    expect(takeBack(['e2e4', 'e7e5'], DEFAULT_POSITION, 'b')).toEqual(['e2e4'])
  })
  it('запись открывается в разборе с той же позиции', () => {
    const game = parseGame(playedPgn(MATE_IN_ONE, ['a1a8'], { w: 'Вы', b: 'Stockfish' }))
    expect(game).toMatchObject({ white: 'Вы', black: 'Stockfish', result: '1-0', startFen: MATE_IN_ONE })
    expect(game.plies.map((p) => p.san)).toEqual(['Ra8#'])
  })
  it('движок ходит на любом уровне и сразу слушается отмены', async () => {
    const engine = createNodeEngine()
    try {
      for (const level of Object.values(LEVELS)) {
        const move = await engine.play(DEFAULT_POSITION, { ...level, time: 50 })
        expect(() => playedFrom(DEFAULT_POSITION, [move])).not.toThrow()
      }
      expect(await engine.play(MATE_IN_ONE, LEVELS.max)).toBe('a1a8')
      const abort = new AbortController()
      const long = engine.play(DEFAULT_POSITION, { time: 60_000 }, abort.signal)
      setTimeout(() => abort.abort(), 50)
      await long
      await expect(engine.play(DEFAULT_POSITION, { time: 60_000 }, abort.signal)).rejects.toThrow()
    } finally {
      engine.close()
    }
  }, 20_000)
})
