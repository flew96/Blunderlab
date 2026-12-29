import { useI18n } from '../i18n/context.ts'
import { Segmented } from './Segmented.tsx'
import { SolvePanel } from './SolvePanel.tsx'
import type { Practice } from './usePractice.ts'

export function PracticePanel({ practice }: { practice: Practice }) {
  const { t } = useI18n()
  const { ply, best, queue, index } = practice

  return (
    <div className="practice">
      <Segmented label={t.review.practice} value={practice.side} onChange={practice.setSide}
        options={[{ value: 'w', label: t.side.w }, { value: 'b', label: t.side.b }]} />
      {!queue.length && <p>{t.practice.none}</p>}
      {practice.finished && (
        <>
          <p className="practice-task">{t.practice.done(practice.score, queue.length)}</p>
          <button className="button primary" onClick={practice.restart}>{t.practice.again}</button>
        </>
      )}
      {ply && best && <SolvePanel solve={practice} ply={ply} best={best} count={t.practice.counter(index + 1, queue.length)} onNext={practice.next} />}
    </div>
  )
}
