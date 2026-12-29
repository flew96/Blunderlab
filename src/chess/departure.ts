import { DEFAULT_POSITION } from 'chess.js'
import { linesOf, type Marks, type Repertoire, type TrainingLine } from './training.ts'
import type { Color, Game } from './types.ts'

/** Где партия разошлась с вариантами из тренировки. */
export interface Departure {
  /** Номер полухода с нуля */
  at: number
  /** Сошёл сам человек, а не соперник */
  own: boolean
  /** Вариант из тех, что он учил */
  learned: boolean
  /** Что играют в этой позиции, самое частое первым */
  expected: string[]
  /** С какого варианта начать тренировку */
  line: TrainingLine
}

const SHOWN = 3

/** Самое длинное совпадение начала партии с вариантами. null — совпали до конца или почти сразу разошлись. */
function follow(moves: string[], lines: TrainingLine[], side: Color, name?: string) {
  let left = lines
  let at = 0
  while (at < moves.length) {
    const next = left.filter((l) => l.moves[at] === moves[at])
    if (!next.length) break
    left = next
    at++
  }
  const going = left.filter((l) => l.moves.length > at)
  // Нужен хотя бы один свой ход по теории и ответ на него, иначе это просто другой дебют.
  if (at === moves.length || !going.length || at < (side === 'w' ? 2 : 3)) return null
  const counts = new Map<string, number>()
  for (const l of going) counts.set(l.moves[at], (counts.get(l.moves[at]) ?? 0) + 1)
  const expected = [...counts].sort((a, b) => b[1] - a[1]).map(([san]) => san).slice(0, SHOWN)
  const line = going.find((l) => l.name === name) ?? going.find((l) => l.moves[at] === expected[0])!
  return { at, expected, line }
}

/**
 * Сначала смотрим на варианты, которые человек учил, и только на его собственные отклонения от них.
 * Если такого нет, говорим, кто первым вышел из теории.
 * @param known сколько полуходов партии есть в дебютной базе: в вариант могли попасть перестановкой ходов
 */
export function departureOf(game: Game, side: Color, all: Repertoire, marks: Marks, known: number, name?: string): Departure | null {
  if (game.startFen !== DEFAULT_POSITION) return null
  const moves = game.plies.map((p) => p.san)
  const lines = Object.values(all).flatMap((tree) => linesOf(tree, side))
  const isOwn = (at: number) => (at % 2 === 0) === (side === 'w')

  const learned = follow(moves, lines.filter((l) => marks[l.id]), side, name)
  if (learned && isOwn(learned.at)) return { ...learned, own: true, learned: true }

  const theory = follow(moves, lines, side, name)
  if (!theory || known > theory.at) return null
  return { ...theory, own: isOwn(theory.at), learned: false }
}
