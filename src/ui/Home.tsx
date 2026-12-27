import { useState, useSyncExternalStore, type ComponentProps } from 'react'
import { DEFAULT_POSITION } from 'chess.js'
import { useAccount } from '../account/account.ts'
import type { OpeningBook } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { deleteGame, listGames, subscribeGames } from '../store/library.ts'
import { listProfiles, subscribeProfiles } from '../store/profiles.ts'
import { searchGames, sideOf } from '../store/stats.ts'
import { moveLabel, pgnDate } from './format.ts'
import { Icon } from './Icon.tsx'
import { Import } from './Import.tsx'
import { MiniBoard } from './MiniBoard.tsx'
import { SiteSearch } from './SiteSearch.tsx'
import { useDetails } from './useDetails.ts'

interface Props extends ComponentProps<typeof Import> {
  book: OpeningBook
  onOpen: (hash: string) => void
  search: string
  onSearch: (query: string) => void
}

const PAGE = 6

export function Home({ book, onOpen, search, onSearch, ...source }: Props) {
  const { t } = useI18n()
  const saved = useSyncExternalStore(subscribeGames, listGames)
  const profiles = useSyncExternalStore(subscribeProfiles, listProfiles)
  const names = Object.values(profiles)
  const { status } = useAccount()
  const [limit, setLimit] = useState(PAGE)

  const found = searchGames(saved, search)
  const query = search.trim()
  const linked = names.length > 0
  const withGames = saved.length > 0 || linked
  useDetails(saved, book)

  return (
    <main className={withGames ? 'home with-games' : 'home'}>
      <div className="home-start">
        <h1>{t.home.title}</h1>
        <Import {...source} />
      </div>

      {withGames && (
        <section id="games">
          <div className="games-head">
            <h2>{t.home.saved}</h2>
            <input type="search" value={search} onChange={(e) => onSearch(e.target.value)} placeholder={t.home.search} aria-label={t.home.search}
              autoCapitalize="none" autoComplete="off" spellCheck={false} />
          </div>
          {status === 'out' && saved.length > 0 && <p className="sync-hint">{t.account.hint} <a href="#/account">{t.account.hintLink}</a></p>}
          {query ? !linked && <p className="muted" role="status">{!found.length && t.home.notFound(query)}</p> : !saved.length && <p className="muted">{t.home.empty}</p>}
          <ul className="reviews">
            {found.slice(0, limit).map((g) => (
              <li key={g.id}>
                <button className="review-card" onClick={() => onOpen(`#/game/${g.id}`)}>
                  <MiniBoard fen={g.moment?.fen ?? DEFAULT_POSITION} orientation={g.side ?? sideOf(g, names) ?? 'w'}
                    mark={g.moment?.move && g.moment.category ? { square: g.moment.move.to, category: g.moment.category } : undefined} />
                  <span className="review-info">
                    {(['w', 'b'] as const).map((c) => (
                      <span key={c} className="review-player">
                        <i className={`swatch ${c}`} />
                        <span className="name">{(c === 'w' ? g.white : g.black) || t.side[c]}</span>
                        {g.accuracy && <span className="figure">{g.accuracy[c].toFixed(1)}</span>}
                      </span>
                    ))}
                    <span className="review-meta">
                      <span>{!g.accuracy ? t.home.unfinished : g.moment?.move && g.moment.category ? `${moveLabel(g.moment.move)} ${t.categories[g.moment.category].toLowerCase()}` : ''}</span>
                      <span>{pgnDate(g.date, t.locale)}</span>
                    </span>
                  </span>
                </button>
                <button className="icon-button" aria-label={`${t.home.remove}: ${g.white} – ${g.black}`} title={t.home.remove}
                  onClick={() => deleteGame(g.id)}>
                  <Icon name="trash" />
                </button>
              </li>
            ))}
          </ul>
          {found.length > limit && <button className="button" onClick={() => setLimit(limit + PAGE * 2)}>{t.source.more}</button>}
          {query && (linked ? <SiteSearch query={query} profiles={profiles} book={book} saved={saved} onGame={source.onGame} />
            : <p className="search-hint">{t.home.linkHint} <a href="#/profile">{t.home.linkHintLink}</a></p>)}
        </section>
      )}
    </main>
  )
}
