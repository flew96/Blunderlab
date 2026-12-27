import { useCallback, useEffect, useRef, useState } from 'react'
import { isSettled } from '../chess/judge.ts'
import { terminalEval } from '../chess/report.ts'
import type { PositionEval } from '../chess/types.ts'
import { createEngine } from '../engine/browser.ts'
import type { Engine, Limits } from '../engine/uci.ts'

/** Один движок. Запускается, только когда впервые понадобился. */
export function useEngine() {
  const engine = useRef<Engine | null>(null)
  useEffect(
    () => () => {
      engine.current?.close()
      engine.current = null
    },
    [],
  )
  return useCallback((fen: string, limits: Limits, signal: AbortSignal, onUpdate?: (e: PositionEval) => void) => {
    const over = terminalEval(fen)
    if (over) {
      onUpdate?.(over)
      return Promise.resolve(over)
    }
    engine.current ??= createEngine()
    return engine.current.search(fen, limits, { signal, onUpdate })
  }, [])
}

export type Search = ReturnType<typeof useEngine>

const LIVE: Limits = { depth: 26, lines: 3, time: 15000 }
const QUICK: Limits = { depth: 16, lines: 2, time: 2500 }

export const deeper = (a: PositionEval | undefined, b: PositionEval | undefined) => (!a || (b && b.depth >= a.depth) ? b : a)

/**
 * Непрерывно оценивает позицию на доске и помнит всё, что уже посчитал.
 * `path` — позиции, через которые к ней пришли: без них нельзя судить о ходах,
 * поэтому пропущенные досчитывает второй движок, не мешая первому.
 */
export function useLiveEvals(search: Search, fen: string | null, path: string[]): ReadonlyMap<string, PositionEval> {
  const helper = useEngine()
  const [known, setKnown] = useState<ReadonlyMap<string, PositionEval>>(new Map())
  const learn = useCallback((at: string, e: PositionEval) => {
    setKnown((map) => (deeper(map.get(at), e) === e ? new Map(map).set(at, e) : map))
  }, [])

  useEffect(() => {
    if (!fen) return
    const abort = new AbortController()
    let frame = 0
    // Короткая пауза, чтобы при быстром листании не дёргать движок на каждой позиции.
    const timer = setTimeout(() => {
      const show = (evaluation: PositionEval) => {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => {
          if (!abort.signal.aborted) learn(fen, evaluation)
        })
      }
      search(fen, LIVE, abort.signal, show).catch(() => {})
    }, 120)
    return () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      abort.abort()
    }
  }, [search, fen, learn])

  const missing = fen ? path.find((p) => p !== fen && !isSettled(known.get(p))) : undefined
  useEffect(() => {
    if (!missing) return
    const abort = new AbortController()
    helper(missing, QUICK, abort.signal).then(
      (e) => { if (!abort.signal.aborted) learn(missing, e) },
      () => {},
    )
    return () => abort.abort()
  }, [helper, missing, learn])

  return known
}
