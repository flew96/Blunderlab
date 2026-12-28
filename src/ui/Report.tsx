import { useState } from 'react'
import { CATEGORY_ORDER } from '../chess/categories.ts'
import type { Category, Color, Game, Phase, Report } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { family } from '../store/stats.ts'
import { Badge } from './Badge.tsx'
import { moveLabel, openingUrl } from './format.ts'

interface Props {
  game: Game
  report: Report
  names: Record<Color, string>
  onJump: (category: Category, color: Color) => void
  onDeeper?: () => void
  /** Скачать партию с оценками и вариантами */
  onDownload: () => void
}

const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']

/** Табло: белые слева, чёрные справа, между ними то, что сравнивается. */
export function ReportPanel({ game, report, names, onJump, onDeeper, onDownload }: Props) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const sides = { w: report.white, b: report.black }

  const count = (category: Category, color: Color) => {
    const n = sides[color].counts[category]
    if (!n) return <span className="zero">0</span>
    const label = `${t.review.showMoves(t.categories[category])}, ${t.side[color]}: ${n}`
    return <button onClick={() => onJump(category, color)} aria-label={label} title={t.review.showMoves(t.categories[category])}>{n}</button>
  }

  return (
    <div className="report">
      <div className="scoreboard">
        {(['w', 'b'] as const).map((c) => (
          <div key={c} className={`side-tile ${c}`}>
            <span className="name">{names[c]}</span>
            <strong>{sides[c].accuracy.toFixed(1)}</strong>
            <span>{t.review.accuracy.toLowerCase()}</span>
          </div>
        ))}
      </div>
      <table className="compare">
        <colgroup><col /><col className="compare-label" /><col /></colgroup>
        <thead className="visually-hidden">
          <tr><th scope="col">{names.w}</th><td /><th scope="col">{names.b}</th></tr>
        </thead>
        <tbody>
          {CATEGORY_ORDER.filter((c) => sides.w.counts[c] + sides.b.counts[c] > 0).map((c) => (
            <tr key={c}>
              <td>{count(c, 'w')}</td>
              <th scope="row"><span><Badge category={c} />{t.categories[c]}</span></th>
              <td>{count(c, 'b')}</td>
            </tr>
          ))}
        </tbody>
        <tbody>
          <tr className="compare-title"><th colSpan={3} scope="rowgroup">{t.review.byPhase}</th></tr>
          {PHASES.filter((p) => sides.w.phases[p] !== undefined || sides.b.phases[p] !== undefined).map((p) => (
            <tr key={p}>
              <td>{sides.w.phases[p]?.toFixed(0) ?? '–'}</td>
              <th scope="row"><span className="plain">{t.phases[p]}</span></th>
              <td>{sides.b.phases[p]?.toFixed(0) ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {report.opening && (
        <p className="report-opening">
          {t.opening(report.opening.name)}, {t.review.bookUntil(moveLabel(game.plies[report.opening.ply - 1]))} <span className="muted">{report.opening.eco}</span><br />
          <a className="link" href={openingUrl(family(report.opening.name))}>{t.openings.practice}</a>
        </p>
      )}
      <div className="button-grid">
        <button className="button" onClick={async () => {
          await navigator.clipboard.writeText(game.pgn)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        }}>{copied ? t.review.copied : t.review.copyPgn}</button>
        <button className="button" title={t.review.downloadHint} onClick={onDownload}>{t.review.downloadPgn}</button>
        {onDeeper && <button className="button" onClick={onDeeper}>{t.review.deeper}</button>}
      </div>
    </div>
  )
}
