import { useRef, useState } from 'react'
import { describeLine } from '../chess/notation.ts'
import { winPercentFor } from '../chess/score.ts'
import type { Ply, Score } from '../chess/types.ts'
import type { Search } from './useEngine.ts'

export type SolveStatus = 'try' | 'checking' | 'right' | 'close' | 'wrong' | 'shown'

/** Позиция, где в партии ошиблись, и что там было лучшим */
export interface Task {
  ply: Ply
  best: string
  /** Оценка позиции до ошибки */
  score: Score
}

/** Потеря, при которой ход ещё считаем решением, в процентных пунктах */
const ACCEPT = 4

/** Поиск хода сильнее. onDone — позиция пройдена, clean — без ошибок и подсказок. */
export function useSolve(task: Task | undefined, search: Search, onDone: (clean: boolean) => void) {
  const [status, setStatus] = useState<SolveStatus>('try')
  const [move, setMove] = useState<{ san: string; fen: string; uci: string } | null>(null)
  const [hinted, setHinted] = useState(false)
  const [assisted, setAssisted] = useState(false)
  const pending = useRef<AbortController | null>(null)

  const attempt = async (uci: string) => {
    if (!task) return
    const { ply, best, score } = task
    const [made] = describeLine(ply.before, [uci])
    setMove(made)
    const finish = (next: SolveStatus) => {
      setStatus(next)
      if (next === 'wrong') setAssisted(true)
      else onDone(!assisted)
    }
    if (uci === best) return finish('right')
    setStatus('checking')
    const abort = new AbortController()
    pending.current = abort
    try {
      const reply = await search(made.fen, { depth: 16, lines: 1, time: 2500 }, abort.signal)
      if (abort.signal.aborted) return
      const loss = winPercentFor(score, ply.color) - winPercentFor(reply.lines[0].score, ply.color)
      finish(loss < ACCEPT ? 'close' : 'wrong')
    } catch {
      if (!abort.signal.aborted) finish('wrong')
    }
  }

  return {
    status,
    move,
    hinted,
    /** Ответ уже известен */
    solved: status === 'right' || status === 'close' || status === 'shown',
    attempt,
    hint: () => {
      setHinted(true)
      setAssisted(true)
    },
    show: () => {
      if (!task) return
      pending.current?.abort()
      setAssisted(true)
      setMove(describeLine(task.ply.before, [task.best])[0])
      setStatus('shown')
      onDone(false)
    },
    clear: () => {
      pending.current?.abort()
      setStatus('try')
      setMove(null)
      setHinted(false)
      setAssisted(false)
    },
  }
}

export type Solve = ReturnType<typeof useSolve>
