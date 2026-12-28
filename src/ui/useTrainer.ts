import { useEffect, useState } from 'react'
import { Chess } from 'chess.js'
import { describeLine } from '../chess/notation.ts'
import { openingKey } from '../chess/report.ts'
import { newMoves, queueOf, type Mark, type Repertoire, type TrainingLine } from '../chess/training.ts'
import type { OpeningBook, Ply } from '../chess/types.ts'
import { listMarks, markLine } from '../store/training.ts'

/** Соперник отвечает не мгновенно, иначе его ход не успеваешь заметить */
const REPLY = 450

export type Note =
  | { k: 'wrong'; san: string }
  /** Ход из теории, но не из этого варианта. Ошибкой не считаем */
  | { k: 'other'; san: string; name?: string }

interface Run {
  line: TrainingLine
  plies: Ply[]
  /** Ходы, которые показываем стрелкой */
  fresh: Set<number>
  /** Знакомимся с вариантом. Дальше его играют по памяти */
  learning: boolean
  /** Сколько ходов уже на доске */
  step: number
  clean: boolean
  help?: 'piece' | 'move'
  note?: Note
  /** Появляется, когда вариант сыгран по памяти */
  mark?: Mark
}

function playOut(moves: string[]): Ply[] {
  const chess = new Chess()
  return moves.map((san) => {
    const moveNumber = chess.moveNumber()
    const m = chess.move(san)
    return { color: m.color, moveNumber, san: m.san, uci: m.from + m.to + (m.promotion ?? ''), from: m.from, to: m.to, before: m.before, after: m.after, captured: m.captured }
  })
}

function begin(line: TrainingLine | undefined, learning = true): Run | null {
  if (!line) return null
  const fresh = newMoves(line, listMarks())
  return { line, plies: playOut(line.moves), fresh, learning: learning && !listMarks()[line.id] && fresh.size > 0, step: 0, clean: true }
}

export function useTrainer(lines: TrainingLine[], all: Repertoire, book: OpeningBook) {
  const [queue, setQueue] = useState(() => queueOf(lines, listMarks(), Date.now()))
  const [index, setIndex] = useState(0)
  const [run, setRun] = useState(() => begin(queue[0]))
  /** Результат первой попытки по памяти у каждого варианта */
  const [results, setResults] = useState<Record<string, boolean>>({})

  const next = run?.plies[run.step]
  const mine = !!run && next?.color === run.line.side

  useEffect(() => {
    if (!next || mine) return
    const timer = setTimeout(() => setRun((r) => (r === run && r ? { ...r, step: r.step + 1 } : r)), REPLY)
    return () => clearTimeout(timer)
  }, [run, next, mine])

  const go = (to: number, from = queue) => {
    setQueue(from)
    setIndex(to)
    setRun(begin(from[to]))
  }

  const judge = (uci: string): Note => {
    const [{ san, fen }] = describeLine(next!.before, [uci])
    const { line, step } = run!
    const name = book[openingKey(fen)]?.[1]
    const start = `${[...line.moves.slice(0, step), san].join(' ')} `
    const known = name !== undefined || Object.values(all).some((tree) => tree[line.side].some(([, moves]) => `${moves} `.startsWith(start)))
    return known ? { k: 'other', san, name: name === line.name ? undefined : name } : { k: 'wrong', san }
  }

  return {
    run,
    /** Ждём ход человека */
    mine,
    /** Все ходы варианта сделаны */
    over: !!run && !next,
    /** Следующий свой ход показываем стрелкой */
    shown: !!run && run.learning && run.fresh.has(mine ? run.step : run.step + 1),
    left: queue.length - index,
    results: Object.values(results),
    play: (uci: string) => {
      if (!run || !next || !mine) return
      if (uci !== next.uci) {
        const note = judge(uci)
        setRun({ ...run, note, clean: run.clean && note.k === 'other', help: run.learning ? 'move' : run.help })
        return
      }
      const moved: Run = { ...run, step: run.step + 1, note: undefined, help: undefined }
      if (moved.step < run.plies.length || run.learning) return setRun(moved)
      const { id } = run.line
      setRun({ ...moved, mark: markLine(id, run.clean) })
      if (!(id in results)) setResults({ ...results, [id]: run.clean })
    },
    /** Сначала какая фигура ходит, потом сам ход */
    assist: (help: 'piece' | 'move') => run && setRun({ ...run, help, clean: false, note: undefined }),
    /** Сыграть этот вариант по памяти с начала */
    recall: () => run && setRun(begin(run.line, false)),
    next: () => go(index + 1),
    restart: () => {
      setResults({})
      go(0, queueOf(lines, listMarks(), Date.now()))
    },
  }
}
