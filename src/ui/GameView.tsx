import { useEffect, useMemo, useState } from 'react'
import { ERRORS, IMPROVABLE } from '../chess/categories.ts'
import { explain } from '../chess/explain.ts'
import { annotatedPgn } from '../chess/export.ts'
import { figurine, parseUci, sanOf } from '../chess/notation.ts'
import { bookPlies, buildReport, classify, terminalEval } from '../chess/report.ts'
import type { Category, Color, Game, OpeningBook, PositionEval, Report } from '../chess/types.ts'
import { STRENGTHS, analyzeGame, type Strength } from '../engine/analyze.ts'
import { createEngine, poolSize } from '../engine/browser.ts'
import { useI18n } from '../i18n/context.ts'
import { Badge } from './Badge.tsx'
import { Board, type Arrow } from './Board.tsx'
import { Branch } from './Branch.tsx'
import { Controls } from './Controls.tsx'
import { downloadPgn } from './download.ts'
import { useDrawings, type Drawings } from './drawing.ts'
import { EngineLines } from './EngineLines.tsx'
import { EvalBar } from './EvalBar.tsx'
import { clock, moveLabel, playUrl } from './format.ts'
import { MoveList } from './MoveList.tsx'
import { PracticePanel } from './PracticePanel.tsx'
import { ReportPanel } from './Report.tsx'
import { ShareButton } from './ShareButton.tsx'
import { Strip } from './Strip.tsx'
import { useEngine } from './useEngine.ts'
import { useLines } from './useLines.ts'
import { usePractice } from './usePractice.ts'
import type { Variation } from './variation.ts'

interface Props {
  game: Game
  book: OpeningBook
  evals?: PositionEval[]
  strength: Strength
  side?: Color
  /** Разбор открыли по чужой ссылке: говорить «вы» не о ком */
  foreign?: boolean
  /** С какого хода показать партию */
  start?: number
  lines?: Variation[]
  onLines?: (lines: Variation[]) => void
  drawings?: Drawings
  onDrawings?: (drawings: Drawings) => void
  onDone?: (evals: PositionEval[], report: Report) => void
  onDeeper?: () => void
  onCancel: () => void
}

type Tab = 'report' | 'moves' | 'practice'

export function GameView({ game, book, evals: ready, strength, side, foreign, start = 0, lines: savedLines, onLines, drawings, onDrawings, onDone, onDeeper, onCancel }: Props) {
  const { t } = useI18n()
  const [partial, setPartial] = useState<(PositionEval | undefined)[]>([])
  const [evals, setEvals] = useState<PositionEval[] | null>(ready ?? null)
  const [failed, setFailed] = useState(false)
  const [run, setRun] = useState(0)
  const [ply, setPly] = useState(() => Math.max(0, Math.min(game.plies.length, start)))
  const [orientation, setOrientation] = useState<Color>(side ?? 'w')
  const [tab, setTab] = useState<Tab>(start ? 'moves' : 'report')
  const [engineOn, setEngineOn] = useState(true)
  const search = useEngine()
  const drawOn = useDrawings(drawings, onDrawings)
  // Пометки к партии в упражнении подсказали бы ответ, поэтому там рисунки свои
  const drawInPractice = useDrawings()

  useEffect(() => {
    if (evals) return
    const abort = new AbortController()
    analyzeGame(game, {
      createEngine,
      workers: poolSize(),
      limits: STRENGTHS[strength] ?? STRENGTHS.normal,
      signal: abort.signal,
      onProgress: setPartial,
    }).then(
      (result) => {
        if (abort.signal.aborted) return
        setEvals(result)
        onDone?.(result, buildReport(game, result, book))
      },
      (error) => {
        if (abort.signal.aborted) return
        console.error(error)
        setFailed(true)
      },
    )
    return () => abort.abort()
    // onDone меняется при каждом рендере родителя, перезапускать из-за него анализ нельзя
    // oxlint-disable-next-line react/exhaustive-deps
  }, [game, book, strength, evals, run])

  const report = useMemo(() => (evals ? buildReport(game, evals, book) : undefined), [game, evals, book])
  const practice = usePractice(game, evals, report, search)
  const practicing = tab === 'practice' && !!practice.ply

  const names = {
    w: game.white || t.side.w,
    b: game.black || t.side.b,
  }

  const known = evals ?? partial
  const lines = useLines({ game, evals: known, report, book, ply, search, live: engineOn && tab === 'moves', initial: savedLines, onChange: onLines })
  const own = lines.move
  const { fen, evaluation: current } = lines
  const over = useMemo(() => !!terminalEval(fen), [fen])

  const go = (to: number) => {
    lines.leave()
    setPly(Math.max(0, Math.min(game.plies.length, to)))
    setTab('moves')
  }

  const openLine = (i: number, index: number) => {
    lines.open(i, index)
    setPly(lines.shown[i].anchor)
    setTab('moves')
  }

  /** Показывает ходы от позиции партии. Пока они повторяют партию, идём по ней, а ветка начинается с первого отличия. */
  const branch = (from: number, moves: string[], index: number) => {
    const differs = moves.findIndex((uci, i) => game.plies[from + i]?.uci !== uci)
    if (differs < 0 || index <= differs) return go(from + index)
    const anchor = from + differs
    lines.show({ anchor, fen: anchor ? game.plies[anchor - 1].after : game.startFen, moves: moves.slice(differs) }, index - differs)
    setPly(anchor)
    setTab('moves')
  }

  const play = (...moves: string[]) => (own ? lines.play(...moves) : branch(ply, moves, moves.length))

  const jumpTo = (test: (i: number) => boolean, step: 1 | -1 = 1) => {
    const n = game.plies.length
    for (let k = 1; k <= n; k++) {
      const i = (((ply - 1 + k * step) % n) + n) % n
      if (test(i)) return go(i + 1)
    }
  }
  const isError = (i: number) => !!report && ERRORS.has(report.verdicts[i].category)

  const hasErrors = game.plies.some((_, i) => isError(i))

  const nav = {
    first: () => go(0),
    prev: () => (!own ? go(ply - 1) : lines.index > 1 ? openLine(lines.active, lines.index - 1) : go(ply)),
    next: () => (!own ? go(ply + 1) : lines.index < lines.length && openLine(lines.active, lines.index + 1)),
    last: () => (own ? openLine(lines.active, lines.length) : go(game.plies.length)),
    flip: () => setOrientation(orientation === 'w' ? 'b' : 'w'),
    prevError: () => jumpTo(isError, -1),
    nextError: () => jumpTo(isError),
  }

  // Пока партия считается, вердикт виден сразу, как только готовы позиции до и после хода.
  const main = useMemo(() => {
    if (!ply) return undefined
    if (report) return report.verdicts[ply - 1]
    if (!partial[ply - 1] || !partial[ply]) return undefined
    return classify(game.plies, ply - 1, partial as PositionEval[], [], bookPlies(game.plies, book).ply)
  }, [game, book, ply, report, partial])
  const shownMove = own ?? (ply ? game.plies[ply - 1] : undefined)
  const verdict = own ? lines.verdict : main
  const facts = own ? lines.facts : main && ply ? explain(game, known as PositionEval[], report ?? { verdicts: Object.assign([], { [ply - 1]: main }) }, ply - 1) : []
  const weak = verdict && IMPROVABLE.has(verdict.category)
  const arrows: Arrow[] = []
  if (weak && verdict.best) arrows.push({ ...parseUci(verdict.best), kind: 'better' })
  else if (engineOn && current?.lines[0].pv[0]) arrows.push({ ...parseUci(current.lines[0].pv[0]), kind: 'engine' })

  /** Лучший ход движка вместо показанного, отдельной веткой. */
  const showBetter = () => {
    if (!shownMove || !verdict?.best) return
    const at = own ? lines.anchor : ply - 1
    const before = own ? lines.shown[lines.active].plies.slice(0, lines.index - 1).map((p) => p.uci) : []
    const pv = own ? [verdict.best] : (known[ply - 1]?.lines[0].pv ?? [verdict.best])
    branch(at, [...before, ...pv], before.length + 1)
  }

  const branches = (index: number) => lines.shown.map((line, i) => line.anchor === index && (
    <Branch key={i} line={line} index={i === lines.active ? lines.index : 0} onOpen={(k) => openLine(i, k)} onRemove={() => lines.remove(i)} />
  ))

  const boardFen = practicing ? (practice.move && practice.status !== 'wrong' ? practice.move.fen : practice.ply!.before) : fen
  const previous = practicing ? game.plies[practice.queue[practice.index] - 1] : undefined

  const selectTab = (next: Tab) => {
    setTab(next)
    if (next === 'practice') setOrientation(practice.side)
  }

  const player = (color: Color) => {
    const last = game.plies.slice(0, ply).findLast((p) => p.color === color)
    const elo = color === 'w' ? game.whiteElo : game.blackElo
    const won = game.result === (color === 'w' ? '1-0' : '0-1')
    return (
      <div className="player">
        <span className={`swatch ${color}`} />
        <b>{names[color]}</b>
        {elo && <span className="elo">{elo}</span>}
        {won && <span className="won">1</span>}
        {game.result === '1/2-1/2' && <span className="won">½</span>}
        {last?.clock !== undefined && <time className={`side-tile ${color}`}>{clock(last.clock)}</time>}
      </div>
    )
  }
  const far: Color = orientation === 'w' ? 'b' : 'w'
  const done = partial.filter(Boolean).length

  return (
    <main className="review">
      <section className="stage">
        <EvalBar score={practicing ? undefined : current?.lines[0].score} orientation={orientation} />
        <div className="stage-board">
          {player(far)}
          {practicing ? (
            <Board fen={boardFen} orientation={orientation}
              lastMove={practice.move && practice.status !== 'wrong' ? parseUci(practice.move.uci) : previous}
              highlight={practice.hinted && !practice.move ? practice.best?.slice(0, 2) : undefined}
              onMove={practice.status === 'try' || practice.status === 'wrong' ? practice.attempt : undefined} {...drawInPractice(boardFen)} />
          ) : (
            <Board fen={boardFen} orientation={orientation} lastMove={shownMove} arrows={arrows} onMove={play} {...drawOn(boardFen)}
              mark={verdict && shownMove ? { square: shownMove.to, category: verdict.category } : undefined} />
          )}
          {player(orientation)}
        </div>
      </section>

      <section className="panel">
        <div className="tabs" role="tablist">
          {(['report', 'moves', 'practice'] as const).map((name) => (
            <button key={name} role="tab" aria-selected={tab === name} disabled={name === 'practice' && !report}
              onMouseDown={(e) => e.preventDefault()} onClick={() => selectTab(name)}>
              {t.review[name]}{name === 'report' && !report && !failed && <span className="tab-progress">{Math.floor((done / (game.plies.length + 1)) * 100)}%</span>}
            </button>
          ))}
        </div>
        <div className="panel-body">
          {tab === 'report' && report && (
            <ReportPanel game={game} report={report} names={names} side={foreign ? undefined : side} onShow={go}
              share={<ShareButton game={game} evals={evals!} side={orientation} />} onDeeper={strength === 'deep' ? undefined : onDeeper}
              onDownload={() => downloadPgn([`${names.w} – ${names.b}`, game.date?.replaceAll('.??', '')].filter(Boolean).join(', '), annotatedPgn(game, evals!, report, lines.shown))}
              onJump={(category: Category, color: Color) => jumpTo((i) => report.verdicts[i].category === category && game.plies[i].color === color)} />
          )}
          {tab === 'report' && !report && (
            <div className="progress">
              {failed ? (
                <>
                  <p role="alert">{t.review.failed}</p>
                  <button className="button primary" onClick={() => { setFailed(false); setPartial([]); setRun(run + 1) }}>{t.review.retry}</button>
                </>
              ) : (
                <>
                  <progress max={game.plies.length + 1} value={done} aria-label={t.review.report} />
                  <p role="status">{t.review.progress(done, game.plies.length + 1)}</p>
                  <p className="muted">{t.review.meanwhile}</p>
                  <button className="button" onClick={onCancel}>{t.review.cancel}</button>
                </>
              )}
            </div>
          )}
          {tab === 'practice' && <PracticePanel practice={{ ...practice, setSide: (s) => { practice.setSide(s); setOrientation(s) } }} />}
          {tab === 'moves' && (
            <div className="moves-tab">
              <div className="note">
                {shownMove ? (
                  <>
                    <p className="note-title">
                      {verdict && <Badge category={verdict.category} />}
                      <strong>{moveLabel(shownMove)}</strong> {verdict ? t.categories[verdict.category] : ''}
                      {own && lines.index === 1 && game.plies[lines.anchor] && <span className="instead">{t.review.instead(moveLabel(game.plies[lines.anchor]))}</span>}
                    </p>
                    <p>{verdict ? facts.map(t.fact).join(' ') : own && !engineOn ? t.review.engineOff : t.practice.checking}
                      {!own && verdict?.category === 'book' && report?.opening && ` ${t.opening(report.opening.name)}, ${report.opening.eco}.`}</p>
                    <p className="note-links">
                      {weak && verdict.best && <button className="link" onClick={showBetter}>{t.review.showLine}: {figurine(sanOf(shownMove.before, verdict.best))}</button>}
                      {own && <button className="link" onClick={() => go(ply)}>{t.review.back}</button>}
                      {!over && <a className="link" href={playUrl(fen, side ?? orientation)}>{t.play.open}</a>}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="note-title">{t.review.start}</p>
                    <p>{t.review.tryMove}</p>
                  </>
                )}
              </div>
              <EngineLines fen={fen} evaluation={current} rows={2} on={engineOn} onToggle={setEngineOn} onPlay={(moves) => play(...moves)} />
              <MoveList game={game} report={report} ply={own ? -1 : ply} onSelect={go} branches={branches} />
            </div>
          )}
        </div>
        {tab === 'report' && report && (
          <div className="panel-action">
            <button className="button primary" onClick={() => (hasErrors ? jumpTo(isError) : go(1))}>{hasErrors ? t.review.fix : t.review.look}</button>
          </div>
        )}
        <Controls nav={nav} disabled={practicing} noErrors={!hasErrors} />
      </section>

      <Strip game={game} evals={known} report={report} ply={practicing ? practice.queue[practice.index] : ply} onSelect={go} />
    </main>
  )
}
