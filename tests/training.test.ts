import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { commonMoves, dueOf, linesOf, newMoves, nextMark, ownerOf, queueOf, variationOf, type Marks, type Repertoire, type TrainingLine } from '../src/chess/training.ts'
import { translateOpening } from '../src/i18n/openings-ru.ts'
import { family } from '../src/store/stats.ts'

const all = JSON.parse(readFileSync(new URL('../src/data/lines.json', import.meta.url), 'utf8')) as Repertoire
const line = (id: string): TrainingLine => ({ id, side: id[0] as 'w' | 'b', name: id, moves: id.split(' ').slice(1) })
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime()

describe('база вариантов', () => {
  it('каждый вариант возможен, кончается своим ходом и не повторяет другой', () => {
    for (const [name, tree] of Object.entries(all)) {
      expect(() => new Chess(tree.fen)).not.toThrow()
      for (const side of ['w', 'b'] as const) {
        const starts = new Set<string>()
        const lines = linesOf(tree, side)
        for (const { name: full, moves } of lines) {
          expect(family(full)).toBe(name)
          expect(moves.length % 2).toBe(side === 'w' ? 1 : 0)
          const chess = new Chess()
          for (const san of moves) chess.move(san)
          for (let i = 1; i < moves.length; i++) starts.add(moves.slice(0, i).join(' '))
        }
        expect(new Set(lines.map((l) => l.id)).size).toBe(lines.length)
        expect(lines.filter((l) => starts.has(l.moves.join(' ')))).toEqual([])
      }
    }
  }, 30_000)
  it('проигранному не учит', () => {
    expect(linesOf(all['Barnes Opening'], 'w').map((l) => l.moves.join(' '))).not.toContain('f3 e5 g4')
  })
  it('знает, чей это дебют', () => {
    const owner = (name: string) => ownerOf(name, all[name])
    expect(['Sicilian Defense', "King's Indian Defense", 'Caro-Kann Defense', 'Italian Game', 'Ruy Lopez', 'Colle System'].map(owner)).toEqual(['b', 'b', 'b', 'w', 'w', 'w'])
  })
  it('варианты одной системы стоят рядом, и общее начало у них своё', () => {
    const names = linesOf(all['Sicilian Defense'], 'b').map((l) => variationOf(l.name))
    expect(names.filter((name, i) => name !== names[i - 1])).toHaveLength(new Set(names).size)
    expect(commonMoves(linesOf(all['Italian Game'], 'w', 'Italian Game: Evans Gambit')).join(' ')).toBe('e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3')
  })
})

describe('повторения', () => {
  it('с каждым разом реже, ошибка возвращает в начало', () => {
    const first = nextMark(undefined, true, at(1, 23))
    expect(first).toEqual({ level: 1, due: at(2, 0) })
    const second = nextMark(first, true, at(2, 8))
    expect(second).toEqual({ level: 2, due: at(5, 0) })
    expect(nextMark(second, false, at(5))).toEqual({ level: 0, due: at(5) })
    expect(nextMark({ level: 0, due: at(5) }, true, at(5))).toEqual({ level: 1, due: at(6, 0) })
  })
  it('повтор раньше срока ничего не меняет', () => {
    const mark = { level: 3, due: at(20) }
    expect(nextMark(mark, true, at(10))).toBe(mark)
    expect(nextMark(mark, false, at(10))).toEqual({ level: 0, due: at(10) })
  })
  it('сначала забытое, потом новое, а если всё выучено, то всё подряд', () => {
    const lines = ['w e4', 'w d4', 'w c4', 'w Nf3'].map(line)
    const marks: Marks = { 'w d4': { level: 2, due: at(9) }, 'w c4': { level: 1, due: at(3) }, 'w Nf3': { level: 1, due: at(30) } }
    expect(dueOf(lines, marks, at(10)).map((l) => l.id)).toEqual(['w c4', 'w d4'])
    expect(queueOf(lines, marks, at(10)).map((l) => l.id)).toEqual(['w c4', 'w d4', 'w e4'])
    expect(queueOf(lines.slice(1), { ...marks, 'w d4': { level: 2, due: at(29) }, 'w c4': { level: 1, due: at(29) } }, at(10))).toHaveLength(3)
  })
  it('показывает только те ходы, которых ещё не учили', () => {
    const najdorf = line('b e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6')
    expect([...newMoves(najdorf, {})]).toEqual([1, 3, 5, 7, 9])
    const marks: Marks = { 'b e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6': { level: 1, due: 0 }, 'w e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3': { level: 1, due: 0 } }
    expect([...newMoves(najdorf, marks)]).toEqual([9])
    // Невыученный вариант не в счёт
    expect(newMoves(najdorf, { [najdorf.id]: { level: 0, due: 0 } }).size).toBe(5)
  })
})

describe('русские названия', () => {
  it('складываются из фамилии и вида варианта', () => {
    expect(translateOpening('French Defense: Classical Variation, Alekhine-Chatard Attack')).toBe('Французская защита: классический вариант, атака Алехина-Шатара')
    expect(translateOpening("King's Gambit Accepted: Muzio Gambit")).toBe('Принятый королевский гамбит: гамбит Муцио')
    expect(translateOpening("Queen's Gambit Declined: Ragozin Defense")).toBe('Отказанный ферзевый гамбит: защита Рагозина')
  })
  it('словарь важнее, а незнакомое остаётся как есть', () => {
    expect(translateOpening('Sicilian Defense: Richter-Rauzer Variation')).toBe('Сицилианская защита: атака Рихтера-Раузера')
    expect(translateOpening('Sicilian Defense: Brick Variation')).toBe('Сицилианская защита: Brick Variation')
  })
})
