import { describeLine, figurine } from '../chess/notation.ts'
import { formatScore, winPercent } from '../chess/score.ts'
import type { PositionEval } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'

interface Props {
  fen: string
  evaluation?: PositionEval
  rows: number
  on: boolean
  onToggle: (on: boolean) => void
  /** Проиграть на доске первые ходы линии */
  onPlay: (moves: string[]) => void
}

export function EngineLines({ fen, evaluation, rows, on, onToggle, onPlay }: Props) {
  const { t } = useI18n()
  const lines = evaluation?.lines.filter((l) => l.pv.length) ?? []
  return (
    <section className="engine">
      <header>
        <label className="switch">
          <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
          <span>{t.review.engine}</span>
        </label>
        {on && <span className="engine-depth">{evaluation ? t.review.depth(evaluation.depth) : t.review.thinking}</span>}
      </header>
      {on && (
        <ol style={{ minHeight: `${rows * 1.9}em` }}>
          {lines.slice(0, rows).map((line, i) => {
            const moves = describeLine(fen, line.pv, 10)
            return (
              <li key={i}>
                <span className={`score ${winPercent(line.score) >= 50 ? 'white' : 'black'}`}>{formatScore(line.score)}</span>
                <span className="pv">
                  {moves.map((m, j) => (
                    <button key={j} onClick={() => onPlay(line.pv.slice(0, j + 1))}>
                      {m.prefix && <i>{m.prefix}</i>}{figurine(m.san)}
                    </button>
                  ))}
                </span>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
