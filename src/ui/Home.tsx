import { useEffect, useState, useSyncExternalStore, type ComponentProps } from 'react'
import { DEFAULT_POSITION } from 'chess.js'
import { useAccount } from '../account/account.ts'
import { keyMoment } from '../chess/moment.ts'
import { parseGame } from '../chess/pgn.ts'
import { buildReport } from '../chess/report.ts'
import type { OpeningBook } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { deleteGame, getGame, listGames, setMoment, subscribeGames } from '../store/library.ts'
import { moveLabel, pgnDate } from './format.ts'
import { Icon } from './Icon.tsx'
import { Import } from './Import.tsx'
import { MiniBoard } from './MiniBoard.tsx'

interface Props extends ComponentProps<typeof Import> {
  book: OpeningBook
  onOpen: (hash: string) => void
}

const PAGE = 6

export function Home({ book, onOpen, ...source }: Props) {
  const { t } = useI18n()
  const saved = useSyncExternalStore(subscribeGames, listGames)
  const { status } = useAccount()
  const [limit, setLimit] = useState(PAGE)

  // Разборы, сохранённые раньше, ещё не знают своей ключевой позиции.
  useEffect(() => {
    const missing = listGames().filter((g) => g.accuracy && !g.moment).slice(0, 20)
    if (!missing.length) return
    const timer = setTimeout(() => {
      for (const { id, side } of missing) {
        const review = getGame(id)?.review
        if (!review?.evals) continue
        const game = parseGame(review.pgn)
        setMoment(id, keyMoment(game, buildReport(game, review.evals, book), side))
      }
    })
    return () => clearTimeout(timer)
  }, [book])

  return (
    <main className={saved.length ? 'home with-games' : 'home'}>
      <div className="home-start">
        <h1>{t.home.title}</h1>
        <Import {...source} />
      </div>

      {saved.length > 0 && (
        <section id="games">
          <h2>{t.home.saved}</h2>
          {status === 'out' && <p className="sync-hint">{t.account.hint} <a href="#/account">{t.account.hintLink}</a></p>}
          <ul className="reviews">
            {saved.slice(0, limit).map((g) => (
              <li key={g.id}>
                <button className="review-card" onClick={() => onOpen(`#/game/${g.id}`)}>
                  <MiniBoard fen={g.moment?.fen ?? DEFAULT_POSITION} orientation={g.side ?? 'w'}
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
          {saved.length > limit && <button className="button" onClick={() => setLimit(limit + PAGE * 2)}>{t.source.more}</button>}
        </section>
      )}
    </main>
  )
}
