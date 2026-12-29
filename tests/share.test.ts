import { describe, expect, it } from 'vitest'
import { explain } from '../src/chess/explain.ts'
import { parseGame } from '../src/chess/pgn.ts'
import { buildReport } from '../src/chess/report.ts'
import { decodeReview, encodeReview } from '../src/chess/share.ts'
import type { OpeningBook, PositionEval } from '../src/chess/types.ts'
import openings from '../src/data/openings.json'
import demos from './fixtures/analyses.json'

const book = openings as unknown as OpeningBook

describe('ссылка на разбор', () => {
  it.each(Object.keys(demos) as (keyof typeof demos)[])('%s: у получателя те же вердикты и пояснения, а ссылка влезает в сообщение', async (key) => {
    const game = parseGame(demos[key].pgn)
    const evals = demos[key].evals as PositionEval[]
    const data = await encodeReview(game, evals, 'b')
    expect(data).toMatch(/^[\w-]+$/)
    // В Telegram сообщение не длиннее 4096 символов
    expect(data.length).toBeLessThan(3500)

    const got = await decodeReview(data)
    expect(got.side).toBe('b')
    expect(got.game).toMatchObject({ white: game.white, black: game.black, result: game.result, date: game.date, whiteElo: game.whiteElo })
    expect(got.game.plies.map((p) => p.uci)).toEqual(game.plies.map((p) => p.uci))
    const [mine, theirs] = [buildReport(game, evals, book), buildReport(got.game, got.evals, book)]
    expect(theirs).toEqual(mine)
    game.plies.forEach((_, i) => expect(explain(got.game, got.evals, theirs, i)).toEqual(explain(game, evals, mine, i)))
  })
  it('переносит превращение, мат, свою расстановку и странные имена', async () => {
    const fen = '7k/P7/6K1/8/8/8/8/8 w - - 0 1'
    const game = parseGame(`[White "Ёж [1]"]\n[SetUp "1"]\n[FEN "${fen}"]\n\n1. a8=Q# 1-0`)
    const evals: PositionEval[] = [
      { depth: 18, lines: [{ score: { mate: 1, by: 'w' }, pv: ['a7a8q'] }, { score: { cp: -12 }, pv: ['g6f7'] }] },
      { depth: 0, lines: [{ score: { mate: 0, by: 'w' }, pv: [] }] },
    ]
    const got = await decodeReview(await encodeReview(game, evals, 'w'))
    expect(got.game).toMatchObject({ white: 'Ёж [1', startFen: fen, result: '1-0' })
    expect(got.game.plies[0].san).toBe('a8=Q#')
    expect(got.evals).toEqual(evals)
  })
  it('испорченную ссылку не принимает', async () => {
    const data = await encodeReview(parseGame(demos.morphy.pgn), demos.morphy.evals as PositionEval[], 'w')
    for (const bad of ['', 'x', '%%%', data.slice(0, -40), data.slice(20)]) await expect(decodeReview(bad)).rejects.toThrow()
  })
})
