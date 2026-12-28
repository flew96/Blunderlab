import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { explain } from '../src/chess/explain.ts'
import { annotatedPgn } from '../src/chess/export.ts'
import { ImportError, parseGame, splitPgn } from '../src/chess/pgn.ts'
import { enPassantSquares, gridFromFen, guessFlipped, orient, parseFen, problems, toFen } from '../src/chess/position.ts'
import { buildReport, classify, terminalEval } from '../src/chess/report.ts'
import { formatScore, gameAccuracy, moveAccuracy, winPercent } from '../src/chess/score.ts'
import { exchangeGain, sacrifice } from '../src/chess/see.ts'
import { describeLine } from '../src/chess/notation.ts'
import type { Category, OpeningBook, PositionEval } from '../src/chess/types.ts'
import openings from '../src/data/openings.json'
import { parseInfo } from '../src/engine/uci.ts'
import { en } from '../src/i18n/en.ts'
import { keyMoment } from '../src/chess/moment.ts'
import { ru } from '../src/i18n/ru.ts'
import { judgeLine } from '../src/chess/judge.ts'
import { weaknessesOf } from '../src/chess/weakness.ts'
import { ERRORS } from '../src/chess/categories.ts'
import { toggle, type Drawing } from '../src/ui/drawing.ts'
import { linePlies, playMove, removeLine, type Lines } from '../src/ui/variation.ts'
import demos from './fixtures/analyses.json'

const book = openings as unknown as OpeningBook

function review(key: keyof typeof demos) {
  const game = parseGame(demos[key].pgn)
  const evals = demos[key].evals as PositionEval[]
  const report = buildReport(game, evals, book)
  const move = (label: string) => game.plies.findIndex((p) => `${p.moveNumber}${p.color === 'w' ? '.' : '…'}${p.san}` === label)
  return { game, evals, report, move, category: (label: string): Category => report.verdicts[move(label)].category }
}

describe('PGN', () => {
  it('читает часы и считает время на ход с добавлением', () => {
    const game = parseGame('[TimeControl "180+2"]\n\n1. e4 {[%clk 0:03:00]} e5 {[%clk 0:02:58.5]} 2. Nf3 {[%clk 0:02:41]} *')
    expect(game.plies.map((p) => p.clock)).toEqual([180, 178.5, 161])
    expect(game.plies.map((p) => p.spent)).toEqual([2, 3.5, 21])
  })
  it('не выдумывает расход времени в партиях по переписке', () => {
    const game = parseGame('[TimeControl "1/86400"]\n\n1. e4 {[%clk 23:00:00]} e5 {[%clk 20:00:00]} *')
    expect(game.plies[0].spent).toBeUndefined()
  })
  it('делит файл на партии, не спотыкаясь о теги внутри комментариев', () => {
    const one = '[White "A"]\n\n1. e4 {комментарий\n[White "x"]\n} e5 *'
    expect(splitPgn(`${one}\n\n[White "B"]\n\n1. d4 *\n`)).toEqual([one, '[White "B"]\n\n1. d4 *'])
  })
  it('называет невозможный ход', () => {
    expect(() => parseGame('1. e4 e5 2. Ke3 *')).toThrowError(ImportError)
    try {
      parseGame('1. e4 e5 2. Ke3 *')
    } catch (e) {
      expect(e).toMatchObject({ code: 'badMove', detail: 'Ke3' })
    }
  })
  it('отклоняет варианты и пустые партии', () => {
    expect(() => parseGame('[Variant "Atomic"]\n\n1. e4 *')).toThrowError(/variant/)
    expect(() => parseGame('[White "A"]\n\n*')).toThrowError(/noMoves/)
  })
  it('понимает партию с заданной начальной позиции', () => {
    const game = parseGame('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 7"]\n\n7... Kd7 8. e4 *')
    expect(game.plies[0]).toMatchObject({ color: 'b', moveNumber: 7 })
  })
})

describe('оценки', () => {
  it('переводит оценку чёрных на белых', () => {
    expect(parseInfo('info depth 9 multipv 2 score cp 35 nodes 1 pv e7e5 g1f3', false)).toEqual({
      depth: 9, index: 1, line: { score: { cp: -35 }, pv: ['e7e5', 'g1f3'] },
    })
    expect(parseInfo('info depth 9 score mate -3 pv e7e5', false)?.line.score).toEqual({ mate: 3, by: 'w' })
    expect(parseInfo('info depth 9 score cp 35 lowerbound pv e7e5', true)).toBeNull()
  })
  it('шансы симметричны, мат равен 100 %', () => {
    expect(winPercent({ cp: 0 })).toBe(50)
    expect(winPercent({ cp: 150 }) + winPercent({ cp: -150 })).toBeCloseTo(100)
    expect(winPercent({ mate: 4, by: 'b' })).toBe(0)
  })
  it('форматирует оценки', () => {
    expect([{ cp: 34 }, { cp: -120 }, { cp: 2 }].map(formatScore)).toEqual(['+0.3', '−1.2', '0.0'])
    expect(formatScore({ mate: 2, by: 'b' })).toBe('−M2')
  })
  it('точность: 100 без потерь, падает с потерей', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0)
    expect(moveAccuracy(30)).toBeLessThan(30)
    expect(gameAccuracy([50, 50, 50, 50, 50], [100, 100, 100, 100], ['w', 'b', 'w', 'b'], 'w')).toBeCloseTo(100)
  })
})

describe('размены и жертвы', () => {
  it('считает выгоду размена, учитывая защиту и связки', () => {
    expect(exchangeGain(new Chess('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1'), 'd5')).toBe(3)
    expect(exchangeGain(new Chess('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1'), 'd5')).toBe(0)
    expect(exchangeGain(new Chess('3rk3/8/8/3n4/8/3R4/3K4/8 w - - 0 1'), 'd5')).toBe(0)
    // Слон e6 защищает коня только на вид: он связан ладьёй e1.
    expect(exchangeGain(new Chess('4k3/8/4b3/3n4/8/8/8/K2RR3 w - - 0 1'), 'd5')).toBe(3)
  })
  it('ответная угроза той же цены — не жертва', () => {
    // Крамник, 25…Rf8: слон c5 под боем, но под боем и белый ферзь.
    const { game, move } = review('kramnik')
    const i = move('25…Rf8')
    expect(sacrifice(game.plies[i].after, 'f8', undefined)).toBeNull()
  })
})

describe('разбор знаменитых партий', () => {
  it('Крамник: 34…Qe3 — зевок с матом в один ход', () => {
    const { game, evals, report, move, category } = review('kramnik')
    expect(category('34…Qe3')).toBe('blunder')
    expect(explain(game, evals, report, move('34…Qe3'))[0]).toEqual({ k: 'getsMated', san: '♕h7#', n: 1 })
    expect(report.black.accuracy).toBeLessThan(report.white.accuracy)
    expect(report.black.counts.blunder).toBe(1)
    expect(report.white.counts.blunder).toBe(0)
  })
  it('Каспаров: 24.Rxd4 — блестящий ход, 28…Qxd5 — нет', () => {
    const { category } = review('kasparov')
    expect(category('24.Rxd4')).toBe('brilliant')
    expect(category('28…Qxd5')).not.toBe('brilliant')
  })
  it('Морфи: 16.Qb8+ — блестящий ход, мат — лучший', () => {
    const { report, category } = review('morphy')
    expect(category('16.Qb8+')).toBe('brilliant')
    expect(category('17.Rd8#')).toBe('best')
    expect(report.opening?.name).toBe('Philidor Defense')
  })
  it.each(['kramnik', 'kasparov', 'morphy'] as const)('%s: оба языка объясняют каждый ход', (key) => {
    const { game, evals, report } = review(key)
    game.plies.forEach((_, i) => {
      const facts = explain(game, evals, report, i)
      expect(facts.length).toBeGreaterThan(0)
      for (const t of [ru, en]) {
        const text = facts.map(t.fact).join(' ')
        expect(text).not.toMatch(/undefined|null|NaN/)
        expect(text).toMatch(/\.$/)
      }
    })
    const total = Object.values(report.white.counts).reduce((a, b) => a + b, 0) + Object.values(report.black.counts).reduce((a, b) => a + b, 0)
    expect(total).toBe(game.plies.length)
  })
  it('законченная позиция не требует движка', () => {
    expect(terminalEval('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')?.lines[0].score).toEqual({ mate: 0, by: 'b' })
    expect(terminalEval('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')?.lines[0].score).toEqual({ cp: 0 })
  })
})

describe('причины ошибок', () => {
  it('Крамник получил мат', () => {
    const { game, evals, report, move } = review('kramnik')
    expect(weaknessesOf(game, evals, report, 'b').mated).toEqual([move('34…Qe3') + 1])
  })
  it.each(['kramnik', 'kasparov', 'morphy'] as const)('%s: у каждой ошибки ровно одна причина, у остальных ходов её нет', (key) => {
    const { game, evals, report } = review(key)
    for (const side of ['w', 'b'] as const) {
      const found = Object.values(weaknessesOf(game, evals, report, side)).flat().sort((a, b) => a - b)
      expect(found).toEqual(game.plies.flatMap((p, i) => (p.color === side && ERRORS.has(report.verdicts[i].category) ? [i + 1] : [])))
    }
  })
  /** 1.e4 d5 2.a3?: белые не забрали пешку и сами оставили свою под боем. */
  const both = (category: Category) => {
    const game = parseGame('1. e4 d5 2. a3 *')
    const line = (cp: number, ...pv: string[]) => ({ depth: 18, lines: [{ score: { cp }, pv }] })
    const evals = [line(30, 'e2e4'), line(30, 'e7e5'), line(80, 'e4d5', 'g8f6'), line(-90, 'd5e4', 'b1c3')]
    const verdicts = game.plies.map((_, i) => ({ category: i === 2 ? category : 'best' as const, loss: 0, accuracy: 0, best: evals[i].lines[0].pv[0] }))
    return weaknessesOf(game, evals, { verdicts } as never, 'w')
  }
  it('если ход что-то отдал, причина в этом', () => {
    expect(both('mistake')).toEqual({ hangs: [3] })
  })
})

describe('хитрый ход', () => {
  /** Судит последний из ходов. Оценки — две лучшие линии до него и после, с точки зрения белых. */
  function judge(fen: string, moves: string, before: [number, string][], after: [number, string][]) {
    const game = parseGame(`[SetUp "1"]\n[FEN "${fen}"]\n\n${moves} *`)
    const i = game.plies.length - 1
    const evals: PositionEval[] = []
    evals[i] = { depth: 18, lines: before.map(([cp, uci]) => ({ score: { cp }, pv: [uci] })) }
    evals[i + 1] = { depth: 18, lines: after.map(([cp, uci]) => ({ score: { cp }, pv: [uci] })) }
    const verdicts = Object.assign([], { [i]: classify(game.plies, i, evals, [], 0) })
    return { category: verdicts[i].category as Category, facts: explain(game, evals, { verdicts }, i) }
  }

  it('жертва: ладью нельзя брать конём, он закрывает ферзя', () => {
    const { category, facts } = judge('r1bqr1k1/p1p2ppp/p2p1n2/3PP3/8/P1N2N2/1PP1Q1PP/R3K2R b KQ - 2 13', '13... Bg4 14. O-O-O Rxe5',
      [[-35, 'd8c8'], [-32, 'd6e5']], [[4, 'e2a6'], [-51, 'e2c4']])
    expect(category).toBe('tricky')
    expect(facts[0]).toEqual({ k: 'trick', trick: { k: 'sacrifice', piece: 'r', square: 'e5' }, reply: '♕xa6' })
  })
  it('удар конём на f7 — жертва, хотя он и нападает на ферзя', () => {
    const { category, facts } = judge('rnbqkb1r/pppp1ppp/5n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 3', '3... d6 4. Nxf7',
      [[40, 'e5f3'], [0, 'e5c4']], [[-40, 'e8f7'], [600, 'd8e7']])
    expect(category).toBe('tricky')
    expect(facts[0]).toMatchObject({ trick: { k: 'sacrifice', piece: 'n', square: 'f7' }, reply: '♔xf7' })
  })
  it('Крамник: 33…Bxc1 грозит матом, а хороший ответ один', () => {
    const { game, evals, report, move, category } = review('kramnik')
    expect(category('33…Bxc1')).toBe('tricky')
    expect(explain(game, evals, report, move('33…Bxc1'))[0]).toEqual({ k: 'trick', trick: { k: 'mateThreat', san: '♖f1#' }, reply: '♘xf8' })
  })
  const pin = ['r3k2r/ppp1b2p/5Qp1/4p3/6b1/3P1P2/P1PBK1PP/q4B1R w kq - 1 15', '15. Qxh8+ Bf8 16. Bb4'] as const
  it('нападение, от которого спасает только неочевидный ответ', () => {
    const { category, facts } = judge(...pin, [[293, 'f3g4'], [164, 'h8h7']], [[177, 'e8c8'], [332, 'c7c5']])
    expect(category).toBe('tricky')
    expect(facts[0]).toEqual({ k: 'trick', trick: { k: 'attack', piece: 'b', square: 'f8' }, reply: 'O-O-O' })
  })
  it('то же нападение, но хороших ответов два — обычная неточность', () => {
    expect(judge(...pin, [[293, 'f3g4'], [164, 'h8h7']], [[177, 'e8c8'], [190, 'c7c5']]).category).toBe('inaccuracy')
  })
  it('в выигранной позиции хитрить незачем', () => {
    expect(judge(...pin, [[900, 'f3g4'], [164, 'h8h7']], [[660, 'e8c8'], [900, 'c7c5']]).category).toBe('good')
  })
  it('просто прогнать фигуру — не хитрость: ответ напрашивается', () => {
    expect(judge('2kr1bnr/ppp2ppp/2n1p3/6B1/4P3/2N2B1P/PPP2PP1/R3K2R b - - 1 11', '11... f6 12. Bh4 g5',
      [[-71, 'c6d4'], [-67, 'f8b4']], [[-42, 'h4g3'], [-505, 'h4g5']]).category).toBe('good')
  })
  it('на точность не влияет, в PGN помечен как «!?»', () => {
    const { game, evals, report, move } = review('kramnik')
    const { accuracy, loss } = report.verdicts[move('33…Bxc1')]
    expect(accuracy).toBeCloseTo(moveAccuracy(loss))
    expect(annotatedPgn(game, evals, report, [])).toMatch(/Bxc1 \$5 /)
  })
  it.each([{ k: 'sacrifice', piece: 'r', square: 'e5' }, { k: 'mateThreat', san: '♖f1#' }, { k: 'fork', a: 'q', b: 'r' }, { k: 'fork', a: 'r', b: 'r' }, { k: 'attack', piece: 'b', square: 'f8' }] as const)('оба языка объясняют $k', (trick) => {
    for (const t of [ru, en]) for (const reply of ['♕xa6', undefined]) {
      const text = t.fact({ k: 'trick', trick, reply })
      expect(text).not.toMatch(/undefined|null|NaN/)
      expect(text).toMatch(/\.$/)
    }
  })
})

describe('позиция со скриншота (из img2fen)', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'
  it('FEN туда и обратно', () => {
    expect(toFen(gridFromFen(start), 'w')).toBe(`${start} w KQkq - 0 1`)
    expect(toFen(gridFromFen('4k3/8/8/8/8/8/8/R3K3'), 'b')).toBe('4k3/8/8/8/8/8/8/R3K3 b Q - 0 1')
  })
  it('узнаёт доску, перевёрнутую к чёрным', () => {
    const grid = gridFromFen(start)
    expect(guessFlipped(grid)).toBe(false)
    expect(guessFlipped(orient(grid, true))).toBe(true)
  })
  it('объясняет, почему позиция невозможна', () => {
    expect(problems(gridFromFen(start), 'w')).toEqual([])
    expect(problems(gridFromFen('8/8/8/8/8/8/8/K7'), 'w')).toEqual(['noBlackKing'])
    expect(problems(gridFromFen('4k3/4R3/8/8/8/8/8/4K3'), 'w')).toEqual(['waitingInCheck'])
    expect(problems(gridFromFen('P3k3/8/8/8/8/8/8/4K3'), 'w')).toEqual(['pawnRank'])
  })
  it('рокировка и взятие на проходе из FEN не теряются', () => {
    const passant = 'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b Kq e3 0 1'
    const { board, turn, castling, enPassant } = parseFen(passant)!
    expect(toFen(board, turn, castling, enPassant)).toBe(passant)
  })
  it('невозможные права из FEN отбрасывает, а без них считает рокировку возможной', () => {
    expect(parseFen('4k2r/8/8/8/8/8/8/R3K3 w KQkq e6 0 1')).toMatchObject({ castling: 'Qk', enPassant: '' })
    expect(parseFen('4k2r/8/8/8/8/8/8/R3K3 w - - 0 1')!.castling).toBe('')
    expect(parseFen(start)).toMatchObject({ turn: 'w', castling: 'KQkq' })
  })
  it('не принимает за FEN другой текст', () => {
    for (const text of ['', '1. e4 e5', '8/8/8/8/8/8/8', '9/8/8/8/8/8/8/8', '8/8/8/8/8/8/8/7 w', `${start} x`]) expect(parseFen(text)).toBeNull()
  })
  it('взятие на проходе: нужна своя пешка рядом и свободный путь за чужой', () => {
    expect(enPassantSquares(gridFromFen('4k3/8/8/2PpP2p/8/8/8/4K3'), 'w')).toEqual(['d6'])
    expect(enPassantSquares(gridFromFen('4k3/3r4/8/2PpP3/8/8/8/4K3'), 'w')).toEqual([])
    expect(enPassantSquares(gridFromFen('4k3/8/8/8/pP6/8/8/4K3'), 'b')).toEqual(['b3'])
    expect(enPassantSquares(gridFromFen('4k3/8/8/8/pP6/8/8/4K3'), 'w')).toEqual([])
  })
})

it('линия движка нумеруется с хода чёрных', () => {
  const line = describeLine('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', ['e7e5', 'g1f3', 'b8c6'])
  expect(line.map((m) => m.prefix + m.san)).toEqual(['1…e5', '2.Nf3', 'Nc6'])
})

describe('keyMoment', () => {
  it('shows the worst mistake of the chosen side', () => {
    const { game, report } = review('kramnik')
    expect(keyMoment(game, report, 'b')).toMatchObject({ category: 'blunder', move: { moveNumber: 34, color: 'b', to: 'e3' } })
  })
  it('falls back to the final position when there is nothing to mark', () => {
    const { game, report } = review('kramnik')
    expect(keyMoment(game, { ...report, verdicts: report.verdicts.map((v) => ({ ...v, category: 'good' as const })) })).toEqual({ fen: game.plies.at(-1)!.after })
  })
})

describe('варианты человека', () => {
  const start = new Chess().fen()
  const base = { anchor: 0, fen: start }
  const empty: Lines = { all: [], active: -1, index: 0 }
  const play = (from: Lines, ...moves: string[]) => moves.reduce((l, m) => playMove(l, base, m), from)

  it('ходы подряд продолжают одну ветку', () => {
    expect(play(empty, 'e2e4', 'e7e5')).toEqual({ all: [{ ...base, moves: ['e2e4', 'e7e5'] }], active: 0, index: 2 })
  })
  it('другой ход из середины заводит новую ветку, старая остаётся', () => {
    const next = playMove({ ...play(empty, 'e2e4', 'e7e5', 'g1f3'), index: 1 }, base, 'c7c5')
    expect(next.all.map((v) => v.moves)).toEqual([['e2e4', 'e7e5', 'g1f3'], ['e2e4', 'c7c5']])
    expect([next.active, next.index]).toEqual([1, 2])
  })
  it('повтор уже проверенного хода открывает прежнюю ветку', () => {
    const left = { ...play(empty, 'e2e4', 'e7e5'), active: -1, index: 0 }
    expect(play(left, 'e2e4')).toEqual({ all: left.all, active: 0, index: 1 })
  })
  it('после удаления открытой остаётся та же ветка', () => {
    const two = play({ ...play(empty, 'e2e4'), active: -1, index: 0 }, 'd2d4')
    expect(removeLine(two, 0)).toEqual({ all: [{ ...base, moves: ['d2d4'] }], active: 0, index: 1 })
    expect(removeLine(two, 1)).toMatchObject({ active: -1, index: 0 })
  })
  it('судит ход ветки по тем же правилам, что и ход партии', () => {
    const { game, evals, report } = review('kasparov')
    const i = report.verdicts.findIndex((v, k) => k > 20 && v.category !== 'book' && v.loss > 0)
    const line = linePlies({ anchor: i, fen: game.plies[i].before, moves: [game.plies[i].uci] })
    const judged = judgeLine(game, i, line, (_, k) => evals[k], report, book)
    expect(judged.verdicts[i]).toEqual(report.verdicts[i])
  })
  it('не судит, пока движок не посчитал обе позиции', () => {
    const { game, evals, report } = review('kasparov')
    const line = linePlies({ anchor: 0, fen: start, moves: ['a2a4', 'a7a5'] })
    const shallow = { ...evals[1], depth: 5 }
    expect(judgeLine(game, 0, line, (_, k) => [evals[0], shallow, evals[1]][k], report, book).verdicts.filter(Boolean)).toEqual([])
  })
})

describe('PGN с разбором', () => {
  it('читается обратно: те же ходы и теги', () => {
    for (const key of Object.keys(demos) as (keyof typeof demos)[]) {
      const { game, evals, report } = review(key)
      const again = parseGame(annotatedPgn(game, evals, report, []))
      expect(again.plies.map((p) => p.after)).toEqual(game.plies.map((p) => p.after))
      expect(again).toMatchObject({ white: game.white, black: game.black, result: game.result, date: game.date })
    }
  })
  it('у каждого хода оценка, у ошибок знак, у мата оценки нет', () => {
    const { game, evals, report } = review('morphy')
    const pgn = annotatedPgn(game, evals, report, [])
    expect(pgn).toMatch(/16\. Qb8\+ \$3 \{\[%eval #1\]\}/)
    expect(pgn).toMatch(/17\. Rd8# 1-0\n$/)
  })
  const game = parseGame('[White "A"]\n\n{начало} 1. e4 {[%eval 0.9] [%clk 0:03:00] смело} e5 {[%clk 0:02:58]} 2. Nf3 *')
  const evals: PositionEval[] = [20, 30, 25, -40].map((cp) => ({ depth: 10, lines: [{ score: { cp }, pv: [] }] }))
  const report = buildReport(game, evals, {})
  const branch = (anchor: number, fen: string, moves: string[]) => ({ anchor, plies: linePlies({ anchor, fen, moves }) })
  it('сохраняет часы и комментарии, а старую оценку заменяет', () => {
    expect(annotatedPgn(game, evals, report, [])).toContain('{начало} 1. e4 {[%eval 0.30] [%clk 0:03:00] смело} 1... e5 {[%eval 0.25] [%clk 0:02:58]} 2. Nf3')
  })
  it('ветка стоит после хода, который заменяет, а после конца партии уходит в комментарий', () => {
    const pgn = annotatedPgn(game, evals, report, [
      branch(1, game.plies[0].after, ['c7c5', 'g1f3']),
      branch(3, game.plies[2].after, ['b8c6', 'f1b5']),
    ])
    expect(pgn).toContain('(1... c5 2. Nf3) 2. Nf3')
    expect(pgn).toMatch(/\{\[%eval -0\.40\] 2\.\.\. Nc6 3\. Bb5\} \*/)
    expect(parseGame(pgn).plies.map((p) => p.san)).toEqual(['e4', 'e5', 'Nf3'])
  })
})

it('рисунок: повтор стирает, другой цвет перекрашивает', () => {
  const arrow: Drawing = { from: 'e2', to: 'e4', paint: 'orange' }
  const square: Drawing = { from: 'e4', to: 'e4', paint: 'red' }
  expect(toggle(toggle([], arrow), square)).toEqual([arrow, square])
  expect(toggle([arrow, square], arrow)).toEqual([square])
  expect(toggle([arrow], { ...arrow, paint: 'green' })).toEqual([{ ...arrow, paint: 'green' }])
})
