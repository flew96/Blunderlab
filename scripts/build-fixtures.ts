// Разбирает партии из tests/fixtures/games тем же кодом, что и сайт. На этих оценках держатся тесты.
// Запуск: npm run build:fixtures [-- --verbose]
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { explain } from '../src/chess/explain.ts'
import { parseGame } from '../src/chess/pgn.ts'
import { buildReport } from '../src/chess/report.ts'
import { formatScore } from '../src/chess/score.ts'
import { analyzeGame } from '../src/engine/analyze.ts'
import { ru } from '../src/i18n/ru.ts'
import { createNodeEngine } from './nodeEngine.ts'

const dir = new URL('../tests/fixtures/games/', import.meta.url)
const book = JSON.parse(await readFile(new URL('../src/data/openings.json', import.meta.url), 'utf8'))
const demos: Record<string, unknown> = {}

for (const file of (await readdir(dir)).sort()) {
  const pgn = await readFile(new URL(file, dir), 'utf8')
  const game = parseGame(pgn)
  const started = Date.now()
  const evals = await analyzeGame(game, {
    createEngine: createNodeEngine,
    workers: 8,
    limits: { depth: 20, lines: 2, time: 5000 },
  })
  demos[file.replace('.pgn', '')] = { pgn: game.pgn, evals }

  const report = buildReport(game, evals, book)
  console.log(`\n${game.white} — ${game.black}: ${((Date.now() - started) / 1000).toFixed(1)} с, ${report.opening?.name}`)
  console.log(`точность ${report.white.accuracy.toFixed(1)} / ${report.black.accuracy.toFixed(1)}, потеря ${report.white.acpl} / ${report.black.acpl}`)
  if (process.argv.includes('--verbose')) {
    game.plies.forEach((p, i) => {
      const v = report.verdicts[i]
      const n = p.color === 'w' ? `${p.moveNumber}.` : `${p.moveNumber}…`
      console.log(`${(n + p.san).padEnd(10)} ${formatScore(evals[i + 1].lines[0].score).padEnd(6)} ${ru.categories[v.category].padEnd(17)} ${explain(game, evals, report, i).map(ru.fact).join(' ')}`)
    })
  }
}
await writeFile(new URL('../tests/fixtures/analyses.json', import.meta.url), JSON.stringify(demos))
