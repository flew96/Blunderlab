import { nextMark, type Mark, type Marks } from '../chess/training.ts'
import { PREFIX, read, remove, write } from './storage.ts'
import { edited } from './syncState.ts'

/** Прогресс в аккаунте. */
export interface RemoteMarks {
  /** null — аккаунт его пока не хранит: таблицу в базе ещё не создали */
  load(): Promise<Marks | null>
  save(marks: Marks): Promise<void>
}

/** Что выучено в дебютах и какие задачи решены. С аккаунтом есть на всех устройствах. */
const KEY = 'training'
/** Всё, что здесь есть, уже лежит в аккаунте */
const SENT = 'training.sent'
/** Тренируются подолгу: собираем ответы за это время и отправляем вместе */
const DELAY = 15_000
const listeners = new Set<() => void>()
let cache: Marks | null = null
let unsupported = false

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

function store(marks: Marks) {
  cache = marks
  write(KEY, marks)
  changed()
}

/** Вариант сыграли по памяти или решили задачу. clean — без ошибок и подсказок. */
export function markLine(id: string, clean: boolean, now = Date.now()): Mark {
  const mark = { ...nextMark(listMarks()[id], clean, now), at: now }
  remove(SENT)
  store({ ...listMarks(), [id]: mark })
  edited(DELAY)
  return mark
}

/** Есть ли прогресс, которого нет в аккаунте. */
export const unsentMarks = () => Object.keys(listMarks()).length > 0 && !read<boolean>(SENT)
/** Не дошло до аккаунта, хотя могло. */
export const pendingMarks = () => !unsupported && unsentMarks()

export function clearMarks() {
  remove(SENT)
  remove(KEY)
  cache = null
  changed()
}

/** Занимались на двух устройствах: у каждого варианта верим последнему ответу. */
export function mergeMarks(mine: Marks, theirs: Marks): Marks {
  const merged = { ...theirs }
  for (const [id, mark] of Object.entries(mine)) {
    const other = merged[id] as Mark | undefined
    // У старых отметок времени нет, у них дальше тот, кого позже спрашивать.
    const newer = !other || (mark.at ?? 0) > (other.at ?? 0) || ((mark.at ?? 0) === (other.at ?? 0) && mark.due > other.due)
    if (newer) merged[id] = mark
  }
  return merged
}

const same = (a: Marks, b: Marks) => {
  const ids = Object.keys(a)
  return ids.length === Object.keys(b).length && ids.every((id) => b[id] && a[id].level === b[id].level && a[id].due === b[id].due && a[id].at === b[id].at)
}

export async function syncMarks(remote: RemoteMarks): Promise<void> {
  if (unsupported) return
  const theirs = await remote.load()
  if (!theirs) {
    unsupported = true
    return
  }
  // Соседняя вкладка могла записать своё, пока ждали ответа.
  cache = null
  const merged = mergeMarks(listMarks(), theirs)
  if (!same(merged, listMarks())) store(merged)
  if (!same(merged, theirs)) await remote.save(merged)
  // Пока отправляли, решили ещё одну: она уйдёт в следующий раз.
  cache = null
  if (same(listMarks(), merged)) write(SENT, true)
}
