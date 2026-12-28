// Собирает из базы lichess-org/chess-openings (CC0) названия дебютов (src/data/openings.json)
// и варианты для тренировки (src/data/lines.json). Варианты проверяет движок, это занимает несколько минут.
// Запуск: npm run build:openings [папка со скачанными a.tsv … e.tsv]
import { readFile, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { Chess } from 'chess.js'
import { openingKey } from '../src/chess/report.ts'
import { winPercentFor } from '../src/chess/score.ts'
import type { Color, OpeningTree, PositionEval } from '../src/chess/types.ts'
import { translateOpening } from '../src/i18n/openings-ru.ts'
import { family } from '../src/store/stats.ts'
import { createNodeEngine } from './nodeEngine.ts'

const SOURCE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master'
/** Вариант, после которого шансов меньше, учить незачем: это примерно две пешки. */
const HOPELESS = 32
const LIMITS = { depth: 18, lines: 1, nodes: 1_000_000 }

const files = await Promise.all(
  ['a', 'b', 'c', 'd', 'e'].map(async (f) => {
    const local = process.argv[2]
    if (local) return readFile(join(local, `${f}.tsv`), 'utf8')
    const res = await fetch(`${SOURCE}/${f}.tsv`)
    if (!res.ok) throw new Error(`${f}.tsv: HTTP ${res.status}`)
    return res.text()
  }),
)

const book: Record<string, [string, string]> = {}
const families = new Map<string, { name: string; moves: string[] }[]>()
let russian = 0
let total = 0
for (const row of files.flatMap((f) => f.trim().split('\n').slice(1))) {
  const [eco, name, pgn] = row.split('\t')
  const chess = new Chess()
  chess.loadPgn(pgn)
  total++
  if (!/[a-z]{3}/i.test(translateOpening(name))) russian++
  book[openingKey(chess.fen())] = [eco, name]
  const own = families.get(family(name)) ?? []
  families.set(family(name), [...own, { name, moves: chess.history() }])
}
await writeFile(new URL('../src/data/openings.json', import.meta.url), JSON.stringify(book))
console.log(`${total} дебютов, полностью на русском: ${russian}`)

// ---------- варианты для тренировки

const ownMove = (index: number, side: Color) => (index % 2 === 0) === (side === 'w')
const fenAfter = (moves: string[]) => {
  const chess = new Chess()
  for (const san of moves) chess.move(san)
  return chess.fen()
}

/**
 * Чему учить одну сторону. Каждый вариант кончается её ходом: на последний ход соперника база не отвечает.
 * Начало более длинного варианта отдельно не учим, оно выучится вместе с ним.
 */
function linesFor(rows: { name: string; moves: string[] }[], side: Color) {
  const names = new Map(rows.map((r) => [r.moves.join(' '), r.name]))
  const cut = new Map<string, { name: string; moves: string[] }>()
  for (const { name, moves } of rows) {
    const own = moves.slice(0, moves.findLastIndex((_, i) => ownMove(i, side)) + 1)
    if (!own.length || cut.has(own.join(' '))) continue
    // Название по отброшенному ходу соперника сбило бы с толку: берём последнее, до которого дошли.
    const reached = own.map((_, i) => names.get(own.slice(0, i + 1).join(' '))).findLast(Boolean)
    cut.set(own.join(' '), { name: reached ?? name, moves: own })
  }
  const keys = [...cut.keys()]
  return keys.filter((key) => !keys.some((other) => other.startsWith(`${key} `))).map((key) => cut.get(key)!)
}

const jobs = [...families].flatMap(([name, rows]) => (['w', 'b'] as const).flatMap((side) =>
  linesFor(rows, side).map((line) => ({ family: name, side, ...line, fen: fenAfter(line.moves) }))))
const evals = new Map<string, PositionEval>()
const todo = [...new Set(jobs.map((j) => j.fen))].filter((fen) => new Chess(fen).moves().length)
const count = todo.length
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 4) }, async () => {
  const engine = createNodeEngine()
  for (let fen = todo.shift(); fen; fen = todo.shift()) {
    evals.set(fen, await engine.search(fen, LIMITS, { fresh: true }))
    if (evals.size % 500 === 0) console.log(`проверено ${evals.size} из ${count}`)
  }
  engine.close()
}))
// Если ходов у соперника нет, то ему мат: последний ход всегда свой.
const chances = (job: (typeof jobs)[number]) => {
  const found = evals.get(job.fen)
  return found ? winPercentFor(found.lines[0].score, job.side) : 100
}

/** Сначала самые разработанные варианты, внутри них от коротких к длинным. */
function inOrder(own: typeof jobs): [string, string][] {
  const variation = (name: string) => name.split(', ')[0]
  const sizes = new Map<string, number>()
  for (const { name } of own) sizes.set(variation(name), (sizes.get(variation(name)) ?? 0) + 1)
  return own.toSorted((a, b) => sizes.get(variation(b.name))! - sizes.get(variation(a.name))!
    || variation(a.name).localeCompare(variation(b.name), 'en') || a.moves.length - b.moves.length)
    .map(({ name, moves }) => [name, moves.join(' ')])
}

const sound = jobs.filter((job) => chances(job) >= HOPELESS)
const lines: Record<string, OpeningTree> = {}
for (const [name, rows] of [...families].toSorted((a, b) => b[1].length - a[1].length)) {
  const own = (side: Color) => inOrder(sound.filter((job) => job.family === name && job.side === side))
  const [w, b] = [own('w'), own('b')]
  if (!w.length && !b.length) continue
  const shortest = rows.toSorted((a, b) => Number(b.name === name) - Number(a.name === name) || a.moves.length - b.moves.length)[0]
  lines[name] = { fen: fenAfter(shortest.moves), w, b }
}
await writeFile(new URL('../src/data/lines.json', import.meta.url), JSON.stringify(lines))
console.log(`Вариантов для тренировки: ${sound.length}, отброшено проигранных: ${jobs.length - sound.length}`)
if (process.argv.includes('--verbose')) {
  for (const job of jobs.filter((j) => chances(j) < 40).toSorted((a, b) => chances(a) - chances(b))) {
    console.log(`${job.side} ${chances(job).toFixed(0).padStart(3)} ${job.name}: ${job.moves.join(' ')}`)
  }
}
