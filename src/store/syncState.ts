import { read, remove, write } from './storage.ts'

/** Что из партий этого браузера уже лежит в аккаунте. */
export interface SyncState {
  /** Чей аккаунт. Пусто, пока никто не входил */
  owner: string
  /** Версия партии в аккаунте, которую мы видели последней */
  revs: Record<string, string>
  /** Версия, которой соответствует разбор, сохранённый в браузере */
  have: Record<string, string>
  /** Изменённые, но ещё не отправленные. Счётчик растёт с каждой правкой */
  dirty: Record<string, number>
  /** Удалённые здесь, но ещё не в аккаунте */
  gone: string[]
}

const KEY = 'sync'
const EMPTY: SyncState = { owner: '', revs: {}, have: {}, dirty: {}, gone: [] }

export const syncState = (): SyncState => ({ ...EMPTY, ...read<SyncState>(KEY) })

/** Читает свежее состояние перед каждой правкой: рядом может работать другая вкладка. */
export function changeSync(edit: (s: SyncState) => void) {
  const s = structuredClone(syncState())
  edit(s)
  write(KEY, s)
}

export const clearSync = () => remove(KEY)

export function forget(s: SyncState, id: string) {
  delete s.revs[id]
  delete s.have[id]
  delete s.dirty[id]
}

/** Через сколько после правки отправлять её в аккаунт */
const SOON = 2000
let onEdit: (delay: number) => void = () => {}
export const whenEdited = (run: (delay: number) => void) => { onEdit = run }
export const edited = (delay = SOON) => onEdit(delay)

/** Партию изменили в этом браузере. */
export function touch(id: string) {
  if (!syncState().owner) return
  changeSync((s) => {
    s.dirty[id] = (s.dirty[id] ?? 0) + 1
    // Правили устаревшую копию: пусть это выглядит как расхождение, тогда версии сольются, а не затрут друг друга.
    if (s.revs[id] && s.have[id]) s.revs[id] = s.have[id]
  })
  edited()
}

/** Партию удалили в этом браузере. */
export function markGone(id: string) {
  const { owner, revs } = syncState()
  if (!owner) return
  changeSync((s) => {
    forget(s, id)
    if (revs[id]) s.gone.push(id)
  })
  edited()
}
