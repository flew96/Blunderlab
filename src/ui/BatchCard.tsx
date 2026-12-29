import { useMemo, useState, useSyncExternalStore } from 'react'
import type { OpeningBook } from '../chess/types.ts'
import type { Strength } from '../engine/analyze.ts'
import { batchState, pauseBatch, resumeBatch, startBatch, stopBatch, subscribeBatch } from '../engine/batch.ts'
import { createEngine, poolSize } from '../engine/browser.ts'
import { useI18n } from '../i18n/context.ts'
import { listGames, roomLeft, subscribeGames } from '../store/library.ts'
import type { SiteGame } from '../store/siteGames.ts'
import { Segmented } from './Segmented.tsx'
import { Select } from './Select.tsx'

const COUNTS = ['10', '20', '50'] as const
type Count = (typeof COUNTS)[number]

/** Половина движков: остальное нужно странице и партии, которую смотрят в это время. */
const tools = () => ({ createEngine, workers: Math.max(1, Math.floor(poolSize() / 2)) })

/** Разбор нескольких последних партий подряд. games — от новых к старым. */
export function BatchCard({ games, book }: { games: SiteGame[]; book: OpeningBook }) {
  const { t } = useI18n()
  const saved = useSyncExternalStore(subscribeGames, listGames)
  const batch = useSyncExternalStore(subscribeBatch, batchState)
  const [count, setCount] = useState<Count>('20')
  const [strength, setStrength] = useState<Strength>('normal')

  const waiting = useMemo(() => {
    const ready = new Set(saved.filter((g) => g.accuracy).map((g) => g.id))
    return games.filter((g) => !ready.has(g.review))
  }, [games, saved])
  const room = roomLeft(saved.length)
  const picked = waiting.slice(0, Math.min(+count, room))
  const active = batch.status === 'running' || batch.status === 'paused' || batch.status === 'failed'
  if (!active && !waiting.length && batch.status === 'idle') return null

  return (
    <section className="panel stats-card batch">
      <header>
        <h2>{t.batch.title}</h2>
        {!active && waiting.length > 0 && <p className="muted">{t.batch.waiting(waiting.length)}</p>}
      </header>
      {active ? (
        <>
          <progress max={batch.total} value={batch.done + batch.part} aria-label={t.batch.title} />
          <p role="status">{batch.status === 'failed' ? t.review.failed : t.batch.progress(batch.done, batch.total)}
            {batch.status !== 'failed' && batch.now && <span className="muted"> {batch.now.white} – {batch.now.black}</span>}</p>
          <div className="row">
            {batch.status === 'running' ? <button className="button" onClick={pauseBatch}>{t.batch.pause}</button>
              : <button className="button primary" onClick={resumeBatch}>{batch.status === 'failed' ? t.review.retry : t.batch.resume}</button>}
            <button className="button" onClick={stopBatch}>{t.review.cancel}</button>
          </div>
          <p className="muted">{t.batch.background}</p>
        </>
      ) : (
        <>
          {batch.status === 'done' && <p role="status">{t.batch.done(batch.total)} <a className="link" href="#/puzzles">{t.batch.toPuzzles}</a></p>}
          {(batch.status === 'full' || (!room && waiting.length > 0)) && <p role="status">{t.batch.full}</p>}
          {picked.length > 0 && (
            <>
              <p className="muted">{t.batch.why}</p>
              <div className="row">
                <Select label={t.batch.count} value={count} onChange={setCount} options={COUNTS.map((value) => ({ value, label: t.batch.last(+value) }))} />
                <Segmented label={t.batch.strength} value={strength} onChange={setStrength}
                  options={[{ value: 'normal', label: t.batch.normal }, { value: 'fast', label: t.batch.fast, hint: t.batch.fastHint }]} />
              </div>
              <button className="button primary" onClick={() => startBatch(picked, strength, book, tools())}>{t.batch.start(picked.length)}</button>
            </>
          )}
        </>
      )}
    </section>
  )
}
