import { nextMark, type Mark, type Marks } from '../chess/training.ts'
import { PREFIX, read, write } from './storage.ts'

/** Что выучено в дебютах. Хранится только в этом браузере, в аккаунт не отправляется. */
const KEY = 'training'
const listeners = new Set<() => void>()
let cache: Marks | null = null

function changed() {
  listeners.forEach((f) => f())
}

export const listMarks = (): Marks => (cache ??= read<Marks>(KEY) ?? {})

export function subscribeMarks(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== PREFIX + KEY) return
    cache = null
    changed()
  })
}

/** Вариант сыграли по памяти. clean — без ошибок и подсказок. */
export function markLine(id: string, clean: boolean, now = Date.now()): Mark {
  const mark = nextMark(listMarks()[id], clean, now)
  cache = { ...listMarks(), [id]: mark }
  write(KEY, cache)
  changed()
  return mark
}
