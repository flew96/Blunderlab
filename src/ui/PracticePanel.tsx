import { Chess, type Square } from 'chess.js'
import { figurine, sanOf } from '../chess/notation.ts'
import { useI18n } from '../i18n/context.ts'
import { moveLabel } from './format.ts'
import { Segmented } from './Segmented.tsx'
import type { Practice } from './usePractice.ts'

export function PracticePanel({ practice }: { practice: Practice }) {
  const { t } = useI18n()
  const { ply, best, status, move, queue, index } = practice
  const solvedNow = status === 'right' || status === 'close' || status === 'shown'
  const san = move ? figurine(move.san) : ''
  const bestSan = ply && best ? figurine(sanOf(ply.before, best)) : ''

  let message = ''
  if (status === 'checking') message = t.practice.checking
  else if (status === 'right') message = t.practice.right(san)
  else if (status === 'close') message = t.practice.close(san, bestSan)
  else if (status === 'wrong') message = t.practice.wrong(san)
  else if (status === 'shown') message = t.practice.shown(bestSan)
  else if (practice.hinted && ply && best) message = t.practice.hinted(new Chess(ply.before).get(best.slice(0, 2) as Square)!.type)

  return (
    <div className="practice">
      <Segmented label={t.review.practice} value={practice.side} onChange={practice.setSide}
        options={[{ value: 'w', label: t.side.w }, { value: 'b', label: t.side.b }]} />
      {!queue.length && <p>{t.practice.none}</p>}
      {practice.finished && (
        <>
          <p className="practice-task">{t.practice.done(practice.solved, queue.length)}</p>
          <button className="button primary" onClick={practice.restart}>{t.practice.again}</button>
        </>
      )}
      {ply && (
        <>
          <p className="practice-count">{t.practice.counter(index + 1, queue.length)}</p>
          <p className="practice-task">{t.practice.task(moveLabel(ply))}</p>
          <p className={`practice-message ${status}`} role="status">{message}</p>
          <div className="row">
            {solvedNow ? (
              <button className="button primary" onClick={practice.next}>{t.practice.next}</button>
            ) : (
              <>
                <button className="button" disabled={practice.hinted} onClick={practice.hint}>{t.practice.hint}</button>
                <button className="button" onClick={practice.show}>{t.practice.show}</button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  )
}
