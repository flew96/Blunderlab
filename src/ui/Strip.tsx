import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { GLYPHS } from '../chess/categories.ts'
import { figurine } from '../chess/notation.ts'
import { formatScore, winPercent } from '../chess/score.ts'
import type { Category, Game, PositionEval, Report } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { moveLabel } from './format.ts'

interface Props {
  game: Game
  evals: (PositionEval | undefined)[]
  report?: Report
  /** Сколько полуходов сделано, 0 — начальная позиция */
  ply?: number
  onSelect?: (ply: number) => void
}

const HEIGHT = 132
const TOP = 14
const PLOT = 104
const TIME = 22

/** Оценка всей партии: светлое поле за белых, тёмное за чёрных. */
export function Strip({ game, evals, report, ply, onSelect }: Props) {
  const { t } = useI18n()
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  const n = game.plies.length
  const pad = 12
  const x = (i: number) => pad + (n ? (i / n) * (width - pad * 2) : 0)
  const y = (win: number) => TOP + (PLOT - TOP * 2 + 14) * (1 - win / 100)
  const mid = y(50)

  const runs = useMemo(() => {
    const out: { i: number; win: number }[][] = []
    evals.forEach((e, i) => {
      if (!e) return
      const point = { i, win: winPercent(e.lines[0].score) }
      if (evals[i - 1]) out.at(-1)!.push(point)
      else out.push([point])
    })
    return out
  }, [evals])

  const times = game.plies.map((p) => p.spent)
  const longest = Math.max(1, ...times.map((s) => s ?? 0))
  const hasTime = times.some((s) => s !== undefined)
  const height = hasTime ? HEIGHT + TIME : HEIGHT - 10

  const pick = (e: PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(n, Math.round(((e.clientX - rect.left - pad) / (rect.width - pad * 2)) * n)))
  }

  const errors = report?.verdicts.flatMap((v, i) =>
    v.category === 'blunder' || v.category === 'mistake' || v.category === 'miss' || v.category === 'brilliant' ? [{ i: i + 1, category: v.category }] : [],
  )

  // Соседние значки не должны слипаться: рядом с первым остаётся точка, но зевок важнее ошибки.
  const marks = errors?.reduce<{ i: number; category: Category; labelled: boolean }[]>((out, mark) => {
    const last = out.findLast((m) => m.labelled)
    return [...out, { ...mark, labelled: !last || x(mark.i) - x(last.i) >= 20 || (mark.category === 'blunder' && last.category !== 'blunder') }]
  }, [])

  const shown = hover
  const tip = shown !== null && evals[shown]
  return (
    <div className="strip" ref={box} style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} aria-label={t.review.chart} role="img"
          onPointerDown={(e) => {
            if (!onSelect) return
            e.currentTarget.setPointerCapture(e.pointerId)
            onSelect(pick(e))
          }}
          onPointerMove={(e) => {
            const i = pick(e)
            setHover(i)
            if (e.buttons === 1) onSelect?.(i)
          }}
          onPointerLeave={() => setHover(null)}>
          <defs>
            <clipPath id="above"><rect x="0" y="0" width={width} height={mid} /></clipPath>
            <clipPath id="below"><rect x="0" y={mid} width={width} height={height} /></clipPath>
          </defs>
          {([['middlegame', report?.middlegameFrom], ['endgame', report?.endgameFrom]] as const).map(([phase, from]) =>
            from ? (
              <g key={phase} className="strip-phase">
                <line x1={x(from)} x2={x(from)} y1="0" y2={PLOT + 10} />
                {width - x(from) > 90 && <text x={x(from) + 5} y={PLOT + 6}>{t.phases[phase]}</text>}
              </g>
            ) : null,
          )}
          {runs.map((run) => {
            const line = run.map((p) => `${x(p.i).toFixed(1)} ${y(p.win).toFixed(1)}`).join('L')
            const area = `M${x(run[0].i)} ${mid}L${line}L${x(run.at(-1)!.i)} ${mid}Z`
            return (
              <g key={run[0].i}>
                <path className="strip-white" d={area} clipPath="url(#above)" />
                <path className="strip-black" d={area} clipPath="url(#below)" />
                <path className="strip-line" d={`M${line}`} />
              </g>
            )
          })}
          <line className="strip-mid" x1="0" x2={width} y1={mid} y2={mid} />
          {hasTime && times.map((s, i) => s !== undefined && (
            <rect key={i} className="strip-time" x={x(i + 1) - Math.min(3, width / n / 3)} width={Math.max(1.5, Math.min(6, (width / n) * 0.66))}
              y={height - 3 - Math.max(1, (s / longest) * (TIME + 4))} height={Math.max(1, (s / longest) * (TIME + 4))} />
          ))}
          {ply !== undefined && <line className="strip-cursor" x1={x(ply)} x2={x(ply)} y1="0" y2={height} />}
          {shown !== null && onSelect && <line className="strip-hover" x1={x(shown)} x2={x(shown)} y1="0" y2={height} />}
          {marks?.map(({ i, category, labelled }) => {
            const e = evals[i]
            if (!e) return null
            const py = y(winPercent(e.lines[0].score))
            return (
              <g key={i} className={`strip-mark cat-${category}`}>
                <circle cx={x(i)} cy={py} r={labelled ? 9 : 4} />
                {labelled && <text x={x(i)} y={py + 3.8}>{GLYPHS[category]}</text>}
              </g>
            )
          })}
        </svg>
      )}
      {tip && (
        <div className="strip-tip" style={{ left: Math.max(60, Math.min(width - 60, x(shown!))) }}>
          {shown === 0 ? t.review.start : moveLabel(game.plies[shown! - 1], figurine)} <b>{formatScore(tip.lines[0].score)}</b>
          {shown! > 0 && times[shown! - 1] !== undefined && <span> {t.review.seconds(times[shown! - 1]!)}</span>}
        </div>
      )}
    </div>
  )
}
