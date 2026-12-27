import { formatScore, winPercent } from '../chess/score.ts'
import type { Color, Score } from '../chess/types.ts'

export function EvalBar({ score, orientation }: { score?: Score; orientation: Color }) {
  const white = score ? winPercent(score) : 50
  const whiteAhead = white >= 50
  const full = score ? formatScore(score) : ''
  // На узкой шкале «+12.5» не помещается, хватит целых.
  const text = full.length > 4 ? full.split('.')[0] : full
  // Число пишем на стороне того, у кого перевес.
  const atBottom = whiteAhead === (orientation === 'w')
  return (
    <div className={`evalbar ${orientation === 'w' ? '' : 'flipped'}`} role="img" aria-label={score ? formatScore(score) : undefined}>
      <div className="evalbar-white" style={{ transform: `scaleY(${white / 100})` }} />
      <span className={`${atBottom ? 'bottom' : 'top'} ${whiteAhead ? 'on-white' : 'on-black'}`}>{text}</span>
    </div>
  )
}
