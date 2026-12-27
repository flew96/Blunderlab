import { useMemo, useRef, useState } from 'react'
import { ERRORS } from '../chess/categories.ts'
import { describeLine } from '../chess/notation.ts'
import { winPercentFor } from '../chess/score.ts'
import type { Color, Game, PositionEval, Report } from '../chess/types.ts'
import type { Search } from './useEngine.ts'

export type PracticeStatus = 'try' | 'checking' | 'right' | 'close' | 'wrong' | 'shown'

/** Потеря, при которой ход ещё считаем решением, в процентных пунктах */
const ACCEPT = 4

export function usePractice(game: Game, evals: PositionEval[] | null, report: Report | undefined, search: Search) {
  const [side, setSideState] = useState<Color>('w')
  const [index, setIndex] = useState(0)
  const [status, setStatus] = useState<PracticeStatus>('try')
  const [move, setMove] = useState<{ san: string; fen: string; uci: string } | null>(null)
  const [hinted, setHinted] = useState(false)
  const [assisted, setAssisted] = useState(false)
  const [solved, setSolved] = useState(0)
  const pending = useRef<AbortController | null>(null)

  const queue = useMemo(() => {
    if (!report) return []
    const pick = (test: (i: number) => boolean) => game.plies.flatMap((p, i) => (p.color === side && report.verdicts[i].best && test(i) ? [i] : []))
    const errors = pick((i) => ERRORS.has(report.verdicts[i].category))
    return errors.length ? errors : pick((i) => report.verdicts[i].category === 'inaccuracy')
  }, [game, report, side])

  const at = queue[index]
  const ply = at === undefined ? undefined : game.plies[at]
  const best = at === undefined ? undefined : report!.verdicts[at].best!

  const clear = () => {
    pending.current?.abort()
    setStatus('try')
    setMove(null)
    setHinted(false)
    setAssisted(false)
  }

  const restart = () => {
    clear()
    setIndex(0)
    setSolved(0)
  }

  const attempt = async (uci: string) => {
    if (!ply || !best || at === undefined || !evals) return
    const [made] = describeLine(ply.before, [uci])
    setMove(made)
    const finish = (next: PracticeStatus) => {
      setStatus(next)
      if (next === 'wrong') setAssisted(true)
      else if (!assisted) setSolved((n) => n + 1)
    }
    if (uci === best) return finish('right')
    setStatus('checking')
    const abort = new AbortController()
    pending.current = abort
    try {
      const reply = await search(made.fen, { depth: 16, lines: 1, time: 2500 }, abort.signal)
      if (abort.signal.aborted) return
      const loss = winPercentFor(evals[at].lines[0].score, ply.color) - winPercentFor(reply.lines[0].score, ply.color)
      finish(loss < ACCEPT ? 'close' : 'wrong')
    } catch {
      if (!abort.signal.aborted) finish('wrong')
    }
  }

  return {
    side,
    setSide: (next: Color) => {
      setSideState(next)
      restart()
    },
    queue,
    index,
    ply,
    best,
    status,
    move,
    hinted,
    solved,
    finished: queue.length > 0 && index >= queue.length,
    attempt,
    hint: () => {
      setHinted(true)
      setAssisted(true)
    },
    show: () => {
      if (!ply || !best) return
      pending.current?.abort()
      setAssisted(true)
      setMove(describeLine(ply.before, [best])[0])
      setStatus('shown')
    },
    next: () => {
      clear()
      setIndex((i) => i + 1)
    },
    restart,
  }
}

export type Practice = ReturnType<typeof usePractice>
