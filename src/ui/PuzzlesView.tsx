import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from 'react'
import { openFromAccount, useAccount } from '../account/account.ts'
import { explain } from '../chess/explain.ts'
import { parseUci } from '../chess/notation.ts'
import { parseGame } from '../chess/pgn.ts'
import { buildReport } from '../chess/report.ts'
import { isDue } from '../chess/training.ts'
import type { Game, OpeningBook, PositionEval, Report } from '../chess/types.ts'
import { WEAKNESSES, type Weakness } from '../chess/weakness.ts'
import { useI18n } from '../i18n/context.ts'
import { getGame, listGames, subscribeGames, type StoredReview } from '../store/library.ts'
import { listProfiles, subscribeProfiles } from '../store/profiles.ts'
import { ownSide, puzzlesOf, sessionOf, type Puzzle } from '../store/puzzles.ts'
import { listMarks, markLine, subscribeMarks } from '../store/training.ts'
import { Badge } from './Badge.tsx'
import { Board } from './Board.tsx'
import { useDrawings } from './drawing.ts'
import { moveLabel, shortDate } from './format.ts'
import { SolvePanel } from './SolvePanel.tsx'
import { useDetails } from './useDetails.ts'
import { useEngine } from './useEngine.ts'
import { useKeys } from './useKeys.ts'
import { useSolve } from './useSolve.ts'

const TODAY = 'today'
const isReason = (what: string | undefined): what is Weakness => WEAKNESSES.includes(what as Weakness)

function usePuzzles(book: OpeningBook): Puzzle[] {
  const saved = useSyncExternalStore(subscribeGames, listGames)
  const profiles = useSyncExternalStore(subscribeProfiles, listProfiles)
  const names = useMemo(() => Object.values(profiles), [profiles])
  const mine = useMemo(() => saved.filter((g) => g.accuracy && ownSide(g, names)), [saved, names])
  useDetails(mine, book, true)
  return useMemo(() => puzzlesOf(mine, names), [mine, names])
}

/** what: «today» или причина ошибки. Без неё показываем, сколько чего накопилось. */
export function PuzzlesView({ what, book }: { what?: string; book: OpeningBook }) {
  const all = usePuzzles(book)
  if (what === TODAY || isReason(what)) return <Session puzzles={isReason(what) ? all.filter((p) => p.reason === what) : all} book={book} />
  return <Overview puzzles={all} />
}

function Overview({ puzzles }: { puzzles: Puzzle[] }) {
  const { t } = useI18n()
  const marks = useSyncExternalStore(subscribeMarks, listMarks)
  const [now] = useState(Date.now)
  const today = sessionOf(puzzles, marks, now).length
  const groups = WEAKNESSES.map((reason) => ({ reason, own: puzzles.filter((p) => p.reason === reason) }))
    .filter(({ own }) => own.length).sort((a, b) => b.own.length - a.own.length)

  return (
    <main className="puzzles">
      <header>
        <h1>{t.puzzles.title}</h1>
        <p className="muted">{t.puzzles.how}</p>
      </header>
      {!puzzles.length ? (
        <section className="panel due">
          <p>{t.puzzles.empty}</p>
          <a className="button primary" href="#/profile">{t.puzzles.toProfile}</a>
        </section>
      ) : (
        <>
          <section className="panel due">
            <p>{today ? t.puzzles.today(today) : t.puzzles.nothing}</p>
            {today > 0 && <a className="button primary" href={`#/puzzles/${TODAY}`}>{t.puzzles.start}</a>}
          </section>
          <section className="panel">
            <h2>{t.puzzles.byReason}</h2>
            <ul className="variations">
              {groups.map(({ reason, own }) => {
                const due = own.filter((p) => isDue(marks[p.id], now)).length
                return (
                  <li key={reason}>
                    <a href={`#/puzzles/${reason}`}>
                      <span>{t.weaknesses[reason]}</span>
                      {due > 0 && <span className="due-count">{t.openings.dueShort(due)}</span>}
                      <span className="muted figure">{t.puzzles.solved(own.filter((p) => marks[p.id]?.level).length, own.length)}</span>
                    </a>
                  </li>
                )
              })}
            </ul>
          </section>
        </>
      )}
    </main>
  )
}

interface Loaded {
  game: Game
  evals: PositionEval[]
  report: Report
}

/** Разбор партии из браузера или аккаунта. onMissing — взять его негде. */
function useReview(id: string | undefined, book: OpeningBook, onMissing: (id: string) => void): Loaded | undefined {
  const { status } = useAccount()
  const [found, setFound] = useState<{ id: string; review: Loaded }>()
  const missing = useEffectEvent(onMissing)
  useEffect(() => {
    if (!id) return
    let left = false
    const load = async () => {
      let review: StoredReview | undefined = getGame(id)?.review
      if (!review?.evals && status === 'loading') return
      if (!review?.evals && status === 'in') review = (await openFromAccount(id).catch(() => null))?.review
      if (left) return
      if (!review?.evals) return missing(id)
      const game = parseGame(review.pgn)
      setFound({ id, review: { game, evals: review.evals, report: buildReport(game, review.evals, book) } })
    }
    void load()
    return () => { left = true }
  }, [id, status, book])
  return found?.id === id ? found?.review : undefined
}

/** Несколько задач подряд. Список собирается один раз: решённые не должны исчезать из-под рук. */
function Session({ puzzles, book }: { puzzles: Puzzle[]; book: OpeningBook }) {
  const { t } = useI18n()
  const [queue, setQueue] = useState(() => sessionOf(puzzles, listMarks(), Date.now()))
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<boolean[]>([])
  /** Что можно решать после этой серии */
  const [more, setMore] = useState<Puzzle[]>([])
  // Разбор удалили или до аккаунта не достучаться: такие партии пропускаем.
  const [missing, setMissing] = useState<ReadonlySet<string>>(() => new Set())
  const at = queue.findIndex((p, i) => i >= index && !missing.has(p.game))
  const puzzle = queue[at] as Puzzle | undefined
  const review = useReview(puzzle?.game, book, (id) => setMissing((all) => new Set(all).add(id)))
  const ply = puzzle && review?.game.plies[puzzle.ply - 1]
  const best = puzzle && review?.report.verdicts[puzzle.ply - 1]?.best
  const search = useEngine()
  const drawOn = useDrawings()
  const solve = useSolve(ply && best ? { ply, best, score: review!.evals[puzzle.ply - 1].lines[0].score } : undefined, search, (clean) => {
    markLine(puzzle!.id, clean)
    setResults([...results, clean])
  })

  const next = () => {
    solve.clear()
    setIndex(at + 1)
    setMore(sessionOf(puzzles, listMarks(), Date.now()))
  }
  useKeys((e) => {
    if (e.key !== 'Enter' || !solve.solved || (e.target as HTMLElement).closest('button, a')) return
    e.preventDefault()
    next()
  })

  if (!puzzle) {
    return (
      <main className="missing">
        <p role="status">{results.length ? t.openings.done(results.filter(Boolean).length, results.length) : queue.length ? t.puzzles.failed : t.puzzles.nothing}</p>
        <div className="row">
          {results.length > 0 && more.length > 0 && (
            <button className="button primary" onClick={() => { setQueue(more); setIndex(0); setResults([]) }}>{t.puzzles.more}</button>
          )}
          <a className="button" href="#/puzzles">{t.puzzles.back}</a>
        </div>
      </main>
    )
  }
  if (!review || !ply || !best) return <main className="missing"><p className="muted" role="status">{t.account.loadingGame}</p></main>

  const { game, evals, report } = review
  const played = puzzle.ply - 1
  const { move, status } = solve
  const shown = move && status !== 'wrong' ? move : null
  const fen = shown ? shown.fen : ply.before
  const { category } = report.verdicts[played]

  return (
    <main className="review trainer">
      <section className="stage">
        <div className="stage-board">
          <Board fen={fen} orientation={puzzle.side} lastMove={shown ? parseUci(shown.uci) : game.plies[played - 1]}
            highlight={solve.hinted && !move ? best.slice(0, 2) : undefined}
            onMove={status === 'try' || status === 'wrong' ? solve.attempt : undefined} {...drawOn(fen)} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-body drill">
          <a className="link" href="#/puzzles">{t.puzzles.back}</a>
          <SolvePanel solve={solve} ply={ply} best={best} count={t.practice.counter(at + 1, queue.length)} onNext={next} />
          {solve.solved && (
            <div className="puzzle-story">
              <p className="note-title"><Badge category={category} /><strong>{moveLabel(ply)}</strong> {t.categories[category]}</p>
              <p>{explain(game, evals, report, played).map(t.fact).join(' ')}</p>
              <p className="muted">{[puzzle.opponent, shortDate(puzzle.at, t.locale)].filter(Boolean).join(', ')}</p>
              <a className="link" href={`#/game/${puzzle.game}/${puzzle.ply}`}>{t.puzzles.open}</a>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}
