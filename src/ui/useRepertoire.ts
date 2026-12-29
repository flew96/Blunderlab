import { useEffect, useState } from 'react'
import type { Repertoire } from '../chess/training.ts'

let loaded: Repertoire | undefined

/** Варианты весят немало, поэтому загружаются, только когда нужны. null — загрузить не вышло. */
export function useRepertoire(needed = true): Repertoire | null | undefined {
  const [all, setAll] = useState<Repertoire | null | undefined>(loaded)
  useEffect(() => {
    if (loaded || !needed) return
    let left = false
    import('../data/lines.json').then((m) => {
      loaded = m.default as unknown as Repertoire
      if (!left) setAll(loaded)
    }, () => { if (!left) setAll(null) })
    return () => { left = true }
  }, [needed])
  return all ?? loaded
}
