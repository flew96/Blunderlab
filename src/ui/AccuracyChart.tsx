import { useState, type PointerEvent } from 'react'
import { useI18n } from '../i18n/context.ts'
import type { Reviewed } from '../store/stats.ts'
import { shortDate } from './format.ts'
import { useWidth } from './useWidth.ts'

interface Props {
  games: Reviewed[]
  onOpen: (id: string) => void
}

/** За сколько последних партий считается среднее. */
const WINDOW = 5
const HEIGHT = 168
const PAD = { top: 10, right: 10, bottom: 10, left: 32 }

/** Отдельные партии скачут, поэтому они бледными точками, а линией идёт среднее. */
export function AccuracyChart({ games, onOpen }: Props) {
  const { t } = useI18n()
  const [box, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)

  const lowest = Math.min(70, Math.floor(Math.min(...games.map((g) => g.accuracy)) / 10) * 10)
  const step = 100 - lowest > 40 ? 20 : 10
  const ticks = Array.from({ length: Math.floor((100 - lowest) / step) + 1 }, (_, i) => 100 - i * step)

  const plot = width - PAD.left - PAD.right
  const last = games.length - 1
  const x = (i: number) => PAD.left + (i / last) * plot
  const y = (accuracy: number) => PAD.top + ((100 - accuracy) / (100 - lowest)) * (HEIGHT - PAD.top - PAD.bottom)
  const average = games.map((_, i) => {
    const recent = games.slice(Math.max(0, i - WINDOW + 1), i + 1)
    return recent.reduce((sum, g) => sum + g.accuracy, 0) / recent.length
  })

  const pick = (e: PointerEvent<SVGSVGElement>) =>
    setHover(Math.max(0, Math.min(last, Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left) / plot) * last))))

  const shown = hover === null ? undefined : games[hover]
  const half = Math.min(130, width / 2)
  return (
    <figure className="chart clickable">
      <div className="strip" ref={box} style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={t.stats.chart} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setHover(null)}
            onClick={() => shown && onOpen(shown.id)}>
            {ticks.map((tick) => (
              <g key={tick} className="chart-tick">
                <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} />
                <text x={PAD.left - 8} y={y(tick) + 4}>{tick}</text>
              </g>
            ))}
            {hover !== null && <line className="strip-hover" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
            {games.map((g, i) => <circle key={g.id} className={i === hover ? 'chart-dot on' : 'chart-dot'} cx={x(i)} cy={y(g.accuracy)} r={i === hover ? 5 : plot / games.length < 10 ? 2.5 : 4} />)}
            <path className="chart-line" d={`M${average.map((a, i) => `${x(i).toFixed(1)} ${y(a).toFixed(1)}`).join('L')}`} />
          </svg>
        )}
        {shown && (
          <div className="strip-tip" style={{ left: Math.max(half, Math.min(width - half, x(hover!))) }}>
            <b>{shown.accuracy.toFixed(1)}</b> {shown.opponent || t.side[shown.side === 'w' ? 'b' : 'w']}
            <span> {shown.outcome && `${t.source[shown.outcome]}, `}{shortDate(shown.at, t.locale)}</span>
          </div>
        )}
      </div>
      <figcaption>{t.stats.chartHint(WINDOW)}</figcaption>
    </figure>
  )
}
