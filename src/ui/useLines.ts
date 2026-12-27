import { useMemo, useState } from 'react'
import { explain, type Fact } from '../chess/explain.ts'
import { isSettled, judgeLine } from '../chess/judge.ts'
import type { Category, Game, OpeningBook, Ply, PositionEval, Report, Verdict } from '../chess/types.ts'
import { deeper, useLiveEvals, type Search } from './useEngine.ts'
import { linePlies, playMove, removeLine, type Lines, type Variation } from './variation.ts'

interface Options {
  game: Game
  /** Оценки партии, пока анализ идёт — с пропусками */
  evals: (PositionEval | undefined)[]
  report?: Report
  book: OpeningBook
  /** Позиция партии, от которой пойдёт новая ветка */
  ply: number
  search: Search
  live: boolean
  initial?: Variation[]
  onChange?: (lines: Variation[]) => void
}

export interface ShownLine {
  anchor: number
  plies: Ply[]
  categories: (Category | undefined)[]
}

/** Ветки человека: что в них сыграно, что на доске и как движок оценивает каждый ход. */
export function useLines({ game, evals, report, book, ply, search, live, initial, onChange }: Options) {
  const [lines, setLines] = useState<Lines>({ all: initial ?? [], active: -1, index: 0 })
  const plies = useMemo(() => lines.all.map(linePlies), [lines.all])
  const active = lines.all[lines.active] as Variation | undefined
  const anchor = active?.anchor ?? ply
  const mainFen = anchor ? game.plies[anchor - 1].after : game.startFen
  const played = active ? plies[lines.active].slice(0, lines.index) : []
  const move = played.at(-1)
  const fen = move?.after ?? mainFen

  const path = move ? [...(isSettled(evals[anchor]) ? [] : [mainFen]), ...played.map((p) => p.after)] : []
  const known = useLiveEvals(search, live ? fen : null, path)
  const evaluation = move ? known.get(fen) : deeper(evals[anchor], live ? known.get(fen) : undefined)

  const judged = useMemo(
    () => lines.all.map((v, i) => judgeLine(game, v.anchor, plies[i], (at, k) => (k === v.anchor && evals[k]) || known.get(at), report, book)),
    [lines.all, plies, game, evals, known, report, book],
  )
  const shown: ShownLine[] = lines.all.map((v, i) => ({
    anchor: v.anchor,
    plies: plies[i],
    categories: plies[i].map((_, k) => judged[i].verdicts[v.anchor + k]?.category),
  }))

  const at = anchor + lines.index - 1
  const own = move ? judged[lines.active] : undefined
  const verdict: Verdict | undefined = own?.verdicts[at]
  const facts: Fact[] = own && verdict ? explain(own, own.evals, own, at) : []

  const update = (next: Lines) => {
    setLines(next)
    if (next.all !== lines.all) onChange?.(next.all)
  }

  return {
    shown,
    active: move ? lines.active : -1,
    index: lines.index,
    anchor,
    length: active ? plies[lines.active].length : 0,
    /** Ход ветки, который сейчас на доске */
    move,
    fen,
    evaluation,
    verdict,
    facts,
    play: (...moves: string[]) => update(moves.reduce((state, uci) => playMove(state, { anchor: ply, fen: mainFen }, uci), lines)),
    /** Открыть готовую ветку, например лучший вариант движка */
    show: (v: Variation, index: number) => {
      const next = v.moves.reduce((state, uci) => playMove(state, v, uci), { ...lines, active: -1, index: 0 })
      update({ ...next, index })
    },
    open: (i: number, index: number) => setLines({ ...lines, active: i, index }),
    leave: () => setLines({ ...lines, active: -1, index: 0 }),
    remove: (i: number) => update(removeLine(lines, i)),
  }
}
