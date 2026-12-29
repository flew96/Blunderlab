import { Chess, type Square } from 'chess.js'
import { figurine, sanOf } from '../chess/notation.ts'
import type { Ply } from '../chess/types.ts'
import { useI18n } from '../i18n/context.ts'
import { moveLabel } from './format.ts'
import type { Solve } from './useSolve.ts'

/** Задание, ответ на ход и кнопки. Одинаковы в разборе партии и в задачах. */
export function SolvePanel({ solve, ply, best, count, onNext }: { solve: Solve; ply: Ply; best: string; count: string; onNext: () => void }) {
  const { t } = useI18n()
  const { status, move, hinted } = solve
  const san = move ? figurine(move.san) : ''
  const bestSan = figurine(sanOf(ply.before, best))

  let message = ''
  if (status === 'checking') message = t.practice.checking
  else if (status === 'right') message = t.practice.right(san)
  else if (status === 'close') message = t.practice.close(san, bestSan)
  else if (status === 'wrong') message = t.practice.wrong(san)
  else if (status === 'shown') message = t.practice.shown(bestSan)
  else if (hinted) message = t.practice.hinted(new Chess(ply.before).get(best.slice(0, 2) as Square)!.type)

  return (
    <>
      <p className="practice-count">{count}</p>
      <p className="practice-task">{t.practice.task(moveLabel(ply))}</p>
      <p className={`practice-message ${status}`} role="status">{message}</p>
      <div className="row">
        {solve.solved ? (
          <button className="button primary" onClick={onNext}>{t.practice.next}</button>
        ) : (
          <>
            <button className="button" disabled={hinted} onClick={solve.hint}>{t.practice.hint}</button>
            <button className="button" onClick={solve.show}>{t.practice.show}</button>
          </>
        )}
      </div>
    </>
  )
}
