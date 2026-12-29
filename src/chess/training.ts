import type { Color, OpeningTree } from './types.ts'

/** Все дебюты, у которых есть чему учиться. Самые разработанные первыми. */
export type Repertoire = Record<string, OpeningTree>

/** Вариант, который учат за одну сторону. Последний ход всегда её. */
export interface TrainingLine {
  /** По нему помним, как вариант выучен: «b e4 c5 Nf3» */
  id: string
  side: Color
  name: string
  moves: string[]
}

/** «Sicilian Defense: Najdorf Variation, English Attack» → «Sicilian Defense: Najdorf Variation» */
export const variationOf = (name: string) => name.split(', ')[0]

export function linesOf(tree: OpeningTree, side: Color, variation?: string): TrainingLine[] {
  return tree[side].filter(([name]) => !variation || variationOf(name) === variation)
    .map(([name, moves]) => ({ id: `${side} ${moves}`, side, name, moves: moves.split(' ') }))
}

/** Сторона, чей это дебют. Защиту играют чёрные, а остальное та сторона, что сделала последний ход. */
export function ownerOf(family: string, tree: OpeningTree): Color {
  // Систему Колле ставят белые, хотя в базе её начало кончается ходом чёрных.
  const black = family.endsWith('Defense') || (tree.fen.split(' ')[1] === 'w' && family !== 'Colle System')
  const owner = black ? 'b' : 'w'
  return tree[owner].length ? owner : owner === 'w' ? 'b' : 'w'
}

/** Начало, общее для всех вариантов. */
export function commonMoves(lines: TrainingLine[]): string[] {
  const [first, ...rest] = lines
  const end = first.moves.findIndex((san, i) => rest.some((l) => l.moves[i] !== san))
  return end < 0 ? first.moves : first.moves.slice(0, end)
}

// ---------- повторения

export interface Mark {
  /** Сколько раз подряд вспомнили вовремя. 0 — в последний раз ошиблись */
  level: number
  /** Когда повторить */
  due: number
  /** Когда отвечали в последний раз. Нет у отметок, сделанных до синхронизации */
  at?: number
}
export type Marks = Record<string, Mark>

/** Через сколько дней повторять, если вариант вспомнили в первый раз, во второй и так далее. */
const REST = [1, 3, 7, 16, 35, 90]

export function nextMark(mark: Mark | undefined, clean: boolean, now: number): Mark {
  if (!clean) return { level: 0, due: now }
  // Повторили раньше срока: это ещё не значит, что вариант помнится дольше.
  if (mark?.level && mark.due > now) return mark
  const level = Math.min((mark?.level ?? 0) + 1, REST.length)
  // С начала дня: кто занимался вечером, завтра может прийти и утром.
  const due = new Date(now)
  due.setHours(0, 0, 0, 0)
  due.setDate(due.getDate() + REST[level - 1])
  return { level, due: due.getTime() }
}

export const isDue = (mark: Mark | undefined, now: number) => !!mark && mark.due <= now

/** Что пора повторить, давно просроченное первым. */
export const dueOf = (lines: TrainingLine[], marks: Marks, now: number) =>
  lines.filter((l) => isDue(marks[l.id], now)).sort((a, b) => marks[a.id].due - marks[b.id].due)

/** Сначала повторить забытое, потом новое. Если всё выучено, можно пройти всё ещё раз. */
export function queueOf(lines: TrainingLine[], marks: Marks, now: number): TrainingLine[] {
  const queue = [...dueOf(lines, marks, now), ...lines.filter((l) => !marks[l.id])]
  return queue.length ? queue : lines
}

/** Свои ходы, которых не было ни в одном выученном варианте. Их сначала показываем. */
export function newMoves({ side, moves }: TrainingLine, marks: Marks): Set<number> {
  const learned = Object.keys(marks).filter((id) => marks[id].level).map((id) => `${id} `)
  const fresh = new Set<number>()
  moves.forEach((_, i) => {
    const path = `${side} ${moves.slice(0, i + 1).join(' ')} `
    if ((i % 2 === 0) === (side === 'w') && !learned.some((id) => id.startsWith(path))) fresh.add(i)
  })
  return fresh
}
