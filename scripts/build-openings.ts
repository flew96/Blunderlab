// Собирает src/data/openings.json из базы lichess-org/chess-openings (CC0).
// Запуск: npm run build:openings [папка со скачанными a.tsv … e.tsv]
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Chess } from 'chess.js'
import { openingKey } from '../src/chess/report.ts'
import { translateOpening } from '../src/i18n/openings-ru.ts'

const SOURCE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master'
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
let russian = 0
let total = 0
for (const row of files.flatMap((f) => f.trim().split('\n').slice(1))) {
  const [eco, name, pgn] = row.split('\t')
  const chess = new Chess()
  chess.loadPgn(pgn)
  total++
  if (!/[a-z]{3}/i.test(translateOpening(name))) russian++
  book[openingKey(chess.fen())] = [eco, name]
}
await writeFile(new URL('../src/data/openings.json', import.meta.url), JSON.stringify(book))
console.log(`${total} дебютов, полностью на русском: ${russian}`)
