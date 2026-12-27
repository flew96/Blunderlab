import type { Color, Score } from './types.ts'

const CP_CAP = 1000

/** Шансы белых на выигрыш, 0–100. Кривая построена Lichess по реальным партиям. */
export function winPercent(score: Score): number {
  if ('mate' in score) return score.by === 'w' ? 100 : 0
  const cp = Math.max(-CP_CAP, Math.min(CP_CAP, score.cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

export function winPercentFor(score: Score, color: Color): number {
  const white = winPercent(score)
  return color === 'w' ? white : 100 - white
}

/** Сотые доли пешки с ограничением: мат считается как ±10 пешек. */
export function cappedCp(score: Score): number {
  if ('mate' in score) return score.by === 'w' ? CP_CAP : -CP_CAP
  return Math.max(-CP_CAP, Math.min(CP_CAP, score.cp))
}

export function formatScore(score: Score): string {
  if ('mate' in score) {
    if (score.mate === 0) return '#'
    return (score.by === 'w' ? '' : '−') + 'M' + score.mate
  }
  const pawns = score.cp / 100
  if (Math.abs(pawns) < 0.05) return '0.0'
  return (pawns > 0 ? '+' : '−') + Math.abs(pawns).toFixed(1)
}

/** Точность одного хода по формуле Lichess. */
export function moveAccuracy(loss: number): number {
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * Math.max(0, loss)) - 3.166924740191411
  return Math.max(0, Math.min(100, raw + 1))
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

function stdev(xs: number[]): number {
  const m = mean(xs)
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)))
}

/**
 * Точность за партию: среднее между взвешенным средним (острые отрезки весят больше)
 * и гармоническим средним (один зевок не растворяется в сорока верных ходах).
 * @param wins шансы белых в каждой позиции, включая начальную
 */
export function gameAccuracy(wins: number[], accuracies: number[], colors: Color[], side: Color): number {
  const size = Math.max(2, Math.min(8, Math.floor(accuracies.length / 10)))
  const weighted: { a: number; w: number }[] = []
  accuracies.forEach((a, i) => {
    if (colors[i] !== side) return
    const start = Math.max(0, Math.min(i + 1 - size + 1, wins.length - size))
    const w = Math.max(0.5, Math.min(12, stdev(wins.slice(start, start + size))))
    weighted.push({ a, w })
  })
  if (!weighted.length) return 100
  const total = weighted.reduce((s, x) => s + x.w, 0)
  const byWeight = weighted.reduce((s, x) => s + x.a * x.w, 0) / total
  const harmonic = weighted.length / weighted.reduce((s, x) => s + 1 / Math.max(1, x.a), 0)
  return (byWeight + harmonic) / 2
}
