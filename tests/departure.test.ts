import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { departureOf } from '../src/chess/departure.ts'
import { parseGame } from '../src/chess/pgn.ts'
import { bookPlies } from '../src/chess/report.ts'
import type { Marks, Repertoire } from '../src/chess/training.ts'
import type { Color, OpeningBook } from '../src/chess/types.ts'
import openings from '../src/data/openings.json'

const all = JSON.parse(readFileSync(new URL('../src/data/lines.json', import.meta.url), 'utf8')) as Repertoire
const ITALIAN = 'w e4 e5 Nf3 Nc6 Bc4 Bc5 d4'

function find(pgn: string, side: Color, marks: Marks = {}) {
  const game = parseGame(pgn)
  const { ply, opening } = bookPlies(game.plies, openings as unknown as OpeningBook)
  return departureOf(game, side, all, marks, ply, opening?.name)
}

describe('выход из дебюта', () => {
  it('говорит, кто вышел первым и что там играют', () => {
    const own = find('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. a4 a6 5. h4', 'w')
    expect(own).toMatchObject({ at: 6, own: true, learned: false })
    expect(own!.expected).toContain('c3')
    expect(own!.line.moves.slice(0, 6)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'])
    expect(find('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. a4 a6 5. h4', 'b')).toMatchObject({ at: 6, own: false })
  })
  it('помнит, что вариант учили, даже если сыгран другой ход из теории', () => {
    const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d3'
    expect(find(pgn, 'w', { [ITALIAN]: { level: 1, due: 0 } })).toMatchObject({ at: 6, own: true, learned: true, expected: ['d4'], line: { id: ITALIAN } })
    // Соперник не обязан знать, что мы учили
    expect(find('1. e4 e5 2. Nf3 d6 3. d4', 'w', { [ITALIAN]: { level: 1, due: 0 } })?.learned ?? false).toBe(false)
  })
  it('молчит, если это другой дебют, перестановка ходов или особая расстановка', () => {
    expect(find('1. a4 e5', 'w')).toBeNull()
    // Необычный порядок, но позиция снова в базе
    const transposed = find('1. Nf3 Nc6 2. e4 e5 3. Bc4 Bc5', 'w')
    expect(transposed).toBeNull()
    expect(find('[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 Kd7', 'w')).toBeNull()
  })
})
