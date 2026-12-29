import { useEffect, useMemo, useRef, useState } from 'react'
import { figurine } from '../chess/notation.ts'
import { playedFrom, playedPgn, takeBack } from '../chess/play.ts'
import type { Color } from '../chess/types.ts'
import { createEngine } from '../engine/browser.ts'
import { LEVELS, type Level } from '../engine/levels.ts'
import type { Engine } from '../engine/uci.ts'
import { useI18n } from '../i18n/context.ts'
import { read, write } from '../store/storage.ts'
import { Board } from './Board.tsx'
import { Controls } from './Controls.tsx'
import { useDrawings } from './drawing.ts'
import { Segmented } from './Segmented.tsx'
import { Select } from './Select.tsx'

interface Props {
  fen: string
  side: Color
  onReview: (pgn: string, side: Color) => void
}

/** Слишком быстрый ответ не успеваешь заметить */
const PAUSE = 450
const NAMES = Object.keys(LEVELS) as Level[]

/** Партия с движком от любой позиции. Оценок здесь нет: они подсказывали бы ходы. */
export function PlayView({ fen: start, side: first, onReview }: Props) {
  const { t } = useI18n()
  const [side, setSide] = useState(first)
  const [level, setLevelState] = useState<Level>(() => {
    const saved = read<Level>('level')
    return saved && NAMES.includes(saved) ? saved : 'medium'
  })
  const [moves, setMoves] = useState<string[]>([])
  /** Какой ход рассматривают. null — последний */
  const [view, setView] = useState<number | null>(null)
  const [flipped, setFlipped] = useState(false)
  const [failed, setFailed] = useState(false)
  const engine = useRef<Engine | null>(null)
  const drawOn = useDrawings()

  const { plies, fen, turn, end } = useMemo(() => playedFrom(start, moves), [start, moves])
  const thinking = !end && turn !== side && !failed

  useEffect(() => () => {
    engine.current?.close()
    engine.current = null
  }, [])

  useEffect(() => {
    if (!thinking) return
    const abort = new AbortController()
    const { signal } = abort
    engine.current ??= createEngine()
    const pause = new Promise((resolve) => setTimeout(resolve, PAUSE))
    Promise.all([engine.current.play(fen, LEVELS[level], signal), pause]).then(
      ([uci]) => { if (!signal.aborted) setMoves((all) => [...all, uci]) },
      (e: unknown) => {
        if (signal.aborted) return
        console.error(e)
        engine.current?.close()
        engine.current = null
        setFailed(true)
      },
    )
    return () => abort.abort()
  }, [thinking, fen, level])

  const setLevel = (next: Level) => {
    setLevelState(next)
    write('level', next)
  }
  const restart = (next = side) => {
    setSide(next)
    setMoves([])
    setView(null)
    setFailed(false)
  }

  const at = view ?? plies.length
  const live = at === plies.length
  const shown = at ? plies[at - 1].after : start
  const go = (to: number) => setView(to >= plies.length ? null : Math.max(0, to))
  // Свой ход уже сделан хотя бы один: есть что отменять.
  const canUndo = plies.some((p) => p.color === side)

  const status = failed ? t.review.failed
    : end === 'checkmate' ? (turn === side ? t.play.lost : t.play.won)
    : end ? (end === 'stalemate' ? t.position.over.stalemate : t.position.over.draw)
    : thinking ? t.play.thinking : t.openings.yourMove

  return (
    <main className="review trainer">
      <section className="stage">
        <div className="stage-board">
          <Board fen={shown} orientation={(side === 'w') !== flipped ? 'w' : 'b'} lastMove={at ? plies[at - 1] : undefined}
            onMove={live && !end && turn === side ? (uci) => setMoves([...moves, uci]) : undefined} {...drawOn(shown)} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-body drill">
          <h1 className="panel-title">{t.play.title}</h1>
          <p className="practice-task" role="status">{status}</p>
          <div className="row">
            <Segmented label={t.openings.playAs} value={side} onChange={restart} options={[{ value: 'w', label: t.side.w }, { value: 'b', label: t.side.b }]} />
            <Select label={t.play.level} value={level} onChange={setLevel} options={NAMES.map((value) => ({ value, label: t.play.levels[value] }))} />
          </div>
          <div className="row">
            {failed && <button className="button primary" onClick={() => setFailed(false)}>{t.review.retry}</button>}
            <button className={end ? 'button primary' : 'button'} disabled={!plies.length} onClick={() => onReview(playedPgn(start, moves, { w: side === 'w' ? t.play.you : 'Stockfish', b: side === 'b' ? t.play.you : 'Stockfish' }), side)}>{t.play.review}</button>
            <button className="button" disabled={!canUndo} onClick={() => { setMoves(takeBack(moves, start, side)); setView(null) }}>{t.play.undo}</button>
            <button className="button" disabled={!plies.length} onClick={() => restart()}>{t.practice.again}</button>
          </div>
          <p className="line-moves">
            {plies.map((p, i) => (
              <button key={i} aria-current={i + 1 === at ? 'step' : undefined} onClick={() => go(i + 1)}>
                {(p.color === 'w' || !i) && <i>{p.moveNumber}{p.color === 'w' ? '.' : '…'}</i>}{figurine(p.san)}
              </button>
            ))}
          </p>
        </div>
        <Controls nav={{
          first: () => go(0),
          prev: () => go(at - 1),
          next: () => go(at + 1),
          last: () => setView(null),
          flip: () => setFlipped(!flipped),
        }} />
      </section>
    </main>
  )
}
