import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createNodeEngine } from '../scripts/nodeEngine.ts'
import { parseGame } from '../src/chess/pgn.ts'
import { analyzeGame } from '../src/engine/analyze.ts'

const morphy = parseGame(readFileSync(new URL('./fixtures/games/morphy.pgn', import.meta.url), 'utf8'))

describe('разбор партии', () => {
  it('повторный разбор даёт те же оценки, сколько бы движков ни работало', async () => {
    const game = { ...morphy, plies: morphy.plies.slice(0, 20) }
    const analyze = (workers: number) => analyzeGame(game, { createEngine: createNodeEngine, workers, limits: { depth: 12, lines: 2, nodes: 40_000 } })
    const [one, three, four] = await Promise.all([analyze(1), analyze(3), analyze(4)])
    expect(three).toEqual(one)
    expect(four).toEqual(one)
  }, 30_000)
})
