import { useState } from 'react'
import { DEFAULT_POSITION, Chess, type Square } from 'chess.js'
import { figurine } from '../chess/notation.ts'
import type { Mark, Repertoire, TrainingLine } from '../chess/training.ts'
import type { OpeningBook } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { Board, type Arrow } from './Board.tsx'
import { Controls } from './Controls.tsx'
import { useDrawings } from './drawing.ts'
import { fromToday } from './format.ts'
import { useKeys } from './useKeys.ts'
import { useTrainer } from './useTrainer.ts'

interface Props {
  lines: TrainingLine[]
  all: Repertoire
  book: OpeningBook
  back: string
  backLabel: string
}

/** Тренировка: варианты по очереди, каждый сначала по стрелкам, потом по памяти. */
export function Drill({ lines, all, book, back, backLabel }: Props) {
  const { t } = useI18n()
  const trainer = useTrainer(lines, all, book)
  const { run, over, mine, left, results } = trainer
  /** Какой ход рассматривают. null — последний сделанный */
  const [view, setView] = useState<number | null>(null)
  const [flipped, setFlipped] = useState(false)
  const drawOn = useDrawings()

  const act = (action: () => void) => () => {
    setView(null)
    action()
  }
  // Главная кнопка: она же срабатывает по Enter.
  const primary = !run ? (results.length ? { label: t.openings.again, run: act(trainer.restart) } : null)
    : !over ? null
    : run.learning ? { label: t.openings.recall, run: act(trainer.recall) }
    : !run.clean ? { label: t.openings.again, run: act(trainer.recall) }
    : { label: left > 1 ? t.openings.next : t.openings.finish, run: act(trainer.next) }
  useKeys((e) => {
    if (e.key !== 'Enter' || !primary || (e.target as HTMLElement).closest('button, a')) return
    e.preventDefault()
    primary.run()
  })

  if (!run) {
    return (
      <main className="missing">
        <p role="status">{results.length ? t.openings.done(results.filter(Boolean).length, results.length) : t.openings.nothingDue}</p>
        <div className="row">
          {primary && <button className="button primary" onClick={primary.run}>{primary.label}</button>}
          <a className={primary ? 'button' : 'button primary'} href={back}>{backLabel}</a>
        </div>
      </main>
    )
  }

  const { plies, step, line, help, note } = run
  const at = view ?? step
  const fen = at ? plies[at - 1].after : DEFAULT_POSITION
  const live = at === step
  const next = live && mine ? plies[step] : undefined
  const arrows: Arrow[] = next && (trainer.shown || help === 'move') ? [{ from: next.from, to: next.to, kind: 'better' }] : []
  const orientation = (line.side === 'w') !== flipped ? 'w' : 'b'
  const go = (to: number) => setView(to >= step ? null : Math.max(0, to))

  const task = !over ? (trainer.shown ? t.openings.follow : t.openings.yourMove)
    : run.learning ? t.openings.seen
    : run.clean ? t.openings.clean(fromToday((run.mark as Mark).due, t.locale))
    : t.openings.slipped
  const message = note ? (note.k === 'other' ? t.openings.other(figurine(note.san), note.name && t.opening(note.name))
      : run.learning ? t.openings.wrongShown(figurine(note.san)) : t.openings.wrong(figurine(note.san)))
    : help === 'piece' && next ? t.practice.hinted(new Chess(next.before).get(next.from as Square)!.type) : ''

  return (
    <main className="review trainer">
      <section className="stage">
        <div className="stage-board">
          <Board fen={fen} orientation={orientation} lastMove={at ? plies[at - 1] : undefined} arrows={arrows}
            highlight={next && help === 'piece' ? next.from : undefined} onMove={next ? trainer.play : undefined} {...drawOn(fen)} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-body drill">
          <a className="link" href={back}>{backLabel}</a>
          <h1 className="panel-title">{t.opening(line.name)}</h1>
          <p className="practice-count">{t.openings.left(left)}</p>
          <p className="practice-task" role="status">{task}</p>
          <p className={`practice-message ${note?.k === 'wrong' ? 'wrong' : ''}`} role="status">{message}</p>
          <div className="row">
            {primary && <button className="button primary" onClick={primary.run}>{primary.label}</button>}
            {over && !run.learning && !run.clean && <button className="button" onClick={act(trainer.next)}>{left > 1 ? t.openings.next : t.openings.finish}</button>}
            {over && !run.learning && <a className="button" href={`#/position/${encodeURIComponent(fen)}/${line.side}`}>{t.openings.analyze}</a>}
            {!over && run.learning && <button className="button" onClick={act(trainer.recall)}>{t.openings.skip}</button>}
            {!over && !run.learning && (
              <>
                <button className="button" disabled={!!help} onClick={() => trainer.assist('piece')}>{t.practice.hint}</button>
                <button className="button" disabled={help === 'move'} onClick={() => trainer.assist('move')}>{t.practice.show}</button>
              </>
            )}
          </div>
          <p className="line-moves">
            {plies.slice(0, step).map((p, i) => (
              <button key={i} aria-current={i + 1 === at ? 'step' : undefined} onClick={() => go(i + 1)}>
                {p.color === 'w' && <i>{p.moveNumber}.</i>}{figurine(p.san)}
              </button>
            ))}
          </p>
        </div>
        <Controls nav={{
          first: () => go(0),
          prev: () => go(at - 1),
          next: () => go(at + 1),
          last: () => go(step),
          flip: () => setFlipped(!flipped),
        }} />
      </section>
    </main>
  )
}
