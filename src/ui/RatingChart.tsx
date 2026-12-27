import { useMemo, useState, type PointerEvent } from 'react'
import { useI18n } from '../i18n/context.ts'
import type { Rated } from '../store/stats.ts'
import { shortDate } from './format.ts'
import { useWidth } from './useWidth.ts'

const HEIGHT = 168
const PAD = { top: 10, right: 10, bottom: 10, left: 44 }
const STEPS = [10, 20, 50, 100, 200, 500, 1000]

/** Рейтинг по времени. В отличие от точности он не скачет, поэтому хватает одной линии. */
export function RatingChart({ games }: { games: Rated[] }) {
  const { t } = useI18n()
  const [box, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)

  const ratings = games.map((g) => g.rating)
  const [low, high] = [Math.min(...ratings), Math.max(...ratings)]
  const step = STEPS.find((s) => (high - low) / s <= 4) ?? 2000
  const bottom = Math.floor(low / step) * step
  const top = Math.max(bottom + step, Math.ceil(high / step) * step)
  const ticks = Array.from({ length: (top - bottom) / step + 1 }, (_, i) => bottom + i * step)

  const first = games[0].playedAt
  const span = games.at(-1)!.playedAt - first || 1
  const plot = width - PAD.left - PAD.right
  const x = (g: Rated) => PAD.left + ((g.playedAt - first) / span) * plot
  const y = (rating: number) => PAD.top + ((top - rating) / (top - bottom)) * (HEIGHT - PAD.top - PAD.bottom)

  // Партий может быть больше, чем пикселей: от каждого столбика пикселей хватит последней.
  const points = useMemo(() => {
    const column = (g: Rated) => Math.round(((g.playedAt - first) / span) * plot)
    return games.filter((g, i) => i === games.length - 1 || column(g) !== column(games[i + 1]))
  }, [games, first, span, plot])

  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const at = e.clientX - e.currentTarget.getBoundingClientRect().left
    let nearest = 0
    points.forEach((g, i) => { if (Math.abs(x(g) - at) < Math.abs(x(points[nearest]) - at)) nearest = i })
    setHover(nearest)
  }

  const shown = hover === null ? undefined : points[hover]
  const peak = games.findLast((g) => g.rating === high)!
  const half = Math.min(130, width / 2)
  return (
    <figure className="chart">
      <div className="strip" ref={box} style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={t.stats.ratingChart(ratings[0], ratings.at(-1)!)} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setHover(null)}>
            {ticks.map((tick) => (
              <g key={tick} className="chart-tick">
                <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
                <text x={PAD.left - 8} y={y(tick) + 4}>{tick}</text>
              </g>
            ))}
            {shown && <line className="strip-hover" x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
            <path className="chart-line" d={`M${points.map((g) => `${x(g).toFixed(1)} ${y(g.rating).toFixed(1)}`).join('L')}`} />
            {shown && <circle className="chart-dot on" cx={x(shown)} cy={y(shown.rating)} r={5} />}
          </svg>
        )}
        {shown && (
          <div className="strip-tip" style={{ left: Math.max(half, Math.min(width - half, x(shown))) }}>
            <b>{shown.rating}</b> {shown.side === 'w' ? shown.black : shown.white}
            <span> {shown.outcome && `${t.source[shown.outcome]}, `}{shortDate(shown.playedAt, t.locale)}</span>
          </div>
        )}
      </div>
      <figcaption>
        <span>{shortDate(first, t.locale)}</span>
        <span>{t.stats.peak(high, shortDate(peak.playedAt, t.locale))}</span>
        <span>{shortDate(games.at(-1)!.playedAt, t.locale)}</span>
      </figcaption>
    </figure>
  )
}
