import { useMemo, useState } from 'react'
import type { Color, OpeningBook } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { SITES, SITE_NAMES } from '../sources/sites.ts'
import type { SavedGame } from '../store/library.ts'
import type { listProfiles } from '../store/profiles.ts'
import { opponentOf, resultsOf, searchOpponents, type Outcome } from '../store/stats.ts'
import { GameRow } from './GameRow.tsx'
import { useErrorText } from './useErrorText.ts'
import { useHistory } from './useHistory.ts'

interface Props {
  query: string
  profiles: ReturnType<typeof listProfiles>
  book: OpeningBook
  /** Разобранные партии показаны отдельно, здесь их не повторяем */
  saved: SavedGame[]
  onGame: (pgn: string, side?: Color) => void
}

const PAGE = 10
const OUTCOMES: Outcome[] = ['win', 'draw', 'loss']

/** Поиск соперника среди всех загруженных партий с сайтов. */
export function SiteSearch({ query, profiles, book, saved, onGame }: Props) {
  const { t } = useI18n()
  const errorText = useErrorText()
  const history = useHistory(profiles, book)
  const [limit, setLimit] = useState(PAGE)
  const [error, setError] = useState<unknown>(null)

  const found = useMemo(() => searchOpponents(history.games, query), [history.games, query])
  const reviewed = useMemo(() => new Set(saved.map((g) => g.id)), [saved])
  const rows = found.filter((g) => !reviewed.has(g.review))
  const opponents = new Set(found.map((g) => opponentOf(g).toLowerCase()))
  const { all } = resultsOf(found)

  const open = (pgn: string, side: Color) => {
    try {
      onGame(pgn, side)
    } catch (e) {
      setError(e)
    }
  }

  return (
    <div className="site-search">
      <h3>{SITES.filter((site) => profiles[site]).map((site) => SITE_NAMES[site]).join(', ')}</h3>
      <p role="status">
        {opponents.size === 1 ? t.home.meetings(opponentOf(found[0]), OUTCOMES.filter((o) => all[o]).map((o) => t.stats.outcomes[o](all[o])).join(', '))
          : found.length ? t.home.found(found.length)
          : !history.busy && t.home.notFound(query)}
      </p>
      {error !== null && <p className="error" role="alert">{errorText(error)}</p>}
      {rows.length > 0 && (
        <div className="panel">
          <ul className="game-list">
            {rows.slice(0, limit).map((g) => <GameRow key={`${g.site} ${g.id}`} game={g} onClick={() => open(g.pgn, g.side)} />)}
            {rows.length > limit && <li><button className="more" onClick={() => setLimit(limit + PAGE * 2)}>{t.source.more}</button></li>}
          </ul>
        </div>
      )}
      {history.error !== undefined && <p className="error" role="alert">{errorText(history.error)}</p>}
      {history.busy ? <p className="muted">{t.stats.loading}</p> : !history.done && (
        <>
          <p className="muted">{t.home.searched(history.games.length, history.total)}</p>
          <button className="button" onClick={history.error === undefined ? history.more : history.refresh}>{history.error === undefined ? t.stats.more : t.review.retry}</button>
        </>
      )}
    </div>
  )
}
