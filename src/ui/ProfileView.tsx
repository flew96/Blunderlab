import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { dismissNotice, useAccount } from '../account/account.ts'
import { CATEGORY_ORDER } from '../chess/categories.ts'
import type { OpeningBook, Phase } from '../chess/types.ts'
import type { Weakness } from '../chess/weakness.ts'
import { useI18n } from '../i18n/context.ts'
import { SITE_NAMES, SPEEDS } from '../sources/sites.ts'
import { listGames, subscribeGames } from '../store/library.ts'
import { listProfiles, subscribeProfiles } from '../store/profiles.ts'
import type { SiteGame } from '../store/siteGames.ts'
import { DAYS, gamesOf, playedAt, qualityOf, ratingPools, resultsOf, type Filter, type Outcome, type Quality, type Results, type Weak } from '../store/stats.ts'
import { AccountCard, Entrance, NewPassword } from './Account.tsx'
import { AccuracyChart } from './AccuracyChart.tsx'
import { Badge } from './Badge.tsx'
import { BatchCard } from './BatchCard.tsx'
import { dayTime, openingUrl, shortDate } from './format.ts'
import { RatingChart } from './RatingChart.tsx'
import { Select } from './Select.tsx'
import { useDetails } from './useDetails.ts'
import { useErrorText } from './useErrorText.ts'
import { useHistory } from './useHistory.ts'

interface Props {
  book: OpeningBook
  onOpen: (hash: string) => void
  /** Человек пришёл войти: пока не войдёт, показываем только форму */
  signIn: boolean
  filter: Filter
  onFilter: (filter: Filter) => void
}

const OUTCOMES: Outcome[] = ['win', 'draw', 'loss']
const PHASES: Phase[] = ['opening', 'middlegame', 'endgame']
const OPENINGS = 8
const EXAMPLES = 5

/** Всё о человеке на одной странице: ники, статистика и аккаунт. */
export function ProfileView({ signIn, ...stats }: Props) {
  const { t } = useI18n()
  const account = useAccount()
  const profiles = useSyncExternalStore(subscribeProfiles, listProfiles)
  // Сообщение показываем, пока человек на этой странице.
  useEffect(() => dismissNotice, [])

  const notice = account.notice && (
    <p className={`notice ${account.notice === 'linkExpired' || account.notice === 'sessionEnded' ? 'warn' : ''}`} role="status">{t.account.notices[account.notice]}</p>
  )
  if (account.status === 'in' && account.recovery) return <main className="account">{notice}<NewPassword /></main>
  if (account.status === 'out' && signIn) return <main className="account">{notice}<Entrance /></main>

  const linked = Object.keys(profiles).length > 0
  return (
    <main className={linked ? 'profile-page' : 'account'}>
      <header>
        {notice}
        <h1>{t.nav.profile}</h1>
      </header>
      <AccountCard />
      {linked && <Stats {...stats} />}
    </main>
  )
}

function Stats({ book, onOpen, filter, onFilter }: Omit<Props, 'signIn'>) {
  const { t } = useI18n()
  const saved = useSyncExternalStore(subscribeGames, listGames)
  const profiles = useSyncExternalStore(subscribeProfiles, listProfiles)
  const names = useMemo(() => Object.values(profiles), [profiles])
  const mine = useMemo(() => gamesOf(saved, names), [saved, names])
  const history = useHistory(profiles, book)
  useDetails(mine, book, true)

  const [now] = useState(Date.now)
  const from = now - DAYS[filter.period] * 86_400_000
  // Контроль разобранной партии знает только сайт: она узнаётся среди загруженных.
  const speeds = useMemo(() => new Map(history.games.map((g) => [g.review, g.speed])), [history.games])
  const played = SPEEDS.filter((s) => history.games.some((g) => g.speed === s))
  const speed = played.includes(filter.speed) ? filter.speed : ''
  const games = useMemo(() => history.games.filter((g) => (!speed || g.speed === speed) && g.playedAt >= from), [history.games, speed, from])
  const quality = useMemo(() => qualityOf(mine.filter((g) => (!speed || speeds.get(g.id) === speed) && playedAt(g) >= from), names), [mine, names, speeds, speed, from])
  // Пока сайт не ответил, показываем то, что знаем по разобранным партиям.
  const online = history.games.length > 0
  const results = useMemo(() => resultsOf(online ? games : (quality?.games ?? [])), [online, games, quality])
  const filtered = speed !== '' || filter.period !== 'all'

  return (
    <>
      <div className="filters">
        {played.length > 1 && (
          <Select label={t.stats.speed} value={speed} onChange={(speed) => onFilter({ ...filter, speed })}
            options={[{ value: '', label: t.stats.anySpeed }, ...played.map((s) => ({ value: s, label: capital(t.speed[s]) }))]} />
        )}
        <Select label={t.stats.period} value={filter.period} onChange={(period) => onFilter({ ...filter, period })}
          options={(Object.keys(DAYS) as Filter['period'][]).map((p) => ({ value: p, label: t.stats.periods[p] }))} />
      </div>
      <div className="stats-column">
        <ResultsCard results={results} history={history} delayed={!!profiles.chesscom} filtered={filtered} covered={history.since <= from}>
          {online && !filtered && history.total > history.games.length ? t.stats.recent(history.games.length, history.total) : t.stats.games(results.all.games)}
        </ResultsCard>
        <BatchCard games={games} book={book} />
        <RatingCard games={games} />
        {quality ? <QualityCard quality={quality} onOpen={onOpen} /> : (
          <section className="panel stats-card">
            <h2>{t.review.accuracy}</h2>
            <p className="muted">{mine.length ? t.stats.noneFilteredReviewed : t.stats.noneReviewed}</p>
            {!mine.length && <a className="button primary" href="#/">{t.home.title}</a>}
          </section>
        )}
        {!!quality?.weak.errors && <WeakSpots weak={quality.weak} />}
        {results.openings.length > 0 && <Openings openings={results.openings} />}
      </div>
      {!!quality?.detailed && <Moves quality={quality} />}
    </>
  )
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

function ResultsCard({ results: { all, ...sides }, history, delayed, filtered, covered, children }: {
  results: Results
  history: ReturnType<typeof useHistory>
  /** Среди сайтов есть Chess.com, а он отдаёт новые партии не сразу */
  delayed: boolean
  filtered: boolean
  /** Все партии выбранного периода уже загружены */
  covered: boolean
  children: ReactNode
}) {
  const { t } = useI18n()
  const errorText = useErrorText()
  return (
    <section className="panel stats-card">
      <header>
        <h2>{t.stats.results}</h2>
        {all.games > 0 && <p className="muted figure">{children}</p>}
      </header>
      {all.score !== undefined && (
        <div>
          <div className="outcome-bar" aria-hidden="true">
            {OUTCOMES.map((o) => all[o] > 0 && <i key={o} className={o} style={{ flexGrow: all[o] }} />)}
          </div>
          <ul className="outcome-key">
            {OUTCOMES.map((o) => <li key={o}><i className={o} />{t.stats.outcomes[o](all[o])}</li>)}
          </ul>
        </div>
      )}
      {all.games > 0 && (
        <div className="scoreboard">
          {(['w', 'b'] as const).map((c) => {
            const { score, games } = sides[c]
            return (
              <div key={c} className={`side-tile ${c}`}>
                <span className="name">{t.stats.as[c]}</span>
                <strong>{score === undefined ? '–' : `${Math.round(score)}%`}</strong>
                <span>{t.stats.points}, {t.stats.games(games)}</span>
              </div>
            )
          })}
        </div>
      )}
      {history.error !== undefined && <p className="error" role="alert">{errorText(history.error)}</p>}
      {!all.games && !history.busy && (filtered || history.done) && <p className="muted">{filtered ? t.stats.noneFiltered : t.stats.empty}</p>}
      <p className="visually-hidden" role="status">{history.busy && t.stats.loading}</p>
      {filtered && !covered && !history.busy && history.error === undefined && <p className="muted">{t.stats.since(shortDate(history.since, t.locale))}</p>}
      <div className="row">
        <button className="button" disabled={history.busy} onClick={history.refresh}>{history.busy ? t.stats.loading : history.error === undefined ? t.stats.refresh : t.review.retry}</button>
        {!covered && history.error === undefined && <button className="button" disabled={history.busy} onClick={history.more}>{t.stats.more}</button>}
      </div>
      {delayed && <p className="muted">{history.late ? t.source.late(dayTime(history.late, t.locale)) : t.stats.delayed}</p>}
    </section>
  )
}

function RatingCard({ games }: { games: SiteGame[] }) {
  const { t } = useI18n()
  const pools = useMemo(() => ratingPools(games), [games])
  const [picked, setPicked] = useState('')
  const options = pools.map((p) => ({ value: `${p.site} ${p.speed}`, label: `${SITE_NAMES[p.site]}, ${t.speed[p.speed]}` }))
  const pool = pools[Math.max(0, options.findIndex((o) => o.value === picked))]
  if (!pool) return null
  const now = pool.games.at(-1)!.rating
  return (
    <section className="panel stats-card">
      <header>
        <h2>{t.stats.rating}</h2>
        <p><strong className="figure">{now}</strong> <span className="muted">{t.stats.ratingChange(now - pool.games[0].rating, pool.games.length)}</span></p>
      </header>
      {options.length > 1 ? <Select label={t.stats.ratingPool} value={`${pool.site} ${pool.speed}`} options={options} onChange={setPicked} /> : <p className="muted">{options[0].label}</p>}
      <RatingChart games={pool.games} />
    </section>
  )
}

function QualityCard({ quality, onOpen }: { quality: Quality; onOpen: Props['onOpen'] }) {
  const { t } = useI18n()
  const { games, bySide, phases, detailed } = quality
  const figures: [string, number | undefined][] = [
    [t.stats.as.w, bySide.w],
    [t.stats.as.b, bySide.b],
    ...(detailed ? PHASES.map((p): [string, number | undefined] => [t.phases[p], phases[p]]) : []),
  ]
  return (
    <section className="panel stats-card">
      <header>
        <h2>{t.review.accuracy}</h2>
        <p><strong className="figure">{quality.accuracy.toFixed(1)}</strong> <span className="muted">{t.stats.average}</span></p>
      </header>
      <p className="muted">{t.stats.reviewed(games.length)}</p>
      {games.length > 1 && <AccuracyChart games={games} onOpen={(id) => onOpen(`#/game/${id}`)} />}
      <dl className="stats-figures">
        {figures.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value?.toFixed(1) ?? '–'}</dd></div>)}
      </dl>
      {detailed < games.length && <p className="muted" role="status">{t.stats.partial(detailed, games.length)}</p>}
    </section>
  )
}

/** Из-за чего случаются ошибки. По нажатию — последние примеры, каждый открывает партию на этом ходу. */
function WeakSpots({ weak: { games, errors, reasons } }: { weak: Weak }) {
  const { t } = useI18n()
  const [opened, setOpened] = useState<Weakness | null>(null)
  const most = reasons[0].examples.length
  return (
    <section className="panel stats-card">
      <header>
        <h2>{t.stats.weak}</h2>
        <p className="muted">{t.stats.errors(errors)}</p>
      </header>
      <p className="muted">{t.stats.reviewed(games)}</p>
      <ul className="weak-spots">
        {reasons.map(({ reason, examples }) => (
          <li key={reason}>
            <button aria-expanded={opened === reason} onClick={() => setOpened(opened === reason ? null : reason)}>
              <span>{t.weaknesses[reason]}</span>
              <span className="muted figure">{Math.round((examples.length / errors) * 100)}%</span>
              <b className="figure">{examples.length}</b>
              <i style={{ width: `${(examples.length / most) * 100}%` }} />
            </button>
            {opened === reason && (
              <ul className="examples">
                <li><a className="link" href={`#/puzzles/${reason}`}>{t.puzzles.train}</a></li>
                {examples.slice(0, EXAMPLES).map((e) => (
                  <li key={`${e.id} ${e.ply}`}><a className="link" href={`#/game/${e.id}/${e.ply}`}>{t.stats.example(e.opponent || '?', Math.ceil(e.ply / 2))}</a> <span className="muted">{shortDate(e.at, t.locale)}</span></li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Moves({ quality: { counts, detailed } }: { quality: Quality }) {
  const { t } = useI18n()
  return (
    <section className="panel stats-card">
      <h2>{t.stats.moves}</h2>
      <p className="muted">{t.stats.reviewed(detailed)}</p>
      <table className="stats-table">
        <thead>
          <tr><td /><th scope="col">{t.stats.total}</th><th scope="col">{t.stats.perGame}</th></tr>
        </thead>
        <tbody>
          {CATEGORY_ORDER.map((c) => {
            const n = counts[c]
            return !!n && (
              <tr key={c}>
                <th scope="row"><span className="with-badge"><Badge category={c} />{t.categories[c]}</span></th>
                <td>{n}</td>
                <td>{(n / detailed).toFixed(n / detailed < 0.1 ? 2 : 1)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function Openings({ openings }: Pick<Results, 'openings'>) {
  const { t } = useI18n()
  const [limit, setLimit] = useState(OPENINGS)
  return (
    <section className="panel stats-card">
      <table className="stats-table">
        <thead>
          <tr><th scope="col"><h2>{t.stats.openings}</h2></th><th scope="col">{t.stats.gamesShort}</th><th scope="col">{t.stats.score}</th></tr>
        </thead>
        <tbody>
          {openings.slice(0, limit).map((o) => (
            <tr key={o.name}>
              <th scope="row"><a className="link" href={openingUrl(o.name)} title={t.openings.practice}>{t.opening(o.name)}</a></th>
              <td>{o.games}</td>
              <td>{o.score === undefined ? '–' : `${Math.round(o.score)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {openings.length > limit && <button className="button" onClick={() => setLimit(limit + OPENINGS * 2)}>{t.source.more}</button>}
    </section>
  )
}
