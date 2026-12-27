// Разбирает партии из tests/fixtures/games тем же кодом, что и сайт. На этих оценках держатся тесты.
// Запуск: npm run build:fixtures [-- --verbose]
import { spawn } from 'node:child_process'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { explain } from '../src/chess/explain.ts'
import { parseGame } from '../src/chess/pgn.ts'
import { buildReport } from '../src/chess/report.ts'
import { formatScore } from '../src/chess/score.ts'
import { analyzeGame } from '../src/engine/analyze.ts'
import { Engine, type Transport } from '../src/engine/uci.ts'
import { ru } from '../src/i18n/ru.ts'

const enginePath = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js')

function nodeTransport(): Transport {
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'ignore'] })
  return {
    send: (c) => void child.stdin.write(c + '\n'),
    onLine: (handler) => {
      let buffer = ''
      child.stdout.on('data', (chunk) => {
        buffer += chunk
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        for (const line of lines) handler(line.trim())
      })
    },
    onError: (handler) => void child.on('error', handler),
    close: () => void child.kill(),
  }
}

const dir = new URL('../tests/fixtures/games/', import.meta.url)
const book = JSON.parse(await readFile(new URL('../src/data/openings.json', import.meta.url), 'utf8'))
const demos: Record<string, unknown> = {}

for (const file of (await readdir(dir)).sort()) {
  const pgn = await readFile(new URL(file, dir), 'utf8')
  const game = parseGame(pgn)
  const started = Date.now()
  const evals = await analyzeGame(game, {
    createEngine: () => new Engine(nodeTransport()),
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
