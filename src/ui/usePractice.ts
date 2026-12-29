import { useMemo, useState } from 'react'
import { ERRORS } from '../chess/categories.ts'
import type { Color, Game, PositionEval, Report } from '../chess/types.ts'
import type { Search } from './useEngine.ts'
import { useSolve } from './useSolve.ts'

export function usePractice(game: Game, evals: PositionEval[] | null, report: Report | undefined, search: Search) {
  const [side, setSideState] = useState<Color>('w')
  const [index, setIndex] = useState(0)
  const [solved, setSolved] = useState(0)

  const queue = useMemo(() => {
    if (!report) return []
    const pick = (test: (i: number) => boolean) => game.plies.flatMap((p, i) => (p.color === side && report.verdicts[i].best && test(i) ? [i] : []))
    const errors = pick((i) => ERRORS.has(report.verdicts[i].category))
    return errors.length ? errors : pick((i) => report.verdicts[i].category === 'inaccuracy')
  }, [game, report, side])

  const at = queue[index]
  const ply = at === undefined ? undefined : game.plies[at]
  const best = at === undefined ? undefined : report!.verdicts[at].best!
  const solve = useSolve(ply && best && evals ? { ply, best, score: evals[at].lines[0].score } : undefined, search,
    (clean) => { if (clean) setSolved((n) => n + 1) })

  const restart = () => {
    solve.clear()
    setIndex(0)
    setSolved(0)
  }

  return {
    ...solve,
    side,
    setSide: (next: Color) => {
      setSideState(next)
      restart()
    },
    queue,
    index,
    ply,
    best,
    score: solved,
    finished: queue.length > 0 && index >= queue.length,
    next: () => {
      solve.clear()
      setIndex((i) => i + 1)
    },
    restart,
  }
}

export type Practice = ReturnType<typeof usePractice>
