import { useI18n } from '../i18n/context.ts'
import type { GameSummary } from '../sources/sites.ts'
import { outcomeOf } from '../store/stats.ts'
import { shortDate } from './format.ts'

/** Строка списка партий с сайта. */
export function GameRow({ game: g, onClick }: { game: GameSummary; onClick: () => void }) {
  const { t } = useI18n()
  const outcome = outcomeOf(g.result, g.side)
  return (
    <li>
      <button onClick={onClick}>
        <span className={`outcome ${outcome ?? ''}`}>{outcome && t.source[outcome]}</span>
        <span className="players">
          <span><i className="swatch w" />{g.white} <small>{g.whiteElo}</small></span>
          <span><i className="swatch b" />{g.black} <small>{g.blackElo}</small></span>
        </span>
        <span className="when">{t.speed[g.speed] ?? g.speed}<br />{shortDate(g.playedAt, t.locale)}</span>
      </button>
    </li>
  )
}
